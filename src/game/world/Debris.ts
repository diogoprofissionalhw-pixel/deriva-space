import * as THREE from 'three';
import type { Target, TargetSource } from './targets';
import { pick, rand, weighted } from '../core/util';
import type { Bag } from '../resources/Inventory';
import { buildItemModel } from '../resources/itemModels';
import { model as readyModel } from '../resources/models';

export type DebrisKind = 'sucata' | 'cabo' | 'painel' | 'caixa' | 'gravador' | 'destroco';

const KIND_LABEL: Record<DebrisKind, string> = {
  sucata: 'Sucata', cabo: 'Feixe de cabos', painel: 'Painel solar danificado', caixa: 'Caixa de suprimentos',
  gravador: 'Astronauta à deriva (gravador de voz)', destroco: 'Destroço de nave (escaneável)',
};

/** Fragmentos escaneáveis disponíveis no Campo de Sucata. */
export const FRAGMENTS_POOL = ['frag_fusao', 'frag_fabav', 'frag_estufa', 'frag_oficina', 'frag_rede', 'frag_traje', 'frag_motor', 'frag_propulsor'];

export interface DebrisPiece extends Target { kind: DebrisKind; spin: THREE.Vector3 }

/**
 * Sucata flutuando pelo Campo de Sucata. Recurso inicial e mais seguro.
 * Mantém uma população constante ao redor da plataforma.
 */
export class Debris implements TargetSource {
  pieces: DebrisPiece[] = [];
  private nextId = 1;
  /** Mais peças por perto: cada uma rende só um item. */
  population = 46;
  /** Fragmentos ainda úteis (o sistema de scanner atualiza). */
  wantedFragments: () => string[] = () => FRAGMENTS_POOL;
  /** Gravações ainda não encontradas. */
  pendingLogs: () => number = () => 0;
  /** Pesos por tipo da região atual. */
  regionWeights: () => Partial<Record<DebrisKind, number>> = () => ({});
  /** Velocidade da plataforma: peças novas surgem à frente. */
  travel: () => THREE.Vector3 = () => new THREE.Vector3();

  constructor(private scene: THREE.Scene, private center: () => THREE.Vector3) {
    // primeiras peças passando perto, ao alcance da corda
    for (let i = 0; i < 10; i++) this.spawn(rand(10, 22), i < 6 ? 'sucata' : 'cabo');
    for (let i = 0; i < this.population - 10; i++) this.spawn(rand(12, 60));
  }

  targets() { return this.pieces; }

  spawn(distance: number, forced?: DebrisKind) {
    const wanted = this.wantedFragments();
    const rw = this.regionWeights();
    const w = (k: DebrisKind, base: number) => base * (rw[k] ?? 1);
    const kind: DebrisKind = forced ?? weighted<DebrisKind>([
      ['sucata', w('sucata', 50)], ['cabo', w('cabo', 22)], ['painel', w('painel', 9)], ['caixa', w('caixa', 9)],
      ['gravador', this.pendingLogs() > 0 ? w('gravador', 3) : 0], ['destroco', wanted.length > 0 ? w('destroco', 6) : 0],
    ]);
    const obj = this.makeMesh(kind);
    const travel = this.travel();
    const dir = new THREE.Vector3(rand(-1, 1), rand(-0.6, 0.6), rand(-1, 1)).normalize();
    if (travel.lengthSq() > 1) dir.add(travel.clone().normalize().multiplyScalar(1.6)).normalize();
    obj.position.copy(this.center()).addScaledVector(dir, distance);
    this.scene.add(obj);
    // deriva lenta, às vezes passando perto da plataforma
    // a maioria passa ao alcance da corda (que não sai da plataforma)
    const toward = this.center().clone().add(new THREE.Vector3(rand(-18, 18), rand(-5, 8), rand(-18, 18))).sub(obj.position).normalize();
    const velocity = Math.random() < 0.8 ? toward.multiplyScalar(rand(0.6, 1.4)) : new THREE.Vector3().randomDirection().multiplyScalar(rand(0.1, 0.5));
    // cada peça é um item só: uma puxada do gancho = um item
    const loot: Bag = {
      sucata: { sucata: 1 },
      cabo: { cabo: 1 },
      painel: { painel: 1 },
      caixa: Math.random() < 0.55 ? { gelo: 1 } : { racao: 1 },
      gravador: { sucata: 1 },
      destroco: { sucata: 2 },
    }[kind];
    const piece: DebrisPiece = {
      id: this.nextId++, object: obj, velocity, radius: kind === 'destroco' ? 1.4 : 0.7, label: KIND_LABEL[kind], hookable: true, hooked: false,
      loot, dead: false, kind, spin: new THREE.Vector3(rand(-0.35, 0.35), rand(-0.35, 0.35), rand(-0.35, 0.35)),
      fragment: kind === 'destroco' ? pick(wanted.length ? wanted : FRAGMENTS_POOL) : undefined,
    };
    // destroços grandes não podem ser puxados — precisam ser escaneados no lugar
    if (kind === 'destroco') piece.hookable = false;
    this.pieces.push(piece);
  }

