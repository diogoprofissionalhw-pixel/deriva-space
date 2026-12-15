import type { Inventory } from './Inventory';

/**
 * Os 14 frutos de Vesper 2.0 (`vesper_frutos.json` do pacote do Blender). O
 * jogo não tem sede: a sede de cada fruto vale meia fome. `vida` cura (ou fere).
 * `peso` é a chance de nascer nos pés frutíferos (a bolsa d'água e a lágrima-rubi
 * têm regra própria: uma em cada cinco e uma por pouso).
 */
export interface FruitDef {
  nome: string; cor: string; fome: number; vida: number; peso: number; descricao: string;
  /** Física ao cair (`vesper_frutos.json`): quanto quica (0..1), se rola ladeira abaixo e a altura de queda que o quebra (m; 0 = não quebra). */
  quique: number; rola: boolean; quebra: number;
}

export const VESPER_FRUITS: Record<string, FruitDef> = {
  fruta: { nome: 'Fruto luminoso', cor: '#4dffd2', fome: 28, vida: 0, peso: 30, descricao: 'Fruto de Vesper: corpo magenta e a ponta turquesa acesa. Comestível [F].', quique: 0.15, rola: true, quebra: 0 },
  baga: { nome: 'Baga-lanterna', cor: '#7dffea', fome: 14, vida: 0, peso: 14, descricao: 'Cacho de bagas acesas. Mata pouco a fome [F].', quique: 0.3, rola: false, quebra: 0 },
  estrela: { nome: 'Estrela-cerosa', cor: '#c7ff6b', fome: 22, vida: 0, peso: 14, descricao: 'Fruto ceroso; cortado, é uma estrela. Comestível [F].', quique: 0.25, rola: false, quebra: 0 },
  bolhas: { nome: 'Cacho-de-bolhas', cor: '#9fd8ff', fome: 10, vida: 0, peso: 10, descricao: 'Bolhas cheias de água doce. Mata a sede e um pouco da fome [F].', quique: 0, rola: false, quebra: 1.2 },
  vagem: { nome: 'Vagem-lunar', cor: '#d6c7ff', fome: 18, vida: 0, peso: 8, descricao: 'Vagem com cinco sementes acesas. Comestível [F].', quique: 0.1, rola: false, quebra: 0 },
  cabaca: { nome: 'Cabaça-espiral', cor: '#ffb86b', fome: 45, vida: 0, peso: 6, descricao: 'Pesada e espiralada: mata muita fome, mas leva 2 s para comer [F].', quique: 0.35, rola: true, quebra: 0 },
  noz_eclipse: { nome: 'Noz-eclipse', cor: '#6b5a8a', fome: 30, vida: 0, peso: 6, descricao: 'Casca dura e escura como o eclipse: só abre com a Picareta de expedição (2 golpes) [F].', quique: 0.6, rola: true, quebra: 0 },
  ourico: { nome: 'Ouriço-doce', cor: '#ff8ad8', fome: 35, vida: -3, peso: 6, descricao: 'Polpa doce dentro de espinhos: comer sem a Adaga de expedição espeta (−3 de vida) [F].', quique: 0.2, rola: false, quebra: 0 },
  esporo: { nome: 'Fruta-esporo', cor: '#ff7ae6', fome: 0, vida: 0, peso: 3, descricao: 'Não é comida: um saco de esporos rosa. Quebra à toa (a nuvem embaça a vista). Guarde para um filtro.', quique: 0.05, rola: false, quebra: 0.5 },
  bulbo_mel: { nome: 'Bulbo-de-mel', cor: '#ffd166', fome: 20, vida: 8, peso: 3, descricao: 'Pinga mel aceso: doce, cura um pouco e dá fôlego (corre 20% mais rápido por 30 s) [F].', quique: 0, rola: false, quebra: 3.5 },
  roma: { nome: 'Romã-lume', cor: '#ff5a8a', fome: 20, vida: 30, peso: 3, descricao: 'Sementes acesas que curam bem (+30 de vida) [F].', quique: 0.1, rola: true, quebra: 3.5 },
  pera_cristal: { nome: 'Pera-de-cristal', cor: '#8af0ff', fome: 10, vida: 20, peso: 3, descricao: 'Casca de cristal que tilinta. Cura (+20 de vida) [F].', quique: 0.55, rola: true, quebra: 4 },
  lagrima: { nome: 'Lágrima-rubi', cor: '#ff3a5a', fome: 10, vida: 60, peso: 0, descricao: 'Rara: só uma por pouso, brilha de longe. Cura quase tudo (+60 de vida) [F].', quique: 0.5, rola: true, quebra: 6 },
};

/** Ordem em que o [F] escolhe o que comer: os comuns primeiro, os que curam por último. */
const EAT_ORDER = ['fruta', 'baga', 'estrela', 'vagem', 'bolhas', 'cabaca', 'noz_eclipse', 'ourico', 'bulbo_mel', 'roma', 'pera_cristal', 'lagrima'];

/** Tira do inventário o próximo fruto de comer; devolve quanto mata a fome e quanto cura. */
export function takeFruit(inv: Inventory): { id: string; fome: number; vida: number } | null {
  for (const id of EAT_ORDER) {
    // a noz-eclipse só abre com a picareta
    if (id === 'noz_eclipse' && !inv.count('picareta')) continue;
    if (!inv.remove(id)) continue;
    const f = VESPER_FRUITS[id];
    // com a adaga a polpa sai sem espetar
    const vida = id === 'ourico' && ['adaga', 'espada', 'lanca', 'machado'].some((w) => inv.count(w) > 0) ? 0 : f.vida;
    return { id, fome: f.fome, vida };
  }
  return null;
}

/** Sorteia o fruto de um talo (r em 0..1, a mesma conta para a dupla). */
export function pickFruit(r: number): string {
  const list = Object.entries(VESPER_FRUITS).filter(([, f]) => f.peso > 0);
  let t = r * list.reduce((a, [, f]) => a + f.peso, 0);
  for (const [id, f] of list) { t -= f.peso; if (t < 0) return id; }
  return 'fruta';
}

/** Por que o [F] não achou nada: a noz-eclipse que sobrou precisa da picareta. */
export function fruitHint(inv: Inventory): string | null {
  return inv.count('noz_eclipse') > 0 && !inv.count('picareta') ? 'A noz-eclipse só abre com a Picareta de expedição' : null;
}

/** Física de queda de um fruto (a bolsa d'água também estoura acima de 3,5 m). */
export function fruitPhys(id: string): { quique: number; rola: boolean; quebra: number } {
  if (id === 'agua') return { quique: 0, rola: false, quebra: 3.5 };
  return VESPER_FRUITS[id] ?? { quique: 0.15, rola: false, quebra: 0 };
}
