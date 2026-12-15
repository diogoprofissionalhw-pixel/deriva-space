import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { buildItemModel } from '../resources/itemModels';
import { buildTool, TOOL_KINDS, type ToolModel } from '../resources/toolModels';

export type HeldId = 'gancho' | 'martelo' | 'adaga' | 'laser' | 'scanner' | 'rede' | 'picareta' | 'sugador' | 'espada' | 'lanca' | 'machado' | string;
export type ActionKind = 'throw' | 'swing' | 'slash' | 'fire' | 'chop';

const std = (color: number, metal = 0.4, rough = 0.5, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, ...extra });

/**
 * Braço e ferramenta em primeira pessoa, numa cena própria desenhada por
 * cima do mundo (não atravessa paredes). Inclui balanço ao andar,
 * inércia do olhar, troca de ferramenta e animações de uso.
 */
export class ViewModel {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
  private root = new THREE.Group();
  /** Cotovelo (fora da tela): os golpes giram o braço inteiro em volta dele. */
  private elbow = new THREE.Group();
  /** Antebraço + mão, na pose de repouso. */
  private arm = new THREE.Group();
  /** Punho e o que ele segura: o pulso vira sem levar o antebraço junto. */
  private hand = new THREE.Group();
  private holders: Record<string, THREE.Group> = {};
  private tools: Record<string, ToolModel> = {};
  /** Inclinação de repouso do braço: ferramenta de pé, topo um pouco para a esquerda. */
  private armRest = new THREE.Euler(0.04, -0.3, 0.2);
  private itemHolder = new THREE.Group();
  private current: HeldId = 'gancho';
  private switchT = 1;
  private pending: HeldId | null = null;
  private action = 0;
  private actionKind: ActionKind | 'none' = 'none';
  private sway = new THREE.Vector2();
  private bob = 0;
  /** Cabeça do gancho visível na mão? (some enquanto voa) */
  hookInHand = true;
  firing = false;
  /** Tanque da ferramenta na mão (0..1): a terra no vidro do sugador. */
  fill = 0;
  /** Cor da terra no tanque (mistura dos mundos). */
  fillColor = 0x7a5c40;
  private suitMat!: THREE.MeshStandardMaterial;
  setSuit(color: number) { this.suitMat.color.setHex(color); }

