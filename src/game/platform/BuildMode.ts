import * as THREE from 'three';
import type { Game } from '../core/Game';
import { applyChestOp } from './Chest';
import { CELL, NEIGHBORS, SIDES, type Cell } from './Platform';
import { BUILD_ORDER, MODULES, type ModuleId } from './modules';
import { bus } from '../core/EventBus';
import { itemIcon } from '../ui/icons';
import { BuildMenu } from '../ui/BuildMenu';
import { isElectric, WIRE_COST } from './Wires';
import { mixTotal } from '../world/Digging';

const HALF = CELL / 2;
/** Placas e redes: peças de piso, que só encaixam ao lado de outra placa. */
export const isTileType = (t: ModuleId) => t === 'estrutura' || t === 'rede' || t === 'fosso';

/**
 * Construção com o martelo (estilo Raft): um fantasma mostra onde a peça
 * vai encaixar. Clique constrói; Q ou botão direito abre o menu de peças;
 * V desmonta; G repara. No modo "Fio de energia", clique num módulo e
 * depois em outro para ligar os dois (V remove os fios do módulo).
 */
export class BuildMode {
  selected: ModuleId = 'estrutura';
  /** Martelo puxando fios em vez de construir peças. */
  wireMode = false;
  /** Módulo onde o fio em andamento começou. */
  private wireFrom: Cell | null = null;
  private wirePreview: THREE.Line;
  private wireTips = 0;
  readonly menu: BuildMenu;
  private ghost: THREE.Mesh;
  private ghostMat: THREE.MeshBasicMaterial;
  private raycaster = new THREE.Raycaster();
  private target: { x: number; y: number; z: number } | null = null;
  private hitCell: Cell | null = null;
  private reason: string | null = null;

