import type { Game } from '../core/Game';
import { Save } from '../core/Save';
import { config, setConfig, onConfig } from '../core/Settings';
import { createCharacter } from './CharacterCreator';
import { defaultAppearance, type Appearance } from '../player/Avatar';
import { NetSession } from '../net/NetSession';
import { playOpening } from './Opening';
import { settingsForm } from './SettingsPanel';
import { itemIcon } from './icons';
import { Ambience } from './Ambience';

/** Transmissões da ECO que passam na tela inicial (no tom das falas do jogo). */
const TRANSMISSIONS = [
  'ALERTA. CÁPSULA 7 — INTEGRIDADE 41%. PELÍCULA DE OXIGÊNIO: ATIVA.',
  'Material à deriva a 30 metros. O gancho alcança.',
  'Sinal de socorro enviado. Nenhuma resposta da Estação Aurora.',
  'Três planetas ao alcance dos propulsores: Cinza, Hydra e Vesper.',
  'Gravações da tripulação flutuam pelo cinturão. Alguém sabia o que ia acontecer.',
  'Os meteoros são o nosso mar, Kael. Precisamos aprender a pescar.',
  'Sinal fraco além do cinturão. Origem: desconhecida.',
];

const FEATURES: [icon: string, title: string, text: string][] = [
  ['gancho', 'Pesque destroços', 'Lance o gancho e puxe sucata, cabos e suprimentos.'],
  ['martelo', 'Construa sua base', 'Placas, módulos e fios de energia, peça por peça.'],
  ['nucleo', 'Pouse em planetas', 'Pilote a plataforma até mundos de gelo, rocha e selva.'],
  ['gravador', 'Descubra a verdade', 'O que derrubou a Aurora? As gravações sabem.'],
];

const CONTROLS = `
  <div><kbd>W A S D</kbd> andar · <kbd>Espaço</kbd> pular</div><div><kbd>Clique</kbd> lançar o gancho</div>
  <div><kbd>1–0</kbd> / <kbd>Roda</kbd> barra de itens</div><div><kbd>B</kbd> martelo · <kbd>Q</kbd> peças</div>
  <div><kbd>E</kbd> usar / assumir o leme</div><div><kbd>Tab</kbd> inventário · <kbd>F</kbd> comer</div>
  <div><kbd>R</kbd> no leme: navegação automática</div><div><kbd>M</kbd> no leme: mapa estelar</div>
  <div><kbd>Esc</kbd> menu e configurações</div><div><kbd>Shift</kbd> correr</div>`;

function playTime(sec: number) {
  const m = Math.floor(sec / 60);
  if (m < 1) return 'menos de 1 min de jogo';
  const h = Math.floor(m / 60);
  return h ? `${h} h ${m % 60} min de jogo` : `${m} min de jogo`;
}

/**
 * Tela inicial: a câmera gira em volta da plataforma (cena de verdade do jogo),
 * menu à esquerda, transmissões da ECO e som ambiente. Ao começar, escurece,
 * troca para a primeira pessoa e clareia.
 */
