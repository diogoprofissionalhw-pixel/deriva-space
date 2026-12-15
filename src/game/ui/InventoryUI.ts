import * as THREE from 'three';
import { GEAR, armorDefense } from '../resources/gear';
import { Menu, closeLabel } from './Menu';
import type { Game } from '../core/Game';
import { ITEMS, itemName } from '../resources/items';
import { HOTBAR_SIZE } from '../resources/Inventory';
import { O2_BELT } from '../survival/Survival';
import { MODULES } from '../platform/modules';
import { isProducer } from '../platform/Wires';
import { Avatar, defaultAppearance, type Appearance } from '../player/Avatar';
import { FRAGMENTS } from '../crafting/fragments';
import { LOGS } from '../story/logs';
import { itemIcon } from './icons';
import { TOUCH } from '../core/device';

/** Origem de um arrasto: um espaço do inventário, o cinto de O₂ ou um espaço de equipamento (`g:botas`). */
type From = number | 'belt' | `g:${string}`;

/** Espaços de equipamento (armaduras que vão por cima do traje). */
const GEAR_SLOTS: [string, string][] = [['capacete', 'Capacete'], ['peitoral', 'Peitoral'], ['pernas', 'Pernas'], ['botas', 'Botas'], ['costas', 'Costas']];
/** Em que espaço cada equipamento veste. */
const GEAR_OF: Record<string, string> = Object.fromEntries(Object.entries(GEAR).map(([id, d]) => [id, d.slot]));
const isGear = (f: From | null): f is `g:${string}` => typeof f === 'string' && f.startsWith('g:');

/**
 * Inventário [Tab]: o personagem (com o cinto de tanques de O₂) e os espaços
 * da mochila e da barra de itens. Arraste um item para qualquer espaço — a barra
 * de baixo é o que vai na mão (teclas 1–0). Abas com a plataforma e o diário.
 */
export class InventoryUI extends Menu {
  private tab: 'itens' | 'plataforma' | 'diario' = 'itens';
  private view: { renderer: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera; avatar: Avatar; look: Appearance | null; yaw: number } | null = null;
  private raf = 0;
  private timer = 0;
  private sig = '';
  /** Arrastando (ou segurando depois de um clique) um item. */
  private drag: { from: From; id: string; x0: number; y0: number; moved: boolean; ghost: HTMLElement | null } | null = null;
  private held: From | null = null;
  private hover: number | null = null;
  private spin: { x: number; yaw: number } | null = null;

  constructor(private game: Game) {
    super(game.input, 'inventory');
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    this.el.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('pointermove', (e) => this.onMove(e));
    window.addEventListener('pointerup', (e) => this.onUp(e));
    window.addEventListener('keydown', (e) => this.onKey(e));
  }

  show() {
    super.show();
    clearInterval(this.timer);
    // itens que chegam (coleta, fabricação, a dupla) aparecem com a janela aberta
    this.timer = window.setInterval(() => { if (this.open && !this.drag && this.signature() !== this.sig) this.render(); }, 250);
    const loop = () => {
      if (!this.open) return;
      this.drawAvatar();
      this.raf = requestAnimationFrame(loop);
    };
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(loop);
  }

  close(relock = true) {
    clearInterval(this.timer);
    cancelAnimationFrame(this.raf);
    this.endDrag();
    this.held = null;
    super.close(relock);
  }

  /** Redesenha se estiver aberta (o convidado recebe os tanques do cinto depois). */
  refresh() { if (this.open && !this.drag) this.render(); }

  private signature() {
    const g = this.game;
    return g.inventory.layout().map((id) => (id ? `${id}:${Math.floor(g.inventory.count(id))}` : '')).join(',') + `|${g.survival.o2Tanks}|${g.tools.selected}|${this.held}|${GEAR_SLOTS.map(([k]) => g.inventory.gear[k] ?? '').join(',')}`;
  }