  constructor() {
    this.scene.add(new THREE.HemisphereLight(0xbfd8ff, 0x302838, 1.6));
    const key = new THREE.DirectionalLight(0xfff0d8, 2.2);
    key.position.set(1, 2, 1);
    this.scene.add(key);
    this.scene.add(this.root);
    this.root.add(this.elbow);
    this.elbow.add(this.arm);
    this.arm.add(this.hand);

    // Pegada no estilo do Raft: o punho fechado fica na origem de `arm`, no canto inferior
    // direito da tela; o cabo de cada ferramenta passa na vertical (eixo y) por dentro dele e
    // o antebraço sai para trás e para baixo, deixando a tela pelo canto.
    const suit = std(0xdfe5ec, 0.1, 0.6);
    this.suitMat = suit;
    const forearm = new THREE.Group();
    forearm.rotation.x = 0.42; // ângulo entre antebraço e cabo (~115°), como num punho de verdade
    this.arm.add(forearm);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.095, 0.55, 16), suit);
    sleeve.rotation.x = Math.PI / 2;
    sleeve.position.set(0.04, 0, 0.45);
    forearm.add(sleeve);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 16), std(0xff8c1a, 0.2, 0.5));
    band.rotation.x = Math.PI / 2;
    band.position.set(0.04, 0, 0.185);
    forearm.add(band);
    // detalhes da manga: anel de engate do punho, sanfona do cotovelo, costura e computador de pulso
    const metalM = std(0xc3ccd6, 0.85, 0.28), darkM = std(0x2b333d, 0.4, 0.5), soft = std(0xc9d0d8, 0.05, 0.8);
    const ringAt = (z: number, r: number, t: number, m: THREE.Material) => { const o = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 24), m); o.position.set(0.04, 0, z); forearm.add(o); };
    ringAt(0.16, 0.084, 0.016, metalM);
    for (let i = 0; i < 3; i++) ringAt(0.6 + i * 0.035, 0.094, 0.018, soft);
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.3), std(0xff8c1a, 0.2, 0.5));
    seam.position.set(0.04 + 0.086, 0, 0.4); forearm.add(seam);
    const pad = new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.035, 0.13, 2, 0.01), darkM);
    pad.position.set(0.04, 0.083, 0.33); pad.rotation.x = -0.03; forearm.add(pad);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.075, 0.1), std(0x101010, 0, 0.4, { emissive: 0x5eead4, emissiveIntensity: 1.4 }));
    scr.position.set(0.04, 0.101, 0.33); scr.rotation.x = -Math.PI / 2; forearm.add(scr);
    // luva do traje fechada em volta do cabo (punho no eixo y, na origem do braço)
    const glove = std(0xd3dae3, 0.05, 0.7);
    this.hand.add(buildFist(glove, std(0x8f99a6, 0.1, 0.8)));
    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.056, 0.16, 14), glove);
    wrist.rotation.x = Math.PI / 2;
    wrist.position.set(0.045, 0, 0.12);
    forearm.add(wrist);
    this.arm.position.set(0.39, -0.315, -0.62);
    this.arm.rotation.copy(this.armRest);
    // cotovelo = ponta de trás da manga, em coordenadas do `root`
    this.root.updateMatrixWorld(true);
    const e = forearm.localToWorld(new THREE.Vector3(0.04, 0, 0.72));
    this.elbow.position.copy(e);
    this.arm.position.sub(e);

    // ferramentas (modelos em resources/toolModels): cabo no punho, frente para -z.
    // Pose de cada uma na mão: as de pistola giram para mirar no centro da tela.
    const poses: Record<string, [number, number, number, number]> = {
      gancho: [0.1, 0.42, -0.08, 0.95], martelo: [0, 0, 0, 1], adaga: [0.08, 0.1, 0, 0.88], laser: [0.1, 0.42, -0.08, 0.95],
      scanner: [0, 0.25, 0, 1], rede: [0.1, 0.42, -0.08, 0.95], picareta: [0, 1.1, 0, 0.8], sugador: [0.1, 0.42, -0.08, 0.95],
      espada: [-0.45, 0.1, 0.3, 0.62], lanca: [-1.05, 0.1, 0.12, 0.55], machado: [-0.25, 0.3, 0.25, 0.72],
    };
    for (const id of TOOL_KINDS) {
      const tool = buildTool(id);
      const [rx, ry, rz, s] = poses[id];
      tool.group.rotation.set(rx, ry, rz);
      tool.group.scale.setScalar(s);
      this.tools[id] = tool;
      this.holders[id] = tool.group;
    }

    // recurso selecionado na barra: o próprio modelo 3D do item, seguro em cima do punho
    this.itemHolder.position.set(-0.01, 0.11, -0.02);

    for (const h of Object.values(this.holders)) { h.visible = false; this.hand.add(h); }
    this.itemHolder.visible = false;
    this.hand.add(this.itemHolder);
    this.show(this.current);
  }

  /** `''` = mão vazia: o braço some. */
  private show(id: HeldId) {
    this.arm.visible = id !== '';
    for (const [k, h] of Object.entries(this.holders)) h.visible = k === id;
    if (id === '') { this.itemHolder.visible = false; return; }
    const isItem = !this.holders[id];
    this.itemHolder.visible = isItem;
    if (isItem) {
      this.itemHolder.clear();
      const model = buildItemModel(id);
      const s = new THREE.Box3().setFromObject(model).getBoundingSphere(new THREE.Sphere());
      model.position.sub(s.center);
      const wrap = new THREE.Group();
      wrap.add(model);
      wrap.scale.setScalar(0.085 / Math.max(0.05, s.radius));
      wrap.rotation.set(0.3, 0.2, 0);
      this.itemHolder.add(wrap);
    }
  }

  /** Troca a ferramenta na mão (abaixa e levanta o braço). */
  setHeld(id: HeldId) {
    if (id === this.current && !this.pending) return;
    this.pending = id;
    this.switchT = 0;
  }

  trigger(kind: ActionKind) {
    this.actionKind = kind;
    this.action = 1;
  }

  resize(aspect: number) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Ponta da ferramenta em coordenadas do mundo (de onde sai a corda/feixe). */
  tipWorld(mainCamera: THREE.Camera): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    const local = new THREE.Vector3(0.3, -0.2, -0.8);
    const tip = this.tools[this.current]?.tip;
    if (tip) tip.getWorldPosition(local);
    // o viewmodel tem outro campo de visão: leva o ponto da tela para o raio da câmera principal
    const dist = local.length();
    const ndc = local.clone().project(this.camera);
    mainCamera.updateMatrixWorld();
    const origin = mainCamera.getWorldPosition(new THREE.Vector3());
    const dir = new THREE.Vector3(ndc.x, ndc.y, 0.5).unproject(mainCamera).sub(origin).normalize();
    return origin.addScaledVector(dir, dist);
  }

  update(dt: number, opts: { moving: boolean; running: boolean; lookDX: number; lookDY: number; time: number }) {
    // troca de ferramenta
    if (this.pending !== null) {
      this.switchT += dt * 5;
      if (this.switchT >= 0.5 && this.current !== this.pending) { this.current = this.pending; this.show(this.current); }
      if (this.switchT >= 1) { this.switchT = 1; this.pending = null; }
    }
    const lower = this.pending !== null ? Math.sin(this.switchT * Math.PI) * 0.3 : 0;

    // balanço ao andar e inércia do olhar
    this.bob += opts.moving ? dt * (opts.running ? 13 : 9) : 0;
    const bx = opts.moving ? Math.cos(this.bob * 0.5) * 0.012 : 0;
    const by = opts.moving ? Math.abs(Math.sin(this.bob * 0.5)) * 0.014 : Math.sin(opts.time * 1.6) * 0.004;
    this.sway.x += (-opts.lookDX * 0.0006 - this.sway.x) * Math.min(1, dt * 8);
    this.sway.y += (opts.lookDY * 0.0006 - this.sway.y) * Math.min(1, dt * 8);

    // animação de ação
    this.action = Math.max(0, this.action - dt * (this.actionKind === 'fire' ? 8 : this.actionKind === 'slash' ? 2.4 : this.actionKind === 'chop' ? 2 : 3.2));
    const a = this.action;
    // ex/ey/ez: braço girando no cotovelo (o antebraço acompanha, sem entrar na frente da câmera);
    // wx/wz: só o pulso (a ferramenta vira, a manga fica onde está)
    let ax = 0, ay = 0, az = 0, ex = 0, ey = 0, ez = 0, wx = 0, wz = 0;
    if (this.actionKind === 'throw') { const k = a > 0.6 ? (1 - a) / 0.4 : a / 0.6; az = -0.16 * k; ex = 0.12 * k; wx = -0.45 * k; }
    if (this.actionKind === 'swing') { const k = Math.sin(a * Math.PI); ex = -0.22 * k; wx = -0.75 * k; az = -0.05 * k; }
    if (this.actionKind === 'slash' && a > 0) {
      // golpe na diagonal: puxa para cima e para a direita, corta para baixo e para a esquerda, volta
      const p = 1 - a;
      const sm = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
      const w = sm(p / 0.18), st = sm((p - 0.18) / 0.32), back = sm((p - 0.55) / 0.45);
      const k = 1 - back;
      ex = (0.25 * w - 0.27 * st) * k;
      ey = (-0.12 * w + 0.72 * st) * k;
      ez = (-0.08 * w + 0.26 * st) * k;
      wx = (0.35 * w - 0.75 * st) * k;
      wz = (-0.3 * w + 0.8 * st) * k;
      ay = 0.03 * st * k;
      az = -0.05 * st * k;
    }
    if (this.actionKind === 'chop' && a > 0) {
      // picareta: levanta, desce com força até o chão e volta
      const p = 1 - a;
      const sm = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
      const up = sm(p / 0.3), down = sm((p - 0.3) / 0.16), back = sm((p - 0.58) / 0.42);
      const k = 1 - back;
      ex = (0.2 * up - 0.5 * down) * k;
      wx = (0.55 * up - 1.3 * down) * k;
      ay = (0.03 * up - 0.05 * down) * k;
      az = -0.07 * down * k;
    }
    if (this.firing) { ax = (Math.random() - 0.5) * 0.004; az = 0.01 + (Math.random() - 0.5) * 0.004; }

    this.root.position.set(bx + this.sway.x + ax, by - lower + this.sway.y + ay, az);
    this.elbow.rotation.set(ex, ey, ez);
    this.hand.rotation.set(wx, 0, wz);
    this.tools[this.current]?.update({ time: opts.time, dt, firing: this.firing, hookOut: !this.hookInHand, fill: this.fill, fillColor: this.fillColor });
  }

  render(renderer: THREE.WebGLRenderer) {
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = auto;
  }
}

