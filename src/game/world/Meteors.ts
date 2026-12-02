import * as THREE from 'three';
import type { Target, TargetSource } from './targets';
import { rand, weighted, closestApproach } from '../core/util';
import type { Platform } from '../platform/Platform';
import type { Effects } from './Effects';
import { glowTexture } from './Space';
import { bus } from '../core/EventBus';
import { MODULES } from '../platform/modules';
import type { Bag } from '../resources/Inventory';
import { model } from '../resources/models';

export type MeteorType = 'ferroso' | 'gelado' | 'cristalino' | 'nucleo';

export const METEOR_INFO: Record<MeteorType, { nome: string; cor: number; brilho: number; radar: string; peso: number; vel: [number, number]; tam: [number, number]; dano: number }> = {
  ferroso: { nome: 'Meteoro ferroso', cor: 0x8a6f5a, brilho: 0x331a0a, radar: '#ff9f43', peso: 45, vel: [9, 16], tam: [0.6, 1.4], dano: 35 },
  gelado: { nome: 'Meteoro gelado', cor: 0xbfefff, brilho: 0x1a5a7a, radar: '#a9ecff', peso: 30, vel: [3, 6], tam: [0.7, 1.6], dano: 18 },
  cristalino: { nome: 'Meteoro cristalino', cor: 0x7dffea, brilho: 0x00a090, radar: '#7dffea', peso: 15, vel: [3, 6], tam: [0.5, 1.0], dano: 0 },
  nucleo: { nome: 'Meteoro de núcleo', cor: 0x2a1030, brilho: 0xff2ed0, radar: '#ff5edb', peso: 10, vel: [4, 7], tam: [0.6, 1.0], dano: 35 },
};

export interface Meteor extends Target {
  type: MeteorType;
  size: number;
  /** Carga restante extraível pelo laser. */
  remaining: number;
  spin: THREE.Vector3;
  /** Em rota de colisão com a plataforma (para o radar). */
  threat: boolean;
  impactIn: number;
}

const HOOK_MAX_SIZE = 1.0;

/**
 * Meteoros pequenos: recurso central e ameaça. Vêm de longe, alguns em
 * rota de colisão (o radar mostra). Podem ser enganchados (pequenos),
 * capturados com rede ou minerados com laser.
 */
export class Meteors implements TargetSource {
  list: Meteor[] = [];
  private nextId = 1;
  /** Meteoros quase nunca aparecem: o primeiro só depois de ~2,5 min. */
  spawnTimer = 150;
  /** Multiplicador de spawn (chuva de meteoros). */
  intensity = 1;
  /** Fração de meteoros mirando a plataforma. */
  aimedChance = 0.3;
  /** Atração dos Vazios causada por núcleos coletados. */
  attraction = 0;
  /** Velocidade da plataforma (navegação) — previsão de colisão usa velocidade relativa. */
  platformVelocity = new THREE.Vector3();
  /** Pesos por tipo da região atual. */
  regionWeights: () => Partial<Record<MeteorType, number>> = () => ({});
  private glows: Record<string, THREE.Texture> = {};

  constructor(private scene: THREE.Scene, private platform: Platform, private effects: Effects) {
    this.glows.cristalino = glowTexture('#7dffea');
    this.glows.nucleo = glowTexture('#ff5edb');
  }

  targets() { return this.list; }

  get center() { return this.platform.group.position; }