  render() {
    const g = this.game;
    this.sig = this.signature();
    const tabs = (['itens', 'plataforma', 'diario'] as const).map((t) => `<button class="tabb ${this.tab === t ? 'on' : ''}" data-t="${t}">${t === 'itens' ? 'Itens' : t === 'plataforma' ? 'Plataforma' : 'Diário'}</button>`).join('');
    const body = this.tab === 'itens' ? this.itemsHtml() : this.tab === 'plataforma' ? this.platformHtml() : this.diaryHtml();
    this.el.innerHTML = `<div class="menu-head"><span class="title">${g.look?.name ?? 'Kael Voss'}</span>${tabs}<button class="close">${closeLabel('Tab')}</button></div>
      <div class="menu-body">${body}</div>`;
    this.el.querySelector('.close')!.addEventListener('click', () => this.close());
    this.el.querySelectorAll('.tabb').forEach((b) => b.addEventListener('click', () => { this.tab = (b as HTMLElement).dataset.t as typeof this.tab; this.render(); }));
    if (this.tab !== 'itens') return;
    const v = this.ensureView();
    this.el.querySelector('.char-view')!.replaceWith(v.renderer.domElement);
    this.el.querySelectorAll<HTMLButtonElement>('[data-belt]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.belt === 'all') g.equipTanks(O2_BELT);
      else if (b.dataset.belt === 'one') g.unequipTanks(1);
      this.render();
    }));
    this.el.querySelectorAll<HTMLElement>('.sslot').forEach((sl) => {
      sl.addEventListener('pointerenter', () => { this.hover = Number(sl.dataset.i); this.info(sl.dataset.id ?? ''); });
      sl.addEventListener('pointerleave', () => { this.hover = null; this.info(''); });
    });
    const eq = this.el.querySelector<HTMLElement>('.eqslot');
    eq?.addEventListener('pointerenter', () => this.info('tanque_o2', true));
    eq?.addEventListener('pointerleave', () => this.info(''));
    this.el.querySelectorAll<HTMLElement>('.gslot').forEach((sl) => {
      sl.addEventListener('pointerenter', () => this.gearInfo(sl.dataset.g!));
      sl.addEventListener('pointerleave', () => this.info(''));
    });
  }

  // ─── Aba de itens ─────────────────────────────────────────────────
  private itemsHtml() {
    const g = this.game;
    const lay = g.inventory.layout();
    const slot = (i: number) => {
      const id = lay[i];
      const key = i < HOTBAR_SIZE ? `<em>${(i + 1) % 10}</em>` : '';
      const cls = `sslot${id ? '' : ' empty'}${i === g.tools.selected ? ' on' : ''}${this.held === i ? ' held' : ''}`;
      if (!id) return `<div class="${cls}" data-i="${i}">${key}</div>`;
      const tool = ITEMS[id]?.categoria === 'ferramenta' || id === 'martelo';
      const n = Math.floor(g.inventory.count(id));
      return `<div class="${cls}" data-i="${i}" data-id="${id}">${key}<img src="${itemIcon(id)}" alt="">${tool ? '' : `<span>${n}</span>`}</div>`;
    };
    const bag = lay.map((_, i) => i).filter((i) => i >= HOTBAR_SIZE).map(slot).join('');
    const bar = Array.from({ length: HOTBAR_SIZE }, (_, i) => slot(i)).join('');
    const n = g.survival.o2Tanks;
    const spare = Math.floor(g.inventory.count('tanque_o2'));
    const pips = Array.from({ length: O2_BELT }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
    return `<div class="inv-wrap">
      <div class="char">
        <canvas class="char-view"></canvas>
        <div class="label">Cinto de O₂</div>
        <div class="equip">
          <div class="eqslot${n ? '' : ' empty'}${this.held === 'belt' ? ' held' : ''}" data-belt-slot="1">${n ? `<img src="${itemIcon('tanque_o2')}" alt=""><span>${n}</span>` : '<small>arraste um tanque aqui</small>'}</div>
          <div class="eqside">
            <div class="pips">${pips}</div>
            <div class="eqtxt"><b>${n}/${O2_BELT}</b> no cinto · ${spare} na mochila</div>
            <div class="eqbtns"><button data-belt="all"${spare && n < O2_BELT ? '' : ' disabled'}>Equipar</button><button data-belt="one"${n ? '' : ' disabled'}>Tirar 1</button></div>
          </div>
        </div>
        <div class="label glabel">Equipamento</div>
        <div class="gear">${GEAR_SLOTS.map(([k, name]) => {
          const id = g.inventory.gear[k];
          const cls = `gslot${id ? '' : ' empty'}${this.held === `g:${k}` ? ' held' : ''}`;
          return `<div class="${cls}" data-g="${k}">${id ? `<img src="${itemIcon(id)}" alt="">` : ''}<small>${name}</small></div>`;
        }).join('')}</div>
        <div class="muted eqhelp">${TOUCH ? 'O <kbd>T</kbd> ao lado da barra de O₂' : '<kbd>T</kbd>'} puxa o ar de um tanque do cinto (+60 s). Fora da película, quando o ar acaba, um tanque é usado sozinho.</div>
      </div>
      <div class="bag-side">
        <div class="label">Mochila</div>
        <div class="sgrid bag">${bag}</div>
        <div class="label">Barra de itens · o que vai na mão (1–0)</div>
        <div class="sgrid bar">${bar}</div>
        <div class="iinfo"></div>
        <div class="muted ihelp">${TOUCH ? 'Arraste um item para qualquer espaço (ou toque nele e depois no destino). Para pôr tanques de O₂ no cinto, arraste até ele ou use Equipar.' : 'Arraste um item para qualquer espaço (ou clique nele e depois no destino). Com o mouse em cima, <kbd>1</kbd>–<kbd>0</kbd> leva para a barra. Botão direito num tanque de O₂ equipa no cinto; numa armadura, veste.'}</div>
      </div>
    </div>`;
  }

  private gearInfo(slot: string) {
    const el = this.el.querySelector('.iinfo');
    if (!el) return;
    const id = this.game.inventory.gear[slot];
    const name = GEAR_SLOTS.find(([k]) => k === slot)?.[1] ?? slot;
    el.innerHTML = id
      ? `<b>${itemName(id)}</b> (vestida) — ${ITEMS[id]?.descricao ?? ''} Arraste para a mochila para tirar.`
      : slot === 'costas' ? `<b>Costas</b> — cilindro de O₂ grande preso na mochila: mais ar no traje fora da película. Faça na Bancada de Expedição.`
      : `<b>${name}</b> — espaço de armadura, vai por cima do traje. Defesa vestida agora: ${Math.round(armorDefense(this.game.inventory.gear) * 100)}%. ${slot === 'botas' ? 'A Bota Abafadora (do tímpano de uma minhoca da morte) também vai aqui.' : 'Armaduras de Liga, Valva (Vesper) e do Ermitão (chefe de Hydra) saem da Bancada de Expedição.'}`;
  }

  private info(id: string, belt = false) {
    const el = this.el.querySelector('.iinfo');
    if (!el) return;
    el.innerHTML = !id ? '' : belt ? `<b>Cinto de O₂</b> — até ${O2_BELT} tanques no traje; <kbd>T</kbd> usa um. Arraste para a mochila para tirar.` : `<b>${itemName(id)}</b> — ${ITEMS[id]?.descricao ?? ''}`;
  }

  // ─── Arrastar e soltar ────────────────────────────────────────────
  private fromEl(t: EventTarget | null): From | null {
    const el = (t as HTMLElement | null)?.closest?.('.sslot, .eqslot, .gslot') as HTMLElement | null;
    if (!el || !this.el.contains(el)) return null;
    if (el.classList.contains('gslot')) return `g:${el.dataset.g}`;
    return el.classList.contains('eqslot') ? 'belt' : Number(el.dataset.i);
  }

  private idAt(f: From) {
    if (f === 'belt') return this.game.survival.o2Tanks > 0 ? 'tanque_o2' : '';
    if (isGear(f)) return this.game.inventory.gear[f.slice(2)] ?? '';
    return this.game.inventory.layout()[f] ?? '';
  }

  private onDown(e: PointerEvent) {
    if (!this.open || this.tab !== 'itens') return;
    const canvas = this.view?.renderer.domElement;
    if (canvas && e.target === canvas) { this.spin = { x: e.clientX, yaw: this.view!.yaw }; return; }
    const f = this.fromEl(e.target);
    if (f === null) {
      // clique fora dos espaços larga o item que estava segurando
      if (this.held !== null && !(e.target as HTMLElement).closest('button')) { this.held = null; this.render(); }
      return;
    }
    const id = this.idAt(f);
    // botão direito num tanque: vai para o cinto
    if (e.button === 2) {
      if (id === 'tanque_o2' && f !== 'belt') { this.game.equipTanks(O2_BELT); this.render(); }
      else if (f === 'belt') { this.game.unequipTanks(1); this.render(); }
      else if (isGear(f)) { if (id) this.unwear(f.slice(2)); this.render(); }
      else if (id && GEAR_OF[id]) { this.wear(GEAR_OF[id], id); this.render(); }
      return;
    }
    if (e.button !== 0) return;
    // segurando um item (clique anterior): este clique é o destino
    if (this.held !== null) {
      const from = this.held;
      this.held = null;
      this.drop(from, f);
      return;
    }
    if (!id) return;
    this.drag = { from: f, id, x0: e.clientX, y0: e.clientY, moved: false, ghost: null };
    e.preventDefault();
  }

  private onMove(e: PointerEvent) {
    if (this.spin && this.view) { this.view.yaw = this.spin.yaw + (e.clientX - this.spin.x) * 0.012; return; }
    const d = this.drag;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 5) return;
    if (!d.moved) {
      d.moved = true;
      d.ghost = document.createElement('div');
      d.ghost.className = 'drag-ghost';
      d.ghost.innerHTML = `<img src="${itemIcon(d.id)}" alt="">`;
      document.body.appendChild(d.ghost);
      this.slotEl(d.from)?.classList.add('from');
    }
    d.ghost!.style.left = `${e.clientX}px`;
    d.ghost!.style.top = `${e.clientY}px`;
    this.el.querySelectorAll('.over').forEach((o) => o.classList.remove('over'));
    const to = this.fromEl(document.elementFromPoint(e.clientX, e.clientY));
    if (to !== null) this.slotEl(to)?.classList.add('over');
  }

  private onUp(e: PointerEvent) {
    if (this.spin) { this.spin = null; return; }
    const d = this.drag;
    if (!d) return;
    this.endDrag();
    if (!d.moved) {
      // clique sem arrastar: segura o item até o próximo clique
      this.held = d.from;
      this.render();
      return;
    }
    const to = this.fromEl(document.elementFromPoint(e.clientX, e.clientY));
    if (to !== null) this.drop(d.from, to);
    else this.render();
  }

  private endDrag() {
    this.drag?.ghost?.remove();
    this.drag = null;
  }

  private slotEl(f: From) {
    return this.el.querySelector<HTMLElement>(f === 'belt' ? '.eqslot' : isGear(f) ? `.gslot[data-g="${f.slice(2)}"]` : `.sslot[data-i="${f}"]`);
  }

  /** Solta o que veio de `from` em `to`: troca de espaço, equipa ou tira do cinto. */
  private drop(from: From, to: From) {
    const g = this.game;
    if (from === to) { this.render(); return; }
    if (isGear(to)) {
      const id = this.idAt(from);
      if (from === 'belt' || isGear(from) || !id) { /* nada */ }
      else if (GEAR_OF[id] === to.slice(2)) this.wear(to.slice(2), id);
      else g.hud.toast(GEAR_OF[id] ? `Isso vai no espaço ${GEAR_SLOTS.find(([k]) => k === GEAR_OF[id])?.[1]}` : 'Isso não é uma armadura', 'info');
    } else if (isGear(from)) {
      if (to !== 'belt') this.unwear(from.slice(2), to);
    } else if (to === 'belt') {
      if (this.idAt(from) === 'tanque_o2') g.equipTanks(O2_BELT);
      else g.hud.toast('No cinto só vão tanques de O₂', 'info');
    } else if (from === 'belt') {
      g.unequipTanks(g.survival.o2Tanks);
    } else {
      g.inventory.move(from, to);
    }
    this.render();
  }

  private wear(slot: string, id: string) {
    this.game.inventory.wear(slot, id);
    this.game.hud.toast(`${itemName(id)} vestida`, 'good');
  }

  /** Tira a armadura do espaço e põe na mochila (no espaço `to`, se der). */
  private unwear(slot: string, to?: number) {
    const inv = this.game.inventory;
    const id = inv.gear[slot];
    if (!id) return;
    inv.wear(slot, null);
    const at = inv.layout().indexOf(id);
    if (to !== undefined && at >= 0 && at !== to) inv.move(at, to);
  }

  private onKey(e: KeyboardEvent) {
    if (!this.open || this.tab !== 'itens' || this.hover === null || this.drag) return;
    const m = /^Digit(\d)$/.exec(e.code);
    if (!m) return;
    const to = (Number(m[1]) + 9) % 10;
    if (this.hover === to) return;
    e.preventDefault();
    this.game.inventory.move(this.hover, to);
    this.hover = to;
    this.render();
  }

  // ─── Personagem ───────────────────────────────────────────────────
  private ensureView() {
    const look = this.game.look;
    if (this.view && this.view.look === look) return this.view;
    if (!this.view) {
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
      renderer.setSize(230, 290);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.domElement.className = 'char-view';
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x302838, 1.6));
      const key = new THREE.DirectionalLight(0xffffff, 2.6);
      key.position.set(2, 3, 3);
      scene.add(key);
      const rim = new THREE.DirectionalLight(0x6fe3ff, 2);
      rim.position.set(-3, 2, -3);
      scene.add(rim);
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.06, 40), new THREE.MeshStandardMaterial({ color: 0x1d2632, metalness: 0.6, roughness: 0.4, emissive: 0x0a3040, emissiveIntensity: 0.6 }));
      pad.position.y = -0.03;
      scene.add(pad);
      const cam = new THREE.PerspectiveCamera(30, 230 / 290, 0.1, 20);
      cam.position.set(0, 1.2, 4.3);
      cam.lookAt(0, 0.95, 0);
      this.view = { renderer, scene, cam, avatar: new Avatar(look ?? defaultAppearance()), look, yaw: 0.6 };
      scene.add(this.view.avatar.group);
    } else {
      this.view.scene.remove(this.view.avatar.group);
      this.view.avatar = new Avatar(look ?? defaultAppearance());
      this.view.look = look;
      this.view.scene.add(this.view.avatar.group);
    }
    return this.view;
  }

  private drawAvatar() {
    const v = this.view;
    if (!v || this.tab !== 'itens' || !v.renderer.domElement.isConnected) return;
    if (!this.spin) v.yaw += 0.004;
    v.avatar.group.rotation.y = v.yaw;
    v.avatar.setBelt(this.game.survival.o2Tanks);
    v.avatar.setGear(Object.values(this.game.inventory.gear).filter((x): x is string => !!x));
    const cur = this.game.tools.slots[this.game.tools.selected];
    v.avatar.setHeld(cur?.id ?? '');
    v.avatar.animate(0.016, 0, true, 0);
    v.renderer.render(v.scene, v.cam);
  }

  // ─── Outras abas ──────────────────────────────────────────────────
  private platformHtml() {
    const g = this.game;
    const s = g.survival;
    const net = s.energyIn - s.energyOut;
    const bar = (label: string, v: number, max: number, color: string, txt: string) =>
      `<div class="pbar"><div class="pl"><span>${label}</span><span>${txt}</span></div><div class="vt"><div style="width:${Math.min(100, (v / Math.max(1, max)) * 100)}%;background:${color}"></div></div></div>`;
    return `<div class="ipanel">
      ${bar('Energia', s.energy, s.energyCap, '#ffd23f', `${s.energy.toFixed(0)}/${s.energyCap} (${net >= 0 ? '+' : ''}${net.toFixed(1)}/s)`)}
      ${bar('Tanque de O₂', s.oxygen, s.oxygenCap, '#38bdf8', `${s.oxygen.toFixed(0)}/${s.oxygenCap}`)}
      ${bar('Estoque de comida', s.food, s.foodCap, '#b8ff5e', `${s.food.toFixed(0)}/${s.foodCap}`)}
      ${bar('Suporte de vida da cápsula', s.capsuleHealth, 1, '#ff9f43', `${Math.round(s.capsuleHealth * 100)}%`)}
      ${this.dirtyHtml()}
      <div class="muted" style="margin-top:8px">Região: <b>${g.nav.region.nome}</b> · ${g.platform.cells.size} peças · ${g.platform.count('propulsor')} propulsor(es)</div></div>`;
  }

  /** Geradores cuja energia suja não chega à cápsula (desperdiçada). */
  private dirtyHtml() {
    const g = this.game, W = g.platform.wires;
    let lost = 0, n = 0;
    for (const c of g.platform.cells.values()) {
      const e = MODULES[c.type].energia ?? 0;
      if (isProducer(c.type) && W.state(c) !== 'enviando') { lost += e; n++; }
    }
    const rule = '<div class="muted" style="margin-top:8px">Caminho da energia: painel/gerador → <b>cápsula</b> (fica limpa e é guardada) → máquinas.</div>';
    return rule + (n ? `<div class="bad" style="margin-top:4px">${n} gerador(es) sem caminho até a cápsula: ${lost.toFixed(1)}/s de energia suja desperdiçada.</div>` : '');
  }

  private diaryHtml() {
    const g = this.game;
    const frags = Object.values(FRAGMENTS).map((f) => {
      const p = g.crafting.scanProgress[f.id] ?? 0;
      return `<div class="frag ${p >= f.scans ? 'done' : ''}">${p > 0 ? f.nome : '???'}<span>${Math.min(p, f.scans)}/${f.scans}</span></div>`;
    }).join('');
    const logs = LOGS.filter((l) => g.eco.logsFound.includes(l.id)).map((l) => `<div class="log"><b>${l.autor}</b><br>${l.texto}</div>`).join('') || '<div class="muted">Procure gravadores de voz na sucata.</div>';
    return `<div class="ipanel two"><div><div class="label">Plantas (scanner)</div>${frags}</div><div><div class="label">Gravações (${g.eco.logsFound.length}/${LOGS.length})</div>${logs}</div></div>`;
  }
}