  /**
   * Espelha a lista de peças recebida de quem hospeda a sala (convidado):
   * cria/remove/move as peças por id, suavizando o movimento.
   */
  mirror(list: [number, DebrisKind, number, number, number, number, number, number, number][]) {
    const seen = new Set<number>();
    for (const [id, kind, x, y, z, rx, ry, rz, hooked] of list) {
      seen.add(id);
      let p = this.pieces.find((q) => q.id === id);
      if (!p) {
        const obj = this.makeMesh(kind);
        obj.position.set(x, y, z);
        this.scene.add(obj);
        p = { id, object: obj, velocity: new THREE.Vector3(), radius: kind === 'destroco' ? 1.4 : 0.7, label: KIND_LABEL[kind], hookable: kind !== 'destroco', hooked: false, loot: {}, dead: false, kind, spin: new THREE.Vector3(), fragment: kind === 'destroco' ? 'remoto' : undefined };
        this.pieces.push(p);
      }
      p.object.position.lerp(new THREE.Vector3(x, y, z), 0.5);
      p.object.rotation.set(rx, ry, rz);
      p.hooked = !!hooked;
    }
    for (const p of this.pieces) if (!seen.has(p.id!)) { p.dead = true; this.scene.remove(p.object); }
    this.pieces = this.pieces.filter((p) => !p.dead);
  }

  /** Estado compacto para a rede. */
  snapshot() {
    return this.pieces.map((p) => [p.id!, p.kind, +p.object.position.x.toFixed(2), +p.object.position.y.toFixed(2), +p.object.position.z.toFixed(2), +p.object.rotation.x.toFixed(2), +p.object.rotation.y.toFixed(2), +p.object.rotation.z.toFixed(2), p.hooked ? 1 : 0] as [number, DebrisKind, number, number, number, number, number, number, number]);
  }

  /** Mesmo modelo 3D do ícone do inventário, em escala de objeto flutuante. */
  private makeMesh(kind: DebrisKind): THREE.Object3D {
    if (kind === 'gravador') {
      // um tripulante da Aurora à deriva, com o gravador preso ao traje
      const astro = readyModel('astronauta');
      if (astro) {
        astro.scale.setScalar(1.8);
        astro.position.y = -0.9;
        const rec = buildItemModel('gravador');
        rec.scale.multiplyScalar(0.9);
        rec.position.set(0.05, 1.05, -0.28);
        astro.add(rec);
        const g = new THREE.Group();
        g.add(astro);
        g.rotation.set(rand(0, 6), rand(0, 6), rand(0, 6));
        return g;
      }
    }
    const SCALE: Record<DebrisKind, number> = { sucata: 1.5, cabo: 1.5, painel: 1.4, caixa: 1.15, gravador: 2.2, destroco: 1 };
    const model = buildItemModel(kind);
    model.scale.multiplyScalar(SCALE[kind]);
    const g = new THREE.Group();
    g.add(model);
    g.rotation.set(rand(0, 6), rand(0, 6), rand(0, 6));
    return g;
  }

  /** `pullTo`: ponto para onde peças enganchadas são puxadas. */
  update(dt: number, pullTo: THREE.Vector3, onCollected: (p: DebrisPiece) => void) {
    const c = this.center();
    for (const p of this.pieces) {
      if (p.hooked) {
        const d = (p.pullTo ?? pullTo).clone().sub(p.object.position);
        const dist = d.length();
        p.velocity.copy(d.normalize().multiplyScalar(Math.min(12, 3 + dist * 1.5)));
        if (dist < 1.3) { p.dead = true; onCollected(p); }
      }
      p.object.position.addScaledVector(p.velocity, dt);
      p.object.rotation.x += p.spin.x * dt;
      p.object.rotation.y += p.spin.y * dt;
      p.object.rotation.z += p.spin.z * dt;
      if (p.object.position.distanceTo(c) > 110) p.dead = true;
    }
    const before = this.pieces.length;
    for (const p of this.pieces) if (p.dead) this.scene.remove(p.object);
    this.pieces = this.pieces.filter((p) => !p.dead);
    for (let i = this.pieces.length; i < this.population && i < before + 2; i++) this.spawn(rand(45, 85));
  }
}