  spawn(type?: MeteorType, aimed?: boolean) {
    const rw = this.regionWeights();
    const t = type ?? weighted(Object.entries(METEOR_INFO).map(([k, v]) => [k as MeteorType, v.peso * (rw[k as MeteorType] ?? 1)]));
    const info = METEOR_INFO[t];
    const size = rand(info.tam[0], info.tam[1]);
    const obj = this.makeMesh(t, size);
    obj.userData.size0 = size;
    const dir = new THREE.Vector3(rand(-1, 1), rand(-0.4, 0.4), rand(-1, 1)).normalize();
    obj.position.copy(this.center).addScaledVector(dir, rand(95, 125));
    const willHit = aimed ?? Math.random() < this.aimedChance;
    const aim = this.center.clone().add(willHit ? new THREE.Vector3(rand(-2, 2), rand(-1, 1), rand(-2, 2)) : this.missOffset(40, 15));
    const velocity = aim.sub(obj.position).normalize().multiplyScalar(rand(info.vel[0], info.vel[1]));
    this.scene.add(obj);
    const amount = Math.round(size * 5);
    const m: Meteor = {
      id: this.nextId++, object: obj, velocity, radius: size, label: `${info.nome} (${size.toFixed(1)} m)`, hookable: size <= HOOK_MAX_SIZE,
      hooked: false, loot: this.lootFor(t, size), dead: false, mineable: true, type: t, size, remaining: amount,
      spin: new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)), threat: false, impactIn: Infinity,
    };
    this.list.push(m);
    return m;
  }

  /** Raio horizontal da plataforma (cresce conforme ela é ampliada). */
  platformRadius() {
    let r = 0;
    for (const c of this.platform.cells.values()) r = Math.max(r, Math.hypot(c.x, c.z) * 2.4);
    return r + 2.4;
  }

  /**
   * Ponto de mira para um meteoro que NÃO deve bater: passa a pelo menos
   * alguns metros da borda da plataforma (a ameaça real são só os mirados).
   */
  missOffset(spread: number, vertical: number) {
    const min = this.platformRadius() + 7;
    const a = Math.random() * Math.PI * 2;
    const d = rand(min, Math.max(min + 5, spread));
    return new THREE.Vector3(Math.cos(a) * d, rand(-vertical, vertical), Math.sin(a) * d);
  }

  lootFor(t: MeteorType, size: number): Bag {
    const k = size / 1.0;
    const r = (a: number, b: number) => Math.max(1, Math.round(rand(a, b) * k));
    switch (t) {
      case 'ferroso': return { ferro: r(3, 6), niquel: r(1, 3) };
      case 'gelado': return { gelo: r(3, 6), hidrogenio: r(1, 3) };
      case 'cristalino': return { cristal: r(2, 4) };
      case 'nucleo': return { nucleo: r(1, 2), ...(Math.random() < 0.15 ? { fragmento_anel: 1 } : {}) };
    }
  }

  /** Estado compacto para a rede. */
  snapshot() {
    return this.list.map((m) => [m.id!, m.type, +m.size.toFixed(2), +m.object.position.x.toFixed(2), +m.object.position.y.toFixed(2), +m.object.position.z.toFixed(2), +m.velocity.x.toFixed(2), +m.velocity.y.toFixed(2), +m.velocity.z.toFixed(2), m.hooked || m.netted ? 1 : 0] as [number, MeteorType, number, number, number, number, number, number, number, number]);
  }

  /** Espelha os meteoros de quem hospeda (convidado): cria/remove/move por id. */
  mirror(list: [number, MeteorType, number, number, number, number, number, number, number, number][]) {
    const seen = new Set<number>();
    for (const [id, type, size, x, y, z, vx, vy, vz, hooked] of list) {
      seen.add(id);
      let m = this.list.find((q) => q.id === id);
      if (!m) {
        const obj = this.makeMesh(type, size);
        obj.userData.size0 = size;
        obj.position.set(x, y, z);
        this.scene.add(obj);
        m = { id, object: obj, velocity: new THREE.Vector3(), radius: size, label: `${METEOR_INFO[type].nome} (${size.toFixed(1)} m)`, hookable: size <= HOOK_MAX_SIZE, hooked: false, loot: {}, dead: false, mineable: true, type, size, remaining: 1, spin: new THREE.Vector3(0.3, 0.5, 0), threat: false, impactIn: Infinity };
        this.list.push(m);
      }
      m.velocity.set(vx, vy, vz);
      m.object.position.lerp(new THREE.Vector3(x, y, z), 0.5);
      m.hooked = !!hooked;
      const ca = closestApproach(m.object.position, m.velocity.clone().sub(this.platformVelocity), this.center);
      m.threat = !m.hooked && ca.distance < 3.5 + m.size && ca.time < 40;
      m.impactIn = m.threat ? ca.time : Infinity;
    }
    for (const m of this.list) if (!seen.has(m.id!)) { m.dead = true; this.scene.remove(m.object); }
    this.list = this.list.filter((m) => !m.dead);
  }

  /** Entre snapshots, o convidado move os meteoros pela velocidade. */
  extrapolate(dt: number) {
    for (const m of this.list) { m.object.position.addScaledVector(m.velocity, dt); m.object.rotation.x += m.spin.x * dt; m.object.rotation.y += m.spin.y * dt; }
  }

  private makeMesh(t: MeteorType, size: number): THREE.Object3D {
    const info = METEOR_INFO[t];
    const berg = t === 'gelado' ? model('iceberg', { edit: (m) => { m.emissive.setHex(0x1a5a7a); m.emissiveIntensity = 0.35; } }) : null;
    if (berg) {
      berg.scale.setScalar(size * 2.1);
      berg.rotation.set(rand(0, 6), rand(0, 6), rand(0, 6));
      const wrap = new THREE.Group();
      wrap.add(berg);
      return wrap;
    }
    let geo: THREE.BufferGeometry;
    if (t === 'cristalino') geo = new THREE.OctahedronGeometry(size, 0);
    else {
      geo = new THREE.IcosahedronGeometry(size, 1);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).multiplyScalar(rand(0.8, 1.15)); pos.setXYZ(i, v.x, v.y, v.z); }
      geo = geo.toNonIndexed();
      geo.computeVertexNormals();
    }
    const mat = new THREE.MeshStandardMaterial({
      color: info.cor, emissive: info.brilho, emissiveIntensity: t === 'nucleo' ? 2 : t === 'cristalino' ? 1.5 : 0.6,
      flatShading: true, roughness: t === 'gelado' ? 0.2 : 0.9, metalness: t === 'ferroso' ? 0.5 : 0.1,
      transparent: t === 'cristalino', opacity: t === 'cristalino' ? 0.85 : 1,
    });
    const g = new THREE.Group();
    g.add(new THREE.Mesh(geo, mat));
    if (this.glows[t]) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glows[t], transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      s.scale.setScalar(size * 5);
      g.add(s);
    }
    return g;
  }

  /** Explosão de cristal: dano em área (módulos e jogador). */
  explode(pos: THREE.Vector3, radius: number, playerPos: THREE.Vector3, hurtPlayer: (dmg: number) => void) {
    this.effects.explosion(pos, radius, 0x7dffea);
    this.effects.shake = 1;
    for (const c of [...this.platform.cells.values()]) {
      const d = this.platform.cellCenter(c.x, c.y, c.z).distanceTo(pos);
      if (d < radius + 1.2) this.platform.damage(c, 45 * (1 - d / (radius + 1.2)));
    }
    const pd = playerPos.distanceTo(pos);
    if (pd < radius * 1.5) hurtPlayer(25 * (1 - pd / (radius * 1.5)));
    bus.emit('explosion', { x: pos.x, y: pos.y, z: pos.z, radius });
  }

  update(dt: number, pullTo: THREE.Vector3, playerPos: THREE.Vector3, hurtPlayer: (d: number) => void, onCollected: (m: Meteor) => void) {
    this.spawnTimer -= dt * this.intensity;
    if (this.spawnTimer <= 0) {
      if (this.list.length < 10 * Math.max(1, this.intensity)) this.spawn();
      this.spawnTimer = rand(180, 360); // um a cada 3–6 min (dividido pela taxa da região)
    }
    const generators = [...this.platform.cells.values()].filter((c) => c.type === 'gerador').map((c) => this.platform.cellCenter(c.x, c.y, c.z));
    const reach = 3.5; // raio aproximado da plataforma para previsão de colisão

    for (const m of this.list) {
      if (m.hooked || m.netted) {
        const d = (m.pullTo ?? pullTo).clone().sub(m.object.position);
        const dist = d.length();
        m.velocity.copy(d.normalize().multiplyScalar(Math.min(m.netted ? 9 : 7, 2 + dist)));
        if (dist < 1.2 + m.size) { m.dead = true; onCollected(m); continue; }
      }
      m.object.position.addScaledVector(m.velocity, dt);
      m.object.rotation.x += m.spin.x * dt;
      m.object.rotation.y += m.spin.y * dt;

      // gelo derrete perto do gerador
      if (m.type === 'gelado' && generators.some((p) => p.distanceTo(m.object.position) < 9)) {
        m.size -= 0.25 * dt;
        m.object.scale.setScalar(Math.max(0.05, m.size / m.object.userData.size0));
        if (Math.random() < 0.3) this.effects.burst(m.object.position, 0xbfefff, 3, 2, 0.8, 0.3);
        if (m.size < 0.3) { m.dead = true; bus.emit('toast', { text: 'Um meteoro gelado derreteu perto do gerador', tone: 'warn' }); continue; }
      }

      // previsão de colisão para o radar
      const ca = closestApproach(m.object.position, m.velocity.clone().sub(this.platformVelocity), this.center);
      m.threat = !m.hooked && !m.netted && ca.distance < reach + m.size && ca.time < 40;
      m.impactIn = m.threat ? ca.time : Infinity;

      // impacto
      if (!m.hooked && !m.netted) {
        const cell = this.platform.cellHitBySphere(m.object.position, m.size * 0.9);
        if (cell) {
          m.dead = true;
          if (m.type === 'cristalino') this.explode(m.object.position, 3.5, playerPos, hurtPlayer);
          else {
            this.effects.explosion(m.object.position, 2 + m.size, METEOR_INFO[m.type].cor);
            this.effects.shake = 0.6;
            this.platform.damage(cell, METEOR_INFO[m.type].dano * m.size);
            const destroyed = !this.platform.cells.has(cell.key);
            bus.emit('toast', { text: `Impacto! ${MODULES[cell.type].nome} ${destroyed ? 'destruído' : 'danificado'}`, tone: 'bad' });
          }
          continue;
        }
      }
      if (m.object.position.distanceTo(this.center) > 190) m.dead = true;
    }
    for (const m of this.list) if (m.dead) this.scene.remove(m.object);
    this.list = this.list.filter((m) => !m.dead);
  }

  /**
   * Laser de corte: extrai carga aos poucos. Cristais esquentam e
   * explodem — o laser não é a ferramenta certa para eles.
   */
  mine(m: Meteor, dt: number, power: number, playerPos: THREE.Vector3, hurtPlayer: (d: number) => void, give: (id: string, n: number) => void) {
    m.velocity.multiplyScalar(Math.exp(-0.8 * dt)); // o corte freia o meteoro
    const mm = m as Meteor & { cut?: number; heat?: number };
    if (m.type === 'cristalino') {
      mm.heat = (mm.heat ?? 0) + dt * power;
      if (mm.heat > 1.5) {
        m.dead = true;
        give('cristal', 1);
        bus.emit('toast', { text: 'O cristal superaqueceu e explodiu! Use o gancho ou a rede.', tone: 'bad' });
        this.explode(m.object.position, 5, playerPos, hurtPlayer);
      }
      return;
    }
    mm.cut = (mm.cut ?? 0) + dt * power * 1.4;
    if (Math.random() < 0.5) this.effects.burst(m.object.position, METEOR_INFO[m.type].cor | 0x332211, 3, 4, 0.4, 0.25);
    while (mm.cut >= 1 && m.remaining > 0) {
      mm.cut -= 1;
      m.remaining -= 1;
      const keys = Object.keys(m.loot).filter((k) => m.loot[k] > 0);
      if (keys.length) {
        const k = keys[Math.floor(Math.random() * keys.length)];
        m.loot[k] -= 1;
        give(k, 1);
      }
    }
    const scale = Math.max(0.3, m.remaining / Math.round(m.size * 5));
    m.object.scale.setScalar(scale);
    if (m.remaining <= 0 || Object.values(m.loot).every((v) => v <= 0)) {
      m.dead = true;
      this.effects.burst(m.object.position, METEOR_INFO[m.type].cor, 30, 5, 0.8, 0.4);
      if (m.type === 'nucleo') this.attraction += 1;
      bus.emit('meteorCaptured', { type: m.type });
    }
  }
}
