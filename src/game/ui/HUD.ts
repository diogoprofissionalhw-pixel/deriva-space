import type { Game } from '../core/Game';
import { bus } from '../core/EventBus';
import { ITEMS, itemName } from '../resources/items';
import { itemIcon } from './icons';
import { TOOL_INFO, type ToolId } from '../player/Tools';
import { REGIONS } from '../world/regions';
import { PLANETS } from '../world/planets';

/**
 * HUD enxuto (estilo Raft): mira, 3 barras vitais, barra de itens com
 * ícones, avisos de coleta, bússola ao pilotar e alertas só quando importa.
 */
export class HUD {
  root = document.createElement('div');
  private q = (s: string) => this.root.querySelector(s) as HTMLElement;
  private acc = 0;
  private pickups = new Map<string, { el: HTMLElement; n: number; t: number }>();
  private lastSlotKey = '';
  private slotNameT = 0;

  constructor(private game: Game) {
    this.root.className = 'hud';
    this.root.innerHTML = `
      <div class="crosshair"></div>
      <div class="target-label"></div>
      <div class="vitals">
        <div class="vital hp"><i>♥</i><div class="vt"><div></div></div></div>
        <div class="vital o2"><i>O₂</i><div class="vt"><div></div></div></div>
        <div class="vital food"><i>🍴</i><div class="vt"><div></div></div></div>
      </div>
      <div class="station"></div>
      <div class="slot-name"></div>
      <div class="hotbar"></div>
      <div class="pickups"></div>
      <div class="hint"></div>
      <div class="alert"></div>
      <div class="compass"></div>
      <div class="altimeter"><small>Altitude</small><b></b><div class="alt-bar"><i></i><em class="m1000"></em><em class="m100"></em></div><span></span></div>
      <div class="banner"><b></b><span></span></div>
      <div class="toasts"></div>
      <div class="party"></div>`;
    document.body.appendChild(this.root);
    bus.on('toast', ({ text, tone }) => this.toast(text, tone));
    bus.on('itemGained', ({ id, amount }) => this.pickup(id, amount));
  }

  /** Aviso "+N item" empilhável à direita (como no Raft). */
  pickup(id: string, n: number) {
    const box = this.q('.pickups');
    let p = this.pickups.get(id);
    if (!p) {
      const el = document.createElement('div');
      el.className = 'pick';
      box.appendChild(el);
      p = { el, n: 0, t: 0 };
      this.pickups.set(id, p);
    }
    p.n += n;
    p.t = 2.6;
    p.el.innerHTML = `<img src="${itemIcon(id)}"><span>+${Math.floor(p.n)}</span>${itemName(id)}`;
    p.el.classList.remove('pop'); void p.el.offsetWidth; p.el.classList.add('pop');
  }

  toast(text: string, tone: 'info' | 'good' | 'warn' | 'bad' = 'info') {
    const box = this.q('.toasts');
    if ([...box.children].some((c) => c.textContent === text)) return;
    const el = document.createElement('div');
    el.className = `toast ${tone}`;
    el.textContent = text;
    box.appendChild(el);
    while (box.children.length > 3) box.firstChild?.remove();
    setTimeout(() => el.classList.add('out'), 3000);
    setTimeout(() => el.remove(), 3600);
  }

  banner(title: string, sub: string) {
    const b = this.q('.banner');
    (b.querySelector('b') as HTMLElement).textContent = title;
    (b.querySelector('span') as HTMLElement).textContent = sub;
    b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
  }

  setHint(html: string) { const h = this.q('.hint'); if (h.innerHTML !== html) h.innerHTML = html; h.style.display = html ? 'block' : 'none'; }

