import './ui/style.css';
import { Game } from './core/Game';
import { Save } from './core/Save';
import { createCharacter } from './ui/CharacterCreator';
import { defaultAppearance, type Appearance } from './player/Avatar';
import { NetSession } from './net/NetSession';
import { loadModels } from './resources/models';
import { playOpening } from './ui/Opening';
import { config } from './core/Settings';
import { settingsForm } from './ui/SettingsPanel';

function boot(app: HTMLElement) {
  const game = new Game(app);
  game.paused = true;
  game.start();
  (window as unknown as { __game: Game }).__game = game;

  const hasSave = Save.has();
  const supabase = !!(window as unknown as { DERIVA_SUPABASE?: unknown }).DERIVA_SUPABASE;
  const intro = document.createElement('div');
  intro.className = 'overlay';
  intro.innerHTML = `<div class="box panel">
    <h1>DERIVA</h1>
    <p>Ano 2347. O Colapso Silencioso destruiu a Estação Aurora. Você acorda numa cápsula de emergência,
    presa a uma plataforma de reparo danificada, à deriva no Cinturão de Destroços Aurora.</p>
    <p style="color:#ffb020">Não saia da película de oxigênio. Não caia da borda.</p>
    <div class="menu-main">
      ${hasSave ? '<button id="continue">Continuar</button>' : ''}
      <button id="new">${hasSave ? 'Novo jogo' : 'Jogar sozinho'}</button>
      <button id="duo">Jogar em dupla</button>
      <button id="config">Configurações</button>
      <button id="replay" class="link">▶ Ver a abertura</button>
    </div>
    <div class="lobby" style="display:none">
      <div class="label">Jogar em dupla</div>
      <div class="lobby-row"><button id="host">Criar sala</button>${hasSave ? '<label class="muted"><input type="checkbox" id="useSave" checked> continuar meu jogo salvo</label>' : ''}</div>
      <div class="lobby-row"><input id="code" maxlength="6" placeholder="CÓDIGO"><button id="join">Entrar na sala</button></div>
      ${supabase ? '<div class="muted">Conexão: Supabase Realtime</div>' : `<details><summary class="muted">Servidor (opcional)</summary>
        <input id="server" placeholder="ws://seu-servidor:8787" style="width:100%">
        <div class="muted" style="margin-top:4px">Sem servidor, a dupla funciona entre abas deste navegador (para testar). Para jogar de computadores diferentes, rode <kbd>npm run server</kbd> ou publique com Supabase.</div></details>`}
      <button id="back" class="link">voltar</button>
    </div>
    <div class="keys">
      <div><kbd>WASD</kbd> andar · <kbd>Espaço</kbd> pular</div><div><kbd>Clique</kbd> lançar o gancho</div>
      <div><kbd>1-0</kbd>/<kbd>Roda</kbd> barra de itens</div><div><kbd>B</kbd> martelo · <kbd>Q</kbd> peças</div>
      <div><kbd>E</kbd> usar / assumir o leme</div><div><kbd>Tab</kbd> inventário · <kbd>F</kbd> comer</div>
    </div>
    <div class="muted" style="margin-top:14px;font-size:11px;opacity:.75">Modelos 3D: Iceberg e Space engine — Poly by Google · Gold ore — Quaternius</div>
  </div>`;
  document.body.appendChild(intro);
  const $ = (s: string) => intro.querySelector(s) as HTMLElement | null;

  async function begin(opts: { load: boolean; look: Appearance; net?: { role: 'host' | 'guest'; room: string } }) {
    const server = (document.getElementById('server') as HTMLInputElement | null)?.value.trim() ?? '';
    intro.remove();
    game.setAppearance(opts.look);
    if (opts.load) { if (Save.read(game)) game.lastSaveAt = performance.now(); } else if (!opts.net || opts.net.role === 'host') Save.clear();
    if (opts.net) {
      const net = new NetSession(game, opts.net.role, opts.net.room, server, opts.look);
      try {
        await net.start();
      } catch (e) {
        alertBox(`Não foi possível conectar: ${(e as Error).message}`);
        return;
      }
      game.attachNet(net);
    }
    game.paused = false;
    game.input.lock();
    if (!game.net?.isGuest) game.enableAutosave((g) => Save.write(g));
  }

  function alertBox(text: string) {
    const el = document.createElement('div');
    el.className = 'overlay';
    el.innerHTML = `<div class="box panel"><p>${text}</p><button onclick="location.reload()">Voltar</button></div>`;
    document.body.appendChild(el);
  }

  const roomCode = () => Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('');

  $('#continue')?.addEventListener('click', () => begin({ load: true, look: defaultAppearance() }));
  $('#new')!.addEventListener('click', async () => { intro.style.display = 'none'; const look = await createCharacter(); intro.style.display = ''; begin({ load: false, look }); });
  $('#replay')!.addEventListener('click', () => { void playOpening(); });
  $('#duo')!.addEventListener('click', () => { $('.menu-main')!.style.display = 'none'; $('.lobby')!.style.display = 'block'; });
  $('#back')!.addEventListener('click', () => { $('.menu-main')!.style.display = ''; $('.lobby')!.style.display = 'none'; });
  $('#config')!.addEventListener('click', () => {
    const box = $('.box')!;
    const main = $('.menu-main')!;
    box.classList.add('configuring');
    const form = settingsForm(() => { form.remove(); box.classList.remove('configuring'); });
    main.after(form);
  });
  $('#host')!.addEventListener('click', async () => {
    const room = roomCode();
    const useSave = (document.getElementById('useSave') as HTMLInputElement | null)?.checked ?? false;
    intro.style.display = 'none';
    const look = await createCharacter(`Sala <b>${room}</b> — passe este código para a sua dupla`);
    intro.style.display = '';
    begin({ load: useSave, look, net: { role: 'host', room } });
  });
  $('#join')!.addEventListener('click', async () => {
    const room = (document.getElementById('code') as HTMLInputElement).value.trim().toUpperCase();
    if (room.length < 4) { (document.getElementById('code') as HTMLInputElement).focus(); return; }
    intro.style.display = 'none';
    const look = await createCharacter(`Entrando na sala <b>${room}</b>`);
    intro.style.display = '';
    begin({ load: false, look, net: { role: 'guest', room } });
  });
}

/** Monta o jogo dentro de `app` (chamado no navegador, nunca no servidor). */
export function startDeriva(app: HTMLElement) {
  // a abertura toca enquanto os modelos 3D carregam; o jogo só monta depois dos dois
  const models = loadModels().catch(() => undefined);
  // sem abertura: ?semabertura, desligada nas configurações ou voltando do menu de pausa
  let backToMenu = false;
  try { backToMenu = sessionStorage.getItem('deriva.skipOpening') === '1'; sessionStorage.removeItem('deriva.skipOpening'); } catch { /* sem sessionStorage */ }
  const skipOpening = backToMenu || !config.opening || new URLSearchParams(location.search).has('semabertura');
  void Promise.all([models, skipOpening ? undefined : playOpening()]).finally(() => boot(app));
}
