import * as THREE from 'three';

import { alisiaHospedada } from '../resources/alisiaPack';

export type PlanetId = 'cinza' | 'hydra' | 'vesper' | 'alisia';

export interface PlanetDef {
  id: PlanetId;
  nome: string;
  tipo: string;
  descricao: string;
  /**
   * Centro do planeta no espaço (bem longe do Campo de Sucata). Fica abaixo do
   * plano em que a plataforma voa (y = 0), com o topo 40 m abaixo dele: quem
   * chega voa por cima do chão curvo e desce nele.
   */
  pos: THREE.Vector3;
  raio: number;
  /** Cores do globo visto do espaço. */
  cores: [string, string, string];
  /** Ar respirável/denso (nuvens na descida); null = sem ar. */
  atmosfera: number | null;
  /** Cor e espessura (m) do brilho de atmosfera visto do espaço (todos têm, mesmo sem ar). */
  halo: number;
  haloAltura: number;
  /** Superfície */
  gravidade: number;
  /** Multiplicador de consumo do O₂ do traje fora da película (0 = ar respirável). */
  consumoO2: number;
  /** Temperatura do ar fora da película (°C). */
  temperatura: number;
  ceu: number;
  neblina: number;
  neblinaDensidade: number;
  verEstrelas: boolean;
  chao: [number, number, number];
  relevo: number;
  /** Minérios enterrados em veios embaixo da terra (só saem cavando) [item, peso]. */
  minerios: [string, number][];
  /** Minérios dentro das cavernas [item, peso]. */
  cavernas: [string, number][];
}

export const PLANETS: PlanetDef[] = [
  {
    id: 'cinza', nome: 'Cinza', tipo: 'Deserto de areia cinza', descricao: 'Dunas de areia cinza, montanhas na neblina e vento que não para. O ar não dá para respirar. Rico em metais enterrados.',
    pos: new THREE.Vector3(-3400, -940, 4800), raio: 900, cores: ['#a3a4a8', '#7d7e83', '#c4c5c8'], atmosfera: 0xb9bbc0, halo: 0xc9ccd2, haloAltura: 95,
    gravidade: 3.2, consumoO2: 1, temperatura: -40, ceu: 0x9b9da2, neblina: 0xa9abaf, neblinaDensidade: 0.0012, verEstrelas: false,
    chao: [0x99999c, 0xacacae, 0x858589], relevo: 9,
    minerios: [['ferro', 5], ['niquel', 3], ['cristal', 2]],
    cavernas: [['ferro', 5], ['niquel', 3], ['cristal', 2]],
  },
  {
    id: 'hydra', nome: 'Hydra', tipo: 'Mundo gelado', descricao: 'Planícies de gelo azul sob névoa fria, cheias de naves caídas do cinturão. Gelo e hidrogênio enterrados, sucata nas naves.',
    pos: new THREE.Vector3(8400, -1540, 5400), raio: 1500, cores: ['#dff4ff', '#8fc8e8', '#ffffff'], atmosfera: 0x9fd8ff, halo: 0x9fd8ff, haloAltura: 130,
    gravidade: 7.5, consumoO2: 0.6, temperatura: -55, ceu: 0x0b1a26, neblina: 0x2a4a5e, neblinaDensidade: 0.0034, verEstrelas: false,
    chao: [0xeef3f7, 0xc9d6e2, 0xf6f9fb], relevo: 14,
    minerios: [['gelo', 5], ['hidrogenio', 3], ['cristal', 2], ['niquel', 2]],
    cavernas: [['cristal', 3], ['gelo', 2], ['niquel', 2]],
  },
  {
    id: 'vesper', nome: 'Vesper', tipo: 'Selva alienígena', descricao: 'Flora bioluminescente e ar respirável. Frutos, cristais e minério do núcleo.',
    pos: new THREE.Vector3(-9000, -2040, -12800), raio: 2000, cores: ['#5a2a8a', '#1fb8a8', '#ff6ae6'], atmosfera: 0xb07cff, halo: 0xb07cff, haloAltura: 160,
    gravidade: 9.5, consumoO2: 0, temperatura: 24, ceu: 0x0a0312, neblina: 0x2a0f30, neblinaDensidade: 0.0036, verEstrelas: false,
    chao: [0x584672, 0x6c5492, 0x346a64], relevo: 11,
    // frutos e bolsas d'água ficam pendurados nos pés de cogumelo (Surface), não no chão
    minerios: [['cristal', 3], ['nucleo', 3], ['ferro', 1]],
    cavernas: [['cristal', 3], ['nucleo', 3], ['ferro', 1]],
  },
];

/**
 * Alísia: o mundo vivo que o usuário modelou no Blender (ver `alisia/AlisiaWorld.ts`). O mapa é
 * um só, igual em todo jogo. Só existe quando os arquivos dela estão hospedados (`alisiaPack`).
 */
export const ALISIA: PlanetDef = {
  id: 'alisia', nome: 'Alísia', tipo: 'Mundo vivo das ilhas', descricao: 'Planícies verdes, cavernas de cristal e ilhas que flutuam presas por cipós. O ar é bom. Um dos morros respira.',
  pos: new THREE.Vector3(9800, -1340, -5200), raio: 1300, cores: ['#6fae4e', '#3f8fd0', '#eaf6ff'], atmosfera: 0xa9d0ee, halo: 0x8fc8ff, haloAltura: 140,
  gravidade: 8, consumoO2: 0, temperatura: 22, ceu: 0x8fc4ee, neblina: 0xa9d0ee, neblinaDensidade: 0.0007, verEstrelas: false,
  chao: [0x5d8a3e, 0x79a350, 0x8d8a80], relevo: 6,
  // nada enterrado: madeira, pedra, cristal e minério ficam presos nas árvores, no campo e nas cavernas
  minerios: [], cavernas: [],
};
if (alisiaHospedada) PLANETS.push(ALISIA);

export const planetById = (id: string) => PLANETS.find((p) => p.id === id);
