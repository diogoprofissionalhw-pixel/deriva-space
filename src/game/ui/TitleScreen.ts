import type { Game } from '../core/Game';
import { Save, type SaveSlot } from '../core/Save';
import { startVesperPack } from '../resources/vesperPack';
import { config, setConfig, onConfig } from '../core/Settings';
import { createCharacter } from './CharacterCreator';
import { defaultAppearance, type Appearance } from '../player/Avatar';
import { NetSession } from '../net/NetSession';
import { playOpening } from './Opening';
import { settingsForm } from './SettingsPanel';
import { itemIcon } from './icons';
import { Ambience } from './Ambience';
import { music } from './Music';
import { TOUCH } from '../core/device';
import { PLANETS, type PlanetDef } from '../world/planets';

const FEATURES: [icon: string, title: string, text: string][] = [
  ['gancho', 'Pesque destroços', 'Lance o gancho e puxe sucata, cabos e suprimentos.'],
  ['martelo', 'Construa sua base', 'Placas, módulos e fios de energia, peça por peça.'],
  ['nucleo', 'Pouse em planetas', 'Pilote a plataforma até mundos de gelo, rocha e selva.'],
  ['gravador', 'Descubra a verdade', 'O que derrubou a Aurora? As gravações sabem.'],
];

const CONTROLS = `
  <div><kbd>W A S D</kbd> andar · <kbd>Espaço</kbd> pular</div><div><kbd>Clique</kbd> lançar o gancho</div>
  <div><kbd>1–0</kbd> / <kbd>Roda</kbd> barra de itens</div><div><kbd>H</kbd> mão vazia</div><div><kbd>B</kbd> martelo · <kbd>Q</kbd> peças</div>
  <div><kbd>E</kbd> usar / assumir o leme</div><div><kbd>Tab</kbd> inventário · <kbd>F</kbd> comer</div>
  <div><kbd>R</kbd> no leme: navegação automática</div><div><kbd>M</kbd> no leme: mapa estelar</div>
  <div><kbd>Esc</kbd> menu e configurações</div><div><kbd>Shift</kbd> correr</div>
  <div><kbd>T</kbd> ar de um tanque do cinto</div><div><kbd>Tab</kbd> arraste itens, tanques e armaduras</div>
  <div><kbd>C</kbd> agachar (passos sem barulho)</div>`;

/** No celular: joystick e botões na tela. */
const TOUCH_CONTROLS = `
  <div><b>Joystick</b> (lado esquerdo): andar · até o fim corre</div><div><b>Arraste</b> no lado direito: olhar</div>
  <div><b>Ação</b>: gancho, ferramenta ou construir</div><div><b>Pular</b> e <b>E</b> (usar o que está na mira)</div>
  <div>Toque na <b>barra de itens</b> para trocar</div><div><b>Mochila</b>: inventário · <b>Construir</b>: martelo</div>
  <div>As teclas das dicas (<kbd>Q</kbd> <kbd>R</kbd> <kbd>M</kbd>…) são tocáveis</div><div><b>☰ Menu</b>: pausa e configurações</div>
  <div><b>Agachar</b> (num planeta): passos sem barulho</div>`;

function playTime(sec: number) {
  const m = Math.floor(sec / 60);
  if (m < 1) return 'menos de 1 min de jogo';
  const h = Math.floor(m / 60);
  return h ? `${h} h ${m % 60} min de jogo` : `${m} min de jogo`;
}

/** "hoje às 14:32", "ontem às 09:10", "12/11 às 18:00". */
function savedAt(ms: number) {
  const d = new Date(ms);
  const now = new Date();
  const hm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  if (diff === 0) return `hoje às ${hm}`;
  if (diff === 1) return `ontem às ${hm}`;
  const date = d.toLocaleDateString('pt-BR', d.getFullYear() === now.getFullYear() ? { day: '2-digit', month: '2-digit' } : { day: '2-digit', month: '2-digit', year: 'numeric' });
  return `${date} às ${hm}`;
}

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const pieces = (n: number) => `${n} ${n === 1 ? 'peça' : 'peças'}`;
const ICON_EDIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
const ICON_TRASH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>';

