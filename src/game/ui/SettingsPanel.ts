import { config, setConfig, DEFAULT_CONFIG, RANGES, type Config, type Quality } from '../core/Settings';
import { TOUCH } from '../core/device';

const QUALITY: { id: Quality; nome: string }[] = [
  { id: 'alta', nome: 'Alta' },
  { id: 'media', nome: 'Média' },
  { id: 'baixa', nome: 'Baixa' },
];

const fmt = {
  sensitivity: (v: number) => `${v.toFixed(2).replace('.', ',')}×`,
  fov: (v: number) => `${Math.round(v)}°`,
  brightness: (v: number) => `${Math.round(v * 100)}%`,
  music: (v: number) => (v > 0 ? `${Math.round(v * 100)}%` : 'desligada'),
};

type Slider = keyof typeof RANGES;
type Toggle = 'autoRes' | 'invertY' | 'shake' | 'opening' | 'ambience';

/**
 * Formulário de configurações (usado no menu de pausa e na tela inicial).
 * Cada mudança vale na hora e fica salva no navegador.
 */
export function settingsForm(onBack: () => void): HTMLElement {
  const el = document.createElement('div');
  el.className = 'settings';

  const slider = (k: Slider, label: string) => {
    const r = RANGES[k];
    return `<label class="set-row"><span>${label}</span>
      <input type="range" data-k="${k}" min="${r.min}" max="${r.max}" step="${r.step}" value="${config[k]}">
      <output data-o="${k}">${fmt[k](config[k])}</output></label>`;
  };
  const toggle = (k: Toggle, label: string, sub = '') =>
    `<label class="set-row check"><span>${label}${sub ? `<small>${sub}</small>` : ''}</span>
      <input type="checkbox" data-k="${k}"${config[k] ? ' checked' : ''}><i class="sw"></i></label>`;

  el.innerHTML = `
    <div class="set-group">Controles</div>
    ${slider('sensitivity', TOUCH ? 'Sensibilidade da câmera' : 'Sensibilidade do mouse')}
    ${toggle('invertY', 'Inverter eixo vertical', TOUCH ? 'arrastar para cima olha para baixo' : 'mover o mouse para cima olha para baixo')}
    <div class="set-group">Imagem</div>
    ${slider('fov', 'Campo de visão')}
    ${slider('brightness', 'Brilho')}
    <div class="set-row"><span>Qualidade gráfica<small>baixa: menos resolução e sem brilho neon (para computadores mais fracos)</small></span>
      <div class="seg">${QUALITY.map((q) => `<button data-q="${q.id}"${config.quality === q.id ? ' class="on"' : ''}>${q.nome}</button>`).join('')}</div></div>
    ${toggle('autoRes', 'Resolução automática', 'ajusta a nitidez sozinha para o jogo ficar fluido')}
    ${toggle('shake', 'Tremor da tela', 'em impactos de meteoro e explosões')}
    <div class="set-group">Jogo</div>
    ${toggle('opening', 'Vídeo de abertura', 'tocar ao abrir o jogo')}
    <div class="set-group">Som</div>
    ${slider('music', 'Música do jogo')}
    ${toggle('ambience', 'Som ambiente', 'tela inicial e planetas')}
    <div class="set-foot"><button class="link reset">Restaurar padrão</button><button class="back">Voltar</button></div>`;

  const sync = () => {
    for (const inp of el.querySelectorAll<HTMLInputElement>('input[data-k]')) {
      const k = inp.dataset.k as keyof Config;
      if (inp.type === 'checkbox') inp.checked = !!config[k];
      else inp.value = String(config[k]);
    }
    for (const o of el.querySelectorAll<HTMLOutputElement>('output[data-o]')) {
      const k = o.dataset.o as Slider;
      o.textContent = fmt[k](config[k]);
    }
    for (const b of el.querySelectorAll<HTMLButtonElement>('button[data-q]')) b.classList.toggle('on', b.dataset.q === config.quality);
  };

  el.addEventListener('input', (e) => {
    const inp = e.target as HTMLInputElement;
    const k = inp.dataset.k as keyof Config | undefined;
    if (!k) return;
    setConfig({ [k]: inp.type === 'checkbox' ? inp.checked : Number(inp.value) } as Partial<Config>);
    sync();
  });
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const q = t.closest<HTMLButtonElement>('button[data-q]');
    if (q) { setConfig({ quality: q.dataset.q as Quality }); sync(); return; }
    if (t.closest('.reset')) { setConfig({ ...DEFAULT_CONFIG }); sync(); return; }
    if (t.closest('.back')) onBack();
  });
  return el;
}
