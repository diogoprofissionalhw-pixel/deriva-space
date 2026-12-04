import type { Game } from '../core/Game';
import { bus } from '../core/EventBus';
import { ECO_LINES, MEMORY_REVEALS, type EcoTrigger } from './dialogue';
import { LOGS, type VoiceLog } from './logs';
import { TOUCH } from '../core/device';

interface Line { speaker: string; text: string; glitch: number; color: string }

/** Objetivos do Ato 1, avaliados continuamente. */
const OBJECTIVES: { text: string; done: (g: Game) => boolean }[] = [
  { text: TOUCH ? 'Mire numa sucata e toque em Lançar para puxá-la com a corda' : 'Mire numa sucata e clique para puxá-la com a corda', done: (g) => g.eco.flags.has('firstScrap') },
  { text: 'Fabrique placas no Fabricador Básico [E]', done: (g) => g.inventory.has('placa') || g.platform.cells.size > 11 },
  { text: 'Construa uma rede coletora na borda da plataforma [B → Q]', done: (g) => g.platform.count('rede') > 0 },
  { text: 'Construa um painel solar [B]', done: (g) => g.platform.count('painel_solar') > 0 },
  { text: 'Ligue o painel solar à cápsula com um fio [martelo → Q → Fio de energia]', done: (g) => g.platform.poweredCount('painel_solar') > 0 },
  { text: 'Construa um tanque de algas (precisa de gelo e água)', done: (g) => g.platform.count('tanque_algas') > 0 },
  { text: 'Construa um leme e um propulsor e ligue o propulsor com fio [B → Q]', done: (g) => g.platform.count('leme') > 0 && g.platform.poweredCount('propulsor') > 0 },
  { text: 'Assuma o leme [E] e navegue até a Nuvem de Gelo', done: (g) => g.nav.visited.size > 1 },
  { text: 'No leme, abra o mapa [M] e viaje até o planeta Cinza', done: (g) => g.surface.active || g.eco.flags.has('landed') },
  { text: 'Fabrique o scanner e complete um fragmento', done: (g) => g.eco.flags.has('fragmentComplete') },
  { text: 'Construa a Estação de Fusão', done: (g) => g.platform.count('fusao') > 0 },
  { text: 'Construa o Fabricador Avançado', done: (g) => g.platform.count('fabricador_av') > 0 },
  { text: 'Construa o motor de ionização e siga o sinal da Arca Lumen', done: (g) => g.platform.count('motor_ion') > 0 },
];

/**
 * ECO: a IA danificada da cápsula. Começa repetindo avisos de sistema
 * (texto em maiúsculas, corrompido) e recupera memória/personalidade
 * conforme Kael avança.
 */
export class Eco {
  memory = 0;
  readonly maxMemory = MEMORY_REVEALS.length - 1;
  flags = new Set<string>();
  logsFound: string[] = [];
  objectiveIndex = 0;
  private queue: Line[] = [];
  private current: Line | null = null;
  private shown = 0;
  private hold = 0;
  private box = document.createElement('div');
  private objective = document.createElement('div');
  private lastSay: Record<string, number> = {};

  constructor(private game: Game) {
    this.box.className = 'eco panel';
    this.box.style.display = 'none';
    this.objective.className = 'objective';
    document.body.append(this.box, this.objective);

    bus.on('itemGained', ({ id }) => {
      if (id === 'sucata') { this.once('firstScrap'); if (this.flags.has('firstScrap')) { this.once('hookCrafted'); this.milestone('hook'); } }
      if (id === 'nucleo') this.once('coreOre');
    });
    bus.on('built', ({ moduleId }) => {
      this.once('firstModule'); this.milestone('module');
      if (moduleId === 'fabricador_av') this.once('advanced');
    });
    bus.on('meteorCaptured', () => this.meteorMilestone());
    bus.on('scanned', ({ complete }) => { if (complete) { this.once('fragmentComplete'); this.milestone('fragment'); } });
    bus.on('moduleDestroyed', () => this.say('moduleLost', 20));
    bus.on('playerDied', () => this.say('death', 5));
    bus.on('showerWarning', () => this.say('showerWarning'));
    bus.on('showerStart', () => this.say('showerStart'));
    bus.on('showerEnd', () => { this.once('showerEnd'); this.milestone('shower'); });
    bus.on('logFound', () => this.playNextLog());
    bus.on('regionEntered', ({ regionId }) => {
      const lines: Record<string, string> = {
        gelo: 'Nuvem de Gelo. Muita água congelada aqui, Kael. Os tanques de algas vão agradecer.',
        meteoros: 'Cuidado. A densidade de rochas aqui é absurda. Mantenha o radar à vista.',
        cemiterio: 'O Cemitério de Naves... Reconheço algumas dessas silhuetas. Naves da frota da Aurora. Escaneie tudo.',
        morta: 'Os sensores... não há nada atrás de nós. Nem estrelas. A energia está oscilando.',
        anel: 'O Anel Fantasma. O sinal da Arca Lumen vem daqui. Eu... eu já estive aqui antes.',
      };
      if (lines[regionId]) this.push('ECO', lines[regionId], this.glitch * 0.5, '#00e5ff');
      this.milestone(`region:${regionId}`);
    });
  }

