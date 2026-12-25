import './ui/style.css';
import { Game } from './core/Game';
import { loadModels } from './resources/models';
import { startVesperPack } from './resources/vesperPack';
import { startTecPack } from './resources/tecPack';
import { startAlisiaPack } from './resources/alisiaPack';
import { playOpening } from './ui/Opening';
import { config } from './core/Settings';
import { showTitle } from './ui/TitleScreen';
import { PLANETS } from './world/planets';
import { setupDevice } from './core/device';

function boot(app: HTMLElement) {
  const game = new Game(app);
  game.paused = true;
  game.start();
  // atalhos de depuração (testes automáticos)
  Object.assign(window, { __game: game, __planets: PLANETS });
  showTitle(game);
  // laboratório de teste (painel à direita para pular entre os lugares do jogo): só com ?teste ou ?lab
  const q = new URLSearchParams(location.search);
  if (q.has('teste') || q.has('lab')) void import('./ui/TestLab').then((m) => new m.TestLab(game));
}

/** Monta o jogo dentro de `app` (chamado no navegador, nunca no servidor). */
export function startDeriva(app: HTMLElement) {
  setupDevice();
  // a abertura toca enquanto os modelos 3D carregam; o jogo só monta depois dos dois
  const models = loadModels().catch(() => undefined);
  // sem abertura: ?semabertura, ?teste=<planeta>, desligada nas configurações ou voltando do menu de pausa
  let backToMenu = false;
  try { backToMenu = sessionStorage.getItem('deriva.skipOpening') === '1'; sessionStorage.removeItem('deriva.skipOpening'); } catch { /* sem sessionStorage */ }
  const q = new URLSearchParams(location.search);
  const skipOpening = backToMenu || !config.opening || q.has('semabertura') || q.has('teste');
  // pacote Vesper 2.0: carrega em segundo plano (só segura a entrada no teste direto de Vesper)
  const vesper = startVesperPack();
  const tec = startTecPack();
  // no teste direto de um planeta, espera os pacotes (os baús das naves de Hydra saem dele)
  void Promise.all([models, q.get('teste') === 'vesper' ? vesper : undefined, q.has('teste') ? tec : undefined, q.get('teste') === 'alisia' ? startAlisiaPack() : undefined, skipOpening ? undefined : playOpening()]).finally(() => boot(app));
}