function saveRow(s: SaveSlot, latest: boolean) {
  const thumb = s.thumb && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(s.thumb) ? `<img src="${s.thumb}" alt="">` : '';
  return `<div class="sv-row" data-id="${esc(s.id)}">
    <button class="sv-thumb" data-sv="play" title="Jogar">${thumb}</button>
    <div class="sv-info">
      <div class="sv-name"><b>${esc(s.name)}</b>${latest ? '<i class="sv-tag">último</i>' : ''}${s.duo ? '<i class="sv-tag">em grupo</i>' : ''}</div>
      <small>${playTime(s.time)} · ${pieces(s.pieces)}${s.planet ? ` · em ${esc(s.planet)}` : ''}</small>
      <small>salvo ${savedAt(s.updated)}</small>
    </div>
    <div class="sv-actions">
      <button class="sv-play" data-sv="play">Jogar</button>
      <button class="sv-icon" data-sv="rename" title="Renomear">${ICON_EDIT}</button>
      <button class="sv-icon del" data-sv="delete" title="Apagar">${ICON_TRASH}</button>
      <div class="sv-confirm"><span>Apagar para sempre?</span><button class="danger" data-sv="yes">Apagar</button><button data-sv="no">Não</button></div>
    </div>
  </div>`;
}

/**
 * Tela inicial: a câmera gira em volta da plataforma (cena de verdade do jogo),
 * menu à esquerda e som ambiente. Ao começar, escurece,
 * troca para a primeira pessoa e clareia.
 */