/**
 * Punho fechado de luva (mão direita) em volta de um cabo vertical de raio ~0,025 na origem.
 * A palma fica do lado +x do cabo; os dedos saem dos nós (à frente, -z), dão a volta pelo
 * lado -x e terminam virados para o jogador (+z); o polegar cruza por cima do indicador.
 */
function buildFist(mat: THREE.Material, pad: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const palm = new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.13, 0.13, 3, 0.022), mat);
  palm.position.set(0.05, -0.004, 0.022);
  g.add(palm);
  const fingers: [number, number][] = [[0.042, 1], [0.011, 1.04], [-0.02, 0.98], [-0.048, 0.86]];
  for (const [y, s] of fingers) {
    const tube = 0.0165 * s;
    const r = 0.026 + tube;
    const arcGeo = new THREE.TorusGeometry(r, tube, 8, 14, (215 * Math.PI) / 180);
    arcGeo.rotateZ(Math.PI / 2 - 0.12);
    const arc = new THREE.Mesh(arcGeo, mat);
    arc.rotation.x = Math.PI / 2;
    arc.position.y = y;
    g.add(arc);
    // ponta do dedo (almofada mais escura) e nó do dedo
    const tipA = Math.PI / 2 - 0.12;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(tube * 1.02, 10, 8), pad);
    tip.position.set(Math.cos(tipA) * r, y, Math.sin(tipA) * r);
    g.add(tip);
    const knuckle = new THREE.Mesh(new THREE.SphereGeometry(tube * 1.15, 10, 8), mat);
    knuckle.position.set(0.034, y, -0.04);
    g.add(knuckle);
  }
  // polegar: sai da base da palma e cruza por cima do indicador, pelo lado de fora
  const thumbFrom = new THREE.Vector3(0.05, 0.05, 0.06), thumbTo = new THREE.Vector3(-0.035, 0.062, 0.012);
  const len = thumbFrom.distanceTo(thumbTo);
  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.019, len, 4, 10), mat);
  thumb.position.copy(thumbFrom).add(thumbTo).multiplyScalar(0.5);
  thumb.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), thumbTo.clone().sub(thumbFrom).normalize());
  g.add(thumb);
  const thumbTip = new THREE.Mesh(new THREE.SphereGeometry(0.0195, 10, 8), pad);
  thumbTip.position.copy(thumbTo).add(thumbTo.clone().sub(thumbFrom).normalize().multiplyScalar(0.012));
  g.add(thumbTip);
  return g;
}