export function showTitle(game: Game) {
  game.cinematic = true;
  document.body.classList.add('title-mode');
  const ambience = new Ambience();
  if (config.ambience) ambience.start();

  const save = Save.summary();
  const supabase = !!(window as unknown as { DERIVA_SUPABASE?: unknown }).DERIVA_SUPABASE;
  const el = document.createElement('div');
  el.className = 'title-screen';
  el.innerHTML = `
    <div class="ts-shade"></div>
    <button class="ts-sound" title="Som ambiente"></button>
    <div class="ts-left">
      <div class="ts-kicker"><i></i>Ano 2347 · Cinturão de Destroços Aurora</div>
      <h1 class="ts-logo">${[...'DERIVA'].map((c, i) => `<span style="--i:${i}">${c}</span>`).join('')}</h1>
      <p class="ts-tag">A Estação Aurora caiu. Você acordou numa cápsula presa a uma plataforma em ruínas,
        no meio do nada. Puxe destroços, construa, navegue entre planetas e descubra o que aconteceu,
        <b>sozinho ou em dupla</b>.</p>
      <nav class="ts-menu">
        ${save ? `<button id="continue" class="primary"><b>Continuar</b><small>${playTime(save.time)} · plataforma com ${save.pieces} peças${save.planet ? ` · pousado em ${save.planet}` : ''}</small></button>` : ''}
        <button id="new"${save ? '' : ' class="primary"'}><b>${save ? 'Novo jogo' : 'Jogar sozinho'}</b>${save ? '<small>começa do zero (substitui o jogo salvo)</small>' : '<small>acorde na cápsula 7</small>'}</button>
        <button id="duo"><b>Jogar em dupla</b><small>crie uma sala ou entre com um código</small></button>
        <button id="config"><b>Configurações</b></button>
        <button id="howto"><b>Como jogar</b></button>
        <button id="replay"><b>Ver a abertura</b></button>
      </nav>
      <div class="ts-panel lobby" hidden>
        <div class="ts-panel-title">Jogar em dupla</div>
        <div class="lobby-row"><button id="host">Criar sala</button>${save ? '<label class="muted"><input type="checkbox" id="useSave" checked> continuar meu jogo salvo</label>' : ''}</div>
        <div class="lobby-row"><input id="code" maxlength="6" placeholder="CÓDIGO"><button id="join">Entrar na sala</button></div>
        ${supabase ? '<div class="muted">Conexão: Supabase Realtime</div>' : `<details><summary class="muted">Servidor (opcional)</summary>
          <input id="server" placeholder="ws://seu-servidor:8787" style="width:100%">
          <div class="muted" style="margin-top:4px">Sem servidor, a dupla funciona entre abas deste navegador (para testar). Para jogar de computadores diferentes, rode <kbd>npm run server</kbd> ou publique com Supabase.</div></details>`}
        <button class="link ts-back">voltar</button>
      </div>
      <div class="ts-panel howto" hidden>
        <div class="ts-panel-title">Como jogar</div>
        <p class="muted">Fique sempre dentro da película de oxigênio e não caia da borda. Puxe destroços com o gancho,
          fabrique peças, ligue os módulos à cápsula com fios de energia e, no leme, leve a plataforma até os planetas.</p>
        <div class="keys">${CONTROLS}</div>
        <button class="link ts-back">voltar</button>
      </div>
    </div>
    <div class="ts-feats">
      ${FEATURES.map(([icon, t, d]) => `<div class="ts-feat"><img src="${itemIcon(icon)}" alt=""><div><b>${t}</b><span>${d}</span></div></div>`).join('')}
    </div>
    <aside class="ts-side">
      <div class="ts-radio"><div class="ts-radio-head"><i></i>Transmissão · ECO</div><div class="ts-radio-text"></div></div>
    </aside>
    <div class="ts-credits">Modelos 3D: Iceberg e Space engine — Poly by Google · Gold ore — Quaternius</div>`;
  document.body.appendChild(el);
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => el.querySelector(s) as T;

  // ── som ambiente ──
  const soundBtn = $<HTMLButtonElement>('.ts-sound');
  const syncSound = () => {
    soundBtn.classList.toggle('off', !config.ambience);
    soundBtn.innerHTML = `<span class="eq"><i></i><i></i><i></i><i></i></span>${config.ambience ? 'Som ligado' : 'Som desligado'}`;
  };
  syncSound();
  soundBtn.addEventListener('click', () => setConfig({ ambience: !config.ambience }));
  onConfig(() => {
    if (!el.isConnected) return;
    syncSound();
    if (config.ambience && !ambience.playing) ambience.start();
    if (!config.ambience && ambience.playing) ambience.stop(600);
  });

  // ── transmissões da ECO, digitadas ──
  const radio = $('.ts-radio-text');
  let line = Math.floor(Math.random() * TRANSMISSIONS.length);
  const type = () => {
    if (!el.isConnected) return;
    const text = TRANSMISSIONS[line % TRANSMISSIONS.length];
    line++;
    let i = 0;
    radio.classList.remove('out');
    const tick = () => {
      if (!el.isConnected) return;
      radio.textContent = text.slice(0, ++i);
      if (i < text.length) setTimeout(tick, 26);
      else setTimeout(() => { radio.classList.add('out'); setTimeout(type, 600); }, 4200);
    };
    tick();
  };
  setTimeout(type, 1400);

  // ── painéis (dupla, configurações, como jogar) ──
  const menu = $('.ts-menu');
  let current: HTMLElement | null = null;
  const openPanel = (p: HTMLElement) => { menu.hidden = true; el.classList.add('panel-open'); p.hidden = false; current = p; };
  const closePanel = () => {
    if (current) { if (current.classList.contains('settings')) current.remove(); else current.hidden = true; }
    current = null;
    menu.hidden = false;
    el.classList.remove('panel-open');
  };
  for (const b of el.querySelectorAll('.ts-back')) b.addEventListener('click', closePanel);
  $('#duo').addEventListener('click', () => openPanel($('.lobby')));
  $('#howto').addEventListener('click', () => openPanel($('.howto')));
  $('#config').addEventListener('click', () => {
    const form = settingsForm(closePanel);
    form.classList.add('ts-panel');
    menu.after(form);
    openPanel(form);
  });
  $('#replay').addEventListener('click', async () => {
    const wasOn = ambience.playing;
    ambience.stop(400);
    await playOpening();
    if (wasOn && config.ambience && el.isConnected) ambience.start();
  });

  // ── começar ──
  const curtain = document.createElement('div');
  curtain.className = 'ts-curtain';
  const dark = (on: boolean, text = '') => new Promise<void>((res) => {
    if (!curtain.isConnected) document.body.appendChild(curtain);
    curtain.textContent = text;
    void curtain.offsetWidth;
    curtain.classList.toggle('on', on);
    setTimeout(res, 450);
  });

  async function begin(opts: { load: boolean; look: Appearance; net?: { role: 'host' | 'guest'; room: string } }) {
    const server = (document.getElementById('server') as HTMLInputElement | null)?.value.trim() ?? '';
    ambience.stop(900);
    await dark(true, opts.net ? 'Conectando à sala…' : '');
    el.remove();
    document.body.classList.remove('title-mode');
    game.cinematic = false;
    game.setAppearance(opts.look);
    if (opts.load) { if (Save.read(game)) game.lastSaveAt = performance.now(); } else if (!opts.net || opts.net.role === 'host') Save.clear();
    if (opts.net) {
      const net = new NetSession(game, opts.net.role, opts.net.room, server, opts.look);
      try {
        await net.start();
      } catch (e) {
        await dark(false);
        curtain.remove();
        alertBox(`Não foi possível conectar: ${(e as Error).message}`);
        return;
      }
      game.attachNet(net);
    }
    game.paused = false;
    game.input.lock();
    if (!game.net?.isGuest) game.enableAutosave((g) => Save.write(g));
    // um quadro em primeira pessoa antes de clarear
    requestAnimationFrame(() => { curtain.textContent = ''; void dark(false).then(() => curtain.remove()); });
  }

  function alertBox(text: string) {
    const box = document.createElement('div');
    box.className = 'overlay';
    box.innerHTML = `<div class="box panel"><p>${text}</p><button onclick="location.reload()">Voltar</button></div>`;
    document.body.appendChild(box);
  }

  const roomCode = () => Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('');
  const character = async (subtitle?: string) => {
    el.style.display = 'none';
    const look = await createCharacter(subtitle);
    el.style.display = '';
    return look;
  };

  $('#continue')?.addEventListener('click', () => begin({ load: true, look: defaultAppearance() }));
  $('#new').addEventListener('click', async () => begin({ load: false, look: await character() }));
  $('#host').addEventListener('click', async () => {
    const room = roomCode();
    const useSave = (document.getElementById('useSave') as HTMLInputElement | null)?.checked ?? false;
    const look = await character(`Sala <b>${room}</b> — passe este código para a sua dupla`);
    begin({ load: useSave, look, net: { role: 'host', room } });
  });
  $('#join').addEventListener('click', async () => {
    const input = $<HTMLInputElement>('#code');
    const room = input.value.trim().toUpperCase();
    if (room.length < 4) { input.focus(); return; }
    const look = await character(`Entrando na sala <b>${room}</b>`);
    begin({ load: false, look, net: { role: 'guest', room } });
  });
}