export function showTitle(game: Game) {
  game.cinematic = true;
  document.body.classList.add('title-mode');
  const ambience = new Ambience();
  if (config.ambience) ambience.start();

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
        <b>sozinho ou com até 3 amigos</b>.</p>
      <nav class="ts-menu"></nav>
      <div class="ts-panel saves" hidden>
        <div class="ts-panel-title">Jogos salvos</div>
        <div class="sv-list"></div>
        <div class="sv-foot"><button class="link ts-back">voltar</button><span class="muted">guardados neste navegador</span><button class="sv-new">+ Novo jogo</button></div>
      </div>
      <div class="ts-panel lobby" hidden>
        <div class="ts-panel-title">Jogar junto · até 4 pessoas</div>
        <div class="lobby-row"><button id="host">Criar sala</button><span class="host-save"></span></div>
        <div class="lobby-row"><input id="code" maxlength="6" placeholder="CÓDIGO"><button id="join">Entrar na sala</button></div>
        <div class="muted lobby-note">Cada jogador tem o próprio inventário (guardado no jogo de quem hospeda, pelo nome). Para dar itens a alguém, use um mini baú.</div>
        ${supabase ? '<div class="muted">Conexão: Supabase Realtime</div>' : `<details><summary class="muted">Servidor (opcional)</summary>
          <input id="server" placeholder="ws://seu-servidor:8787" style="width:100%">
          <div class="muted" style="margin-top:4px">Sem servidor, o jogo em grupo funciona entre abas deste navegador (para testar). Para jogar de computadores diferentes, rode <kbd>npm run server</kbd> ou publique com Supabase.</div></details>`}
        <button class="link ts-back">voltar</button>
      </div>
      <div class="ts-panel howto" hidden>
        <div class="ts-panel-title">Como jogar</div>
        <p class="muted">Fique sempre dentro da película de oxigênio e não caia da borda. Puxe destroços com o gancho,
          fabrique peças, ligue os módulos à cápsula com fios de energia e, no leme, leve a plataforma até os planetas.</p>
        <div class="keys">${TOUCH ? TOUCH_CONTROLS : CONTROLS}</div>
        <button class="link ts-back">voltar</button>
      </div>
    </div>
    <div class="ts-feats">
      ${FEATURES.map(([icon, t, d]) => `<div class="ts-feat"><img src="${itemIcon(icon)}" alt=""><div><b>${t}</b><span>${d}</span></div></div>`).join('')}
    </div>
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

  // ── menu: o último jogo em "Continuar" e um botão para ver todos ──
  const menu = $('.ts-menu');
  const renderMenu = () => {
    const saves = Save.list();
    const last = saves[0];
    menu.innerHTML = `
      ${last ? `<button id="continue" class="primary"><b>Continuar</b><small>${esc(last.name)} · ${playTime(last.time)} · ${pieces(last.pieces)}</small></button>
        <button id="saves"><b>Jogos salvos</b><small>${saves.length} ${saves.length === 1 ? 'jogo' : 'jogos'} · carregar, renomear ou apagar</small></button>` : ''}
      <button id="new"${last ? '' : ' class="primary"'}><b>${last ? 'Novo jogo' : 'Jogar sozinho'}</b><small>acorde na cápsula 7${last ? ' · os outros jogos ficam guardados' : ''}</small></button>
      <button id="duo"><b>Jogar junto</b><small>até 4 pessoas no mesmo mundo · crie uma sala ou entre com um código</small></button>
      <button id="config"><b>Configurações</b></button>
      <button id="howto"><b>Como jogar</b></button>
      <button id="replay"><b>Ver a abertura</b></button>`;
  };
  renderMenu();

  // ── painéis (jogos salvos, dupla, configurações, como jogar) ──
  let current: HTMLElement | null = null;
  const openPanel = (p: HTMLElement) => { menu.hidden = true; el.classList.add('panel-open'); p.hidden = false; current = p; };
  const closePanel = () => {
    if (current) { if (current.classList.contains('settings')) current.remove(); else current.hidden = true; }
    current = null;
    // a lista pode ter mudado (apagou ou renomeou): monta de novo, sem repetir a animação de entrada
    menu.classList.add('ready');
    renderMenu();
    menu.hidden = false;
    el.classList.remove('panel-open');
  };
  for (const b of el.querySelectorAll('.ts-back')) b.addEventListener('click', closePanel);

  const savesPanel = $('.saves');
  const renderSaves = () => {
    const saves = Save.list();
    if (!saves.length) { closePanel(); return; }
    $('.sv-list').innerHTML = saves.map((s, i) => saveRow(s, i === 0)).join('');
  };
  const renameRow = (row: HTMLElement, id: string) => {
    const name = row.querySelector('.sv-name') as HTMLElement;
    const old = name.querySelector('b')?.textContent ?? '';
    name.innerHTML = '<input maxlength="32">';
    const input = name.querySelector('input')!;
    input.value = old;
    input.focus();
    input.select();
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      if (ok && input.value.trim()) Save.rename(id, input.value);
      renderSaves();
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') finish(true);
      if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
  };
  savesPanel.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('.sv-new')) { void newGame(); return; }
    const b = t.closest<HTMLButtonElement>('button[data-sv]');
    const row = t.closest<HTMLElement>('.sv-row');
    const id = row?.dataset.id;
    if (!b || !row || !id) return;
    switch (b.dataset.sv) {
      case 'play': void begin({ slot: id, look: defaultAppearance() }); break;
      case 'rename': renameRow(row, id); break;
      case 'delete':
        for (const r of savesPanel.querySelectorAll('.sv-row.confirm')) r.classList.remove('confirm');
        row.classList.add('confirm');
        break;
      case 'no': row.classList.remove('confirm'); break;
      case 'yes': Save.remove(id); renderSaves(); break;
    }
  });

  /** Lista de mundos para hospedar: novo ou um dos salvos (o último já vem marcado). */
  const fillHostSave = () => {
    const saves = Save.list();
    $('.host-save').innerHTML = saves.length
      ? `<label class="muted">mundo <select id="hostSave">${saves.map((s, i) => `<option value="${esc(s.id)}"${i ? '' : ' selected'}>${esc(s.name)} · ${playTime(s.time)}</option>`).join('')}<option value="">novo jogo</option></select></label>`
      : '';
  };

  menu.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    switch (b.id) {
      case 'continue': { const last = Save.latest(); if (last) void begin({ slot: last.id, look: defaultAppearance() }); break; }
      case 'saves': renderSaves(); openPanel(savesPanel); break;
      case 'new': void newGame(); break;
      case 'duo': fillHostSave(); openPanel($('.lobby')); break;
      case 'howto': openPanel($('.howto')); break;
      case 'config': {
        const form = settingsForm(closePanel);
        form.classList.add('ts-panel');
        menu.after(form);
        openPanel(form);
        break;
      }
      case 'replay': {
        const wasOn = ambience.playing;
        ambience.stop(400);
        await playOpening();
        if (wasOn && config.ambience && el.isConnected) ambience.start();
        break;
      }
    }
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

  /** `slot`: jogo salvo a carregar (null = jogo novo, que vira um save novo). */
  async function begin(opts: { slot: string | null; look: Appearance; net?: { role: 'host' | 'guest'; room: string }; test?: PlanetDef }) {
    const server = (document.getElementById('server') as HTMLInputElement | null)?.value.trim() ?? '';
    ambience.stop(900);
    await dark(true, opts.net ? 'Conectando à sala…' : '');
    const slot = opts.slot;
    if (slot) {
      // o chão e os bichos de Vesper são montados uma vez só, ao carregar: o pacote 2.0 tem de chegar antes
      if (Save.landedOn(slot) === 'vesper') {
        const label = curtain.textContent;
        curtain.textContent = 'Carregando Vesper…';
        const slow = setTimeout(() => { curtain.textContent = 'A conexão está lenta, ainda carregando Vesper…'; }, 15_000);
        await startVesperPack();
        clearTimeout(slow);
        curtain.textContent = label;
      }
      // save danificado ou de outra versão: avisa em vez de abrir um jogo novo no lugar
      let ok: boolean | null;
      try { ok = Save.read(game, slot); } catch (e) { console.error(e); ok = null; }
      if (!ok) {
        const name = Save.list().find((s) => s.id === slot)?.name;
        const text = `Não foi possível abrir ${name ? `"${esc(name)}"` : 'este jogo'}: o arquivo salvo está danificado ou é de outra versão. Ele continua guardado neste navegador.`;
        await dark(false);
        curtain.remove();
        if (ok === false) { if (config.ambience) ambience.start(); alertBox(text, false); } // nada mudou: fica no menu
        else { try { sessionStorage.setItem('deriva.skipOpening', '1'); } catch { /* sem sessionStorage */ } alertBox(text); } // leu pela metade: recarrega
        return;
      }
      game.lastSaveAt = performance.now();
    }
    el.remove();
    document.body.classList.remove('title-mode');
    game.cinematic = false;
    game.setAppearance(opts.look);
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
    // atalho de teste: já pousado no planeta e sem salvar (não cria jogo salvo)
    if (opts.test) game.land(opts.test, true);
    else if (!game.net?.isGuest) {
      const id = slot ?? Save.newId();
      game.enableAutosave((g) => Save.write(g, id));
    }
    // trilha do jogo: começa depois de alguns segundos de silêncio
    music.danger = () => game.danger;
    music.start(7);
    // um quadro em primeira pessoa antes de clarear
    requestAnimationFrame(() => { curtain.textContent = ''; void dark(false).then(() => curtain.remove()); });
  }

  /** Aviso com "Voltar": recarrega a página ou, com `reload` falso, só fecha (o menu continua lá). */
  function alertBox(text: string, reload = true) {
    const box = document.createElement('div');
    box.className = 'overlay';
    box.innerHTML = `<div class="box panel"><p>${text}</p><button>Voltar</button></div>`;
    box.querySelector('button')!.addEventListener('click', () => (reload ? location.reload() : box.remove()));
    document.body.appendChild(box);
  }

  const roomCode = () => Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('');
  const character = async (subtitle?: string) => {
    el.style.display = 'none';
    const look = await createCharacter(subtitle);
    el.style.display = '';
    return look;
  };

  async function newGame() { void begin({ slot: null, look: await character() }); }
  $('#host').addEventListener('click', async () => {
    const room = roomCode();
    const slot = (document.getElementById('hostSave') as HTMLSelectElement | null)?.value || null;
    const look = await character(`Sala <b>${room}</b> — passe este código para até 3 amigos`);
    void begin({ slot, look, net: { role: 'host', room } });
  });
  $('#join').addEventListener('click', async () => {
    const input = $<HTMLInputElement>('#code');
    const room = input.value.trim().toUpperCase();
    if (room.length < 4) { input.focus(); return; }
    const look = await character(`Entrando na sala <b>${room}</b>`);
    void begin({ slot: null, look, net: { role: 'guest', room } });
  });

  // ?teste=hydra (ou cinza, vesper): pula o menu e começa um jogo de teste já pousado lá
  const test = PLANETS.find((p) => p.id === new URLSearchParams(location.search).get('teste'));
  if (test) void begin({ slot: null, look: defaultAppearance(), test });
}
