import { TOUCH } from './device';

/** Configurações do jogador: ficam no navegador, separadas do jogo salvo. */
const KEY = 'deriva.config.v1';

export type Quality = 'alta' | 'media' | 'baixa';

export interface Config {
  /** Multiplicador da velocidade do mouse (1 = padrão). */
  sensitivity: number;
  invertY: boolean;
  /** Campo de visão em graus. */
  fov: number;
  /** Multiplicador da exposição (1 = padrão). */
  brightness: number;
  quality: Quality;
  /** Ajusta a resolução sozinho para manter o jogo fluido (ver `AutoRes`). */
  autoRes: boolean;
  /** Tremor da tela em impactos e explosões. */
  shake: boolean;
  /** Tocar o vídeo de abertura ao abrir o jogo. */
  opening: boolean;
  /** Som ambiente na tela inicial. */
  ambience: boolean;
  /** Volume da trilha durante o jogo (0 = desligada). */
  music: number;
}

export const DEFAULT_CONFIG: Readonly<Config> = { sensitivity: 1, invertY: false, fov: 75, brightness: 1, quality: TOUCH ? 'baixa' : 'alta', autoRes: true, shake: true, opening: true, ambience: true, music: 0.6 };

/** Limites dos controles deslizantes. */
export const RANGES = {
  sensitivity: { min: 0.3, max: 2.5, step: 0.05 },
  fov: { min: 60, max: 100, step: 1 },
  brightness: { min: 0.7, max: 1.4, step: 0.05 },
  music: { min: 0, max: 1, step: 0.05 },
} as const;

const clamp = (v: unknown, min: number, max: number, def: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def);

function load(): Config {
  let raw: Partial<Config> = {};
  try { raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* sem acesso ou corrompido: padrão */ }
  const d = DEFAULT_CONFIG;
  return {
    sensitivity: clamp(raw.sensitivity, RANGES.sensitivity.min, RANGES.sensitivity.max, d.sensitivity),
    invertY: typeof raw.invertY === 'boolean' ? raw.invertY : d.invertY,
    fov: clamp(raw.fov, RANGES.fov.min, RANGES.fov.max, d.fov),
    brightness: clamp(raw.brightness, RANGES.brightness.min, RANGES.brightness.max, d.brightness),
    quality: raw.quality === 'alta' || raw.quality === 'media' || raw.quality === 'baixa' ? raw.quality : d.quality,
    autoRes: typeof raw.autoRes === 'boolean' ? raw.autoRes : d.autoRes,
    shake: typeof raw.shake === 'boolean' ? raw.shake : d.shake,
    opening: typeof raw.opening === 'boolean' ? raw.opening : d.opening,
    ambience: typeof raw.ambience === 'boolean' ? raw.ambience : d.ambience,
    music: clamp(raw.music, RANGES.music.min, RANGES.music.max, d.music),
  };
}

/** Configuração atual (lida uma vez ao abrir o jogo). */
export const config: Config = load();

const listeners = new Set<() => void>();

/** Altera, salva e avisa quem aplica (câmera, gráficos...). */
export function setConfig(patch: Partial<Config>) {
  Object.assign(config, patch);
  try { localStorage.setItem(KEY, JSON.stringify(config)); } catch { /* sem localStorage: vale só nesta sessão */ }
  for (const f of listeners) f();
}

export function onConfig(f: () => void) { listeners.add(f); }