  /** Mineração com laser também conta como primeiro meteoro. */
  meteorMilestone() {
    if (this.flags.has('firstMeteor')) return;
    this.once('firstMeteor');
    this.milestone('meteor');
  }

  /** Nível de corrupção do texto: 1 = totalmente corrompido, 0 = limpo. */
  get glitch() { return Math.max(0, 1 - this.memory / 3) * 0.35; }

  private variant(trigger: EcoTrigger) {
    const opts = ECO_LINES[trigger];
    return opts[Math.min(this.memory >= 3 ? 2 : this.memory >= 1 ? 1 : 0, opts.length - 1)];
  }

  /** Fala com intervalo mínimo (s) entre repetições do mesmo gatilho. */
  say(trigger: EcoTrigger, cooldown = 60) {
    const now = this.game.time;
    if (now - (this.lastSay[trigger] ?? -1e9) < cooldown) return;
    this.lastSay[trigger] = now;
    this.push('ECO', this.variant(trigger), this.glitch, '#00e5ff');
  }

  once(trigger: EcoTrigger) {
    if (this.flags.has(trigger)) return;
    this.flags.add(trigger);
    this.say(trigger, 0);
  }

  /** Cada marco novo recupera um nível de memória (em qualquer ordem). */
  milestone(key: string) {
    if (this.flags.has(`mem:${key}`) || this.memory >= this.maxMemory) return;
    this.flags.add(`mem:${key}`);
    this.memory++;
    this.push('ECO', MEMORY_REVEALS[this.memory], 0, '#c084fc');
  }

  /** Convidado: só mostra falas vindas de quem hospeda. */
  passive = false;
  /** Primeiro nome do personagem (substitui "Kael" nas falas). */
  playerName = 'Kael';

  push(speaker: string, text: string, glitch: number, color: string, fromNet = false) {
    // a ECO não fala mais na tela (pedido do jogador); objetivos, memória e gravações de voz continuam
    if (speaker === 'ECO') return;
    if (this.passive && !fromNet) return;
    if (!fromNet && speaker === 'ECO') this.game.net?.shareEco(text, color);
    text = text.replace(/\bKael\b/g, this.playerName);
    this.queue.push({ speaker, text, glitch, color });
  }

  playNextLog() {
    const log: VoiceLog | undefined = LOGS.find((l) => !this.logsFound.includes(l.id));
    if (!log) return;
    this.logsFound.push(log.id);
    this.say('logFound', 0);
    this.push(`🎙 ${log.autor}`, log.texto, 0, '#ffb020');
    if (log.id === 'log4' || log.id === 'log6') this.milestone(log.id);
  }

  pendingLogs() { return LOGS.length - this.logsFound.length; }

  /** Corrompe texto: caracteres trocados e sílabas repetidas. */
  private corrupt(text: string, amount: number) {
    if (amount <= 0) return text;
    return text.split('').map((ch) => (ch !== ' ' && Math.random() < amount * 0.25 ? (Math.random() < 0.5 ? '█' : ch + ch) : ch)).join('');
  }

  update(dt: number) {
    // gatilhos contextuais
    if (!this.passive) this.triggers();
    this.updateDialog(dt);
  }

  private triggers() {
    const g = this.game;
    if (g.time > 4) this.once('intro');
    if (g.meteors.list.some((m) => m.threat && m.impactIn < 15)) this.say('meteorThreat', 90);
    if (!g.survival.pressurized && g.survival.suitO2 < 20) this.say('lowO2', 30);
    if (g.time > 45 && !this.flags.has('firstScrap')) this.say('tipHook', 90);
    if (g.survival.capsuleHealth < 0.7 && g.platform.count('tanque_algas') === 0) this.say('tipAlgae', 180);
    if (!g.inventory.has('scanner') && g.time > 420) this.say('tipScanner', 240);

  }

  private updateDialog(dt: number) {
    const g = this.game;
    // caixa de diálogo com efeito de digitação
    if (!this.current && this.queue.length) {
      this.current = this.queue.shift()!;
      this.current.text = this.corrupt(this.current.text, this.current.glitch);
      this.shown = 0;
      this.hold = 0;
      this.box.style.display = 'block';
    }
    if (this.current) {
      const c = this.current;
      if (this.shown < c.text.length) this.shown = Math.min(c.text.length, this.shown + dt * 55);
      else this.hold += dt;
      const mem = Math.round((this.memory / this.maxMemory) * 100);
      this.box.innerHTML = `<div class="eco-head" style="color:${c.color}">${c.speaker}${c.speaker === 'ECO' ? ` <span class="mem">memória ${mem}%</span>` : ''}</div><div class="eco-text">${c.text.slice(0, Math.floor(this.shown))}<span class="caret">▌</span></div>`;
      if (this.hold > Math.max(3.5, c.text.length / 25)) {
        this.current = null;
        if (!this.queue.length) this.box.style.display = 'none';
      }
    }

    // objetivos
    while (!this.passive && this.objectiveIndex < OBJECTIVES.length && OBJECTIVES[this.objectiveIndex].done(g)) this.objectiveIndex++;
    const obj = OBJECTIVES[this.objectiveIndex];
    this.objective.innerHTML = obj ? `<span>OBJETIVO</span> ${obj.text}` : '<span>OBJETIVO</span> Ato 1 concluído — navegação em desenvolvimento';
  }
}