  update(dt: number) {
    const g = this.game;
    const s = g.survival;
    const t = g.tools.aimed;
    this.q('.crosshair').classList.toggle('target', !!t);
    this.q('.target-label').textContent = t ? t.label : '';

    // avisos de coleta somem sozinhos
    for (const [id, p] of this.pickups) {
      p.t -= dt;
      p.el.style.opacity = String(Math.min(1, p.t / 0.5));
      if (p.t <= 0) { p.el.remove(); this.pickups.delete(id); }
    }

    this.acc += dt;
    if (this.acc < 0.1) return;
    this.acc = 0;

    const set = (sel: string, v: number, crit: boolean) => {
      const el = this.q(sel);
      (el.querySelector('.vt div') as HTMLElement).style.width = `${Math.max(0, Math.min(100, v * 100))}%`;
      el.classList.toggle('crit', crit);
    };
    set('.vital.hp', s.health / 100, s.health < 30);
    set('.vital.o2', s.suitO2 / s.suitO2Max, s.suitO2 < s.suitO2Max * 0.35);
    set('.vital.food', s.satiety / 100, s.satiety < 20);

    // plataforma (bem discreto, abaixo do radar)
    const ePct = s.energyCap > 0 ? s.energy / s.energyCap : 0;
    this.q('.station').innerHTML = `<span>⚡<i><b style="width:${ePct * 100}%;background:${s.powerRatio < 0.5 ? 'var(--bad)' : '#ffd23f'}"></b></i></span><span>O₂<i><b style="width:${(s.oxygen / s.oxygenCap) * 100}%;background:#38bdf8"></b></i></span>`;

    // alerta central só em perigo real
    const alert = this.q('.alert');
    const outside = !s.pressurized;
    alert.textContent = outside ? `FORA DA PELÍCULA DE OXIGÊNIO · ${Math.ceil(s.suitO2)} s` : g.events.phase === 'warning' ? `Chuva de meteoros em ${Math.ceil(g.events.timer)} s` : '';
    alert.className = `alert ${outside ? 'bad' : 'warn'}`;
    alert.style.display = alert.textContent ? 'block' : 'none';

    // barra de itens
    const slots = g.tools.slots;
    const key = slots.map((sl) => (sl ? `${sl.id}:${sl.kind === 'item' ? Math.floor(g.inventory.count(sl.id)) : ''}` : '-')).join('|') + g.tools.selected;
    if (key !== this.lastSlotKey) {
      const prevSel = this.lastSlotKey.split('|').pop();
      this.lastSlotKey = key;
      this.q('.hotbar').innerHTML = slots.map((sl, i) => {
        if (!sl) return `<div class="slot ${i === g.tools.selected ? 'on' : ''}"><em>${(i + 1) % 10}</em></div>`;
        const n = sl.kind === 'item' ? Math.floor(g.inventory.count(sl.id)) : null;
        return `<div class="slot ${i === g.tools.selected ? 'on' : ''}" title="${itemName(sl.id)}"><em>${(i + 1) % 10}</em><img src="${itemIcon(sl.id)}">${n !== null ? `<span>${n}</span>` : ''}</div>`;
      }).join('');
      if (prevSel !== String(g.tools.selected)) this.slotNameT = 1.6;
    }
    this.slotNameT -= 0.1;
    const cur = slots[g.tools.selected];
    const nameEl = this.q('.slot-name');
    nameEl.textContent = cur ? (cur.kind === 'tool' ? TOOL_INFO[cur.id as ToolId].nome : ITEMS[cur.id]?.nome ?? '') : g.tools.emptyHand ? 'Mão vazia · H ou o mesmo número pega de volta' : '';
    nameEl.style.opacity = this.slotNameT > 0 ? '1' : '0';

    // modo dupla
    const party = this.q('.party');
    if (g.net) {
      const peers = [...g.net.peers.values()].map((p) => `<span style="color:#${p.look.suit.toString(16).padStart(6, '0')}">●</span> ${p.look.name}${p.pilot ? ' (no leme)' : ''}`).join(' · ');
      party.innerHTML = `<b>Sala ${g.net.room}</b> · ${g.net.isHost ? 'você hospeda' : 'convidado'}${peers ? ' · ' + peers : ` · ${g.net.status}`}`;
      party.style.display = 'block';
    } else party.style.display = 'none';

    // bússola (pilotando ou em movimento)
    const nav = g.nav;
    const comp = this.q('.compass');
    if (nav.piloting || nav.speed > 0.3 || nav.autopilot || nav.cruise > 0 || g.descent.busy) {
      const pos = g.platform.group.position;
      const heading = g.player.yaw;
      const used: number[] = [];
      const targets = [
        ...PLANETS.map((p) => ({ id: p.id, nome: `● ${p.nome}`, center: p.pos, planet: true })),
        ...REGIONS.filter((r) => r.id !== nav.region.id || nav.region.radius === 0).map((r) => ({ id: r.id, nome: r.nome, center: r.center, planet: false })),
      ];
      const marks = g.descent.inAtmosphere ? '' : targets.map((r) => {
        const dx = r.center.x - pos.x, dz = r.center.z - pos.z;
        let ang = Math.atan2(-dx, -dz) - heading;
        ang = Math.atan2(Math.sin(ang), Math.cos(ang));
        if (Math.abs(ang) > 1.3) return '';
        const signal = r.id === 'anel' && g.eco.memory >= 5;
        const left = 50 - (ang / 1.3) * 50;
        // marcos muito próximos descem uma linha para não se sobrepor
        const row = used.filter((u) => Math.abs(u - left) < 14).length;
        used.push(left);
        const km = Math.hypot(dx, dz);
        return `<div class="mark ${signal ? 'signal' : ''} ${r.planet ? 'planet' : ''} ${nav.autopilot?.id === r.id ? 'route' : ''}" style="left:${left}%;top:${2 + row * 26}px"><b>${signal ? '◆ Sinal: Arca Lumen' : r.nome}</b>${km > 2000 ? (km / 1000).toFixed(1) + ' km' : Math.round(km) + ' m'}</div>`;
      }).join('');
      const auto = nav.cruise > 0 ? `<b class="auto">Automático ${Math.round(nav.cruise * 100)}%</b> · ` : '';
      const d = g.descent;
      const near = nav.nearPlanet ? `<b class="land">${nav.nearPlanet.nome}: atmosfera em ${Math.max(0, Math.round(nav.planetAlt - 1000))} m · siga em frente</b> · ` : '';
      const action = d.phase === 'landing' ? `<b class="land">Pouso automático em ${d.planet?.nome ?? ''}</b> · `
        : d.busy ? `<b class="land">Descendo em ${d.planet?.nome ?? ''}</b> · ${nav.piloting ? '<kbd>W</kbd> acelerar · <kbd>S</kbd> frear e segurar a descida · <kbd>A</kbd>/<kbd>D</kbd> virar · <kbd>E</kbd> soltar · ' : ''}`
        : !nav.piloting ? (nav.autopilot ? `${near}Piloto automático → ${nav.autopilot.nome} · ` : near + auto)
        : nav.landed ? `Pousado em ${g.surface.planet!.nome} · <kbd>P</kbd> decolar · <kbd>E</kbd> soltar o leme · `
        : `${near}${auto}<kbd>R</kbd> ${nav.cruise > 0 ? 'desligar automático' : 'automático'} · <kbd>M</kbd> mapa · <kbd>W</kbd>/<kbd>S</kbd> ${nav.cruise > 0 ? 'potência' : 'acelerar'} · <kbd>A</kbd>/<kbd>D</kbd> virar · <kbd>E</kbd> soltar · `;
      const n = nav.thrusters();
      const total = g.platform.count('propulsor');
      const engines = nav.piloting && !nav.landed ? ` · ${n}${total > n ? `/${total}` : ''} propulsor${total === 1 ? '' : 'es'}${total > n ? ' <span class="bad">(sem fio)</span>' : ''} · máx. ${nav.maxSpeed(1, false).toFixed(1)} m/s` : '';
      comp.innerHTML = `${marks}<div class="speed">${action}${nav.landed ? '' : `${nav.speed.toFixed(1)} m/s${d.inAtmosphere ? '' : ` · ${nav.region.nome}`}${engines}`}</div>`;
      comp.style.display = 'block';
    } else comp.style.display = 'none';
    this.updateAltimeter();
  }

  /** Altímetro: perto de um planeta e durante a descida (escala de 0 a 1500 m). */
  private updateAltimeter() {
    const g = this.game;
    const d = g.descent;
    const el = this.q('.altimeter');
    const alt = d.busy ? d.altitude : g.nav.nearPlanet && g.nav.planetAlt < 2500 ? g.nav.planetAlt : null;
    if (alt === null) { el.style.display = 'none'; return; }
    el.style.display = 'block';
    const k = (v: number) => `${Math.min(100, (v / 1500) * 100)}%`;
    (el.querySelector('b') as HTMLElement).textContent = `${Math.max(0, Math.round(alt))} m`;
    (el.querySelector('.alt-bar i') as HTMLElement).style.height = k(Math.max(0, alt));
    (el.querySelector('.m1000') as HTMLElement).style.bottom = k(1000);
    (el.querySelector('.m100') as HTMLElement).style.bottom = k(100);
    (el.querySelector('span') as HTMLElement).innerHTML = d.phase === 'landing' ? 'pousando…'
      : d.busy ? `↓ ${Math.round(d.sinkRate)} m/s<br>pouso aos 100 m`
      : 'atmosfera aos 1000 m';
    el.classList.toggle('landing', d.phase === 'landing');
  }
}
