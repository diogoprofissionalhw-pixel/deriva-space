import * as THREE from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import type { Input } from '../core/Input';
import type { Player } from './Player';
import type { Target, TargetSource } from '../world/targets';
import { HOTBAR_SIZE, type Inventory } from '../resources/Inventory';
import { bus } from '../core/EventBus';
import { RopeMesh } from './ropeMesh';
import { ViewModel } from './ViewModel';
import { makeHookHead } from '../resources/toolModels';

export type ToolId = 'gancho' | 'martelo' | 'adaga' | 'laser' | 'scanner' | 'rede' | 'picareta' | 'sugador' | 'espada' | 'lanca' | 'machado';
export type WeaponId = 'adaga' | 'espada' | 'lanca' | 'machado';
/** Armas brancas: dano por golpe, alcance e tempo entre golpes. */
export const WEAPONS: Record<WeaponId, { dano: number; alcance: number; cd: number }> = {
  adaga: { dano: 26, alcance: 3.2, cd: 0.38 },
  espada: { dano: 40, alcance: 3.6, cd: 0.5 },
  lanca: { dano: 34, alcance: 4.6, cd: 0.55 },
  machado: { dano: 62, alcance: 3.3, cd: 0.85 },
};
export const isWeapon = (id: string | null | undefined): id is WeaponId => !!id && id in WEAPONS;

export const TOOL_INFO: Record<ToolId, { nome: string; alcance: number }> = {
  gancho: { nome: 'Lançador de gancho', alcance: 42 },
  martelo: { nome: 'Martelo de construção', alcance: 9 },
  adaga: { nome: 'Adaga de expedição', alcance: 2.6 },
  laser: { nome: 'Laser de corte', alcance: 30 },
  scanner: { nome: 'Scanner', alcance: 25 },
  rede: { nome: 'Rede de captura', alcance: 45 },
  picareta: { nome: 'Picareta de expedição', alcance: 4.2 },
  sugador: { nome: 'Sugador de solo', alcance: 7 },
  espada: { nome: 'Lâmina de plasma', alcance: 2.9 },
  lanca: { nome: 'Lança de valva', alcance: 3.9 },
  machado: { nome: 'Machado do Ermitão', alcance: 2.7 },
};
export const TOOL_ORDER: ToolId[] = ['gancho', 'martelo', 'adaga', 'laser', 'scanner', 'rede', 'picareta', 'sugador', 'espada', 'lanca', 'machado'];
/** Ferramentas que todo mundo tem desde o começo (não somem do inventário). */
const ALWAYS: ToolId[] = ['martelo'];
export { HOTBAR_SIZE };
/** Itens que se usam com um clique quando estão na mão. */
const USABLE = new Set(['tanque_o2', 'kit_medico', 'sinalizador', 'bolsa_termica', 'bomba']);

export interface Slot { kind: 'tool' | 'item'; id: string }

export interface ToolHandlers {
  laser?: (target: Target | null, holding: boolean, dt: number) => void;
  scanner?: (target: Target | null, holding: boolean, dt: number) => void;
  rede?: (target: Target | null) => void;
  adaga?: (target: Target | null, weapon: WeaponId) => void;
  /** Picareta e sugador (todo quadro com eles na mão). `fire`: golpe da picareta neste quadro / clique segurado do sugador. */
  dig?: (tool: 'picareta' | 'sugador', fire: boolean, dt: number) => void;
}

type HookState = 'idle' | 'flying' | 'latched' | 'returning';

/**
 * Barra de itens (estilo Raft) + ferramentas na mão. O gancho é
 * arremessado de verdade: voa na direção da mira, prende no que tocar
 * e a corda puxa o objeto de volta até você.
 */
