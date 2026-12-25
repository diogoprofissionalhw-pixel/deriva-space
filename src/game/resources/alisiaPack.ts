import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { config } from '../core/Settings';
import type { Colisao } from '../world/alisia/colisao';
import type { DadosMundo } from '../world/alisia/visual';

/**
 * Pacote de Alísia (mundo feito pelo usuário no Blender): três GLB hospedados como assets
 * (`src/assets/alisia_{mundo,colisao,tita}.glb.asset.json`). É grande (~45 MB), então só
 * baixa quando a nave chega perto do planeta, num jogo salvo pousado lá ou em `?teste=alisia`.
 * Na qualidade baixa (celular) o mundo e o titã vêm dos `*_leve.glb` (mesmos nomes e lugares, metade
 * dos triângulos e texturas de 512; feitos por `scripts/alisia_leve.mjs`), se estiverem hospedados.
 * Sem os assets o planeta não existe no jogo (ver `planets.ts`).
 */
const files = import.meta.glob<{ url: string }>('/src/assets/alisia_*.asset.json', { eager: true, import: 'default' });
const url = (name: string) => files[`/src/assets/${name}.asset.json`]?.url ?? null;

/** Bytes de cada arquivo, para a barra quando o servidor não manda o tamanho. */
/** Versões para celular (qualidade baixa): arquivo e tamanho. */
const LEVES: Partial<Record<Arquivo, [string, number]>> = { mundo: ['alisia_leve.glb', 14_665_792], tita: ['alisia_tita_leve.glb', 6_447_004] };
const ARQUIVOS: Record<Arquivo, number> = { mundo: 30_812_180, colisao: 5_081_720, tita: 9_332_056 };
type Arquivo = 'mundo' | 'colisao' | 'tita';

/** O mundo e a colisão estão hospedados? (o titã é opcional) */
export const alisiaHospedada = !!url('alisia_mundo.glb') && !!url('alisia_colisao.glb');

export const alisiaPack = {
  mundo: null as GLTF | null,
  colisao: null as Colisao | null,
  tita: null as GLTF | null,
  dados: null as DadosMundo | null,
  /** 0..1 do carregamento. */
  progresso: 0,
  falhou: false,
  get pronto() { return !!(this.mundo && this.colisao && this.dados); },
};

let started: Promise<void> | null = null;

/** Começa a baixar (uma vez só; depois de uma falha, tenta de novo). A promessa nunca falha. */
export function startAlisiaPack(): Promise<void> {
  if (!alisiaHospedada) return Promise.resolve();
  return (started ??= load());
}

async function load() {
  alisiaPack.falhou = false;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const nome = (k: Arquivo) => { const l = config.quality === 'baixa' ? LEVES[k] : undefined; return l && url(l[0]) ? l[0] : `alisia_${k}.glb`; };
  for (const [k, l] of Object.entries(LEVES) as [Arquivo, [string, number]][]) if (nome(k) === l[0]) ARQUIVOS[k] = l[1];
  const feito: Record<Arquivo, number> = { mundo: 0, colisao: 0, tita: 0 };
  const total = Object.values(ARQUIVOS).reduce((a, b) => a + b, 0);
  const soma = () => { alisiaPack.progresso = Math.min(0.97, (feito.mundo + feito.colisao + feito.tita) / total); };
  const pega = async (k: Arquivo) => {
    const u = url(nome(k));
    if (!u) return null;
    const g = await loader.loadAsync(u, (e) => { feito[k] = Math.min(ARQUIVOS[k], e.loaded); soma(); });
    feito[k] = ARQUIVOS[k];
    soma();
    return g;
  };
  try {
    const [mundo, col, tita, dados, fisica] = await Promise.all([
      alisiaPack.mundo ?? pega('mundo'), alisiaPack.colisao ? null : pega('colisao'),
      alisiaPack.tita ?? pega('tita').catch((e) => { console.warn('Alísia: o titã não carregou', e); return null; }),
      import('../world/alisia/mundo.json').then((m) => m.default as unknown as DadosMundo), import('../world/alisia/colisao'),
    ]);
    if (col) {
      const m = col.scene.getObjectByName('colisao') as THREE.Mesh;
      const geo = m.geometry, at = geo.attributes.position;
      let P = at.array as Float32Array;
      if (!(P instanceof Float32Array) || (at as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) {
        P = new Float32Array(at.count * 3);
        for (let i = 0; i < at.count; i++) { P[i * 3] = at.getX(i); P[i * 3 + 1] = at.getY(i); P[i * 3 + 2] = at.getZ(i); }
      }
      alisiaPack.colisao = await fisica.criaColisaoAsync(P, geo.index!.array, () => new Promise((r) => setTimeout(r)));
    }
    alisiaPack.tita = tita;
    alisiaPack.dados = dados;
    alisiaPack.mundo = mundo;
    alisiaPack.progresso = 1;
  } catch (e) {
    console.warn('Alísia: o mundo não carregou', e);
    alisiaPack.falhou = true;
    started = null;
  }
}