  constructor(private game: Game) {
    this.ghostMat = new THREE.MeshBasicMaterial({ color: 0x3cff9e, transparent: true, opacity: 0.28, depthWrite: false });
    this.ghost = new THREE.Mesh(new THREE.BoxGeometry(CELL * 1.01, CELL * 1.01, CELL * 1.01), this.ghostMat);
    this.ghost.add(new THREE.LineSegments(new THREE.EdgesGeometry(this.ghost.geometry), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 })));
    this.ghost.visible = false;
    game.platform.group.add(this.ghost);
    const pg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, 1)]);
    this.wirePreview = new THREE.Line(pg, new THREE.LineDashedMaterial({ color: 0x6fe3ff, dashSize: 0.18, gapSize: 0.1, transparent: true, opacity: 0.95, depthTest: false }));
    this.wirePreview.renderOrder = 10;
    this.wirePreview.frustumCulled = false;
    this.wirePreview.visible = false;
    game.platform.group.add(this.wirePreview);
    this.menu = new BuildMenu(game, (id) => {
      this.wireMode = id === 'fio';
      this.wireFrom = null;
      if (id !== 'fio') this.selected = id;
    });
  }

  get active() { return this.game.tools.current === 'martelo'; }

  options(): ModuleId[] { return BUILD_ORDER.filter((id) => this.game.crafting.moduleUnlocked(id)); }

  update() {
    const g = this.game;
    const inp = g.input;
    if (inp.wasPressed('KeyB') && !inp.uiCapture) g.tools.selectTool(this.active ? 'gancho' : 'martelo');
    if (!this.active || inp.uiCapture || g.nav.piloting) { this.ghost.visible = false; this.wirePreview.visible = false; return; }
    if (inp.wasPressed('KeyQ') || (inp.mouseClicked(2) && !inp.fallback)) { this.menu.show(); return; }
    if (!this.options().includes(this.selected)) this.selected = 'estrutura';

    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), g.camera);
    this.raycaster.far = 9;
    const hit = this.raycaster.intersectObjects(g.platform.pickables, false)[0];
    this.hitCell = (hit?.object.userData.cell as Cell | undefined) ?? null;
    if (this.wireMode) { this.ghost.visible = false; this.updateWire(); return; }
    this.wirePreview.visible = false;
    this.target = null;
    if (isTileType(this.selected)) this.target = this.tileTarget(hit);
    else if (hit && this.hitCell && hit.face) {
      const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      const local = n.applyQuaternion(g.platform.group.quaternion.clone().invert());
      const c = this.hitCell;
      this.target = { x: c.x + Math.round(local.x), y: c.y + Math.round(local.y), z: c.z + Math.round(local.z) };
    }

    this.reason = this.target ? this.blocker(this.selected, this.target) : isTileType(this.selected) ? 'mire na borda da plataforma' : 'mire numa placa';
    if (this.target) {
      this.ghost.visible = true;
      const gb = g.platform.box({ ...this.target, type: this.selected } as Cell);
      this.ghost.position.copy(gb.getCenter(new THREE.Vector3()));
      this.ghost.scale.copy(gb.getSize(new THREE.Vector3()).divideScalar(CELL * 1.01));
      this.ghostMat.color.set(this.reason ? 0xff3b5c : 0x3cff9e);
    } else this.ghost.visible = false;

    const def = MODULES[this.selected];
    const hc = this.hitCell;
    const hcDef = hc ? MODULES[hc.type] : null;
    const damaged = !!(hc && hcDef && hc.hp < hcDef.hp);
    const cost = Object.entries(def.custo).map(([k, v]) => `<span class="${g.inventory.has(k, v) ? '' : 'miss'}"><img src="${itemIcon(k)}">${v}</span>`).join('');
    g.hud.setHint(`<b>${def.nome}</b> <span class="hcost">${cost}</span>${this.reason ? ` <span class="bad">${this.reason}</span>` : ''}<br><small><kbd>Clique</kbd> construir · <kbd>Q</kbd> peças · <kbd>V</kbd> desmontar${damaged ? ' · <kbd>G</kbd> reparar' : ''}</small>`);

    if (inp.mouseClicked(0)) {
      if (this.target && !this.reason) this.place(this.selected, this.target);
      else if (this.reason) bus.emit('toast', { text: this.reason, tone: 'warn' });
    }
    if (inp.wasPressed('KeyV') && hc) this.deconstruct(hc);
    if (inp.wasPressed('KeyG') && hc && damaged) this.repair(hc);
  }

  /**
   * Alvo de uma placa/rede, como no Raft: mirando a lateral de uma placa
   * ou o vazio ao lado dela (ou perto da borda, no chão), a peça aparece
   * encaixada do lado, sempre no mesmo nível — nunca em cima.
   */
  private tileTarget(hit: THREE.Intersection | undefined): { x: number; y: number; z: number } | null {
    const P = this.game.platform;
    const inv = P.group.matrixWorld.clone().invert();
    const ray = this.raycaster.ray;
    const o = ray.origin.clone().applyMatrix4(inv);
    const d = ray.direction.clone().transformDirection(inv);
    const hc = this.hitCell;
    const onTile = !!(hc && P.isTile(hc.x, hc.y, hc.z));
    if (hit && hc && onTile && hit.face) {
      const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).transformDirection(inv);
      if (Math.abs(n.y) < 0.5) {
        const t = { x: hc.x + Math.round(n.x), y: hc.y, z: hc.z + Math.round(n.z) };
        return P.get(t.x, t.y, t.z) ? null : t;
      }
    }
    const level = onTile ? hc!.y : 0;
    if (d.y > -0.03) return null;
    const s = (level * CELL + HALF - o.y) / d.y;
    if (s < 0 || s > 10) return null;
    if (hit && !onTile && hit.distance < s - 0.1) return null; // um módulo está na frente
    const p = o.addScaledVector(d, s);
    const gx = Math.round(p.x / CELL), gz = Math.round(p.z / CELL);
    if (!P.get(gx, level, gz)) return { x: gx, y: level, z: gz };
    // mirando o chão: a borda mais próxima
    const fx = p.x / CELL - gx, fz = p.z / CELL - gz;
    if (Math.max(Math.abs(fx), Math.abs(fz)) < 0.18) return null;
    const t = Math.abs(fx) > Math.abs(fz) ? { x: gx + Math.sign(fx), y: level, z: gz } : { x: gx, y: level, z: gz + Math.sign(fz) };
    return P.get(t.x, t.y, t.z) ? null : t;
  }

  blocker(id: ModuleId, t: { x: number; y: number; z: number }, ignorePlayer = false): string | null {
    const g = this.game;
    const p = g.platform;
    const def = MODULES[id];
    if (p.get(t.x, t.y, t.z)) return 'espaço ocupado';
    if (def.unico && p.count(id) > 0) return 'só pode existir um';
    if (isTileType(id)) {
      if (p.get(t.x, t.y - 1, t.z) || p.get(t.x, t.y + 1, t.z)) return 'placas só encaixam do lado';
      if (!SIDES.some(([dx, dz]) => p.isFloor(t.x + dx, t.y, t.z + dz))) return 'precisa encostar do lado de uma placa';
    } else if (!p.isFloor(t.x, t.y - 1, t.z)) return 'módulos vão em cima de uma placa';
    const box = p.box({ x: t.x, y: t.y, z: t.z, type: id } as Cell);
    const feet = g.player.feet;
    const local = p.group.worldToLocal(feet.clone());
    const body = new THREE.Box3(new THREE.Vector3(local.x - 0.35, local.y, local.z - 0.35), new THREE.Vector3(local.x + 0.35, local.y + 1.7, local.z + 0.35));
    if (!ignorePlayer && box.intersectsBox(body)) return 'você está no caminho';
    if (!g.inventory.canAfford(def.custo)) return 'faltam materiais';
    return null;
  }

  place(id: ModuleId, t: { x: number; y: number; z: number }, remote = false) {
    const g = this.game;
    if (g.net?.isGuest) { g.net.act({ k: 'build', ...t, type: id }); g.tools.viewModel.trigger('swing'); return; }
    if (!g.inventory.spend(MODULES[id].custo)) return;
    const cell = g.platform.add(t.x, t.y, t.z, id);
    if (!cell) return;
    if (!remote) g.tools.viewModel.trigger('swing');
    cell.mesh.scale.setScalar(0.2);
    const grow = () => { cell.mesh.scale.multiplyScalar(1.2); if (cell.mesh.scale.x < 1) requestAnimationFrame(grow); else cell.mesh.scale.setScalar(1); };
    grow();
    g.effects.burst(g.platform.cellCenter(t.x, t.y, t.z), 0x9fe8ff, 24, 3, 0.6, 0.25);
    bus.emit('built', { moduleId: id });
    if (isElectric(id) && !remote && this.wireTips < 4) {
      this.wireTips++;
      bus.emit('toast', { text: `${MODULES[id].nome} sem energia: ligue um fio até a rede [Q → Fio de energia]`, tone: 'info' });
    }
  }

  // ─── Fios de energia ───────────────────────────────────────────────

  /** Ponto de referência de um módulo para a linha de prévia (local). */
  private cellAnchor(c: Cell) {
    return new THREE.Vector3(c.x * CELL, c.y * CELL - HALF + 0.5, c.z * CELL);
  }

  private updateWire() {
    const g = this.game;
    const inp = g.input;
    const W = g.platform.wires;
    const hc = this.hitCell && this.hitCell.type !== 'estrutura' && this.hitCell.type !== 'rede' && this.hitCell.type !== 'fosso' ? this.hitCell : null;
    if (this.wireFrom && !g.platform.cells.has(this.wireFrom.key)) this.wireFrom = null;
    const from = this.wireFrom;
    const has = g.inventory.canAfford(WIRE_COST);
    const cost = Object.entries(WIRE_COST).map(([k, v]) => `<span class="${g.inventory.has(k, v) ? '' : 'miss'}"><img src="${itemIcon(k)}">${v}</span>`).join('');
    const status = (c: Cell) => {
      if (!isElectric(c.type)) return '';
      if (c.type === 'capsula') return ' <span class="ok">⚡ central: deixa a energia limpa</span>';
      const st = W.state(c);
      return st === 'limpa' ? ' <span class="ok">⚡ energia limpa</span>' : st === 'enviando' ? ' <span class="ok">⚡ mandando energia para a cápsula</span>'
        : st === 'suja' ? ' <span class="bad">só energia suja</span>' : ' <span class="bad">sem energia</span>';
    };
    let reason: string | null = null;
    let line: string;
    if (!from) {
      reason = !hc ? 'mire num módulo' : !isElectric(hc.type) ? `${MODULES[hc.type].nome} não usa energia` : null;
      line = hc ? `${MODULES[hc.type].nome}${status(hc)}` : '';
      this.wirePreview.visible = false;
    } else {
      reason = !hc ? 'mire no módulo de destino' : W.canWire(from, hc) ?? (has ? null : 'falta 1 cabo');
      line = `${MODULES[from.type].nome} → ${hc ? `${MODULES[hc.type].nome}${status(hc)}` : '…'}`;
      // prévia: linha tracejada até o alvo (ou até onde se olha)
      const a = this.cellAnchor(from);
      const b = hc ? this.cellAnchor(hc) : g.platform.group.worldToLocal(g.player.position.clone().addScaledVector(g.player.forward, 3));
      const pos = this.wirePreview.geometry.attributes.position as THREE.BufferAttribute;
      pos.setXYZ(0, a.x, a.y, a.z);
      pos.setXYZ(1, b.x, b.y, b.z);
      pos.needsUpdate = true;
      this.wirePreview.computeLineDistances();
      (this.wirePreview.material as THREE.LineDashedMaterial).color.set(reason && hc ? 0xff3b5c : 0x6fe3ff);
      this.wirePreview.visible = true;
    }
    const n = hc ? W.of(hc).length : 0;
    g.hud.setHint(`<b>Fio de energia</b> <span class="hcost">${cost}</span> ${line}${reason ? ` <span class="bad">${reason}</span>` : ''}<br><small>${from ? '<kbd>Clique</kbd> no outro módulo para ligar · clique no vazio cancela' : '<kbd>Clique</kbd> começar o fio aqui'}${n ? ' · <kbd>V</kbd> remover fios deste módulo' : ''} · <kbd>Q</kbd> peças</small><br><small>Gerador → <b>cápsula</b> (a energia fica limpa) → máquina</small>`);

    if (inp.mouseClicked(0)) {
      if (!from) {
        if (hc && !reason) this.wireFrom = hc;
        else if (reason) bus.emit('toast', { text: reason, tone: 'warn' });
      } else if (!hc || hc === from) this.wireFrom = null;
      else if (reason) bus.emit('toast', { text: reason, tone: 'warn' });
      else { this.placeWire(from, hc); this.wireFrom = hc; } // continua puxando a partir do novo módulo
    }
    if (inp.wasPressed('KeyV') && hc && n) this.removeWires(hc);
  }

  placeWire(a: Cell, b: Cell, remote = false) {
    const g = this.game;
    if (g.net?.isGuest) { g.net.act({ k: 'wire', a: [a.x, a.y, a.z], b: [b.x, b.y, b.z] }); g.tools.viewModel.trigger('swing'); return; }
    if (g.platform.wires.canWire(a, b) || !g.inventory.spend(WIRE_COST)) return;
    const before = new Set([...g.platform.cells.values()].filter((c) => isElectric(c.type) && g.platform.powered(c)));
    g.platform.wires.add(a, b);
    if (!remote) g.tools.viewModel.trigger('swing');
    for (const c of [a, b]) g.effects.burst(g.platform.cellCenter(c.x, c.y, c.z), 0x18c8ff, 14, 2, 0.5, 0.2);
    const lit = [...g.platform.cells.values()].filter((c) => isElectric(c.type) && g.platform.powered(c) && !before.has(c));
    if (lit.length) bus.emit('toast', { text: `Energia chegando: ${[...new Set(lit.map((c) => MODULES[c.type].nome))].join(', ')}`, tone: 'good' });
    // máquina ligada direto num gerador: a energia ainda está suja
    const dirty = [a, b].filter((c) => g.platform.wires.state(c) === 'suja');
    if (dirty.length) bus.emit('toast', { text: `${MODULES[dirty[0].type].nome} recebe só energia suja: ligue o gerador na cápsula e a cápsula na máquina`, tone: 'warn' });
    bus.emit('wired', {});
  }

  removeWires(c: Cell, remote = false) {
    const g = this.game;
    if (g.net?.isGuest) { g.net.act({ k: 'unwire', x: c.x, y: c.y, z: c.z }); g.tools.viewModel.trigger('swing'); return; }
    const n = g.platform.wires.removeAllOf(c);
    if (!n) return;
    g.inventory.add('cabo', n * WIRE_COST.cabo);
    if (!remote) g.tools.viewModel.trigger('swing');
    if (this.wireFrom === c) this.wireFrom = null;
  }

  deconstruct(cell: Cell, remote = false) {
    const g = this.game;
    if (g.net?.isGuest) { g.net.act({ k: 'decon', x: cell.x, y: cell.y, z: cell.z }); g.tools.viewModel.trigger('swing'); return; }
    void remote;
    if (cell.type === 'capsula') return bus.emit('toast', { text: 'A cápsula não pode ser desmontada', tone: 'warn' });
    const above = g.platform.get(cell.x, cell.y + 1, cell.z);
    if (cell.type === 'estrutura' && above && above.type !== 'estrutura') return bus.emit('toast', { text: 'Desmonte primeiro o módulo de cima', tone: 'warn' });
    if (cell.store?.length) g.nets.collect(cell);
    if (cell.type === 'fosso' && mixTotal(cell.sed) > 0) return bus.emit('toast', { text: 'Ejete os sedimentos no espaço (alavanca) antes de desmontar o fosso', tone: 'warn' });
    if (!this.stillConnected(cell)) return bus.emit('toast', { text: 'Isso separaria parte da plataforma', tone: 'warn' });
    // baú desmontado: o que estava dentro volta para o inventário
    if (cell.chest && applyChestOp(g.inventory, cell.chest, { op: 'takeAll' })) bus.emit('toast', { text: 'O que estava no baú voltou para o inventário', tone: 'info' });
    const wires = g.platform.wires.of(cell).length;
    if (wires) g.inventory.add('cabo', wires * WIRE_COST.cabo);
    g.platform.remove(cell);
    g.tools.viewModel.trigger('swing');
    for (const [k, v] of Object.entries(MODULES[cell.type].custo)) {
      const back = Math.floor((v * cell.hp) / MODULES[cell.type].hp / 2);
      if (back > 0) g.inventory.add(k, back);
    }
  }

  repair(cell: Cell, remote = false) {
    const g = this.game;
    if (g.net?.isGuest) { g.net.act({ k: 'repair', x: cell.x, y: cell.y, z: cell.z }); g.tools.viewModel.trigger('swing'); return; }
    void remote;
    if (!g.inventory.remove('placa')) return bus.emit('toast', { text: 'Reparo precisa de 1 placa de metal', tone: 'warn' });
    cell.hp = Math.min(MODULES[cell.type].hp, cell.hp + MODULES[cell.type].hp * 0.5);
    g.tools.viewModel.trigger('swing');
    g.effects.burst(g.platform.cellCenter(cell.x, cell.y, cell.z), 0x3cff9e, 20, 2, 0.6, 0.25);
  }

  private stillConnected(removed: Cell): boolean {
    const p = this.game.platform;
    const start = [...p.cells.values()].find((c) => c.type === 'capsula')!;
    const seen = new Set<string>([start.key]);
    const queue = [start];
    while (queue.length) {
      const c = queue.shift()!;
      for (const [dx, dy, dz] of NEIGHBORS) {
        const n = p.get(c.x + dx, c.y + dy, c.z + dz);
        if (n && n !== removed && !seen.has(n.key)) { seen.add(n.key); queue.push(n); }
      }
    }
    return seen.size === p.cells.size - 1;
  }
}
