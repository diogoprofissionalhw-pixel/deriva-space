import './ui/style.css';
import { Game } from './core/Game';
import { loadModels } from './resources/models';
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
}

/** Monta o jogo dentro de `app` (chamado no navegador, nunca no servidor). */
export function startDeriva(app: HTMLElement) {
  setupDevice();
  // a abertura toca enquanto os modelos 3D carregam; o jogo só monta depois dos dois
  const models = loadModels().catch(() => undefined);
  // sem abertura: ?semabertura, desligada nas configurações ou voltando do menu de pausa
  let backToMenu = false;
  try { backToMenu = sessionStorage.getItem('deriva.skipOpening') === '1'; sessionStorage.removeItem('deriva.skipOpening'); } catch { /* sem sessionStorage */ }
  const skipOpening = backToMenu || !config.opening || new URLSearchParams(location.search).has('semabertura');
  void Promise.all([models, skipOpening ? undefined : playOpening()]).finally(() => boot(app));
}
