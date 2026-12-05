import type { Game } from '../core/Game';
import { bus } from '../core/EventBus';
import { ITEMS, itemName } from '../resources/items';
import { itemIcon } from './icons';
import { TOOL_INFO, type ToolId } from '../player/Tools';
import { REGIONS } from '../world/regions';
import { PLANETS, type PlanetDef } from '../world/planets';
import { ENTRY_ALT, spaceAltitude } from '../world/Descent';
import { MAX_PLAYERS } from '../net/NetSession';
import { TOUCH } from '../core/device';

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
  private lastBelt = -1;
  /** Sismógrafo (Cinza): traço do tremor e medidor do meu barulho. */
  private sz: { el: HTMLElement; cv: HTMLCanvasElement; ctx: CanvasRenderingContext2D; arrow: HTMLElement; bar: HTMLElement; txt: HTMLElement; trace: Float32Array; head: number; acc: number; noise: number; on: boolean; key: string } | null = null;

  constructor(private game: Game) {
    this.root.className = 'hud';
    this.root.innerHTML = `
      <div class="crosshair"></div>
      <div class="target-label"></div>
      <div class="vitals">
        <div class="vital hp"><i>♥</i><div class="vt"><div></div></div></div>
        <div class="vital o2"><i>O₂</i><div class="vt"><div></div></div><b class="belt"></b></div>
        <div class="vital food"><i>🍴</i><div class="vt"><div></div></div></div>
      </div>
      <div class="station"></div>
      <div class="slot-name"></div>
      <div class="hotbar"></div>
      <div class="pickups"></div>
      <div class="hint"></div>
      <div class="alert"></div>
      <div class="compass"></div>
      <div class="altimeter"><small>Altitude</small><b></b><div class="alt-bar"><i></i><em class="m100"></em></div><span></span></div>
      <div class="banner"><b></b><span></span></div>
      <div class="toasts"></div>
      <div class="party"></div>
      <div class="seismo"><div class="sz-top"><span>SISMÓGRAFO</span><i class="sz-dir"><b></b></i></div><canvas width="200" height="44"></canvas>
        <div class="sz-noise"><span>SEU BARULHO</span><div class="sz-bar"><b></b></div><small></small></div></div>`;
    document.body.appendChild(this.root);
    bus.on('toast', ({ text, tone }) => this.toast(text, tone));
    bus.on('itemGained', ({ id, amount }) => this.pickup(id, amount));
  }

  /**
   * Sismógrafo de Cinza: o traço treme quando uma minhoca se move perto (mais
   * forte = mais perto ou caçando), a seta aponta de onde vem o tremor e a barra
   * mostra o barulho que eu faço agora — é por ele que elas me acham.
   */
  private seismo(dt: number) {
    const g = this.game;
    const on = !!g.worms?.active && g.surface.active;
    if (!this.sz) {
      const el = this.q('.seismo');
      const cv = el.querySelector('canvas') as HTMLCanvasElement;
      this.sz = { el, cv, ctx: cv.getContext('2d')!, arrow: el.querySelector('.sz-dir') as HTMLElement, bar: el.querySelector('.sz-bar b') as HTMLElement, txt: el.querySelector('.sz-noise small') as HTMLElement, trace: new Float32Array(100), head: 0, acc: 0, noise: 0, on: false, key: '' };
    }
    const z = this.sz;
    if (on !== z.on) { z.on = on; z.el.classList.toggle('on', on); document.body.classList.toggle('seismo-on', on); if (!on) { z.trace.fill(0); z.noise = 0; } }
    if (!on) return;
    const w = g.worms;
    const vib = w.vib;
    // uma amostra a cada 1/30 s: tremor com ruído (e um fundo bem fraco)
    z.acc += dt;
    let fresh = false;
    while (z.acc > 1 / 30) {
      z.acc -= 1 / 30;
      const base = (Math.random() - 0.5) * 0.06;
      const shake = vib > 0.01 ? (Math.random() - 0.5) * 2 * Math.min(1.4, vib) * (0.55 + 0.45 * Math.sin(performance.now() * 0.02)) : 0;
      z.trace[z.head] = base + shake;
      z.head = (z.head + 1) % z.trace.length;
      fresh = true;
    }
    if (fresh) {
      const c = z.ctx, W = z.cv.width, H = z.cv.height, n = z.trace.length;
      c.clearRect(0, 0, W, H);
      c.strokeStyle = 'rgba(255,255,255,0.08)';
      c.lineWidth = 1;
      c.beginPath();
      for (let x = 0; x <= W; x += 25) { c.moveTo(x + 0.5, 0); c.lineTo(x + 0.5, H); }
      c.moveTo(0, H / 2 + 0.5); c.lineTo(W, H / 2 + 0.5);
      c.stroke();
      c.strokeStyle = vib > 0.7 ? '#ff4d5e' : vib > 0.3 ? '#ffb84d' : '#7dffb0';
      c.lineWidth = 1.6;
      c.shadowColor = c.strokeStyle;
      c.shadowBlur = vib > 0.3 ? 6 : 2;
      c.beginPath();
      for (let i = 0; i < n; i++) {
        const v = z.trace[(z.head + i) % n];
        const x = (i / (n - 1)) * W, y = H / 2 - v * H * 0.42;
        if (i) c.lineTo(x, y); else c.moveTo(x, y);
      }
      c.stroke();
      c.shadowBlur = 0;
    }
    // de onde vem (relativo para onde olho: em cima = na frente)
    const show = vib > 0.06 && w.nearDist < 170;
    z.arrow.style.opacity = show ? String(Math.min(1, vib * 3)) : '0';
    if (show) z.arrow.style.transform = `rotate(${-(w.nearYaw - (g.player.yaw + Math.PI))}rad)`;
    // medidor de barulho: sobe na hora, desce devagar
    z.noise = Math.max(w.level, z.noise - dt * 0.9);
    const n = z.noise;
    z.bar.style.width = `${Math.min(100, (n / 1.1) * 100)}%`;
    const tone = n >= 0.6 ? 'loud' : n >= 0.2 ? 'mid' : 'low';
    const boots = g.gear('botas') === 'bota_abafadora';
    const label = n <= 0.01 ? 'silêncio' : n < 0.2 ? 'abafado' : n < 0.6 ? 'passos — elas ouvem de perto' : 'ALTO — elas ouvem de longe';
    const key = `${tone}|${label}|${g.player.sneak}|${boots}`;
    if (key !== z.key) {
      z.key = key;
      z.el.dataset.tone = tone;
      z.txt.innerHTML = `${label}${g.player.sneak ? ' · <b>agachado</b>' : ' · <kbd>C</kbd> agachar'}${boots ? ' · <b class="bt">bota abafadora</b>' : ''}`;
    }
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

  toast(text: string, tone: 'info' | 'good' | 'warn' | 'bad' = 'info', ms = 3000) {
    // quem hospeda fazendo a ação de um convidado: o aviso é dele
    const peer = this.game.actingPeer;
    if (peer && this.game.net) { this.game.net.toastTo(peer, text, tone); return; }
    const box = this.q('.toasts');
    if ([...box.children].some((c) => c.textContent === text)) return;
    const el = document.createElement('div');
    el.className = `toast ${tone}`;
    el.textContent = text;
    box.appendChild(el);
    while (box.children.length > 3) box.firstChild?.remove();
    setTimeout(() => el.classList.add('out'), ms);
    setTimeout(() => el.remove(), ms + 600);
  }

  banner(title: string, sub: string) {
    const b = this.q('.banner');
    (b.querySelector('b') as HTMLElement).textContent = title;
    (b.querySelector('span') as HTMLElement).textContent = sub;
    b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
  }

  setHint(html: string) {
    // no toque o "clique" é o botão Ação (as teclas das dicas também são tocáveis)
    if (TOUCH) html = html.replace(/<kbd>Clique<\/kbd>/g, '<kbd>Ação</kbd>').replace(/clique no vazio/g, 'Ação no vazio');
    const h = this.q('.hint'); if (h.innerHTML !== html) h.innerHTML = html; h.style.display = html ? 'block' : 'none'; }

  update(dt: number) {
    const g = this.game;
    const s = g.survival;
    const t = g.tools.aimed;
    this.q('.crosshair').classList.toggle('target', !!t);
    this.q('.target-label').textContent = t ? t.label : '';

    this.seismo(dt);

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
    // tanques no cinto do traje: [T] usa um
    if (s.o2Tanks !== this.lastBelt) {
      this.lastBelt = s.o2Tanks;
      this.q('.vital.o2 .belt').innerHTML = s.o2Tanks > 0 ? `<img src="${itemIcon('tanque_o2')}">×${s.o2Tanks} <kbd>T</kbd>` : '';
    }

    // plataforma (bem discreto, abaixo do radar)
    const ePct = s.energyCap > 0 ? s.energy / s.energyCap : 0;
    this.q('.station').innerHTML = `<span>⚡<i><b style="width:${ePct * 100}%;background:${s.powerRatio < 0.5 ? 'var(--bad)' : '#ffd23f'}"></b></i></span><span>O₂<i><b style="width:${(s.oxygen / s.oxygenCap) * 100}%;background:#38bdf8"></b></i></span>`;

    // alerta central só em perigo real
    const alert = this.q('.alert');
    const outside = !s.pressurized;
    const storm = g.weather.alertText();
    const o2 = outside ? `FORA DA PELÍCULA DE OXIGÊNIO · ${Math.ceil(s.suitO2)} s` : '';
    alert.textContent = storm && o2 ? `${storm} · O₂ ${Math.ceil(s.suitO2)} s` : o2 || storm || (g.events.phase === 'warning' ? `Chuva de meteoros em ${Math.ceil(g.events.timer)} s` : '');
    alert.className = `alert ${outside || (storm && g.weather.phase === 'storm') ? 'bad' : 'warn'}`;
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
    const usable = cur?.kind === 'item' && ['tanque_o2', 'kit_medico', 'sinalizador', 'bolsa_termica'].includes(cur.id);
    nameEl.textContent = cur ? (cur.kind === 'tool' ? TOOL_INFO[cur.id as ToolId].nome : `${ITEMS[cur.id]?.nome ?? ''}${usable ? (TOUCH ? ' · toque em Ação para usar' : ' · clique para usar') : ''}`) : g.tools.emptyHand ? (TOUCH ? 'Mão vazia · toque de novo no espaço para pegar' : 'Mão vazia · H ou o mesmo número pega de volta') : '';
    nameEl.style.opacity = this.slotNameT > 0 ? '1' : '0';

    // jogo em grupo
    const party = this.q('.party');
    if (g.net) {
      const peers = [...g.net.peers.values()].map((p) => `<span style="color:#${p.look.suit.toString(16).padStart(6, '0')}">●</span> ${p.look.name}${p.pilot ? ' (no leme)' : ''}`).join(' · ');
      party.innerHTML = `<b>Sala ${g.net.room}</b> · ${g.net.playerCount}/${MAX_PLAYERS} · ${g.net.isHost ? 'você hospeda' : 'convidado'}${peers ? ' · ' + peers : ` · ${g.net.status}`}`;
      party.style.display = 'block';
    } else party.style.display = 'none';

    // bússola (pilotando ou em movimento)
    const nav = g.nav;
    const comp = this.q('.compass');
    if (nav.piloting || nav.speed > 0.3 || nav.autopilot || nav.cruise > 0 || g.descent.busy || nav.gravityPull() > 0) {
      const pos = g.platform.group.position;
      const heading = g.player.yaw;
      const used: number[] = [];
      const targets = [
        ...PLANETS.map((p) => ({ id: p.id, nome: `● ${p.nome}`, center: p.pos, planet: p as PlanetDef | null })),
        ...REGIONS.filter((r) => r.id !== nav.region.id || nav.region.radius === 0).map((r) => ({ id: r.id, nome: r.nome, center: r.center, planet: null as PlanetDef | null })),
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
        // planeta: distância até o chão dele (a mesma do altímetro), não até o centro
        const km = r.planet ? Math.max(0, spaceAltitude(pos, r.planet)) : Math.hypot(dx, dz);
        return `<div class="mark ${signal ? 'signal' : ''} ${r.planet ? 'planet' : ''} ${nav.autopilot?.id === r.id ? 'route' : ''}" style="left:${left}%;top:${2 + row * 26}px"><b>${signal ? '◆ Sinal: Arca Lumen' : r.nome}</b>${km > 2000 ? (km / 1000).toFixed(1) + ' km' : Math.round(km) + ' m'}</div>`;
      }).join('');
      const auto = nav.cruise > 0 ? `<b class="auto">Automático ${Math.round(nav.cruise * 100)}%</b> · ` : '';
      const d = g.descent;
      const near = !nav.nearPlanet ? '' : nav.gravityPull() > 0
        ? `<b class="land">${nav.nearPlanet.nome} está puxando a plataforma · descida automática em ${Math.max(0, Math.round(nav.planetAlt - ENTRY_ALT))} m</b> · `
        : `<b class="land">${nav.nearPlanet.nome}: descida automática em ${Math.max(0, Math.round(nav.planetAlt - ENTRY_ALT))} m · siga em frente</b> · `;
      const action = d.phase === 'landing' ? `<b class="land">Pouso automático em ${d.planet?.nome ?? ''}</b> · `
        : d.busy ? `<b class="land">Descida automática em ${d.planet?.nome ?? ''}</b> · `
        : !nav.piloting ? (nav.autopilot ? `${near}Piloto automático → ${nav.autopilot.nome} · ` : near + auto)
        : nav.landed ? `Pousado em ${g.surface.planet!.nome} · <kbd>P</kbd> decolar · <kbd>E</kbd> soltar o leme · `
        : `${near}${auto}<kbd>R</kbd> ${nav.cruise > 0 ? 'desligar automático' : 'automático'} · <kbd>M</kbd> mapa · ${TOUCH ? `joystick: ${nav.cruise > 0 ? 'potência' : 'acelerar'} e virar` : `<kbd>W</kbd>/<kbd>S</kbd> ${nav.cruise > 0 ? 'potência' : 'acelerar'} · <kbd>A</kbd>/<kbd>D</kbd> virar`} · <kbd>E</kbd> soltar · `;
      const n = nav.thrusters();
      const total = g.platform.count('propulsor');
      const engines = nav.piloting && !nav.landed ? ` · ${n}${total > n ? `/${total}` : ''} propulsor${total === 1 ? '' : 'es'}${total > n ? ' <span class="bad">(sem fio)</span>' : ''} · máx. ${nav.maxSpeed(1, false).toFixed(1)} m/s` : '';
      comp.innerHTML = `${marks}<div class="speed">${action}${nav.landed ? '' : `${nav.speed.toFixed(1)} m/s${d.inAtmosphere ? '' : ` · ${nav.region.nome}`}${engines}`}</div>`;
      comp.style.display = 'block';
    } else comp.style.display = 'none';
    this.updateAltimeter();
  }

  /** Altímetro: perto de um planeta e durante a descida (escala de 0 a 600 m). */
  private updateAltimeter() {
    const g = this.game;
    const d = g.descent;
    const el = this.q('.altimeter');
    const alt = d.busy ? d.altitude : g.nav.nearPlanet && g.nav.planetAlt < 1500 ? g.nav.planetAlt : null;
    if (alt === null) { el.style.display = 'none'; return; }
    el.style.display = 'block';
    const k = (v: number) => `${Math.min(100, (v / 600) * 100)}%`;
    (el.querySelector('b') as HTMLElement).textContent = `${Math.max(0, Math.round(alt))} m`;
    (el.querySelector('.alt-bar i') as HTMLElement).style.height = k(Math.max(0, alt));
    (el.querySelector('.m100') as HTMLElement).style.bottom = k(100);
    (el.querySelector('span') as HTMLElement).innerHTML = d.phase === 'landing' ? 'pousando…'
      : d.covered ? 'entrando…'
      : d.busy ? `↓ ${Math.round(d.sinkRate)} m/s`
      : 'descida automática<br>aos 100 m';
    el.classList.toggle('landing', d.phase === 'landing');
  }
}