export class Tools {
  /** Espaço da barra na mão (-1 = mão vazia). */
  selected = 0;
  /** Último espaço usado antes de guardar o item (para H voltar a ele). */
  private lastSelected = 0;
  /** Alvo sob a mira (para o HUD). */
  aimed: Target | null = null;
  handlers: ToolHandlers = {};
  /** Mirando algo que o clique usa (alavanca do fosso): a ferramenta na mão não dispara. */
  clickBlocked = false;
  /** Clique com um item de sobrevivência na mão (tanque de O₂, kit médico...). */
  onUseItem: ((id: string) => void) | null = null;
  /** Rede: gancho prendeu/soltou um alvo. */
  onLatch: ((t: Target) => void) | null = null;
  onRelease: ((t: Target) => void) | null = null;
  /** O gancho bateu em algo sólido (chão, rocha, módulo) e está voltando. */
  onHookHit: ((pos: THREE.Vector3) => void) | null = null;
  /** O gancho saiu da mão (barulho). */
  onHookThrow: (() => void) | null = null;
  readonly viewModel = new ViewModel();
  hook: { state: HookState; pos: THREE.Vector3; vel: THREE.Vector3; target: Target | null; traveled: number } =
    { state: 'idle', pos: new THREE.Vector3(), vel: new THREE.Vector3(), target: null, traveled: 0 };
  private sources: TargetSource[] = [];
  private hookHead: THREE.Group;
  /** Corda 3D trançada (ver `ropeMesh.ts`). */
  private rope = new RopeMesh(25);
  private ropePts = Array.from({ length: 25 }, () => new THREE.Vector3());
  private beam: Line2;
  private beamGeo = new LineGeometry();
  private beamMat: LineMaterial;
  private lastHeld = '';
  /** Tempo até o próximo golpe de adaga. */
  private swordCd = 0;
  /** Picareta: tempo até o próximo golpe e até a ponta bater no chão (meio da animação). */
  private pickCd = 0;
  private pickHit = -1;
  private lastAimed: Target | null = null;
  private tmpA = new THREE.Vector3();
  private tmpV = new THREE.Vector3();
  private outlineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide, transparent: true, opacity: 0.9, depthWrite: false });

  constructor(private input: Input, private player: Player, private inventory: Inventory, private camera: THREE.Camera, scene: THREE.Scene) {
    this.hookHead = makeHookHead();
    this.hookHead.scale.setScalar(3.2);
    this.hookHead.visible = false;
    scene.add(this.hookHead);
    this.rope.visible = false;
    scene.add(this.rope.mesh);
    this.beamMat = new LineMaterial({ color: 0xff5078, linewidth: 4, transparent: true, opacity: 0.95 });
    this.beam = new Line2(this.beamGeo, this.beamMat);
    this.beam.frustumCulled = false;
    this.beam.visible = false;
    scene.add(this.beam);
    for (const t of ALWAYS) inventory.pinned.add(t);
    inventory.rank = (id) => { const k = TOOL_ORDER.indexOf(id as ToolId); return k < 0 ? TOOL_ORDER.length : k; };
  }

  setResolution(w: number, h: number) {
    this.beamMat.resolution.set(w, h);
    this.viewModel.resize(w / h);
  }

  addSource(s: TargetSource) { this.sources.push(s); }

  /** Barra de itens: os 10 primeiros espaços do inventário, arrumados pelo jogador [Tab]. */
  get slots(): (Slot | null)[] {
    const lay = this.inventory.layout();
    const out: (Slot | null)[] = [];
    for (let i = 0; i < HOTBAR_SIZE; i++) {
      const id = lay[i];
      out.push(id ? { kind: (TOOL_ORDER as string[]).includes(id) ? 'tool' : 'item', id } : null);
    }
    return out;
  }

  get emptyHand() { return this.selected < 0; }

  /** Guarda o que está na mão (ou pega de volta o último item). */
  toggleEmptyHand() {
    if (this.selected >= 0) { this.lastSelected = this.selected; this.selected = -1; return; }
    const slots = this.slots;
    this.selected = slots[this.lastSelected] ? this.lastSelected : Math.max(0, slots.findIndex(Boolean));
  }

  /** Ferramenta na mão (null = segurando um recurso ou nada). */
  get current(): ToolId | null {
    const s = this.slots[this.selected];
    return s?.kind === 'tool' ? (s.id as ToolId) : null;
  }

  owned(t: ToolId) { return ALWAYS.includes(t) || this.inventory.has(t); }

  selectTool(t: ToolId) {
    const i = this.slots.findIndex((s) => s?.kind === 'tool' && s.id === t);
    if (i >= 0) this.selected = i;
  }

  /** Ponta da ferramenta no mundo (corda, feixes, puxar objetos). */
  get hand() { return this.viewModel.tipWorld(this.camera); }

  findTarget(range: number, filter: (t: Target) => boolean = () => true): Target | null {
    const origin = this.player.position;
    const dir = this.player.forward;
    let best: Target | null = null;
    let bestScore = Infinity;
    for (const s of this.sources) {
      for (const t of s.targets()) {
        if (t.dead || !filter(t)) continue;
        const to = t.object.position.clone().sub(origin);
        const dist = to.length();
        if (dist > range + t.radius) continue;
        const angle = to.angleTo(dir);
        const allowed = Math.atan2(t.radius + 0.4, dist) + 0.025;
        const score = angle / allowed + dist * 0.002;
        if (angle < allowed && score < bestScore) { best = t; bestScore = score; }
      }
    }
    return best;
  }

  update(dt: number) {
    const inp = this.input;
    // seleção: 1-9, 0 e roda do mouse; o mesmo número de novo (ou H) deixa a mão vazia
    for (let i = 0; i < HOTBAR_SIZE && !inp.uiCapture; i++) {
      if (!inp.wasPressed(`Digit${(i + 1) % 10}`)) continue;
      if (this.selected === i) this.toggleEmptyHand();
      else this.selected = i;
    }
    if (inp.wasPressed('KeyH') && !inp.uiCapture) this.toggleEmptyHand();
    if (inp.wheel !== 0 && !inp.uiCapture) {
      const filled = this.slots.map((s, i) => (s ? i : -1)).filter((i) => i >= 0);
      const k = filled.indexOf(this.selected);
      this.selected = k < 0 ? filled[inp.wheel > 0 ? 0 : filled.length - 1] : filled[(k + inp.wheel + filled.length) % filled.length];
    }
    // espaço vazio (ou o item acabou): mão vazia
    if (this.selected >= 0 && !this.slots[this.selected]) { this.lastSelected = 0; this.selected = -1; }

    const held = this.slots[this.selected]?.id ?? '';
    if (held !== this.lastHeld) { this.viewModel.setHeld(held); this.lastHeld = held; }

    const cur = this.current;
    const info = cur ? TOOL_INFO[cur] : null;
    this.aimed = !info || inp.uiCapture || cur === 'martelo' || cur === 'picareta' || cur === 'sugador' ? null
      : this.findTarget(info.alcance + (isWeapon(cur) ? 1.2 : 0), (t) => (cur === 'gancho' ? t.hookable && !t.hooked : cur === 'rede' ? !t.hooked : isWeapon(cur) ? !!t.creature : true));
    if (this.aimed !== this.lastAimed) {
      if (this.lastAimed) this.setOutline(this.lastAimed, false);
      if (this.aimed) this.setOutline(this.aimed, true);
      this.lastAimed = this.aimed;
    }
    this.beam.visible = false;
    this.viewModel.firing = false;
    this.swordCd = Math.max(0, this.swordCd - dt);
    this.pickCd = Math.max(0, this.pickCd - dt);
    if (cur !== 'picareta') this.pickHit = -1;

    if (!inp.uiCapture && !this.clickBlocked) {
      switch (cur) {
        case 'gancho':
          if (inp.mouseClicked(0) && this.hook.state === 'idle') this.throwHook();
          break;
        case 'laser':
          this.viewModel.firing = inp.mouseHeld(0);
          this.handlers.laser?.(this.aimed, inp.mouseHeld(0), dt);
          break;
        case 'scanner':
          this.handlers.scanner?.(this.aimed, inp.mouseHeld(0), dt);
          break;
        case 'rede':
          if (inp.mouseClicked(0)) { this.viewModel.trigger('throw'); this.handlers.rede?.(this.aimed); }
          break;
        case 'adaga': case 'espada': case 'lanca': case 'machado':
          // segurar o clique continua golpeando
          if ((inp.mouseClicked(0) || inp.mouseHeld(0)) && this.swordCd <= 0) {
            this.swordCd = WEAPONS[cur].cd;
            this.viewModel.trigger(cur === 'machado' ? 'chop' : 'slash');
            this.handlers.adaga?.(this.aimed, cur);
          }
          break;
        case 'picareta': {
          // segurar o clique continua cavando; a ponta bate no chão no meio do golpe
          let fire = false;
          if (this.pickHit >= 0) { this.pickHit -= dt; if (this.pickHit < 0) fire = true; }
          if ((inp.mouseClicked(0) || inp.mouseHeld(0)) && this.pickCd <= 0) {
            this.pickCd = 0.55;
            this.pickHit = 0.19;
            this.viewModel.trigger('chop');
          }
          this.handlers.dig?.('picareta', fire, dt);
          break;
        }
        case 'sugador':
          this.handlers.dig?.('sugador', inp.mouseHeld(0), dt);
          break;
        default: {
          const slot = this.slots[this.selected];
          if (slot?.kind === 'item' && USABLE.has(slot.id) && inp.mouseClicked(0)) this.onUseItem?.(slot.id);
        }
      }
    }
    this.updateHook(dt);
  }

  /** Contorno branco no objeto sob a mira (criado sob demanda). */
  private setOutline(t: Target, on: boolean) {
    const obj = t.object;
    let list = obj.userData.outline as THREE.Mesh[] | undefined;
    if (!list) {
      if (!on) return;
      list = [];
      const meshes: THREE.Mesh[] = [];
      obj.traverse((o) => { if ((o as THREE.Mesh).isMesh && !(o as THREE.Mesh).userData.isOutline) meshes.push(o as THREE.Mesh); });
      for (const m of meshes) {
        const out = new THREE.Mesh(m.geometry, this.outlineMat);
        out.userData.isOutline = true;
        out.scale.setScalar(1.07);
        out.renderOrder = -1;
        m.add(out);
        list.push(out);
      }
      obj.userData.outline = list;
    }
    for (const o of list) o.visible = on;
  }

  private throwHook() {
    this.onHookThrow?.();
    this.hook.state = 'flying';
    this.hook.pos.copy(this.hand);
    this.hook.vel.copy(this.player.forward).multiplyScalar(48);
    this.hook.traveled = 0;
    this.viewModel.trigger('throw');
    this.viewModel.hookInHand = false;
  }

  /**
   * Empurra `p` para fora do que é sólido (chão, cavernas, rochas, relíquias,
   * peças da plataforma). Devolve true se estava dentro de algo.
   */
  private pushOut(p: THREE.Vector3, r: number): boolean {
    const before = this.tmpA.copy(p);
    this.player.collider.resolveSphere(p, r, this.tmpV.set(0, 0, 0));
    return p.distanceToSquared(before) > 1e-8;
  }

  private updateHook(dt: number) {
    const h = this.hook;
    const hand = this.hand;
    if (h.state === 'flying') {
      // passos curtos: rápido como é, o gancho não pode atravessar uma placa fina
      const step = h.vel.clone().multiplyScalar(dt);
      const n = Math.max(1, Math.ceil(step.length() / 0.3));
      step.divideScalar(n);
      for (let i = 0; i < n && h.state === 'flying'; i++) {
        h.pos.add(step);
        h.traveled += step.length();
        // tocou num alvo?
        for (const s of this.sources) for (const t of s.targets()) {
          if (t.dead || t.hooked) continue;
          if (t.object.position.distanceTo(h.pos) < t.radius + 0.8) {
            if (t.hookable) { t.hooked = true; h.target = t; h.state = 'latched'; this.onLatch?.(t); }
            else { bus.emit('toast', { text: `${t.label}: grande demais para o gancho`, tone: 'warn' }); h.state = 'returning'; }
            break;
          }
        }
        if (h.state !== 'flying') break;
        // bateu em algo sólido: fica na superfície e volta
        if (this.pushOut(h.pos, 0.18)) { h.state = 'returning'; this.onHookHit?.(h.pos.clone()); }
      }
      h.vel.y -= 4 * dt; // leve queda da corda
      if (h.state === 'flying' && h.traveled > TOOL_INFO.gancho.alcance) h.state = 'returning';
    } else if (h.state === 'latched') {
      const t = h.target;
      if (!t || t.dead) { h.state = 'idle'; h.target = null; }
      else if (!t.hooked) { h.state = 'returning'; h.target = null; }
      else h.pos.copy(t.object.position);
    } else if (h.state === 'returning') {
      const d = hand.clone().sub(h.pos);
      const len = d.length();
      if (len < 1) h.state = 'idle';
      else h.pos.addScaledVector(d.normalize(), Math.min(len, 55 * dt));
    }
    // trocar de ferramenta solta o objeto preso
    if (this.current !== 'gancho' && h.state === 'latched' && h.target) { h.target.hooked = false; this.onRelease?.(h.target); h.state = 'returning'; h.target = null; }

    const active = h.state !== 'idle';
    this.viewModel.hookInHand = !active;
    this.hookHead.visible = active;
    this.rope.visible = active;
    if (active) {
      this.hookHead.position.copy(h.pos);
      this.hookHead.lookAt(hand);
      this.hookHead.rotateX(-Math.PI / 2);
      // corda com leve barriga (catenária aproximada)
      const sag = h.state === 'latched' ? 0.25 : 1.2;
      const pts = this.ropePts, last = pts.length - 1;
      for (let i = 0; i <= last; i++) {
        const t = i / last;
        const p = pts[i].copy(hand).lerp(h.pos, t);
        p.y -= Math.sin(t * Math.PI) * sag * Math.min(1, hand.distanceTo(h.pos) / 15);
        // a corda deita no chão e nas peças em vez de atravessar
        if (i > 0 && i < last) this.pushOut(p, 0.05);
      }
      this.rope.set(pts);
    }
  }

  /** Feixe (laser, scanner, rede) da ponta da ferramenta até um ponto. */
  drawBeam(to: THREE.Vector3, color: number, jitter = 0) {
    const h = this.hand;
    this.beamGeo.setPositions([h.x, h.y, h.z, to.x + (Math.random() - 0.5) * jitter, to.y + (Math.random() - 0.5) * jitter, to.z + (Math.random() - 0.5) * jitter]);
    this.beamMat.color.setHex(color);
    this.beam.visible = true;
  }

  /** Atualiza o braço em primeira pessoa (chamar por quadro). */
  updateViewModel(dt: number, time: number) {
    const p = this.player;
    this.viewModel.update(dt, { moving: p.moving, running: p.running, lookDX: this.input.mouseDX, lookDY: this.input.mouseDY, time });
  }
}
