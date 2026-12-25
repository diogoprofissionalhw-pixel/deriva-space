import { brushParts, type BrushKind } from './vesperBrush';
import * as THREE from 'three';
import { LodSet, lodRange, worthLod } from './lod';
import { model as readyModel } from '../resources/models';

import type { Game } from '../core/Game';
import type { Target, TargetSource } from './targets';
import type { PlanetDef } from './planets';
import { buildItemModel, waterPodModel, FRUIT_STEM_TOP } from '../resources/itemModels';
import { FruitFx, glowSprite, GLOW_DOT } from './fruitFx';
import { fruitPhys } from '../resources/vesperFruits';
import { itemName } from '../resources/items';
import { CaveSystem, floorK, ceilK, type Cave, type CaveSample } from './Caves';
import { shadeObject, occUniform } from './caveLight';
import { HeightFog } from './heightFog';
import { SurfaceMood } from './SurfaceMood';
import { Relics } from './Relics';
import { SurfaceFeel } from './surfaceFeel';
import { WormHoles, HOLE_REACH } from './wormHoles';
import { GroundPatches } from './groundPatches';
import { GroundDigs, DIG_STEP } from './groundDigs';
import { OreVeins, VEIN_ID0, type Vein } from './oreVeins';
import { detailOrigin, withDetail } from './groundDetail';
import { SandWind, WIND_K, WIND_T, duneHeight, makeSoftNoise, mountainHeight, type SoftNoise } from './greyDesert';
import { config } from '../core/Settings';
import { AlisiaWorld, LIMITE, RECURSOS_ALISIA } from './alisia/AlisiaWorld';
import { recursoModelo } from '../resources/alisiaModels';
import { alisiaPack } from '../resources/alisiaPack';
import { vesperPack, packFruit, type KitPart } from '../resources/vesperPack';
import { pickFruit } from '../resources/vesperFruits';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hullPanel, hullSection, nozzle, ribs, pipe, scrapBit, crate, wreckMat, WRECK_COLORS, snowMat, hullSectionSnow, panelDrift, nozzleDrift, crateSnow, keelSnow, RIB_LEGS } from './wrecks';

/** Ruído de valor 2D com várias oitavas (determinístico por semente). */
function makeNoise(seed: number) {
  const hash = (x: number, y: number) => {
    let h = (x * 374761393 + y * 668265263 + seed * 982451653) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const value = (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = smooth(x - xi), yf = smooth(y - yi);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
  return (x: number, y: number) => {
    let s = 0, amp = 1, f = 1, norm = 0;
    for (let o = 0; o < 5; o++) { s += value(x * f, y * f) * amp; norm += amp; amp *= 0.5; f *= 2.03; }
    return s / norm * 2 - 1;
  };
}

/** Chão montado: semente do planeta, origem, nível, ponto de pouso e ponto do mapa do planeta na origem (`a`). */
export interface SurfaceGround { seed: number; o: [number, number]; gy: number; pad: [number, number, number]; a?: [number, number]; d?: number }

/** Semente de um lugar do planeta (mistura a do planeta e o ponto do mapa). */
function siteSeed(seed: number, ax: number, az: number) {
  if (!ax && !az) return seed;
  let h = Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(Math.round(ax) | 0, 0x85ebca6b) ^ Math.imul(Math.round(az) | 0, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x27d4eb2d);
  return ((h ^ (h >>> 13)) >>> 0) % 999983 + 1;
}

interface Node extends Target {
  item: string; baseY: number; cave: boolean; occU: { value: number } | null;
  /** Pendurado num pé de cogumelo: ponto do chapéu onde o talo prende, comprimento até o centro do fruto, fase do balanço e o talo (fica na árvore quando o gancho arranca o fruto). */
  hang?: { at: THREE.Vector3; len: number; ph: number; vine: THREE.Object3D | null; fs: number; ax: number; az: number; wx: number; wz: number };
  /** Arrancado do talo e solto pelo gancho no meio do caminho: cai e fica deitado no chão. */
  drop?: { vy: number; r: number; top: number; vx: number; vz: number; roll: number };
  /** Minério desenterrado de um veio (ver `OreVeins`). */
  vein?: Vein;
  /** Minério de caverna preso na rocha: golpes de picareta que faltam para soltar (0 = solto). */
  stuck?: number;
  /** Recurso de Alísia: índice em `RECURSOS_ALISIA`, para onde sai, balanço do último golpe e altura do miolo. */
  ali?: { i: number; n: THREE.Vector3; golpe: number; alto: number; q: THREE.Quaternion; casa: THREE.Vector3; esc: number };
}

/** Primeiro id dos recursos de Alísia e quanto demoram para crescer de novo (s de jogo). */
const ALISIA_ID0 = 60000;
const CRESCE = 1080;

/** Golpes de picareta para soltar um minério de caverna. */
export const STUCK_HITS = 3;

/** Gerador simples com semente própria (sorteios que não podem mexer na sequência do pouso). */
function seeded(seed: number) {
  let st = Math.abs(Math.floor(seed)) % 2147483646 + 1;
  return () => { st = (st * 16807) % 2147483647; return st / 2147483647; };
}

/** Escala do fruto e da bolsa d'água pendurados (sobre o modelo do item). */
const HANG_K = 1.35;
/** Pontos de fruto do pé frutífero do kit Vesper 2.0 (`vesper_kit.json`), no espaço da peça. */
const FRUIT_POINTS: [number, number, number][] = [[1.387, 4.44, -0.39], [0.66, 4.396, -1.56], [-1.05, 4.353, -1.431], [-1.053, 4.417, 0.233], [-0.206, 4.374, 1.526], [1.55, 4.353, 1.231]];
/** Talo dos frutos: cilindro fino de 1 m (base em y = 0), esticado no comprimento de cada um. */
const VINE_GEO = new THREE.CylinderGeometry(0.016, 0.03, 1, 5, 1).translate(0, 0.5, 0);
const VINE_MAT = new THREE.MeshStandardMaterial({ color: 0x3a2346, roughness: 0.85, emissive: 0x12061a, emissiveIntensity: 0.6 });

/** Montanhas no horizonte (m), por planeta (as de Cinza são as de `mountainHeight`). */
const MOUNT: Record<string, number> = { hydra: 150, vesper: 110 };
/** Rocha nas encostas íngremes e detalhes do chão, por planeta. */
const ROCK: Record<string, number> = { cinza: 0x5a5b60, hydra: 0x5f8aa8, vesper: 0x22192f };
const ss = THREE.MathUtils.smoothstep;
/** Relevo miúdo (m): montinhos e ondulações de poucos metros que a malha fina mostra. */
const MICRO: Record<string, number> = { hydra: 0.4, vesper: 0.45 };
/** Casas da malha detalhada (lado `SIZE`) conforme a qualidade gráfica. */
const segsFor = () => (config.quality === 'alta' ? 300 : config.quality === 'media' ? 240 : 180);
/** Quantas pedras/decorações (fração) conforme a qualidade gráfica. */
const decorK = () => (config.quality === 'baixa' ? 0.5 : 1);

/** Corpo sólido da decoração: rocha (elipsoide) ou tronco/coluna (cilindro de pé). */
interface Solid {
  x: number; y: number; z: number; ax: number; ay: number; az: number; cyl: boolean;
  /** Chapéu-mola: devolve esta fração da velocidade de chegada, no mínimo `kick` m/s para cima. */
  bounce?: number; kick?: number;
  /** Chapéu de cogumelo: disco de raio `ax` com o topo em `y`; dá para ficar em pé em cima (por baixo passa). */
  top?: boolean;
}
/**
 * Topo dos chapéus do kit (`vesper_kit.json`, colisor "disco"): raio útil e altura
 * do topo (m, escala 1). Sino e guarda-chuva são cúpulas: só o miolo serve de piso;
 * o funil é côncavo (o piso fica abaixo da borda).
 */
const CAP: Record<string, [number, number]> = {
  cog_sino: [1.6, 9.9], cog_prato: [4.1, 11.2], cog_funil: [2.2, 7.9], cog_gigante: [5.4, 27.1],
  cog_medio_sino: [0.62, 3.7], cog_medio_prato: [1, 2.48], cog_frutifero: [1.3, 5.5],
};
const ORIGIN = new THREE.Vector3();
const TREME = new THREE.Quaternion(), TREME_E = new THREE.Euler();
const CAVE_FOG = new THREE.Color(0x2a1040);
/** Relógio do vento (capim que balança, ver `windy`). */
const WIND = { value: 0 };
/**
 * Material que balança com o vento: a ponta (y alto) vai mais que o pé, cada tufo
 * numa fase (pela posição da instância). Uma cópia do material do kit.
 */
function windy(src: THREE.Material, amp: number): THREE.Material {
  const m = src.clone();
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = WIND;
    sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec2 wp = instanceMatrix[3].xz;
      #else
        vec2 wp = vec2(0.0);
      #endif
      float bend = transformed.y * transformed.y * ${amp.toFixed(3)};
      float ph = uWind * 1.7 + wp.x * 0.31 + wp.y * 0.23;
      transformed.x += (sin(ph) + 0.35 * sin(ph * 2.7 + 1.3)) * bend;
      transformed.z += (cos(ph * 0.8 + 0.6) * 0.6) * bend;`);
  };
  m.customProgramCacheKey = () => 'windy' + amp;
  return m;
}
const UP = new THREE.Vector3(0, 1, 0);
/** Casa da grade das colisões da decoração (m). */
const SOLID_CELL = 12;

interface ScatterOpts {
  count: number; scale: [number, number]; minR: number;
  tilt?: number; sink?: number; salt?: number; stretch?: boolean;
  /** Projeta sombra (padrão: sim). */
  shadow?: boolean;
  /** Variação de brilho por peça (0 = todas iguais). */
  vary?: number;
  /**
   * Colisão: rocha (elipsoide), cilindro de pé (raio e altura por unidade de escala) ou
   * elipsoide com raios e altura do centro dados (`e: [rx, ry, rz, y]`, por unidade de escala).
   */
  solid?: 'rock' | { r: number; h: number } | { e: [number, number, number, number]; bounce?: [number, number] };
  /** Chapéu sólido em cima (ver `CAP`). */
  cap?: [number, number];
  /** Raio em volta do centro onde a peça nasce (padrão: o mapa todo); `count` vale para esse disco. */
  reach?: number;
  /**
   * Assenta a peça no chão: mede a altura nas pontas (meia-largura x e meio-fundo z
   * da peça, por unidade de escala) e deita a peça na inclinação do terreno, para
   * nenhuma ponta ficar no ar. O `tilt` vira só uma inclinação a mais, da peça.
   */
  seat?: [number, number];
  /** Raio livre em volta (m por unidade de escala): destroços grandes não nascem uns dentro dos outros. */
  space?: number;
  /** Só nasce fora dos destroços grandes já postos (sucata miúda). */
  avoid?: boolean;
  /** Marca o lugar (raio por unidade de escala) para os destroços não nascerem dentro (gelo, pedras). */
  mark?: number;
  /** Colisões próprias da peça (cilindros de pé `[x, z, raio, altura]` por unidade de escala, no giro da peça). */
  cols?: [number, number, number, number][];
  /**
   * Pés da peça (pontos `[x, z]` por unidade de escala, enterrados `depth` abaixo do
   * y = 0 dela): com `seat`, a peça desce até todos tocarem o chão; se precisar
   * descer demais, não nasce ali.
   */
  feet?: { at: [number, number][]; depth: number };
}

/** Parte de uma peça espalhada; `upright` = fica de pé no chão (a neve no pé), sem a inclinação a mais. */
type ScatterPart = [THREE.BufferGeometry, THREE.Material, boolean?];

/** Lado do terreno detalhado (m) e até onde dá para andar a partir do ponto de pouso. */
const SIZE = 900;
const LIMIT = 420;
interface DigPending { areas: [number, number, number][]; before: Map<number, Float32Array | null>; since: number }
/** Até onde dá para andar a partir do ponto de pouso (m). */
export const WALK_LIMIT = LIMIT;
/** Terreno distante (baixa resolução) até o horizonte, visto durante a descida. */
const FAR = 7200;

/** Número pseudoaleatório fixo para (ix, iz, sal): a decoração fica presa ao mundo. */
function hash3(x: number, y: number, z: number) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/**
 * Superfície de um planeta: terreno low-poly, decoração do bioma, recursos para
 * puxar com o gancho e o chão como colisão. O relevo é preso a coordenadas fixas
 * (a origem da descida): na entrada da atmosfera o terreno é montado lá embaixo
 * (`prepare`) e, no pouso, só a área sob a plataforma é aplainada (`settle`).
 */
export class Surface implements TargetSource {
  /** Planeta onde a plataforma está pousada (null = no espaço ou ainda descendo). */
  planet: PlanetDef | null = null;
  /** Planeta cujo terreno está montado (já na descida). */
  def: PlanetDef | null = null;
  private group = new THREE.Group();
  private nodes: Node[] = [];
  /** Centro das malhas e da área de andar (o ponto de pouso, depois de assentar). */
  private center = new THREE.Vector3();
  /** Alturas dos vértices da malha já calculadas por `meshHeightAt` (zerado a cada montagem). */
  private vertH = new Map<number, number>();
  /** Origem do relevo (fixa desde a entrada na atmosfera). */
  private origin = new THREE.Vector3();
  /** Nível de referência do relevo (y do mundo). */
  private groundY = 0;
  /** Área plana sob a plataforma pousada. */
  pad: { x: number; z: number; level: number; r: number } | null = null;
  private noise = makeNoise(1);
  /** Semente do planeta neste jogo: relevo e cavernas (compartilhada em rede). */
  seed = 1;
  /**
   * Ponto do mapa do planeta que fica na origem (depende de onde a plataforma desceu):
   * descer no mesmo lugar dá o mesmo chão e as mesmas cavernas.
   */
  anchor = { x: 0, z: 0 };
  /** Semente do lugar de pouso: recursos, estruturas e bichos. */
  get site() { return siteSeed(this.seed, this.anchor.x, this.anchor.z); }
  private rs = 1;
  private rand = () => { this.rs = (this.rs * 16807) % 2147483647; return this.rs / 2147483647; };
  private saved: { bg: THREE.Color | THREE.Texture | null; fog: THREE.Fog | THREE.FogExp2 | null } | null = null;
  private skyColor = new THREE.Color();
  private fog = new HeightFog();
  /** Luz, céu e névoa de cada planeta. */
  readonly mood: SurfaceMood;
  /** Fósseis, naves caídas de Hydra (ver `Relics`). */
  readonly relics: Relics;
  /** Física do chão do planeta (pulo, neve funda, escorregão, queda, pegadas). */
  readonly feel: SurfaceFeel;
  /** Ar do lugar (0 = alto da atmosfera, 1 = chão), para a neblina. */
  air = 1;
  /** Cavernas do lugar (vêm da semente e da origem, iguais para a dupla). */
  readonly caves = new CaveSystem((x, z) => this.noise(x - this.origin.x + this.anchor.x, z - this.origin.z + this.anchor.z));
  /** Caixas das cavernas alinhadas à grade da malha principal (furos nela). */
  private caveRects: { x0: number; z0: number; x1: number; z1: number; coarse: number }[] = [];
  private palette: THREE.Color[] = [];
  private rockColor = new THREE.Color();
  /** Ruído liso das dunas de Cinza. */
  private soft: SoftNoise = makeSoftNoise(1);
  /** Areia levada pelo vento (Cinza). */
  private sand: SandWind | null = null;
  /** Colisões das pedras, troncos e colunas, numa grade de `SOLID_CELL` m. */
  private solids = new Map<number, Solid[]>();
  /** Destroços grandes já espalhados (para o `space` / `avoid` do `scatter`). */
  private wreckSpots: { x: number; z: number; r: number }[] = [];
  /** Tempo até remarcar o que projeta sombra (peças novas, bichos). */
  private shadowT = 0;
  /** Tempestade (ver `Weather`): mistura a cor e a densidade da neblina. */
  weatherFog: { color: THREE.Color; density: number; k: number } | null = null;
  /** Buracos das minhocas da morte (ver `wormHoles.ts`). */
  readonly holes: WormHoles;
  /** O que os jogadores cavaram (picareta e sugador; ver `Digging`). */
  readonly digs = new GroundDigs();
  /** Retalhos finos do chão onde ele mudou (buracos e escavações). */
  private patches: GroundPatches;
  /** Escavação ainda não desenhada: áreas mexidas e o chão de antes (ver `flushDigs`). */
  private digPending: DigPending | null = null;
  /** Malha principal do terreno (os buracos apagam quadrados dela; as trilhas escurecem a cor). */
  private nearInfo: { geo: THREE.BufferGeometry; segs: number; step: number; x0: number; z0: number; quad: Int32Array; base: Float32Array } | null = null;
  private groundMat: THREE.Material | null = null;
  /** Decoração espalhada (some dentro dos buracos). */
  private decor: THREE.InstancedMesh[] = [];
  private tmpVel = new THREE.Vector3();
  /** Névoa roxa da caverna de Vesper (0 fora, 1 no fundo). */
  private caveFogK = 0;
  /** Estilhaços, sementes, nuvem de esporos e poça de mel dos frutos que quebram. */
  readonly fruitFx = new FruitFx();
  /** Instâncias dos pés de cogumelo da decoração (somem onde nasce uma árvore com frutos). */
  private treeDecor: THREE.InstancedMesh[] = [];
  /** Blocos da decoração (ver `chunkDecor`): centro, raio e distância máxima (0 = sem limite). */
  private lods: LodSet[] = [];
  private lodCam = new Array<number>(6).fill(1e9);
  private lodSeen = -1;
  private lodP = new THREE.Matrix4();
  private lodView = new THREE.Frustum();
  private chunks: { inst: THREE.InstancedMesh; x: number; z: number; r: number; far: number }[] = [];
  private cullT = 0;
  /** O jogador quicou num chapéu-mola desde a última olhada (`takeSpring`). */
  private sprung = false;
  /** Almofadas de musgo (x, z, raio): amortecem a queda (ver `SurfaceFeel`). */
  private moss: [number, number, number][] = [];
  /** Alísia, o mundo pronto (malhas, colisão e água próprias); null nos outros planetas. */
  alisia: AlisiaWorld | null = null;
  /** Recursos de Alísia já colhidos: índice → segundos até crescerem de novo (salvo). */
  readonly colhidos = new Map<number, number>();
  /** Pés frutíferos de Vesper (onde ficam os bandos de pacos e, na beira, os caçadores). */
  fruitTrees: { x: number; z: number }[] = [];
  /** Pé de cogumelo de Vesper (tronco, chapéu e lamelas, nas duas cores): o mesmo nas árvores com frutos. */
  private shroomTree: { trunk: [THREE.BufferGeometry, THREE.Material]; teal: [THREE.BufferGeometry, THREE.Material][]; pink: [THREE.BufferGeometry, THREE.Material][] } | null = null;

  constructor(private game: Game) {
    this.mood = new SurfaceMood(game);
    this.relics = new Relics(game, this);
    this.feel = new SurfaceFeel(game);
    const self = this;
    this.patches = new GroundPatches({
      get group() { return self.group; },
      get material() { return self.groundMat!; },
      get near() { return self.nearInfo; },
      rawHeight: (x, z) => this.flatHeight(x, z),
      offset: (x, z) => this.holes.offset(x, z) + this.digs.offset(x, z),
      shade: (x, z, y, slope, out) => {
        this.groundColor(x, z, y, slope, out);
        this.digs.tint(x, z, out);
        this.holes.tint(x, z, out);
        return out;
      },
    });
    this.holes = new WormHoles({
      rawHeight: (x, z) => this.flatHeight(x, z) + this.digs.offset(x, z),
      patch: (areas, all) => { if (all) this.patches.refreshAll(areas); else this.patches.mark(areas); },
      changed: (x, z, r, before) => this.groundChanged(x, z, r, before),
    });
  }

  /** Centro da área de andar (o ponto de pouso). */
  get walkCenter() { return this.center; }

  /** Ponto do mundo → ponto do mapa do planeta (fixo entre pousos). */
  toMap(x: number, z: number): [number, number] { return [x - this.origin.x + this.anchor.x, z - this.origin.z + this.anchor.z]; }
  fromMap(u: number, v: number): [number, number] { return [u + this.origin.x - this.anchor.x, v + this.origin.z - this.anchor.z]; }

  get active() { return this.planet !== null; }
  /** Nível de referência do relevo (para o convidado montar o mesmo chão). */
  get level() { return this.groundY; }
  /** Terreno montado (descendo ou pousado). */
  get ready() { return this.def !== null; }
  targets() { return this.nodes; }
  /** Veios de minério enterrados (só saem cavando). */
  readonly veins = new OreVeins();
  /** Quanto já foi cavado em (x, z) (m, negativo). */
  digOffset(x: number, z: number) { return this.digs.offset(x, z); }
  nodeById(id: number) { return this.nodes.find((n) => n.id === id); }
  /** Origem do relevo (x, z), para o convidado montar o mesmo chão. */
  get originXZ(): [number, number] { return [this.origin.x, this.origin.z]; }

  /** Altura do relevo sem a área plana do pouso. */
  baseHeight(x: number, z: number): number {
    const p = this.def;
    if (!p) return -Infinity;
    const dx = x - this.origin.x, dz = z - this.origin.z;
    // (u, v): o ponto no mapa do planeta
    const u = dx + this.anchor.x, v = dz + this.anchor.z;
    if (p.id === 'alisia') return this.groundY;
    if (p.id === 'cinza') return this.groundY + duneHeight(this.soft, u, v) + mountainHeight(this.soft, u, v, Math.hypot(dx, dz));
    let h = this.noise(u / 90, v / 90) * p.relevo + this.noise(u / 18 + 50, v / 18) * p.relevo * 0.18;
    if (p.id === 'hydra') {
      // cristas de pressão do gelo
      const r = 1 - Math.abs(this.noise(u / 140 + 7, v / 140 - 3));
      h += r * r * r * 9;
    }
    // relevo miúdo: montinhos e covas; em Hydra, dunas de neve alongadas pelo vento
    const mic = MICRO[p.id] ?? 0.45;
    h += p.id === 'hydra' ? this.noise(u / 26 + 61, v / 7 - 13) * mic * 1.3 : this.noise(u / 9 + 211, v / 9 - 87) * mic;
    // montanhas no horizonte (longe de onde dá para andar)
    const dist = Math.hypot(dx, dz);
    if (dist > 460) {
      const n = 1 - Math.abs(this.noise(u / 420 + 3, v / 420 - 9));
      h += ss(dist, 480, 1500) * n * n * (MOUNT[p.id] ?? 80);
    }
    return this.groundY + h;
  }

  /** Alguma caixa de caverna a menos de `r` m de (x, z)? (lá a malha do chão é da caverna) */
  caveNear(x: number, z: number, r: number) {
    return this.caveRects.some((c) => x + r > c.x0 && x - r < c.x1 && z + r > c.z0 && z - r < c.z1);
  }

  /** Caverna em (x, z), se houver. */
  caveAt(x: number, z: number): CaveSample | null { return this.caves.caves.length ? this.caves.at(x, z) : null; }

  /** Teto (C) da caverna e o chão de fora por cima dela (T); `covered` = há rocha por cima. */
  private rock(s: CaveSample, x: number, z: number, floor: number) {
    const T = this.baseHeight(x, z);
    const C = this.caves.ceilAt(s, floor, T);
    return { C, T, covered: s.m > 0.02 && s.hm > 0.001 && C < T - 0.01 };
  }

  /** Superfície de cima (o chão de fora sobre as cavernas; senão o chão). */
  topAt(x: number, z: number): number {
    const f = this.heightAt(x, z);
    const s = this.caveAt(x, z);
    if (!s || s.hm <= 0.001) return f;
    const r = this.rock(s, x, z, f);
    return r.covered ? r.T : f;
  }

  /**
   * Luz do dia num ponto (1 = céu aberto, perto de 0 = fundo de caverna ou
   * dentro de uma nave caída): escurece bichos, minérios, a lanterna e o abrigo
   * contra tempestades.
   */
  lightAt(x: number, y: number, z: number): number {
    if (this.alisia) return this.alisia.luzPerto(x, y, z);
    // dentro das naves caídas de Hydra também é escuro (o casco tapa o céu)
    const ship = this.relics?.shelter(x, y, z) ?? 1;
    const s = this.caveAt(x, z);
    if (!s || s.m < 0.003) return ship;
    const f = this.heightAt(x, z);
    const r = this.rock(s, x, z, f);
    if (!r.covered || y > (r.C + r.T) / 2) return ship;
    return Math.min(ship, this.caves.occ(s.cave, x, z));
  }

  /** Quicou num chapéu-mola? (lê e zera) */
  takeSpring() { const s = this.sprung; this.sprung = false; return s; }

  /** Em cima de uma almofada de musgo? */
  mossAt(x: number, z: number) {
    return this.moss.some(([mx, mz, r]) => Math.abs(mx - x) < r && Math.abs(mz - z) < r && Math.hypot(mx - x, mz - z) < r);
  }

  /** Chão aberto para os bichos da superfície andarem: fora das cavernas, dos buracos e da plataforma. */
  walkable(x: number, z: number, margin = 2): boolean {
    if (this.alisia) return false;
    const s = this.caveAt(x, z);
    if (s && (s.m > 0.003 || s.hm > 0.05)) return false;
    if (this.pad && Math.hypot(x - this.pad.x, z - this.pad.z) < this.pad.r + margin) return false;
    return !this.holes.inside(x, z, 1.2);
  }

  /** Dentro do vão de uma caverna (embaixo da rocha)? */
  insideCave(pos: THREE.Vector3): Cave | null {
    const s = this.caveAt(pos.x, pos.z);
    if (!s || s.m < 0.02) return null;
    const r = this.rock(s, pos.x, pos.z, this.heightAt(pos.x, pos.z));
    return pos.y < (r.C + r.T) / 2 ? s.cave : null;
  }

  /** Altura do chão (mundo) em x,z (com os buracos das minhocas e o que foi cavado). */
  heightAt(x: number, z: number): number {
    // Alísia tem vários andares (caverna, chão, ilha): vale o chão embaixo do jogador
    if (this.alisia) return this.alisia.chao(x, z, Math.max(this.game.player.position.y + 0.4, this.groundY + 3));
    return this.flatHeight(x, z) + this.holes.offset(x, z) + this.digs.offset(x, z);
  }

  /** Chão afundado (buraco ou escavação): pedras e plantas dali somem. */
  sunk(x: number, z: number) {
    return this.holes.inside(x, z, 1.1) || this.digs.offset(x, z) < -0.3;
  }

  /** Dá para cavar em (x, z)? (`null` = sim; senão o motivo) */
  digBlock(x: number, z: number, r: number): string | null {
    if (!this.planet) return 'Só dá para cavar no chão dos planetas';
    return this.groundBlock(x, z, r);
  }

  /** Como `digBlock`, mas já vale enquanto o pouso é montado (sorteio dos veios). */
  groundBlock(x: number, z: number, r: number): string | null {
    if (!this.def || !this.pad) return 'Só dá para cavar no chão dos planetas';
    if (this.alisia) return 'O chão de Alísia é uma malha de raízes e pedra: não dá para cavar';
    const pd = this.pad;
    if (Math.hypot(x - pd.x, z - pd.z) < pd.r + 2 + r) return 'Perto demais da nave';
    if (Math.hypot(x - this.center.x, z - this.center.z) > LIMIT - 6) return 'Longe demais da nave';
    if (this.caveNear(x, z, r + 3)) return 'Rocha de caverna: não dá para cavar aqui';
    if (this.relics.near(x, z, r + 0.5)) return 'Destroços no caminho';
    return null;
  }

  /** Quem hospeda: cava em (x, z). Devolve o volume tirado (m³). O desenho vem em `flushDigs`. */
  dig(x: number, z: number, r: number, amount: number): number {
    const p = this.pendingDig();
    const vol = this.digs.brush(x, z, r, amount, p.before);
    if (vol > 0) p.areas.push([x, z, r + DIG_STEP * 2 + 0.3]);
    return vol;
  }

  /** Convidado: blocos de escavação vindos de quem hospeda (`null` = apagar). */
  applyDigChunks(list: [number, number, string | null][]) {
    const p = this.pendingDig();
    for (const [k, v, data] of list) {
      this.digs.setChunk(k, data, v, p.before);
      p.areas.push(this.digs.area(k));
    }
    this.flushDigs(true);
  }

  private pendingDig(): DigPending {
    return (this.digPending ??= { areas: [], before: new Map(), since: performance.now() });
  }

  /** Desenha o que foi cavado (no máximo ~8 vezes por segundo) e acerta pedras e recursos. */
  flushDigs(now = false) {
    const p = this.digPending;
    if (!p) return;
    if (!p.areas.length) { this.digPending = null; return; }
    if (!now && performance.now() - p.since < 120) return;
    this.digPending = null;
    if (!this.nearInfo) return;
    this.patches.mark(p.areas);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z, r] of p.areas) { x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); z0 = Math.min(z0, z - r); z1 = Math.max(z1, z + r); }
    const before = (x: number, z: number) => this.flatHeight(x, z) + this.holes.offset(x, z) + this.digs.offsetBefore(x, z, p.before);
    this.groundChanged((x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2, before);
    this.checkVeins((x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2);
  }

  /**
   * Altura do terreno como a malha o desenha (triângulos de 3–5 m), que nos
   * vales fica acima do relevo liso de `heightAt`: o piso de dentro das naves
   * segue esta para o gelo não furar.
   */
  meshHeightAt(x: number, z: number): number {
    const step = SIZE / segsFor(), gx = this.center.x - SIZE / 2, gz = this.center.z - SIZE / 2;
    const fi = (x - gx) / step, fj = (z - gz) / step, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
    const vh = (a: number, b: number) => {
      const k = a * 65536 + b;
      let h = this.vertH.get(k);
      if (h === undefined) { h = this.heightAt(gx + a * step, gz + b * step); this.vertH.set(k, h); }
      return h;
    };
    const ha = vh(i, j), hb = vh(i, j + 1), hc = vh(i + 1, j + 1), hd = vh(i + 1, j);
    // mesma diagonal de `terrainMesh` (a: i,j  b: i,j+1  c: i+1,j+1  d: i+1,j)
    if (Math.abs(ha - hc) < Math.abs(hb - hd)) return w > u ? ha + (hc - hb) * u + (hb - ha) * w : ha + (hd - ha) * u + (hc - hd) * w;
    return u + w < 1 ? ha + (hd - ha) * u + (hb - ha) * w : hc + (hb - hc) * (1 - u) + (hd - hc) * (1 - w);
  }

  /** Altura do chão sem os buracos. */
  private flatHeight(x: number, z: number): number {
    const raw = this.baseHeight(x, z);
    const pad = this.pad;
    let h = raw;
    if (pad) {
      const k = THREE.MathUtils.smoothstep(Math.hypot(x - pad.x, z - pad.z), pad.r, pad.r + 30);
      h = pad.level + (raw - pad.level) * k;
    }
    const s = this.caveAt(x, z);
    if (s && s.m > 0) h -= s.depth * floorK(s.m);
    return h;
  }

  /** Alísia: borda do mapa, titã, rochas rachadas e a malha do mundo. */
  private resolveAlisia(pos: THREE.Vector3, r: number, vel: THREE.Vector3): number {
    const dx = pos.x - this.center.x, dz = pos.z - this.center.z, d = Math.hypot(dx, dz);
    if (d > LIMITE) { pos.x = this.center.x + (dx / d) * LIMITE; pos.z = this.center.z + (dz / d) * LIMITE; vel.x *= -0.2; vel.z *= -0.2; }
    let up = this.game.tita?.resolveSphere(pos, r, vel) ?? -Infinity;
    for (const n of this.nodes) {
      if (!n.stuck || n.item !== 'pedra') continue;
      const o = n.object.position, R = 0.56 * n.ali!.esc + r, x = pos.x - o.x, y = pos.y - o.y - 0.3, z = pos.z - o.z, q = x * x + y * y + z * z;
      if (q >= R * R || q < 1e-4) continue;
      const l = Math.sqrt(q);
      pos.x += (x / l) * (R - l); pos.y += (y / l) * (R - l); pos.z += (z / l) * (R - l);
      if (y / l > 0.6) { up = Math.max(up, y / l); if (vel.y < 0) vel.y = 0; }
    }
    return Math.max(up, this.alisia!.resolveSphere(pos, r, vel));
  }

  /** Colisão do jogador com o chão e com a borda do mapa. */
  resolveSphere(pos: THREE.Vector3, radius: number, vel: THREE.Vector3): number {
    if (!this.def) return -Infinity;
    if (this.alisia) return this.resolveAlisia(pos, radius, vel);
    let up = -Infinity;
    if (this.pad) {
      const dx = pos.x - this.center.x, dz = pos.z - this.center.z;
      const r = Math.hypot(dx, dz);
      if (r > LIMIT) { pos.x = this.center.x + (dx / r) * LIMIT; pos.z = this.center.z + (dz / r) * LIMIT; vel.x *= -0.2; vel.z *= -0.2; }
      this.relics.collide(pos, radius, vel);
      up = this.collideSolids(pos, radius, vel);
      up = Math.max(up, this.game.worms?.collide(pos, radius, vel) ?? -Infinity);
      up = Math.max(up, this.game.boss?.collide(pos, radius, vel) ?? -Infinity);
    }
    const s = this.caveAt(pos.x, pos.z);
    if (s && (s.m > 0.003 || s.hm > 0.001)) return Math.max(up, this.resolveCave(s, pos, radius, vel));
    const ground = this.heightAt(pos.x, pos.z);
    if (pos.y - radius < ground) {
      pos.y = ground + radius;
      if (vel.y < 0) vel.y = 0;
      up = 1;
    }
    return up;
  }

  /**
   * Desempenho: cada `InstancedMesh` da decoração cobre o mapa todo, então o Three
   * nunca a descarta (nem na tela, nem na sombra) e desenhava milhões de triângulos
   * longe ou atrás da câmera. Aqui cada uma vira blocos por região (com ~24 peças ou
   * mais cada, para não multiplicar as chamadas de desenho), cada bloco com a sua
   * esfera: o que sai da tela ou da área da sombra é pulado. As peças miúdas (sem
   * sombra: mato, musgo, cascalho) somem além de 90 m e os detalhes dos cogumelos
   * (pintas 160 m, lamelas/véu/raízes 110 m), já apagados pela névoa (ver `cull`).
   */
  private chunkDecor() {
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), col = new THREE.Color();
    const out: THREE.InstancedMesh[] = [], trees = new Set(this.treeDecor), newTrees: THREE.InstancedMesh[] = [];
    for (const inst of this.decor) {
      if (inst.isInstancedMesh && !inst.userData.chunked && this.def?.id === 'vesper' && worthLod(inst)) {
        // floresta: versões simples para longe (ver `lod.ts`); a original só guarda as posições
        const mn = (Array.isArray(inst.material) ? inst.material[0] : inst.material).name, low = config.quality === 'baixa';
        const fine = /pinta|lamela|veu|raiz/.test(mn);
        const set = new LodSet(inst, fine ? (/pinta/.test(mn) ? (low ? 110 : 160) : low ? 55 : 110) : !inst.castShadow ? (low ? 65 : 90) : 0, inst.castShadow && !fine);
        this.group.remove(inst);
        this.group.add(...set.layers);
        this.lods.push(set);
        out.push(inst);
        if (trees.has(inst)) newTrees.push(inst);
        continue;
      }
      if (!inst.isInstancedMesh || inst.userData.chunked || inst.count < 32) { out.push(inst); if (trees.has(inst)) newTrees.push(inst); continue; }
      let R = 1;
      const pts: [number, number, number][] = [];
      for (let k = 0; k < inst.count; k++) {
        inst.getMatrixAt(k, m);
        m.decompose(p, q, sc);
        if (sc.x === 0) continue;
        pts.push([k, p.x, p.z]);
        R = Math.max(R, Math.hypot(p.x - this.center.x, p.z - this.center.z));
      }
      const tile = Math.max(40, Math.sqrt((Math.PI * R * R * 24) / Math.max(1, pts.length)));
      const cells = new Map<string, number[]>();
      for (const [k, x, z] of pts) {
        const key = `${Math.floor((x - this.center.x) / tile)},${Math.floor((z - this.center.z) / tile)}`;
        let l = cells.get(key);
        if (!l) cells.set(key, (l = []));
        l.push(k);
      }
      const small = !inst.castShadow;
      // detalhes dos cogumelos do kit (pintas, lamelas, véu, raízes): sem sombra e só de perto
      const mname = (Array.isArray(inst.material) ? inst.material[0] : inst.material).name;
      const detail = /pinta|lamela|veu|raiz/.test(mname);
      for (const list of cells.values()) {
        const c = new THREE.InstancedMesh(inst.geometry, inst.material, list.length);
        c.name = inst.name;
        c.castShadow = inst.castShadow && !detail;
        c.receiveShadow = inst.receiveShadow;
        c.renderOrder = inst.renderOrder;
        c.userData = { ...inst.userData, chunked: true };
        list.forEach((k, i) => {
          inst.getMatrixAt(k, m);
          c.setMatrixAt(i, m);
          if (inst.instanceColor) { inst.getColorAt(k, col); c.setColorAt(i, col); }
        });
        c.computeBoundingSphere();
        const bs = c.boundingSphere!;
        this.group.add(c);
        out.push(c);
        if (trees.has(inst)) newTrees.push(c);
        this.chunks.push({ inst: c, x: bs.center.x, z: bs.center.z, r: bs.radius, far: small ? 90 : detail ? (/pinta/.test(mname) ? 160 : 110) : 0 });
      }
      this.group.remove(inst);
      inst.dispose();
    }
    this.decor = out;
    this.treeDecor = newTrees;
  }

  /** Escolhe a versão de cada peça da floresta quando a câmera andou ou virou (ver `LodSet`). */
  private updateLods() {
    if (!this.lods.length) return;
    const cam = this.game.camera, e = cam.matrixWorld.elements, l = this.lodCam;
    const moved = Math.hypot(e[12] - l[0], e[13] - l[1], e[14] - l[2]) > 1.5 || -e[8] * l[3] - e[9] * l[4] - e[10] * l[5] < 0.995;
    const seen = this.lods.reduce((s, x) => s + x.src.instanceMatrix.version, 0);
    if (!moved && seen === this.lodSeen) return;
    this.lodSeen = seen;
    l[0] = e[12]; l[1] = e[13]; l[2] = e[14]; l[3] = -e[8]; l[4] = -e[9]; l[5] = -e[10];
    // folga nos lados para nada aparecer na borda entre uma escolha e outra
    const P = this.lodP.copy(cam.projectionMatrix);
    P.elements[0] *= 0.72; P.elements[5] *= 0.72;
    this.lodView.setFromProjectionMatrix(P.multiply(cam.matrixWorldInverse));
    const keep = this.game.space.light.castShadow ? 72 : 6, range = lodRange();
    for (const s of this.lods) s.update(e[12], e[14], this.lodView, keep, range);
  }

  /** Esconde blocos miúdos e frutos/minérios soltos longe da câmera (a névoa já os apagava). */
  private cull() {
    const c = this.game.camera.position;
    for (const ch of this.chunks) if (ch.far) ch.inst.visible = Math.hypot(ch.x - c.x, ch.z - c.z) - ch.r < ch.far;
    for (const n of this.nodes) {
      const o = n.object.position;
      n.object.visible = n.hooked || Math.abs(o.x - c.x) + Math.abs(o.z - c.z) < 120;
    }
  }

  /**
   * O chão mudou em volta de (x, z) (buraco novo): a decoração dentro do poço some,
   * a da borda acompanha o chão; colisões e recursos também.
   */
  private groundChanged(x: number, z: number, r: number, before: (x: number, z: number) => number) {
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    for (const inst of this.decor) {
      let dirty = false;
      for (let k = 0; k < inst.count; k++) {
        inst.getMatrixAt(k, m);
        m.decompose(p, q, sc);
        if (Math.abs(p.x - x) > r || Math.abs(p.z - z) > r || Math.hypot(p.x - x, p.z - z) > r) continue;
        if (this.sunk(p.x, p.z)) sc.setScalar(0);
        else p.y += this.heightAt(p.x, p.z) - before(p.x, p.z);
        inst.setMatrixAt(k, m.compose(p, q, sc));
        dirty = true;
      }
      if (dirty) inst.instanceMatrix.needsUpdate = true;
    }
    const ci = Math.floor((x - this.origin.x) / SOLID_CELL), cj = Math.floor((z - this.origin.z) / SOLID_CELL), n = Math.ceil(r / SOLID_CELL) + 1;
    for (let di = -n; di <= n; di++) for (let dj = -n; dj <= n; dj++) {
      const k = this.solidKey(ci + di, cj + dj);
      const list = this.solids.get(k);
      if (!list) continue;
      const keep = list.filter((sd) => !this.sunk(sd.x, sd.z));
      for (const sd of keep) if (Math.hypot(sd.x - x, sd.z - z) < r) sd.y += this.heightAt(sd.x, sd.z) - before(sd.x, sd.z);
      this.solids.set(k, keep);
    }
    for (const nd of this.nodes) {
      const o = nd.object.position;
      if (nd.cave || nd.hooked || Math.hypot(o.x - x, o.z - z) > r) continue;
      const dy = this.heightAt(o.x, o.z) - before(o.x, o.z);
      o.y += dy;
      nd.baseY += dy;
    }
  }

  /**
   * Trilha de uma minhoca passando raso: a terra por cima fica revolvida e mais
   * escura (`k` = força, 0..1). As marcas ficam até decolar.
   */
  scar(x: number, z: number, r: number, k: number) {
    const n = this.nearInfo;
    if (!n) return;
    const col = n.geo.attributes.color as THREE.BufferAttribute;
    const W = n.segs + 1;
    const i0 = Math.max(0, Math.floor((x - r - n.x0) / n.step)), i1 = Math.min(n.segs, Math.ceil((x + r - n.x0) / n.step));
    const j0 = Math.max(0, Math.floor((z - r - n.z0) / n.step)), j1 = Math.min(n.segs, Math.ceil((z + r - n.z0) / n.step));
    let lo = Infinity, hi = -1;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot(n.x0 + i * n.step - x, n.z0 + j * n.step - z) / r;
      if (d >= 1) continue;
      const v = j * W + i;
      const f = 1 - k * 0.12 * (1 - d * d);
      for (let c = 0; c < 3; c++) {
        const cur = col.getComponent(v, c);
        col.setComponent(v, c, Math.max(n.base[v * 3 + c] * 0.58, cur * f));
      }
      lo = Math.min(lo, v); hi = Math.max(hi, v);
    }
    if (hi < 0) return;
    col.addUpdateRange(lo * 3, (hi - lo + 1) * 3);
    col.needsUpdate = true;
  }

  private shadowBasis = new THREE.Matrix4();
  private shadowInv = new THREE.Matrix4();
  private shadowP = new THREE.Vector3();

  /**
   * Sombra do sol: a câmera de sombra acompanha o jogador, presa à grade dos texels
   * (a borda das sombras não treme ao andar). De tempos em tempos marca o que
   * apareceu de novo (peças construídas, bichos, recursos) para projetar sombra.
   */
  private updateShadows(dt: number) {
    const g = this.game, light = g.space.light;
    if (!light.castShadow) return;
    this.shadowT -= dt;
    if (this.shadowT <= 0) {
      this.shadowT = 1;
      markShadows(this.group);
      markShadows(g.platform.group);
      markShadows(this.relics.root);
      markShadows(g.creatures.group);
      markShadows(g.worms.group);
      markShadows(g.boss.group);
    }
    const cam = light.shadow.camera;
    const texel = (cam.right - cam.left) / light.shadow.mapSize.x;
    const dir = g.space.sunDir;
    this.shadowBasis.lookAt(dir, ORIGIN, UP);
    this.shadowInv.copy(this.shadowBasis).transpose();
    const p = this.shadowP.copy(g.player.position).applyMatrix4(this.shadowInv);
    p.x = Math.round(p.x / texel) * texel;
    p.y = Math.round(p.y / texel) * texel;
    p.applyMatrix4(this.shadowBasis);
    light.target.position.copy(p);
    light.position.copy(p).addScaledVector(dir, 250);
    light.target.updateMatrixWorld();
  }

  private solidKey(i: number, j: number) { return (i + 4096) * 8192 + (j + 4096); }

  private addSolid(sd: Solid) {
    const k = this.solidKey(Math.floor((sd.x - this.origin.x) / SOLID_CELL), Math.floor((sd.z - this.origin.z) / SOLID_CELL));
    let list = this.solids.get(k);
    if (!list) this.solids.set(k, (list = []));
    list.push(sd);
  }

  /** Pedras grandes (elipsoides), troncos e colunas de gelo (cilindros). */
  private collideSolids(pos: THREE.Vector3, radius: number, vel: THREE.Vector3): number {
    let up = -Infinity;
    const ci = Math.floor((pos.x - this.origin.x) / SOLID_CELL), cj = Math.floor((pos.z - this.origin.z) / SOLID_CELL);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const list = this.solids.get(this.solidKey(ci + di, cj + dj));
      if (!list) continue;
      for (const sd of list) {
        if (sd.top) {
          // chapéu: só segura quem desce em cima dele
          const dx = pos.x - sd.x, dz = pos.z - sd.z, foot = pos.y - radius;
          if (vel.y > 0.01 || dx * dx + dz * dz > sd.ax * sd.ax || foot > sd.y || foot < sd.y - 0.45) continue;
          pos.y = sd.y + radius;
          vel.y = 0;
          up = 1;
          continue;
        }
        if (sd.cyl) {
          if (pos.y + radius < sd.y || pos.y - radius > sd.y + sd.ay) continue;
          const dx = pos.x - sd.x, dz = pos.z - sd.z, d = Math.hypot(dx, dz), min = sd.ax + radius;
          if (d >= min || d < 1e-5) continue;
          const nx = dx / d, nz = dz / d;
          pos.x = sd.x + nx * min;
          pos.z = sd.z + nz * min;
          const into = vel.x * nx + vel.z * nz;
          if (into < 0) { vel.x -= nx * into; vel.z -= nz * into; }
          continue;
        }
        const ex = sd.ax + radius, ey = sd.ay + radius, ez = sd.az + radius;
        const lx = pos.x - sd.x, ly = pos.y - sd.y, lz = pos.z - sd.z;
        const L = Math.hypot(lx / ex, ly / ey, lz / ez);
        if (L >= 1 || L < 1e-6) continue;
        // volta para a casca do elipsoide, na mesma direção
        const px = lx / L, py = ly / L, pz = lz / L;
        let nx = px / (ex * ex), ny = py / (ey * ey), nz = pz / (ez * ez);
        const nl = Math.hypot(nx, ny, nz);
        nx /= nl; ny /= nl; nz /= nl;
        pos.set(sd.x + px, sd.y + py, sd.z + pz);
        const vn = vel.x * nx + vel.y * ny + vel.z * nz;
        if (sd.bounce && ny > 0.5 && vel.y < -0.5) {
          // chapéu-mola: o chapéu afunda e devolve o pulo
          vel.y = Math.max(sd.kick ?? 0, -vel.y * sd.bounce);
          this.sprung = true;
          continue;
        }
        if (vn < 0) { vel.x -= nx * vn; vel.y -= ny * vn; vel.z -= nz * vn; }
        up = Math.max(up, ny);
      }
    }
    return up;
  }

  /**
   * Colisão perto de uma caverna: por cima da rocha, o chão de fora; no vão,
   * chão e teto, e paredes (teto baixo ou chão íngreme demais) empurram para dentro.
   */
  private resolveCave(s: CaveSample, pos: THREE.Vector3, radius: number, vel: THREE.Vector3): number {
    let F = this.heightAt(pos.x, pos.z);
    let r = this.rock(s, pos.x, pos.z, F);
    if (r.covered && pos.y > (r.C + r.T) / 2) {
      if (pos.y - radius < r.T) { pos.y = r.T + radius; if (vel.y < 0) vel.y = 0; return 1; }
      return -Infinity;
    }
    // parede: só a esfera de baixo (perto do chão) é empurrada
    if (s.m > 0.003 && pos.y - radius < F + 0.7) {
      const e = 0.6;
      const slope = Math.hypot(this.heightAt(pos.x + e, pos.z) - F, this.heightAt(pos.x, pos.z + e) - F) / e;
      const low = r.covered && r.C - F < 2.3;
      if (slope > 1.25 || low) {
        const c = s.cave;
        const gx = this.caves.sample(c, pos.x + e, pos.z).m - this.caves.sample(c, pos.x - e, pos.z).m;
        const gz = this.caves.sample(c, pos.x, pos.z + e).m - this.caves.sample(c, pos.x, pos.z - e).m;
        const gl = Math.hypot(gx, gz);
        if (gl > 1e-5) {
          const nx = gx / gl, nz = gz / gl;
          const push = Math.min(0.35, 0.08 + (low ? (2.3 - (r.C - F)) * 0.3 : (slope - 1.25) * 0.25));
          pos.x += nx * push;
          pos.z += nz * push;
          const into = vel.x * nx + vel.z * nz;
          if (into < 0) { vel.x -= nx * into; vel.z -= nz * into; }
          const s2 = this.caveAt(pos.x, pos.z);
          F = this.heightAt(pos.x, pos.z);
          if (s2) r = this.rock(s2, pos.x, pos.z, F);
        }
      }
    }
    let up = -Infinity;
    if (pos.y - radius < F) { pos.y = F + radius; if (vel.y < 0) vel.y = 0; up = 1; }
    if (r.covered && pos.y + radius > r.C) {
      pos.y = r.C - radius;
      if (vel.y > 0) vel.y = 0;
      up = Math.max(up, -1);
    }
    return up;
  }

  /** Raio da área plana: a plataforma inteira e um pouco mais. */
  private padRadius() {
    let ext = 0;
    for (const c of this.game.platform.cells.values()) ext = Math.max(ext, Math.hypot(c.x, c.z) * 2.4);
    return ext + 8;
  }

  /**
   * O globo virou chão (ver `Descent`): monta o relevo com o nível de referência em `groundY`
   * (bem abaixo da plataforma) em volta de `origin`, e troca o céu. `build = false` quando
   * um `settle` vem logo em seguida (ele monta tudo de novo: montar duas vezes travava o pouso).
   */
  prepare(planet: PlanetDef, seed: number, groundY: number, origin: THREE.Vector3, exact = false, anchor?: [number, number] | null, build = true) {
    const g = this.game;
    if (this.def) this.clear();
    this.def = planet;
    this.seed = seed;
    this.anchor = { x: anchor?.[0] ?? 0, z: anchor?.[1] ?? 0 };
    this.rs = this.site;
    this.noise = makeNoise(seed);
    this.soft = makeSoftNoise(seed);
    this.origin.set(origin.x, 0, origin.z);
    this.center.copy(this.origin);
    this.groundY = groundY;
    // `exact`: o chão bem embaixo da origem fica exatamente em `groundY`
    if (exact) this.groundY -= this.baseHeight(origin.x, origin.z) - groundY;
    this.pad = null;
    this.palette = planet.chao.map((h) => new THREE.Color(h));
    this.rockColor.setHex(ROCK[planet.id] ?? 0x45484e);
    if (planet.id === 'alisia') this.caves.caves = [];
    else this.caves.layout(planet, seed, origin.x, origin.z, this.anchor.x, this.anchor.z);
    this.holes.clear();
    // o que já foi cavado neste planeta (coordenadas do mapa → mundo)
    this.digs.enter(planet.id, this.anchor.x - this.origin.x, this.anchor.z - this.origin.z);
    if (build) this.rebuild();
    else this.clear();
    g.scene.add(this.group);
    this.saved ??= { bg: g.scene.background as THREE.Color, fog: g.scene.fog };
    g.scene.background = this.skyColor;
    g.scene.fog = this.fog;
    this.mood.enter(planet);
    g.skyPlanets.show(planet);
    this.setAir(1);
  }

  /**
   * Céu e neblina conforme a altitude: `k` = 0 no alto da atmosfera, 1 no chão.
   * Lá em cima o céu é mais escuro e a neblina rala (dá para ver o chão de longe).
   */
  setAir(k: number) {
    this.air = THREE.MathUtils.clamp(k, 0, 1);
    this.applyFog();
  }

  /**
   * Céu e névoa do lugar, misturados com a tempestade (se houver): névoa de distância
   * escura e uma névoa rasteira que enche os vales (os morros saem de dentro dela).
   */
  private applyFog() {
    const p = this.def, L = this.mood.look;
    if (!p || !L) return;
    const k = this.air;
    const space = new THREE.Color(0x02030a);
    this.fog.color.copy(space).lerp(new THREE.Color(L.fog), p.atmosfera === null ? 1 : 0.45 + 0.55 * k);
    // sem ar a névoa não muda com a altura (esconde a borda do chão lá longe)
    this.fog.density = p.atmosfera === null ? L.density : L.density * (0.12 + 0.88 * k * k);
    this.fog.mist = L.mist;
    this.fog.falloff = L.mistFall;
    this.fog.base = (this.pad?.level ?? this.groundY) + L.mistBase;
    // Vesper 2.0: dentro da caverna a névoa fica roxa e grossa (0x2a1040, 0,02)
    if (this.caveFogK > 0.001) {
      this.fog.color.lerp(CAVE_FOG, this.caveFogK);
      this.fog.density += (0.02 - this.fog.density) * this.caveFogK;
      this.fog.mist *= 1 - this.caveFogK;
    }
    const w = this.weatherFog;
    if (w && w.k > 0) {
      this.fog.color.lerp(w.color, w.k);
      this.fog.density += (w.density - this.fog.density) * w.k;
      this.fog.mist += (1 - this.fog.mist) * w.k * 0.5;
      this.fog.falloff += w.k * 10;
    }
    this.fog.sync();
    this.skyColor.copy(this.fog.color);
    this.mood.sky(k, w ? w.color : null, w?.k ?? 0);
  }

  /** Altura média do relevo na área do pouso em volta de (x, z). */
  private padLevel(x: number, z: number) {
    const r = this.padRadius();
    let sum = 0;
    for (let i = 0; i < 9; i++) {
      const a = (i / 8) * Math.PI * 2, rr = i === 8 ? 0 : r * 0.6;
      sum += this.baseHeight(x + Math.cos(a) * rr, z + Math.sin(a) * rr);
    }
    return sum / 9;
  }

  /**
   * Ponto de pouso escolhido: aplaina o chão em volta de (x, z) no nível do relevo
   * ali (ou em `level`), espalha os recursos e devolve o nível.
   */
  settle(x: number, z: number, level?: number): number {
    const r = this.padRadius();
    level ??= this.padLevel(x, z);
    this.pad = { x, z, level, r };
    this.center.set(x, 0, z);
    this.rs = this.site;
    this.rebuild();
    this.spawnNodes(this.def!);
    this.chunkDecor();
    this.game.creatures.populate();
    this.game.worms.populate();
    this.game.boss.populate();
    this.game.tita.populate();
    return level;
  }

  /**
   * Compila os shaders do chão novo em segundo plano (KHR_parallel_shader_compile) e só o
   * mostra quando prontos: sem isso o primeiro quadro no planeta compilava tudo e travava.
   */
  warm() {
    const g = this.game, grp = this.alisia?.cena ?? this.group;
    let done = false;
    const show = () => { if (!done) { done = true; grp.visible = true; } };
    grp.visible = false;
    // Alísia tem bem mais materiais e a nuvem da descida ainda cobre a tela por um tempo
    setTimeout(show, this.alisia ? 2200 : 1200);
    // compila para o buffer em que a cena é desenhada de verdade: com o alvo nulo saía outra
    // versão dos shaders (com o tom da tela) e tudo era compilado de novo na hora de aparecer
    try { g.compileFor(grp).then(show, show); } catch { show(); }
  }

  /** Pousou de vez: o chão vale para tudo (gravidade, recursos, objetivo). */
  activate() {
    const g = this.game;
    this.planet = this.def;
    g.player.gravity = this.planet!.gravidade;
    this.feel.enter(this.planet!);
    const al = this.alisia;
    g.player.snap = al ? (f) => al.chao(f.x, f.z, f.y + 0.3) : null;
    g.eco.flags.add('landed');
    this.setAir(1);
    if (this.planet!.id === 'cinza') { this.sand = new SandWind(); g.scene.add(this.sand.mesh); }
  }

  /** Vento de Cinza: relógio e rajadas dos shaders (nuvens, areia no chão) e os véus de areia. */
  private updateWind(dt: number) {
    if (this.def?.id !== 'cinza') return;
    const t = WIND_T.value, storm = this.weatherFog?.k ?? 0;
    // rajadas: o vento cresce e afrouxa sem se repetir de forma óbvia
    const gust = 0.85 + 0.3 * Math.sin(t * 0.31) * Math.sin(t * 0.13 + 1) + storm * 0.7;
    WIND_T.value = (t + dt * (1 + storm * 0.6)) % 100000;
    WIND_K.value = gust;
    this.sand?.update(dt, this.game.camera.position, this, gust, this.fog.color);
  }

  /** Chão montado (semente, origem do relevo, nível e ponto de pouso), para salvar e para a dupla. */
  groundState(): SurfaceGround | null {
    if (!this.def || !this.pad) return null;
    return { seed: this.seed, o: [this.origin.x, this.origin.z], gy: this.groundY, pad: [this.pad.x, this.pad.z, this.pad.level], a: [this.anchor.x, this.anchor.z], d: 2 };
  }

  /**
   * Pouso imediato (carregar jogo ou entrar numa sala já pousada). Com `ground`, monta
   * exatamente o mesmo chão de antes (mesmas cavernas, recursos e bichos).
   */
  land(planet: PlanetDef, seed = Math.floor(this.rand() * 1e6) + 1, ground?: SurfaceGround | null) {
    if (ground) {
      this.prepare(planet, ground.seed, ground.gy, new THREE.Vector3(ground.o[0], 0, ground.o[1]), false, ground.a, false);
      if (planet.id === 'cinza' && ground.d !== 2) {
        // jogo salvo quando Cinza ainda tinha crateras: o relevo mudou, então o deserto sobe ou
        // desce inteiro para a nave continuar pousada na altura em que estava
        this.groundY += ground.pad[2] - this.padLevel(ground.pad[0], ground.pad[1]);
      }
      this.settle(ground.pad[0], ground.pad[1], ground.pad[2]);
      this.activate();
      return;
    }
    const gp = this.game.platform.group.position;
    const level = this.game.platform.lowestY() - 0.02;
    this.prepare(planet, seed, level, gp, false, null, false);
    this.settle(gp.x, gp.z, level);
    this.activate();
  }

  takeoff() {
    const g = this.game;
    this.def = null;
    this.clear();
    // no espaço nada projeta sombra; a luz volta a ser só uma direção
    g.platform.group.traverse((o) => { o.castShadow = false; });
    const light = g.space.light;
    light.position.copy(g.space.sunDir).multiplyScalar(100);
    light.target.position.set(0, 0, 0);
    light.target.updateMatrixWorld();
    if (this.saved) { g.scene.background = this.saved.bg; g.scene.fog = this.saved.fog; }
    this.saved = null;
    this.mood.leave();
    g.space.sky.visible = true;
    g.skyPlanets.show(null);
    g.player.gravity = 7.5;
    g.player.snap = null;
    this.feel.leave();
    this.sand?.dispose();
    this.sand = null;
    this.planet = null;
    this.pad = null;
    this.holes.clear();
    this.digs.leave();
    this.digPending = null;
  }

  private clear() {
    this.alisia?.dispose();
    this.alisia = null;
    this.game.tita?.clear();
    kitOres = this.def?.id === 'vesper';
    this.vertH.clear();
    this.patches.reset();
    this.solids.clear();
    this.game.creatures?.clear();
    this.game.worms?.clear();
    this.game.boss?.clear();
    this.relics?.clear();
    this.game.scene.remove(this.group);
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
    this.group = new THREE.Group();
    if (this.def) this.game.scene.add(this.group);
    this.fruitFx.clear();
    this.group.add(this.fruitFx.group);
    this.nodes = [];
    this.decor = [];
    this.treeDecor = [];
    this.chunks = [];
    for (const s of this.lods) s.dispose();
    this.lods = [];
    this.lodCam.fill(1e9);
    this.fruitTrees = [];
    this.moss = [];
    this.nearInfo = null;
  }

  /** Monta de novo o terreno e a decoração em volta do centro atual. */
  private rebuild() {
    this.clear();
    const p = this.def!;
    if (p.id === 'alisia') {
      this.caveRects = [];
      if (alisiaPack.pronto) this.alisia = new AlisiaWorld(this.game, this.center.x, this.center.z, this.pad?.level ?? this.groundY);
      this.shadowT = 0;
      if (this.pad) this.relics.sound.start(p.id);
      return;
    }
    // caixas das cavernas encaixadas na grade da malha principal (que fica furada ali)
    const segs = segsFor();
    const step = SIZE / segs, gx = this.center.x - SIZE / 2, gz = this.center.z - SIZE / 2;
    detailOrigin.value.set(this.origin.x, this.groundY, this.origin.z);
    this.caveRects = this.caves.caves.map((c) => ({
      x0: gx + Math.floor((c.x0 - gx) / step) * step, x1: gx + Math.ceil((c.x1 - gx) / step) * step,
      z0: gz + Math.floor((c.z0 - gz) / step) * step, z1: gz + Math.ceil((c.z1 - gz) / step) * step, coarse: step,
    }));
    const ground = withDetail(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: p.id === 'hydra' ? 0.72 : 0.9, metalness: 0 }), p.id);
    this.groundMat = ground;
    const near = this.terrainMesh(SIZE, segs, 0, 0, ground);
    near.castShadow = true;
    this.group.add(near);
    // buracos das minhocas e o que foi cavado aqui antes
    this.patches.mark([...this.holes.areas(), ...this.digs.areas()]);
    this.group.add(p.id === 'cinza' ? this.ringMesh(ground) : this.terrainMesh(FAR, 110, SIZE / 2 - 40, p.relevo * 0.5 + 2, ground));
    const host = {
      planet: p,
      base: (x: number, z: number) => this.baseHeight(x, z),
      coarse: (x: number, z: number) => this.heightAt(x, z),
      noise: (x: number, z: number) => this.noise(x, z),
      groundColor: (x: number, z: number, y: number, slope: number, out: THREE.Color) => this.groundColor(x, z, y, slope, out),
    };
    this.caves.caves.forEach((c, i) => this.group.add(this.caves.build(c, host, this.caveRects[i])));
    // as naves caídas primeiro: a decoração do chão desvia delas
    this.relics.build(p);
    this.buildDecor(p);
    this.shadowT = 0;
  }

  /** Cor do chão: altura, manchas, rocha nas encostas e detalhes de cada planeta. */
  groundColor(x: number, z: number, y: number, slope: number, out: THREE.Color): THREE.Color {
    const p = this.def!;
    const [ca, cb, cd] = this.palette;
    const rel = y - this.groundY;
    const ox = x - this.origin.x, oz = z - this.origin.z;
    out.copy(ca).lerp(rel > 0 ? cb : cd, Math.min(1, Math.abs(rel) / (p.relevo * 0.8)));
    const n = this.noise(ox / 25 + 300, oz / 25), patch = this.noise(ox / 70 - 120, oz / 70 + 40);
    const spots = p.id === 'cinza' ? 0.4 : 1;
    out.offsetHSL(0, 0, (n * 0.04 + patch * 0.035) * spots);
    if (p.id === 'cinza') {
      // areia lisa; só as encostas das montanhas (longe) mostram a rocha
      if (slope > 0.5) out.lerp(this.rockColor, Math.min(0.9, (slope - 0.5) * 2.2));
      return out;
    }
    if (slope > 0.3) out.lerp(this.rockColor, Math.min(0.8, (slope - 0.3) * 1.1));
    if (p.id === 'hydra') {
      // rachaduras azuis no gelo
      const r = Math.abs(this.noise(ox / 28 + 5, oz / 28 - 5));
      if (r < 0.035) out.lerp(new THREE.Color(0x3d8fd0), ((0.035 - r) / 0.035) * 0.6);
    } else if (p.id === 'vesper' && patch > 0.22) {
      // musgo azul-esverdeado
      out.lerp(new THREE.Color(0x1f5a54), Math.min(0.55, (patch - 0.22) * 2.2));
    }
    return out;
  }

  /**
   * Grade de terreno centrada no centro atual, com altura absoluta e sombreamento
   * suave. `hole` deixa um buraco no meio (para o anel distante) e `drop` o afunda
   * um pouco (o detalhado fica por cima). A cor sai por vértice, escurecida nas
   * dobras (covas, pés de morro) e clareada nas cristas.
   */
  private terrainMesh(size: number, segs: number, hole: number, drop: number, mat: THREE.Material) {
    const step = size / segs, half = size / 2, W = segs + 1;
    const cx = this.center.x, cz = this.center.z;
    const pos = new Float32Array(W * W * 3), H = new Float32Array(W * W);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const k = j * W + i, x = -half + i * step, z = -half + j * step;
      const h = this.heightAt(cx + x, cz + z) - drop;
      H[k] = h;
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
    }
    const rects = hole ? [] : this.caveRects;
    const idx: number[] = [];
    const quad = new Int32Array(hole ? 0 : segs * segs).fill(-1);
    for (let i = 0; i < segs; i++) for (let j = 0; j < segs; j++) {
      const x0 = -half + i * step, z0 = -half + j * step, x1 = x0 + step, z1 = z0 + step;
      if (hole && Math.max(Math.abs(x0), Math.abs(x1)) < hole && Math.max(Math.abs(z0), Math.abs(z1)) < hole) continue;
      const mx = cx + (x0 + x1) / 2, mz = cz + (z0 + z1) / 2;
      if (rects.some((r) => mx > r.x0 && mx < r.x1 && mz > r.z0 && mz < r.z1)) continue;
      const a = j * W + i, b = (j + 1) * W + i, c = (j + 1) * W + i + 1, d = j * W + i + 1;
      if (!hole) quad[i * segs + j] = idx.length;
      // a diagonal que acompanha o relevo (sem dentes de serra nas encostas)
      if (Math.abs(H[a] - H[c]) < Math.abs(H[b] - H[d])) idx.push(a, b, c, a, c, d);
      else idx.push(a, b, d, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal as THREE.BufferAttribute;
    const cols = new Float32Array(W * W * 3);
    const col = new THREE.Color();
    const at = (i: number, j: number) => H[Math.min(W - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i))];
    const reach = Math.max(1, Math.round(5 / step));
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const k = j * W + i;
      const ny = Math.max(0.05, nrm.getY(k));
      const slope = Math.hypot(nrm.getX(k), nrm.getZ(k)) / ny;
      this.groundColor(cx + pos[k * 3], cz + pos[k * 3 + 2], H[k] + drop, slope, col);
      const avg = (at(i - reach, j) + at(i + reach, j) + at(i, j - reach) + at(i, j + reach)) / 4;
      const cav = (H[k] - avg) / (reach * step);
      col.multiplyScalar(THREE.MathUtils.clamp(1 + cav * 0.9, 0.78, 1.1));
      cols[k * 3] = col.r; cols[k * 3 + 1] = col.g; cols[k * 3 + 2] = col.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    if (!hole) {
      // a malha principal fica em coordenadas do mundo (os retalhos dos buracos e as trilhas usam)
      for (let k = 0; k < W * W; k++) { pos[k * 3] += cx; pos[k * 3 + 2] += cz; }
      geo.computeBoundingSphere();
      this.nearInfo = { geo, segs, step, x0: cx - half, z0: cz - half, quad, base: cols.slice() };
    }
    const mesh = new THREE.Mesh(geo, mat);
    if (hole) mesh.position.set(cx, 0, cz);
    mesh.receiveShadow = true;
    return mesh;
  }

  /**
   * Cinza: o chão distante em anéis (finos perto, largos longe). Com o mesmo número de
   * triângulos da grade quadrada, as montanhas logo depois do limite saem bem mais nítidas.
   */
  private ringMesh(mat: THREE.Material) {
    const A = config.quality === 'baixa' ? 200 : 288, RINGS = config.quality === 'baixa' ? 40 : 52;
    const r0 = SIZE / 2 - 46, r1 = FAR / 2, cx = this.center.x, cz = this.center.z, W = A + 1;
    const pos = new Float32Array(W * (RINGS + 1) * 3), cols = new Float32Array(pos.length), idx: number[] = [];
    for (let j = 0; j <= RINGS; j++) {
      // passo crescente: ~14 m no começo, centenas de metros no horizonte
      const r = r0 * (r1 / r0) ** ((j / RINGS) ** 1.35);
      // sob a malha detalhada (até a quina dela) fica um pouco mais baixo
      const drop = 3.5 * (1 - ss(r, SIZE * 0.71, SIZE * 0.9));
      for (let i = 0; i <= A; i++) {
        const a = ((i % A) / A) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r, k = (j * W + i) * 3;
        pos[k] = x; pos[k + 1] = this.heightAt(cx + x, cz + z) - drop; pos[k + 2] = z;
        if (i < A && j < RINGS) { const p = j * W + i; idx.push(p, p + 1, p + W, p + 1, p + W + 1, p + W); }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const n = geo.attributes.normal as THREE.BufferAttribute, col = new THREE.Color();
    for (let j = 0; j <= RINGS; j++) for (let i = 0; i <= A; i++) {
      const k = j * W + i;
      // emenda da volta: a mesma normal dos dois lados
      if (i === A) n.setXYZ(k, n.getX(j * W), n.getY(j * W), n.getZ(j * W));
      this.groundColor(cx + pos[k * 3], cz + pos[k * 3 + 2], pos[k * 3 + 1], Math.hypot(n.getX(k), n.getZ(k)) / Math.max(0.05, n.getY(k)), col);
      col.toArray(cols, k * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, 0, cz);
    mesh.receiveShadow = true;
    return mesh;
  }

  /**
   * Espalha instâncias numa grade presa ao mundo (cada casa tem no máximo uma, com
   * posição sorteada fixa): ao assentar, o que já estava à vista continua no lugar.
   * As maiores ganham colisão (`solid`) e todas podem projetar sombra.
   */
  private scatter(parts: ScatterPart[], o: ScatterOpts) {
    const count = Math.round(o.count * decorK());
    const tilt = o.tilt ?? 0.15, sink = o.sink ?? 0, salt = o.salt ?? 1;
    const R = o.reach ?? LIMIT;
    const cell = Math.sqrt((Math.PI * R * R) / Math.max(1, count));
    // grade presa ao mapa do planeta (mesmo lugar, mesmas pedras)
    const ox = this.origin.x - this.anchor.x, oz = this.origin.z - this.anchor.z;
    const mats: THREE.Matrix4[] = [];
    const ups: THREE.Matrix4[] = [];
    const tints: number[] = [];
    const q = new THREE.Quaternion(), qUp = new THREE.Quaternion(), qSlope = new THREE.Quaternion(), qLean = new THREE.Quaternion();
    const tX = new THREE.Vector3(), tZ = new THREE.Vector3(), nrm = new THREE.Vector3();
    const spots = this.wreckSpots;
    const near = (x: number, z: number, extra: number, k = 1) => spots.some((sp) => Math.abs(sp.x - x) < sp.r * k + extra && Math.abs(sp.z - z) < sp.r * k + extra && Math.hypot(sp.x - x, sp.z - z) < sp.r * k + extra);
    const i0 = Math.floor((this.center.x - R - ox) / cell), i1 = Math.ceil((this.center.x + R - ox) / cell);
    const j0 = Math.floor((this.center.z - R - oz) / cell), j1 = Math.ceil((this.center.z + R - oz) / cell);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const r = (k: number) => hash3(i, j, salt * 977 + k + this.seed);
      const x = ox + (i + r(1)) * cell, z = oz + (j + r(2)) * cell;
      if (Math.hypot(x - this.center.x, z - this.center.z) > R) continue;
      if (this.pad && Math.hypot(x - this.pad.x, z - this.pad.z) < o.minR) continue;
      const cs = this.caveAt(x, z);
      if (cs && cs.m > 0.005) continue;
      if (this.relics.blocked(x, z)) continue;
      if (this.holes.inside(x, z, 1.15)) continue;
      const sc = o.scale[0] + r(3) * (o.scale[1] - o.scale[0]);
      // destroços: longe dos outros grandes, das naves e da sucata miúda dentro deles
      if (o.space && (near(x, z, o.space * sc + 0.8) || this.relics.blocked(x, z, o.space * sc))) continue;
      if (o.avoid && (near(x, z, 0.2, 0.9) || this.relics.blocked(x, z, 1))) continue;
      const sy = o.stretch ? sc * (0.55 + r(7) * 0.9) : sc;
      const sz = o.stretch ? sc * (0.7 + r(8) * 0.6) : sc;
      const yaw = r(5) * 6.28;
      let y = this.topAt(x, z) - sink * sc;
      if (o.seat) {
        // deita na inclinação do chão medida nas pontas da peça (nada de ponta no ar)
        const ax = o.seat[0] * sc, az = o.seat[1] * sz, c = Math.cos(yaw), si = Math.sin(yaw);
        const hx1 = this.topAt(x + c * ax, z - si * ax), hx0 = this.topAt(x - c * ax, z + si * ax);
        const hz1 = this.topAt(x + si * az, z + c * az), hz0 = this.topAt(x - si * az, z - c * az);
        tX.set(c * 2 * ax, hx1 - hx0, -si * 2 * ax);
        tZ.set(si * 2 * az, hz1 - hz0, c * 2 * az);
        nrm.crossVectors(tZ, tX).normalize();
        qSlope.setFromUnitVectors(UP, nrm);
        qUp.setFromAxisAngle(UP, yaw).premultiply(qSlope);
        qLean.setFromEuler(new THREE.Euler((r(4) - 0.5) * tilt, 0, (r(6) - 0.5) * tilt));
        q.copy(qUp).multiply(qLean);
        // chão torto demais embaixo da peça (crista ou cova): pula, senão ela fica
        // enterrada até o topo ou com o meio no ar
        const hc = this.topAt(x, z), avg = (hx0 + hx1 + hz0 + hz1) / 4;
        if (Math.abs(hc - avg) > 0.12 * sc + 0.15) continue;
        y = Math.min(hc, avg) - sink * sc;
        if (o.feet) {
          // cada pé tem que tocar o chão (nada de perna no ar em chão ondulado)
          let drop = 0;
          for (const [lx, lz] of o.feet.at) {
            const dx = (lx * c + lz * si) * sc, dz = (-lx * si + lz * c) * sz;
            const footY = y - (nrm.x * dx + nrm.z * dz) / nrm.y - o.feet.depth * sc;
            drop = Math.max(drop, footY - (this.topAt(x + dx, z + dz) - 0.05));
          }
          if (drop > 0.6 * sc) continue;
          y -= drop;
        }
      } else {
        q.setFromEuler(new THREE.Euler((r(4) - 0.5) * tilt, yaw, (r(6) - 0.5) * tilt));
        qUp.setFromAxisAngle(UP, yaw);
      }
      const size = new THREE.Vector3(sc, sy, sz), at = new THREE.Vector3(x, y, z);
      mats.push(new THREE.Matrix4().compose(at, q, size));
      ups.push(new THREE.Matrix4().compose(at, qUp, size));
      tints.push(1 + (r(9) - 0.5) * (o.vary ?? 0.35));
      if (o.space || o.mark) spots.push({ x, z, r: (o.space ?? o.mark!) * sc });
      if (o.solid && sc >= 0.55) {
        if (o.solid === 'rock') this.addSolid({ x, y, z, ax: 0.85 * (sc + sz) / 2, ay: 0.68 * sy, az: 0.85 * (sc + sz) / 2, cyl: false });
        else if ('e' in o.solid) {
          const [ex, ey, ez, ec] = o.solid.e, b = o.solid.bounce;
          this.addSolid({ x, y: y + ec * sy, z, ax: ex * sc, ay: ey * sy, az: ez * sz, cyl: false, bounce: b?.[0], kick: b?.[1] });
        }
        else this.addSolid({ x, y, z, ax: o.solid.r * sc, ay: o.solid.h * sy, az: 0, cyl: true });
        if (o.cap) this.addSolid({ x, y: y + o.cap[1] * sy, z, ax: o.cap[0] * sc, ay: 0, az: 0, cyl: false, top: true });
      }
      if (o.cols) {
        const c = Math.cos(yaw), si = Math.sin(yaw);
        for (const [lx, lz, cr, ch] of o.cols) this.addSolid({ x: x + (lx * c + lz * si) * sc, y, z: z + (-lx * si + lz * c) * sz, ax: cr * sc, ay: ch * sy, az: 0, cyl: true });
      }
    }
    const col = new THREE.Color();
    for (const [geo, mat, upright] of parts) {
      const inst = new THREE.InstancedMesh(geo, mat, Math.max(1, mats.length));
      inst.count = mats.length;
      const list = upright ? ups : mats;
      list.forEach((m, k) => { inst.setMatrixAt(k, m); inst.setColorAt(k, col.setScalar(tints[k])); });
      inst.castShadow = o.shadow ?? true;
      inst.receiveShadow = true;
      this.group.add(inst);
      this.decor.push(inst);
    }
  }

  private buildDecor(p: PlanetDef) {
    const minR = (this.pad?.r ?? 0) + 6;
    this.wreckSpots = [];
    const mat = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.85, ...o });
    /** Pedra com o mesmo detalhe (grão, pedrinhas, musgo) do chão do planeta. */
    const stone = (color: number, roughness = 0.92, fineScale = 0.55) => withDetail(new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 }), p.id, fineScale);
    // Cinza é só areia: nenhuma pedra solta (pedido do jogador)
    if (p.id === 'cinza') return;
    if (p.id === 'hydra') {
      const ice = mat({ color: 0xcdeeff, roughness: 0.1, emissive: 0x2a6a9a, emissiveIntensity: 0.25, transparent: true, opacity: 0.88 });
      this.scatter([[shard(5, 6, 0.8), ice]], { count: 130, scale: [0.4, 2.2], minR, tilt: 0.5, salt: 3, solid: { r: 0.55, h: 5 }, mark: 0.8 });
      // blocos de gelo quebrados, rocha escura saindo da neve e cascalho
      this.scatter([[boulder(5, 1, 7), withDetail(mat({ color: 0xdff1ff, roughness: 0.25, emissive: 0x16405e, emissiveIntensity: 0.2 }), p.id, 0.5)]], { count: 130, scale: [0.6, 3], minR, tilt: 0.7, sink: 0.3, salt: 4, stretch: true, solid: 'rock', mark: 1 });
      this.scatter([[boulder(6, 2, 6), stone(0x56697c, 0.85)]], { count: 90, scale: [0.8, 4.2], minR, tilt: 0.4, sink: 0.4, salt: 14, stretch: true, solid: 'rock', mark: 1 });
      const col = shard(7, 9, 1.1, 0.65);
      this.scatter([[col, ice]], { count: 28, scale: [0.6, 1.6], minR: minR + 8, tilt: 0.25, sink: 0.5, salt: 10, stretch: true, solid: { r: 0.85, h: 8 }, mark: 1.2 });
      // destroços de naves que caíram do cinturão (poucos e espaçados: o jogador
      // achou bagunçado demais): pedaços de fuselagem, costelas de estrutura, bocais
      // de motor, contêineres, chapas de casco cravadas no gelo (algumas com a luz de
      // emergência ainda acesa), canos e sucata miúda. Os grandes primeiro, cada um
      // com espaço livre em volta; todos deitados na inclinação do chão (`seat`).
      const hull = wreckMat(WRECK_COLORS.hull), paint = wreckMat(WRECK_COLORS.paint), burnt = wreckMat(WRECK_COLORS.burnt, { roughness: 0.85 });
      const frame = wreckMat(WRECK_COLORS.frame, { metalness: 0.4 });
      const snow = withDetail(snowMat(), p.id, 0.5);
      const tube: [number, number, number, number][] = [[-1.6, 0, 1.45, 2.5], [0, 0, 1.55, 2.6], [1.6, 0, 1.45, 2.5]];
      const TUBE_FEET = { at: [[-2.2, 0], [2.2, 0], [0, -1.2], [0, 1.2]] as [number, number][], depth: 0.5 };
      this.scatter([[hullSection(1), hull], [hullSectionSnow(1), snow]], { count: 22, scale: [0.9, 1.5], minR: minR + 8, tilt: 0.12, sink: 0.25, salt: 30, seat: [2.3, 1.4], space: 3, cols: tube, feet: TUBE_FEET });
      this.scatter([[hullSection(2), paint], [hullSectionSnow(2), snow]], { count: 8, scale: [0.9, 1.4], minR: minR + 8, tilt: 0.12, sink: 0.25, salt: 31, seat: [2.3, 1.4], space: 3, cols: tube, feet: TUBE_FEET });
      this.scatter([[ribs(1), frame], [keelSnow(1), snow]], { count: 18, scale: [0.9, 1.8], minR: minR + 10, tilt: 0.08, sink: 0.1, salt: 24, seat: [2, 3], space: 3, cols: RIB_LEGS, feet: { at: RIB_LEGS.map(([x, z]) => [x, z]), depth: 0.25 } });
      this.scatter([[nozzle(1), burnt], [nozzleDrift(1), snow, true]], { count: 16, scale: [0.8, 1.8], minR: minR + 6, tilt: 0.3, sink: 0.25, salt: 25, seat: [1, 1], space: 1.4, solid: 'rock' });
      this.scatter([[crate(1), paint], [crateSnow(1), snow]], { count: 18, scale: [0.7, 1.2], minR, tilt: 0.08, sink: 0.2, salt: 26, seat: [1.2, 0.6], space: 1.5, feet: { at: [[-1.1, -0.5], [1.1, -0.5], [-1.1, 0.5], [1.1, 0.5]], depth: 0.15 }, cols: [[-0.65, 0, 0.62, 1.1], [0.65, 0, 0.62, 1.1]] });
      const panel: [number, number, number, number][] = [[0, 0, 0.45, 2], [-0.95, -0.2, 0.42, 2], [0.95, -0.2, 0.42, 2]];
      this.scatter([[hullPanel(1), hull], [panelDrift(1), snow, true]], { count: 110, scale: [0.7, 1.9], minR, tilt: 0.35, salt: 21, seat: [1.3, 0.3], space: 1.5, cols: panel });
      this.scatter([[hullPanel(2), paint], [panelDrift(2), snow, true]], { count: 40, scale: [0.6, 1.6], minR, tilt: 0.35, salt: 22, seat: [1.3, 0.3], space: 1.5, cols: panel });
      const lamp = new THREE.SphereGeometry(0.11, 6, 4);
      lamp.translate(0, 1.1, 0.12);
      this.scatter([[hullPanel(3), burnt], [lamp, new THREE.MeshBasicMaterial({ color: 0xff3a2a })], [panelDrift(3), snow, true]], { count: 12, scale: [0.9, 1.5], minR: minR + 12, tilt: 0.25, salt: 23, seat: [1.3, 0.3], space: 1.5, cols: panel });
      this.scatter([[pipe(1), frame]], { count: 40, scale: [0.6, 1.3], minR: minR - 2, tilt: 0.06, sink: 0.05, salt: 27, shadow: false, seat: [1.7, 0.3], space: 1.9, feet: { at: [[-1.7, 0], [0, 0], [1.6, 0]], depth: 0.02 } });
      this.scatter([[scrapBit(1), hull]], { count: 420, scale: [0.3, 1.1], minR: minR - 3, tilt: 1.4, sink: 0.05, salt: 28, shadow: false, vary: 0.5, avoid: true });
      this.scatter([[scrapBit(2), burnt]], { count: 130, scale: [0.3, 0.8], minR: minR - 3, tilt: 1.4, sink: 0.05, salt: 29, shadow: false, vary: 0.4, avoid: true });
      this.scatter([[new THREE.OctahedronGeometry(0.5, 0), ice]], { count: 500, scale: [0.2, 0.6], minR: minR - 3, tilt: 1.2, sink: 0.1, salt: 11, stretch: true, shadow: false });
      this.scatter([[boulder(8, 0, 3), stone(0x9fb6c9, 0.6, 0.35)]], { count: 1500, scale: [0.08, 0.3], minR: minR - 3, tilt: 1.5, sink: 0.3, salt: 15, stretch: true, shadow: false, vary: 0.5 });
    } else if (vesperPack.kit.size) {
      this.vesperKitDecor(minR);
    } else {
      // pés de cogumelo: tronco + chapéu luminoso (duas cores) com lamelas por baixo
      // (quem olha para cima, atrás dos frutos, vê o chapéu fechado e aceso de leve)
      const trunk = new THREE.CylinderGeometry(0.25, 0.5, 9, 7);
      trunk.translate(0, 4.5, 0);
      const cap = new THREE.SphereGeometry(2.2, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2);
      cap.translate(0, 8.8, 0);
      const gills = new THREE.ConeGeometry(2.18, 0.55, 18, 1, true);
      gills.translate(0, 8.8 + 0.275, 0);
      const trunkMat = withDetail(new THREE.MeshStandardMaterial({ color: 0x3a2350, roughness: 0.9 }), p.id, 0.5);
      const gillMat = (glow: number) => withDetail(new THREE.MeshStandardMaterial({ color: 0x2a1838, roughness: 0.95, emissive: glow, emissiveIntensity: 0.32 }), p.id, 0.25);
      const teal: [THREE.BufferGeometry, THREE.Material][] = [[cap, mat({ color: 0x1a1030, emissive: 0x1fd8c0, emissiveIntensity: 1.2 })], [gills, gillMat(0x1fd8c0)]];
      const pink: [THREE.BufferGeometry, THREE.Material][] = [[cap, mat({ color: 0x1a1030, emissive: 0xff5ae0, emissiveIntensity: 1.1 })], [gills, gillMat(0xff5ae0)]];
      this.shroomTree = { trunk: [trunk, trunkMat], teal, pink };
      const d0 = this.decor.length;
      this.scatter([[trunk, trunkMat], ...teal], { count: 90, scale: [0.6, 1.6], minR, tilt: 0.25, salt: 5, vary: 0.2, solid: { r: 0.45, h: 8 } });
      this.scatter([[trunk, trunkMat], ...pink], { count: 60, scale: [0.6, 1.5], minR, tilt: 0.25, salt: 6, vary: 0.2, solid: { r: 0.45, h: 8 } });
      this.treeDecor = this.decor.slice(d0);
      // cogumelinhos: pé claro e chapéu aceso
      const shroom = new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
      shroom.scale(1, 0.75, 1);
      shroom.translate(0, 0.42, 0);
      const shroomStem = new THREE.CylinderGeometry(0.07, 0.11, 0.46, 7);
      shroomStem.translate(0, 0.23, 0);
      this.scatter([[shroomStem, mat({ color: 0x8f7fa6, roughness: 0.8, emissive: 0x2a1a3a, emissiveIntensity: 0.6 })], [shroom, new THREE.MeshStandardMaterial({ color: 0x220a30, emissive: 0x7ae8ff, emissiveIntensity: 1.6 })]], { count: 300, scale: [0.4, 1.3], minR: minR - 2, tilt: 0.3, salt: 7, shadow: false, vary: 0 });
      // pedras com musgo e cascalho
      this.scatter([[boulder(9, 2, 5), stone(0x3d3552, 0.9)]], { count: 110, scale: [0.7, 3.4], minR, tilt: 0.5, sink: 0.35, salt: 16, stretch: true, solid: 'rock' });
      this.scatter([[boulder(10, 0, 3), stone(0x43354f, 0.95, 0.35)]], { count: 1500, scale: [0.08, 0.3], minR: minR - 3, tilt: 1.5, sink: 0.3, salt: 17, stretch: true, shadow: false, vary: 0.5 });
      // tufos de capim alienígena e flores que brilham
      this.scatter([[grassTuft(), mat({ color: 0x2f5a52, roughness: 0.8, emissive: 0x0b3a34, emissiveIntensity: 0.5, side: THREE.DoubleSide })]], { count: 1400, scale: [0.7, 1.6], minR: minR - 3, tilt: 0.35, salt: 12, shadow: false });
      // flor: caule fino, duas folhinhas e o botão aceso em cima (nada de pedra rosa flutuando)
      const bloom = new THREE.IcosahedronGeometry(0.15, 1);
      bloom.scale(1, 1.45, 1);
      bloom.translate(0, 0.62, 0);
      const bloomStem = new THREE.CylinderGeometry(0.014, 0.024, 0.58, 5);
      bloomStem.translate(0, 0.29, 0);
      const bloomLeaf = new THREE.SphereGeometry(0.1, 6, 4);
      bloomLeaf.scale(0.35, 0.08, 1);
      const leafA = bloomLeaf.clone().rotateX(-0.5).translate(0, 0.16, 0.09), leafB = bloomLeaf.clone().rotateX(0.6).translate(0, 0.27, -0.08);
      const bloomGreen = mergeGeometries([bloomStem, leafA, leafB].map((g) => g.deleteAttribute('uv').toNonIndexed()))!;
      this.scatter([[bloomGreen, mat({ color: 0x2f5a52, roughness: 0.8, emissive: 0x0b3a34, emissiveIntensity: 0.5, side: THREE.DoubleSide })], [bloom, new THREE.MeshStandardMaterial({ color: 0x220a30, emissive: 0xff6ae6, emissiveIntensity: 2 })]], { count: 260, scale: [0.6, 1.3], minR: minR - 2, tilt: 0.3, salt: 13, shadow: false, vary: 0 });
    }
  }

  /**
   * Vesper 2.0 com o kit do Blender (`vesperPack.kit`): chão de musgo, raízes,
   * torrões, cascalho, brotos e capim aceso, rochas com colisão do tamanho certo,
   * cogumelos médios soltos e chapéus-mola. Os bosques de cogumelos grandes nascem
   * em volta das árvores com frutos (ver `vesperGroves`).
   */
  private vesperKitDecor(minR: number) {
    const K = (n: string): ScatterPart[] => vesperPack.kit.get(n) ?? [];
    const d0 = this.decor.length;
    this.scatter(K('cog_medio_sino'), { count: 75, reach: 150, scale: [0.8, 1.3], minR: minR + 4, tilt: 0.1, salt: 40, vary: 0.2, solid: { r: 0.22, h: 2.9 }, cap: CAP.cog_medio_sino });
    this.scatter(K('cog_medio_prato'), { count: 75, reach: 150, scale: [0.8, 1.3], minR: minR + 4, tilt: 0.1, salt: 41, vary: 0.2, solid: { r: 0.17, h: 2.1 }, cap: CAP.cog_medio_prato });
    this.treeDecor = this.decor.slice(d0);
    // chapéu-mola: dá para subir com um pulo (ver o quique em `bounceAt`)
    this.scatter(K('cog_mola'), { count: 16, reach: 170, scale: [0.9, 1.2], minR: minR + 4, tilt: 0.06, salt: 48, vary: 0.15, solid: { e: [1.6, 0.85, 1.6, 0.05], bounce: [0.85, 6] }, mark: 1.6 });
    this.scatter(K('rocha_A'), { count: 90, scale: [0.6, 1.5], minR, tilt: 0.3, salt: 42, solid: { e: [1.4, 0.84, 1.4, 0.54] }, mark: 1.2 });
    this.scatter(K('rocha_B'), { count: 30, scale: [0.7, 1.3], minR: minR + 6, tilt: 0.15, salt: 43, solid: { e: [2.6, 1.17, 2.6, 0.79] }, mark: 2.4 });
    this.scatter(K('rocha_C'), { count: 260, reach: 220, scale: [0.4, 1.2], minR: minR - 2, tilt: 0.4, salt: 44, shadow: false });
    // chão da mata: só perto (o resto some na névoa)
    this.scatter(K('musgo_A'), { count: 80, reach: 120, scale: [0.7, 1.4], minR: minR - 2, tilt: 0.1, salt: 45, shadow: false });
    this.scatter(K('musgo_B'), { count: 30, reach: 120, scale: [0.7, 1.3], minR: minR - 2, tilt: 0.08, salt: 46, shadow: false });
    // as almofadas de musgo (A e B) amortecem a queda: guarda onde ficaram
    const mm = new THREE.Matrix4(), mp = new THREE.Vector3(), mq = new THREE.Quaternion(), ms = new THREE.Vector3();
    this.moss = [];
    for (const [name, r] of [['musgo_A', 0.71], ['musgo_B', 1.39]] as const) {
      const geo = vesperPack.kit.get(name)?.[0]?.[0];
      const inst = this.decor.find((d) => d.geometry === geo);
      if (inst) for (let k = 0; k < inst.count; k++) { inst.getMatrixAt(k, mm); mm.decompose(mp, mq, ms); this.moss.push([mp.x, mp.z, r * ms.x + 0.3]); }
    }
    this.scatter(K('musgo_C'), { count: 100, reach: 90, scale: [0.7, 1.5], minR: minR - 3, tilt: 0.2, salt: 47, shadow: false });
    this.scatter(K('torroes'), { count: 240, reach: 150, scale: [0.7, 1.4], minR: minR - 3, tilt: 0.2, salt: 49, shadow: false });
    this.scatter(K('cascalho'), { count: 50, reach: 120, scale: [0.7, 1.4], minR: minR - 3, tilt: 0.05, salt: 50, shadow: false });
    this.scatter(K('brotos'), { count: 60, reach: 90, scale: [0.7, 1.3], minR: minR - 2, tilt: 0.25, salt: 51, shadow: false, vary: 0 });
    this.scatter(K('capim_lume').map(([g, m]) => [g, windy(m, 0.22)] as ScatterPart), { count: 120, reach: 80, scale: [0.7, 1.4], minR: minR - 3, tilt: 0.3, salt: 52, shadow: false, vary: 0 });
    // mato (procedural, ver `vesperBrush`): moitas, samambaias e juncos, nas duas cores
    const B = (kind: BrushKind, pink: boolean): ScatterPart[] => brushParts(kind, pink, windy);
    this.scatter(B('moita', false), { count: 550, reach: 150, scale: [1.0, 1.9], minR: minR - 1, tilt: 0.15, salt: 60, shadow: false, vary: 0.25 });
    this.scatter(B('moita', true), { count: 330, reach: 150, scale: [1.0, 1.8], minR: minR - 1, tilt: 0.15, salt: 61, shadow: false, vary: 0.25 });
    this.scatter(B('samambaia', false), { count: 520, reach: 130, scale: [1.0, 1.8], minR: minR - 2, tilt: 0.12, salt: 62, shadow: false, vary: 0.25 });
    this.scatter(B('samambaia', true), { count: 320, reach: 130, scale: [1.0, 1.7], minR: minR - 2, tilt: 0.12, salt: 63, shadow: false, vary: 0.25 });
    this.scatter(B('junco', false), { count: 260, reach: 120, scale: [0.9, 1.4], minR: minR, tilt: 0.1, salt: 64, shadow: false, vary: 0.2 });
    this.scatter(B('junco', true), { count: 160, reach: 120, scale: [0.9, 1.4], minR: minR, tilt: 0.1, salt: 65, shadow: false, vary: 0.2 });
    this.scatter(K('cogumelinhos'), { count: 30, reach: 120, scale: [0.7, 1.3], minR: minR - 2, tilt: 0.15, salt: 53, shadow: false, vary: 0 });
    this.vesperCaves();
    this.scatter(K('anel_cogumelinhos'), { count: 4, reach: 200, scale: [0.9, 1.2], minR: minR + 10, tilt: 0.04, salt: 54, shadow: false, vary: 0 });
  }

  /**
   * Cavernas de Vesper 2.0: em cada sala, 12 a 15 estalactites no teto, estalagmites
   * no chão (uma em cada três com a ponta acesa) e cristais perto das paredes. As
   * peças apagam com a escuridão da caverna (o que brilha continua brilhando).
   */
  private vesperCaves() {
    const caves = this.caves;
    const q = new THREE.Quaternion(), e = new THREE.Euler();
    caves.caves.forEach((cave, ci) => {
      let st = (hash3(ci, 33, this.seed) * 2147483646 + 1) | 0;
      const rnd = () => { st = (st * 16807) % 2147483647; return st / 2147483647; };
      const put = new Map<string, THREE.Matrix4[]>();
      const add = (name: string, x: number, y: number, z: number, sc: number, flip = false) => {
        let list = put.get(name);
        if (!list) put.set(name, (list = []));
        list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(flip ? 0 : (rnd() - 0.5) * 0.15, rnd() * Math.PI * 2, 0)), new THREE.Vector3(sc, sc, sc)));
      };
      const spot = (room: { x: number; z: number; r: number }, m0: number, m1: number, frac: number) => {
        for (let n = 0; n < 12; n++) {
          const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * room.r * frac;
          const x = room.x + Math.cos(a) * d, z = room.z + Math.sin(a) * d;
          const smp = caves.sample(cave, x, z);
          if (smp.m >= m0 && smp.m <= m1) return { x, z, smp };
        }
        return null;
      };
      for (const room of cave.rooms) {
        // estalactites: a ponta fica a mais de 2,3 m do chão
        const nT = 12 + Math.floor(rnd() * 4);
        for (let k = 0; k < nT; k++) {
          const p = spot(room, 0.7, 1, 0.9);
          if (!p) continue;
          const floor = this.heightAt(p.x, p.z), ceil = floor + p.smp.room * ceilK(p.smp.m);
          const pick = rnd(), name = pick < 0.4 ? 'estalactite_A' : pick < 0.75 ? 'estalactite_B' : 'estalactite_C';
          const len = name === 'estalactite_A' ? 1.11 : name === 'estalactite_B' ? 2.21 : 3.4;
          const sc = 0.7 + rnd() * 0.6;
          if (ceil - len * sc < floor + 2.3) continue;
          add(name, p.x, ceil + 0.1, p.z, sc, true);
        }
        // estalagmites (com colisão)
        const nG = 4 + Math.floor(rnd() * 3);
        for (let k = 0; k < nG; k++) {
          const p = spot(room, 0.75, 1, 0.85);
          if (!p) continue;
          const glow = rnd() < 1 / 3, sc = 0.8 + rnd() * 0.5, y = this.heightAt(p.x, p.z) - 0.1;
          add(glow ? 'estalagmite_A' : 'estalagmite_B', p.x, y, p.z, sc);
          this.addSolid({ x: p.x, y, z: p.z, ax: (glow ? 0.3 : 0.25) * sc, ay: (glow ? 1.6 : 1.2) * sc, az: 0, cyl: true });
        }
        // cristais perto das paredes
        const nC = 3 + Math.floor(rnd() * 3);
        for (let k = 0; k < nC; k++) {
          const p = spot(room, 0.6, 0.85, 1.1);
          if (!p) continue;
          const big = rnd() < 0.35, sc = 0.7 + rnd() * 0.5, y = this.heightAt(p.x, p.z) - 0.1;
          add(big ? 'cristal_B' : 'cristal_A', p.x, y, p.z, sc);
          this.addSolid({ x: p.x, y, z: p.z, ax: (big ? 0.9 : 0.4) * sc, ay: (big ? 1.9 : 1) * sc, az: 0, cyl: true });
        }
      }
      // pontinhos acesos no teto e no pé das paredes (turquesa e rosa)
      const dots: number[] = [], cols: number[] = [];
      const tq = new THREE.Color(0x3fffd8), pk = new THREE.Color(0xff6ae6);
      for (const room of cave.rooms) {
        for (let k = 0; k < 70; k++) {
          const ceilDot = rnd() < 0.6;
          const p = ceilDot ? spot(room, 0.7, 1, 1) : spot(room, 0.5, 0.72, 1.15);
          if (!p) continue;
          const floor = this.heightAt(p.x, p.z);
          const y = ceilDot ? floor + p.smp.room * ceilK(p.smp.m) - 0.04 : floor + 0.05 + rnd() * 0.25;
          dots.push(p.x, y, p.z);
          const c = rnd() < 0.7 ? tq : pk;
          cols.push(c.r, c.g, c.b);
        }
      }
      if (dots.length) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(dots, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: GLOW_DOT, size: 0.16, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
        this.group.add(pts);
      }
      // escuridão da caverna: um uniforme por caverna (as salas ficam todas no fundo)
      const occ = { value: cave.rooms.reduce((a, r) => a + this.lightAt(r.x, this.heightAt(r.x, r.z) + 1, r.z), 0) / Math.max(1, cave.rooms.length) };
      for (const [name, list] of put) for (const [geo, mat] of vesperPack.kit.get(name) ?? []) {
        const inst = new THREE.InstancedMesh(geo, occUniform((mat as THREE.MeshStandardMaterial).clone(), occ), list.length);
        list.forEach((m, i) => inst.setMatrixAt(i, m));
        inst.receiveShadow = true;
        this.group.add(inst);
        this.decor.push(inst);
      }
    });
  }

  /**
   * Bosques de Vesper 2.0: 8 a 15 cogumelos grandes e médios em volta de cada
   * árvore com frutos, com uma cor dominante (3 de cada 4), inclinados 3 a 7°; e
   * 3 cogumelos gigantes (marcos no horizonte) longe do pouso. Sorteio pela
   * semente do lugar e pelo número do bosque (igual para a dupla).
   */
  private vesperGroves(trees: { x: number; z: number; pink: boolean }[], put: Map<string, THREE.Matrix4[]>) {
    const TURQ = { big: ['cog_sino', 'cog_funil'], mid: ['cog_medio_prato'] };
    const PINK = { big: ['cog_prato', 'cog_candelabro'], mid: ['cog_medio_sino'] };
    const TRUNK: Record<string, [number, number]> = {
      cog_sino: [0.56, 7.85], cog_funil: [0.47, 6.81], cog_prato: [0.61, 10.25], cog_candelabro: [0.45, 4.2],
      cog_medio_sino: [0.22, 2.89], cog_medio_prato: [0.17, 2.1], cog_gigante: [1.78, 21.88],
    };
    const padR = (this.pad?.r ?? 0) + 12;
    const q = new THREE.Quaternion(), e = new THREE.Euler();
    // `cr`/`ch`: raio e altura do chapéu (para os chapéus não se atravessarem)
    const placed: { x: number; z: number; r: number; cr: number; ch: number }[] = trees.map((t) => ({ x: t.x, z: t.z, r: 3, cr: 2.8, ch: this.topAt(t.x, t.z) + 5.7 }));
    // altura do chapéu em y do mundo (o chão sobe e desce entre um pé e outro)
    // (raio real da aba e altura do topo, medidos no vesper_kit.glb: o CAP de colisão é menor)
    const SPREAD: Record<string, [number, number]> = {
      cog_sino: [4.0, 10], cog_prato: [5.4, 11.3], cog_funil: [3.2, 8.4], cog_candelabro: [2.9, 8],
      cog_medio_sino: [1.6, 3.8], cog_medio_prato: [1.3, 2.5],
    };
    const capOf = (name: string, s: number, x: number, z: number): [number, number] => { const c = SPREAD[name] ?? [1.8, 4.2]; return [c[0] * s, this.topAt(x, z) + c[1] * s]; };
    /** Chapéu livre: nenhum outro chapéu na mesma faixa de altura se sobrepondo. */
    const capFree = (x: number, z: number, cr: number, ch: number) => !placed.some((o) => Math.abs(o.ch - ch) < 3.5 && Math.hypot(o.x - x, o.z - z) < (o.cr + cr) * 0.95);
    const bush = new Map<string, THREE.Matrix4[]>();
    const free = (x: number, z: number, r: number) => {
      if (this.pad && Math.hypot(x - this.pad.x, z - this.pad.z) < padR + r) return false;
      const cs = this.caveAt(x, z);
      if (cs && (cs.m > 0.003 || cs.hm > 0.05)) return false;
      if (this.relics.blocked(x, z, r)) return false;
      if (this.holes.inside(x, z, 2)) return false;
      return !placed.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r);
    };
    const plant = (name: string, x: number, z: number, s: number, lean: number, rnd: () => number) => {
      const y = this.topAt(x, z) - 0.05;
      const tilt = THREE.MathUtils.degToRad(lean), dir = rnd() * Math.PI * 2;
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(Math.cos(dir) * tilt, rnd() * Math.PI * 2, Math.sin(dir) * tilt)), new THREE.Vector3(s, s, s));
      let list = put.get(name);
      if (!list) put.set(name, (list = []));
      list.push(m);
      const [r, h] = TRUNK[name];
      // primeiro limpa os pés soltos em volta (senão a limpeza levaria o tronco novo junto)
      this.clearTreesNear(x, z, Math.max(2, r * s * 4));
      this.addSolid({ x, y, z, ax: r * s, ay: h * s, az: 0, cyl: true });
      const cap = CAP[name];
      if (cap) this.addSolid({ x, y: y + cap[1] * s, z, ax: cap[0] * s, ay: 0, az: 0, cyl: false, top: true });
    };
    trees.forEach((t, i) => {
      let st = (hash3(i, 17, this.seed) * 2147483646 + 1) | 0;
      const rnd = () => { st = (st * 16807) % 2147483647; return st / 2147483647; };
      const dom = t.pink ? PINK : TURQ, other = t.pink ? TURQ : PINK;
      const want = 14 + Math.floor(rnd() * 11);
      for (let n = 0, tries = 0; n < want && tries < want * 14; tries++) {
        const kit = rnd() < 0.75 ? dom : other, big = rnd() < 0.55;
        const name = (big ? kit.big : kit.mid)[Math.floor(rnd() * (big ? kit.big.length : kit.mid.length))];
        const a = rnd() * Math.PI * 2, d = 3.5 + rnd() * 13.5;
        const x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d;
        const s = big ? 0.7 + rnd() * 0.6 : 0.8 + rnd() * 0.5;
        const [cr, ch] = capOf(name, s, x, z);
        if (!free(x, z, big ? 2.6 : 1.6) || !capFree(x, z, cr, ch)) continue;
        placed.push({ x, z, r: big ? 2.6 : 1.6, cr, ch });
        plant(name, x, z, s, 3 + rnd() * 4, rnd);
        // raízes saindo dos pés (as compridas nos grandes, as finas nos médios)
        if (rnd() < 0.6) {
          const root = big ? 'raiz_A' : 'raiz_B';
          let list = put.get(root);
          if (!list) put.set(root, (list = []));
          list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, this.topAt(x, z) - 0.04, z), q.setFromEuler(e.set(0, rnd() * Math.PI * 2, 0)), new THREE.Vector3(s, s, s)));
        }
        n++;
      }
      // mato fechado em volta do pé (moitas e samambaias da cor do bosque, alguns juncos)
      const bushes = Math.round((14 + Math.floor(rnd() * 8)) * decorK());
      for (let n = 0; n < bushes; n++) {
        const a = rnd() * Math.PI * 2, d = 1.6 + rnd() * 9;
        const x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d;
        if (this.pad && Math.hypot(x - this.pad.x, z - this.pad.z) < padR) continue;
        const cs = this.caveAt(x, z);
        if ((cs && cs.m > 0.003) || this.holes.inside(x, z, 1.2) || this.relics.blocked(x, z, 1)) continue;
        const r = rnd(), kind: BrushKind = r < 0.45 ? 'moita' : r < 0.85 ? 'samambaia' : 'junco';
        const key = `${kind}|${rnd() < 0.8 ? t.pink : !t.pink}`;
        let list = bush.get(key);
        if (!list) bush.set(key, (list = []));
        const s = 1.0 + rnd() * 0.8;
        list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, this.topAt(x, z) - 0.03, z), q.setFromEuler(e.set((rnd() - 0.5) * 0.15, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.15)), new THREE.Vector3(s, s, s)));
      }
    });
    for (const [key, list] of bush) {
      const [kind, pink] = key.split('|');
      for (const [geo, mat] of brushParts(kind as BrushKind, pink === 'true', windy)) {
        const inst = new THREE.InstancedMesh(geo, mat, list.length);
        list.forEach((m, i) => inst.setMatrixAt(i, m));
        inst.receiveShadow = true;
        this.group.add(inst);
        this.decor.push(inst);
      }
    }
    // gigantes: marcos no horizonte, longe do pouso
    let st = (hash3(91, 7, this.seed) * 2147483646 + 1) | 0;
    const rnd = () => { st = (st * 16807) % 2147483647; return st / 2147483647; };
    const cx = this.pad?.x ?? this.center.x, cz = this.pad?.z ?? this.center.z;
    for (let n = 0, tries = 0; n < 3 && tries < 60; tries++) {
      const a = (n / 3) * Math.PI * 2 + rnd() * 1.6, d = 70 + rnd() * 90;
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (!free(x, z, 8)) continue;
      placed.push({ x, z, r: 8, cr: 13.5, ch: this.topAt(x, z) + 27 });
      plant('cog_gigante', x, z, 0.9 + rnd() * 0.25, 2 + rnd() * 3, rnd);
      n++;
    }
  }

  /** Instâncias das peças do kit (uma `InstancedMesh` por material de cada peça). */
  private kitInstances(put: Map<string, THREE.Matrix4[]>) {
    for (const [name, list] of put) {
      const parts: KitPart[] = vesperPack.kit.get(name) ?? [];
      for (const [geo, mat] of parts) {
        const inst = new THREE.InstancedMesh(geo, mat, list.length);
        list.forEach((m, i) => inst.setMatrixAt(i, m));
        inst.castShadow = !name.startsWith('raiz');
        inst.receiveShadow = true;
        this.group.add(inst);
        this.decor.push(inst);
      }
    }
  }

  private spawnNodes(p: PlanetDef) {
    this.nodes = [];
    let id = 0;
    if (p.id === 'alisia') { RECURSOS_ALISIA.forEach((_, i) => { if (!this.colhidos.has(i) || this.game.net?.isGuest) this.criaRecurso(i); }); return; }
    // nada solto em cima do chão: os minérios ficam enterrados em veios (ver `spawnVeins`)
    // Vesper: frutos e bolsas d'água pendurados em alguns pés de cogumelo
    if (p.id === 'vesper') id = this.spawnFruitTrees(id);
    // nas cavernas: minérios espalhados pelo chão das salas
    for (const c of this.caves.caves) for (const room of c.rooms) {
      const want = Math.round((room.r * room.r) / 24);
      for (let n = 0, tries = 0; n < want && tries < want * 8; tries++) {
        const a = this.rand() * Math.PI * 2, d = Math.sqrt(this.rand()) * room.r * 0.9;
        const x = room.x + Math.cos(a) * d, z = room.z + Math.sin(a) * d;
        const item = pickW(p.cavernas, this.rand());
        if (this.caves.sample(c, x, z).m < 0.6) continue;
        this.addNode(id++, item, x, z, true);
        n++;
      }
    }
    this.spawnVeins(p);
  }

  /** Veios enterrados em volta do pouso: pistas na terra e os que já foram cavados até o fundo. */
  private spawnVeins(p: PlanetDef) {
    this.veins.layout(this, p, this.center.x, this.center.z);
    const clue = this.veins.clues(this, seeded(this.seed * 7 + 3));
    if (clue) { this.group.add(clue); this.decor.push(clue); }
    if (this.game.net?.isGuest) return;
    for (const v of this.veins.list) if (!v.taken && this.veins.reached(this, v)) this.exposeVein(v, true);
  }

  /** O fundo do buraco chegou no veio: o minério aparece solto ali (sai com o gancho). */
  exposeVein(v: Vein, quiet = false) {
    if (v.exposed || v.taken) return;
    v.exposed = true;
    const n = this.addNode(VEIN_ID0 + v.i, v.item, v.x, v.z, false, seeded(this.seed + v.i * 977));
    // menor que o minério de caverna: cabe no fundo do buraco
    n.object.scale.setScalar(0.7);
    n.loot = { [v.item]: v.n };
    n.vein = v;
    n.label = v.n > 1 ? `${itemName(v.item)} ×${v.n}` : itemName(v.item);
    if (!quiet) this.game.digging?.veinExposed(n.object.position, v);
  }

  /** Torrões do kit em volta do buraco que o escaravelho cavou. */
  veinRubble(x: number, z: number) {
    const parts = vesperPack.kit.get('torroes');
    if (!parts) return;
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.random(), d = 0.9 + Math.random() * 0.8;
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      for (const [geo, mat] of parts) {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(px, this.heightAt(px, pz) - 0.02, pz);
        m.rotation.y = Math.random() * 6;
        m.scale.setScalar(0.8 + Math.random() * 0.5);
        this.group.add(m);
      }
    }
  }

  /** Quem hospeda: cavou em volta de (x, z); algum veio ficou à mostra? */
  private checkVeins(x: number, z: number, r: number) {
    if (this.game.net?.isGuest) return;
    for (const v of this.veins.list) {
      if (v.exposed || v.taken || Math.abs(v.x - x) > r + 1 || Math.abs(v.z - z) > r + 1) continue;
      if (this.veins.reached(this, v)) this.exposeVein(v);
    }
  }

  /** Minério de caverna ainda preso na rocha na linha da mira (até `reach` m). */
  stuckOreAt(o: THREE.Vector3, d: THREE.Vector3, reach: number): Node | null {
    let best: Node | null = null, bt = Infinity;
    const c = new THREE.Vector3();
    for (const n of this.nodes) {
      if (!n.stuck) continue;
      if (n.ali) c.copy(n.object.position).addScaledVector(n.ali.n, n.ali.alto);
      else c.copy(n.object.position).y += 0.35;
      c.sub(o);
      const t = c.dot(d);
      if (t < 0 || t > reach || t >= bt) continue;
      const mr = n.ali ? 0.7 * n.ali.esc : 0.75;
      if (c.lengthSq() - t * t > mr * mr) continue;
      best = n; bt = t;
    }
    return best;
  }

  /** Golpe de picareta num minério preso (quem hospeda). Devolve true se acertou. */
  chip(n: Node): boolean {
    if (!n.stuck) return false;
    n.stuck--;
    if (n.ali) n.ali.golpe = 1;
    if (n.stuck <= 0) this.loosen(n);
    return true;
  }

  /** Minério de caverna saiu da rocha: pula um pouco e o gancho já pega. */
  private loosen(n: Node) {
    n.stuck = 0;
    n.hookable = true;
    if (n.hooked) return;
    // em Alísia o pedaço salta do tronco ou da parede e fica flutuando ali
    if (n.ali) { n.object.scale.setScalar(n.ali.esc * 0.55); n.object.position.addScaledVector(n.ali.n, 0.55); n.baseY = n.object.position.y; return; }
    n.object.position.y += 0.28;
    n.baseY += 0.28;
    n.object.rotation.z = 0.35;
  }

  /**
   * Alguns pés de cogumelo de Vesper dão frutos: 2 a 4 por árvore, pendurados em
   * talos embaixo do chapéu (um em cada cinco é uma bolsa d'água). Sorteados com a
   * semente do pouso, independentes da qualidade gráfica (iguais para a dupla). O
   * gancho arranca o fruto e o talo fica balançando na árvore.
   */
  private spawnFruitTrees(id: number): number {
    const kit = this.shroomTree;
    // Vesper 2.0: o pé frutífero do kit (5,4 m), com os 6 pontos de fruto do Blender
    const pack = vesperPack.kit.has('cog_frutifero');
    if (!kit && !pack) return id;
    const trees: { x: number; z: number; m: THREE.Matrix4; pink: boolean }[] = [];
    const q = new THREE.Quaternion(), e = new THREE.Euler();
    for (let tries = 0; trees.length < 38 && tries < 700; tries++) {
      const ang = this.rand() * Math.PI * 2;
      const r = (this.pad?.r ?? 12) + 14 + Math.pow(this.rand(), 0.75) * 190;
      const x = this.center.x + Math.cos(ang) * r, z = this.center.z + Math.sin(ang) * r;
      const s = 0.8 + this.rand() * 0.4, yaw = this.rand() * Math.PI * 2;
      const tx = (this.rand() - 0.5) * 0.14, tz = (this.rand() - 0.5) * 0.14, pink = this.rand() < 0.4;
      const cs = this.caveAt(x, z);
      if (cs && (cs.m > 0.003 || cs.hm > 0.05)) continue;
      if (this.relics.blocked(x, z, 3)) continue;
      if (this.holes.inside(x, z, 2)) continue;
      if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 10)) continue;
      const y = this.topAt(x, z) - 0.15;
      this.clearTreesNear(x, z, pack ? 4 : 6);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(tx, yaw, tz)), new THREE.Vector3(s, s, s));
      trees.push({ x, z, m, pink });
      if (pack) {
        this.addSolid({ x, y, z, ax: 0.4 * s, ay: 4.61 * s, az: 0, cyl: true });
        this.addSolid({ x, y: y + CAP.cog_frutifero[1] * s, z, ax: CAP.cog_frutifero[0] * s, ay: 0, az: 0, cyl: false, top: true });
      }
      else this.addSolid({ x, y, z, ax: 0.45 * s, ay: 8 * s, az: 0, cyl: true });
      // frutos em volta, embaixo da aba do chapéu (as lamelas sobem até o tronco)
      const k = 2 + Math.floor(this.rand() * 3), a0 = this.rand() * Math.PI * 2;
      for (let j = 0; j < k; j++) {
        const a = a0 + (j / k) * Math.PI * 2 + (this.rand() - 0.5) * 0.9;
        const rr = 0.85 + this.rand() * 0.95;
        const at = pack
          ? new THREE.Vector3(...FRUIT_POINTS[(Math.floor((a0 / (Math.PI * 2)) * 6) + Math.round((j * 6) / k)) % 6]).applyMatrix4(m)
          : new THREE.Vector3(Math.cos(a) * rr, 8.8 + ((2.18 - rr) / 2.18) * 0.55 - 0.02, Math.sin(a) * rr).applyMatrix4(m);
        // Vesper 2.0: os 14 frutos do pacote (um em cada cinco ainda é bolsa d'água;
        // o primeiro talo do primeiro pé é a lágrima-rubi, uma por pouso)
        const ri = this.rand();
        const item = pack && trees.length === 1 && j === 0 ? 'lagrima' : ri < 0.2 ? 'agua' : !pack ? 'fruta' : pickFruit((ri - 0.2) / 0.8);
        const fs = HANG_K * (0.85 + this.rand() * 0.35);
        // talo do kit: 0,25 a 0,7 m (o fruto fica ao alcance do gancho, a 2,4–3,4 m do chão)
        let vine = pack ? 0.25 + (this.rand() * 2) / 2 * 0.45 : 0.8 + this.rand() * 2;
        // nada de fruto encostado no chão (árvore em encosta)
        const floor = this.heightAt(at.x, at.z) + 2.2;
        vine = Math.max(0.35, Math.min(vine, at.y - floor - 0.3 * fs - FRUIT_STEM_TOP * fs));
        this.addHanging(id++, item, at, vine, fs, this.rand());
      }
    }
    this.fruitTrees = trees.map((t) => ({ x: t.x, z: t.z }));
    if (pack || !kit) {
      const put = new Map<string, THREE.Matrix4[]>([['cog_frutifero', trees.map((t) => t.m)]]);
      this.vesperGroves(trees, put);
      this.kitInstances(put);
      return id;
    }
    const parts: [THREE.BufferGeometry, THREE.Material, boolean][] = [[...kit.trunk, true], ...kit.teal.map(([g, m]) => [g, m, false] as [THREE.BufferGeometry, THREE.Material, boolean]), ...kit.pink.map(([g, m]) => [g, m, true] as [THREE.BufferGeometry, THREE.Material, boolean])];
    for (const [geo, mat, pinkPart] of parts) {
      const list = geo === kit.trunk[0] ? trees : trees.filter((t) => t.pink === pinkPart);
      if (!list.length) continue;
      const inst = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((t, i) => inst.setMatrixAt(i, t.m));
      inst.castShadow = true;
      inst.receiveShadow = true;
      this.group.add(inst);
      this.decor.push(inst);
    }
    return id;
  }

  /**
   * Tira os pés de cogumelo da decoração (e a colisão dos troncos) perto de (x, z),
   * onde nasce uma árvore com frutos: nada de dois troncos colados nem chapéus cruzados.
   */
  private clearTreesNear(x: number, z: number, r: number) {
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    for (const inst of this.treeDecor) {
      let dirty = false;
      for (let k = 0; k < inst.count; k++) {
        inst.getMatrixAt(k, m);
        m.decompose(p, q, sc);
        if (sc.x === 0 || Math.abs(p.x - x) > r || Math.abs(p.z - z) > r || Math.hypot(p.x - x, p.z - z) > r) continue;
        inst.setMatrixAt(k, m.compose(p, q, sc.setScalar(0)));
        dirty = true;
      }
      if (dirty) inst.instanceMatrix.needsUpdate = true;
    }
    const ci = Math.floor((x - this.origin.x) / SOLID_CELL), cj = Math.floor((z - this.origin.z) / SOLID_CELL), n = Math.ceil(r / SOLID_CELL) + 1;
    for (let di = -n; di <= n; di++) for (let dj = -n; dj <= n; dj++) {
      const k = this.solidKey(ci + di, cj + dj);
      const list = this.solids.get(k);
      if (list) this.solids.set(k, list.filter((sd) => !(sd.cyl || sd.top) || Math.hypot(sd.x - x, sd.z - z) > r));
    }
  }

  /** Fruto (ou bolsa d'água) pendurado num talo que sai de `at`, no chapéu. */
  private addHanging(id: number, item: string, at: THREE.Vector3, vine: number, fs: number, r: number) {
    const obj = new THREE.Group();
    const body = item === 'agua' ? (packFruit('agua') ?? waterPodModel()) : buildItemModel(item);
    body.scale.setScalar(fs);
    body.rotation.y = r * Math.PI * 2;
    obj.add(body);
    const top = FRUIT_STEM_TOP * fs;
    // o talo do pacote (`fru_talo`, de y = 0 no fruto a y = 1 no chapéu) ou um cilindro fino
    const talo = vesperPack.fruits.get('talo') as THREE.Mesh | undefined;
    const v = talo?.isMesh ? new THREE.Mesh(talo.geometry, talo.material) : new THREE.Mesh(VINE_GEO, VINE_MAT);
    v.position.y = top - 0.02;
    v.scale.set(1, vine + 0.04, 1);
    obj.add(v);
    const len = top + vine;
    obj.position.set(at.x, at.y - len, at.z);
    // a lágrima-rubi brilha de longe (dá para achar a 40 m)
    if (item === 'lagrima') { const g = glowSprite('#ff3a5a', 1.6); g.position.y = 0.15 * fs; obj.add(g); }
    this.group.add(obj);
    this.nodes.push({
      object: obj, velocity: new THREE.Vector3(), radius: 0.9, label: item === 'agua' ? "Bolsa d'água" : itemName(item), hookable: true, hooked: false,
      id, loot: { [item]: 1 }, dead: false, item, baseY: obj.position.y, cave: false, occU: null,
      hang: { at: at.clone(), len, ph: r * 40, vine: v, fs, ax: 0, az: 0, wx: 0, wz: 0 },
    });
  }

  /**
   * O fruto saiu do talo: o talo fica pendurado na árvore, parado onde estava, e o
   * fruto vira um recurso solto (se o gancho largar no caminho, ele cai).
   */
  private snap(n: Node) {
    const h = n.hang;
    if (!h) return;
    if (h.vine) {
      n.object.updateMatrixWorld(true);
      this.group.attach(h.vine);
    }
    n.drop = { vy: 0, r: 0.21 * h.fs, top: n.object.position.y, vx: 0, vz: 0, roll: 0 };
    n.hang = undefined;
  }

  private addNode(id: number, item: string, x: number, z: number, cave: boolean, rand = this.rand): Node {
    const { model, lift } = oreObject(item, rand);
    const obj = new THREE.Group();
    obj.add(model);
    // encostado no chão: pelo ponto mais baixo em volta (nada de borda no ar)
    let ground = this.heightAt(x, z);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; ground = Math.min(ground, this.heightAt(x + Math.cos(a) * 0.8, z + Math.sin(a) * 0.8)); }
    const y = ground + lift;
    obj.position.set(x, y, z);
    obj.rotation.y = rand() * 6;
    this.group.add(obj);
    // no escuro da caverna o minério só aparece com a lanterna
    const occU = cave ? shadeObject(obj) : null;
    if (occU) occU.value = this.lightAt(x, y + 0.5, z);
    // na caverna o minério nasce preso na rocha: a picareta solta (ver `chip`)
    const node: Node = {
      object: obj, velocity: new THREE.Vector3(), radius: 0.9, label: itemName(item), hookable: !cave, hooked: false,
      id, loot: { [item]: 1 }, dead: false, item, baseY: y, cave, occU, stuck: cave ? STUCK_HITS : 0,
    };
    this.nodes.push(node);
    return node;
  }

  /** Cria (ou recria) o recurso `i` de Alísia, preso na madeira ou na rocha. */
  private criaRecurso(i: number) {
    const R = RECURSOS_ALISIA[i], w = this.alisia;
    if (!R || !w) return;
    const obj = new THREE.Group(), m = recursoModelo(R.item), deitado = R.item === 'pedra' || R.item === 'cristal';
    obj.add(m);
    obj.position.set(R.x, R.y, R.z).add(w.off);
    // nos troncos e paredes a frente do modelo (+z) aponta para fora; no chão, +y segue a ladeira
    if (deitado) obj.quaternion.setFromUnitVectors(UP, R.n).multiply(new THREE.Quaternion().setFromAxisAngle(UP, i * 2.4));
    else {
      const x = new THREE.Vector3().crossVectors(UP, R.n);
      if (x.lengthSq() < 1e-3) x.set(1, 0, 0);
      x.normalize();
      obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(R.n, x), R.n));
    }
    obj.scale.setScalar(R.escala);
    this.group.add(obj);
    const n = R.item === 'nucleo' ? 1 : 2;
    this.nodes.push({
      object: obj, velocity: new THREE.Vector3(), radius: 0.9, label: `${itemName(R.item)} ×${n}`, hookable: false, hooked: false,
      id: ALISIA_ID0 + i, loot: { [R.item]: n }, dead: false, item: R.item, baseY: obj.position.y, cave: false, occU: null, stuck: STUCK_HITS,
      ali: { i, n: R.n, golpe: 0, alto: deitado ? 0.4 * R.escala : 0.1, q: obj.quaternion.clone(), casa: obj.position.clone(), esc: R.escala },
    });
  }

  /** Animação dos recursos de Alísia: tremem no golpe e, soltos, flutuam girando. */
  private animaRecurso(n: Node, dt: number, t: number) {
    const a = n.ali!, o = n.object;
    if (n.stuck) {
      if (a.golpe <= 0) return;
      a.golpe = Math.max(0, a.golpe - dt * 2.6);
      const k = a.golpe * a.golpe;
      o.position.copy(a.casa).addScaledVector(a.n, -0.05 * k);
      o.quaternion.copy(a.q).multiply(TREME.setFromEuler(TREME_E.set(Math.sin(t * 47) * 0.09 * k, 0, Math.cos(t * 41) * 0.09 * k)));
      o.scale.setScalar(a.esc * (1 + 0.1 * k * Math.sin(t * 33)));
    } else {
      o.position.y = n.baseY + Math.sin(t * 2.2 + a.i) * 0.09;
      o.rotateY(dt * 0.9);
    }
  }

  /** Explosão em `p`: solta de uma vez o que estiver preso a menos de `r` m (quem hospeda). */
  blast(p: THREE.Vector3, r: number) {
    for (const n of this.nodes) if (n.stuck && n.object.position.distanceTo(p) < r + 0.6) { n.stuck = 0; this.loosen(n); }
  }

  /** Recursos ainda no chão (rede): [id, x, y, z, puxado, golpes que faltam (caverna)]. */
  snapshot() {
    // os de Alísia são muitos e ficam parados: intactos, vai só o id
    return this.nodes.map((n) => n.ali && n.stuck === STUCK_HITS ? [n.id!] : [n.id!, +n.object.position.x.toFixed(2), +n.object.position.y.toFixed(2), +n.object.position.z.toFixed(2), n.hooked ? 1 : 0, n.stuck ?? 0]);
  }

  /** Convidado: aplica posições/remoções de recursos recebidas. */
  mirror(list: number[][]) {
    const alive = new Map(list.map((r) => [r[0], r]));
    for (const n of this.nodes) {
      const r = alive.get(n.id!);
      if (!r) { n.dead = true; if (n.vein) n.vein.taken = true; this.snap(n); this.group.remove(n.object); continue; }
      if (r.length === 1) continue;
      n.hooked = !!r[4];
      if (n.stuck) { const st = r[5] ?? 0; if (n.ali && st < n.stuck) n.ali.golpe = 1; if (st <= 0) this.loosen(n); else n.stuck = st; }
      if (n.hooked) n.object.position.lerp(new THREE.Vector3(r[1], r[2], r[3]), 0.5);
    }
    this.nodes = this.nodes.filter((n) => !n.dead);
    // veios que quem hospeda desenterrou (e o que cresceu de novo em Alísia)
    for (const r of list) {
      if (r[0] >= ALISIA_ID0 && this.alisia) { if (!this.nodes.some((n) => n.id === r[0])) this.criaRecurso(r[0] - ALISIA_ID0); continue; }
      if (r[0] < VEIN_ID0 || this.nodes.some((n) => n.id === r[0])) continue;
      const v = this.veins.byId(r[0]);
      if (v && !v.exposed && !v.taken) this.exposeVein(v);
    }
  }

  /**
   * Fruto no talo: pêndulo de verdade (período 2π√(L/g), amortecido), tocado por
   * um vento fraco e empurrado por quem passa encostando (jogador ou bicho, ver `nudge`).
   */
  private swingFruit(n: Node, dt: number, t: number) {
    const h = n.hang!, g = this.planet?.gravidade || 9.5, w2 = g / h.len;
    const wind = 0.05 * w2 * Math.sin(t * 0.7 + h.ph), gust = 0.04 * w2 * Math.sin(t * 0.58 + h.ph * 1.7 + 2);
    // passos curtos: o talo curto oscila rápido
    const steps = Math.max(1, Math.ceil(dt * Math.sqrt(w2) * 6));
    const k = dt / steps;
    for (let i = 0; i < steps; i++) {
      h.wz += (-w2 * Math.sin(h.az) - 0.7 * h.wz + wind) * k;
      h.wx += (-w2 * Math.sin(h.ax) - 0.7 * h.wx + gust) * k;
      h.az = THREE.MathUtils.clamp(h.az + h.wz * k, -1.1, 1.1);
      h.ax = THREE.MathUtils.clamp(h.ax + h.wx * k, -1.1, 1.1);
    }
    // a cabeça de quem passa por baixo empurra o fruto
    const pl = this.game.player, o = n.object.position;
    const dx = o.x - pl.position.x, dz = o.z - pl.position.z, dy = o.y - pl.position.y;
    if (Math.abs(dy) < 0.7 && dx * dx + dz * dz < 0.5) this.nudge(n, pl.velocity.x + dx * 2, pl.velocity.z + dz * 2, dt * 4);
    n.object.rotation.set(h.ax, 0, h.az);
    o.set(h.at.x + h.len * Math.sin(h.az), h.at.y - h.len * Math.cos(h.az) * Math.cos(h.ax), h.at.z - h.len * Math.cos(h.az) * Math.sin(h.ax));
  }

  /** Fruto ainda pendurado mais perto de (x, z), até `r` m (o paco come os de baixo dos chapéus). */
  hangingNear(x: number, z: number, r: number) {
    let best: Node | null = null, bd = r;
    for (const n of this.nodes) {
      if (!n.hang || n.dead || n.hooked) continue;
      const d = Math.hypot(n.object.position.x - x, n.object.position.z - z);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  /** Um bicho arrancou o fruto: come (some) ou derruba no chão (o jogador pode pegar). */
  pluckFruit(n: Node, eat: boolean, push?: THREE.Vector3) {
    if (!n.hang || n.dead) return;
    if (eat) { n.dead = true; n.loot = {}; return; }
    this.snap(n);
    if (n.drop && push) { n.drop.vx = push.x; n.drop.vz = push.z; n.drop.vy = 1; }
  }

  /** Empurrão num fruto pendurado (velocidade horizontal em m/s, `k` = força do toque). */
  nudge(n: Node, vx: number, vz: number, k = 1) {
    const h = n.hang;
    if (!h) return;
    h.wz += (vx / h.len) * k;
    h.wx -= (vz / h.len) * k;
  }

  /**
   * Fruto caindo (`vesper_frutos.json`): quica (`quique`), rola ladeira abaixo
   * (`rola`) e quebra se caiu de mais alto que `quebra_m` (estilhaços e o efeito
   * de cada fruto: ver `FruitFx`). Parado, fica deitado no chão.
   */
  private fallFruit(n: Node, dt: number) {
    const d = n.drop!, o = n.object.position, ph = fruitPhys(n.item);
    const g = this.planet?.gravidade || 9.5;
    if (d.roll > 0) {
      // rolando: desce a ladeira, perde força e para
      const e = 0.6, gx = (this.heightAt(o.x + e, o.z) - this.heightAt(o.x - e, o.z)) / (2 * e), gz = (this.heightAt(o.x, o.z + e) - this.heightAt(o.x, o.z - e)) / (2 * e);
      d.vx += -gx * g * 0.6 * dt; d.vz += -gz * g * 0.6 * dt;
      const f = Math.exp(-1.6 * dt);
      d.vx *= f; d.vz *= f;
      o.x += d.vx * dt; o.z += d.vz * dt;
      o.y = this.heightAt(o.x, o.z) + d.r * 0.8;
      this.game.player.collider.resolveSphere(o, d.r, this.tmpVel.set(0, 0, 0));
      const sp = Math.hypot(d.vx, d.vz);
      n.object.rotateOnWorldAxis(this.tmpVel.set(d.vz, 0, -d.vx).normalize(), (sp / Math.max(0.05, d.r)) * dt);
      d.roll -= dt;
      if (d.roll <= 0 || sp < 0.08) { n.baseY = o.y; n.drop = undefined; }
      return;
    }
    d.vy -= g * dt;
    o.x += d.vx * dt; o.z += d.vz * dt; o.y += d.vy * dt;
    d.top = Math.max(d.top, o.y);
    const before = o.y;
    this.game.player.collider.resolveSphere(o, d.r, this.tmpVel.set(0, 0, 0));
    if (!(o.y > before + 1e-4 || o.y < this.heightAt(o.x, o.z) - 1)) return;
    o.y = Math.max(o.y, this.heightAt(o.x, o.z) + d.r * 0.8);
    const fall = d.top - o.y;
    // caiu alto demais: quebra (sem loot)
    if (ph.quebra > 0 && fall > ph.quebra && !this.game.net?.isGuest) {
      n.dead = true;
      n.loot = {};
      this.fruitFx.burst(n.item, o, (x, z) => this.heightAt(x, z), this.game.player.position);
      return;
    }
    // quica (a altura do quique cai com o quadrado do coeficiente)
    const up = -d.vy * ph.quique;
    if (up > 1.2) {
      d.vy = up;
      d.top = o.y;
      d.vx = d.vx * 0.7 + (Math.random() - 0.5) * up * 0.3;
      d.vz = d.vz * 0.7 + (Math.random() - 0.5) * up * 0.3;
      return;
    }
    if (ph.rola) { d.roll = 2.5; d.vx += (Math.random() - 0.5) * 0.6; d.vz += (Math.random() - 0.5) * 0.6; return; }
    n.object.rotation.set(0, n.object.rotation.y, 1.35);
    n.baseY = o.y;
    n.drop = undefined;
  }

  /** O que foi colhido em Alísia cresce de novo com o tempo, longe dos olhos de quem está ali. */
  private cresce(dt: number) {
    if (!this.colhidos.size || this.game.net?.isGuest) return;
    for (const [i, t] of this.colhidos) {
      if (t > dt) { this.colhidos.set(i, t - dt); continue; }
      const R = RECURSOS_ALISIA[i], p = this.game.player.position, w = this.alisia;
      if (w && R && Math.hypot(R.x + w.off.x - p.x, R.z + w.off.z - p.z) < 40) { this.colhidos.set(i, 20); continue; }
      this.colhidos.delete(i);
      if (w) this.criaRecurso(i);
    }
  }

  update(dt: number, pullTo: THREE.Vector3, onCollected: (loot: Record<string, number>, node: Target) => void) {
    this.updateWind(dt);
    this.cresce(dt);
    if (this.def) { this.mood.update(dt); this.updateShadows(dt); this.updateLods(); }
    if (!this.planet) return;
    this.feel.update(dt);
    if (this.alisia) {
      this.alisia.update(dt);
      // dentro da caverna o sol e o céu chegam menos (a lanterna do capacete acende)
      const L = this.mood.look!, k = this.alisia.luz;
      this.game.space.light.intensity = L.sunI * (0.3 + 0.7 * k);
      this.game.space.hemi.intensity = L.hemiI * (0.42 + 0.58 * k);
    }
    this.flushDigs();
    this.applyFog();
    this.relics.update(dt);
    const t = this.game.time;
    for (const n of this.nodes) {
      if (n.hooked) {
        if (n.hang) { this.snap(n); n.object.rotation.set(0, n.object.rotation.y, 0); }
        const d = (n.pullTo ?? pullTo).clone().sub(n.object.position);
        const dist = d.length();
        n.object.position.addScaledVector(d.normalize(), Math.min(dist, (4 + dist * 1.2) * dt));
        n.object.rotation.y += dt * 3;
        if (n.occU) n.occU.value = this.lightAt(n.object.position.x, n.object.position.y, n.object.position.z);
        if (dist < 1.4) { n.dead = true; if (n.vein) this.veins.take(n.vein); if (n.ali) this.colhidos.set(n.ali.i, CRESCE); onCollected(n.loot, n); }
      } else if (n.ali) this.animaRecurso(n, dt, t);
      else if (n.hang) this.swingFruit(n, dt, t);
      else if (n.drop) this.fallFruit(n, dt);
    }
    this.fruitFx.update(dt);
    if ((this.cullT -= dt) <= 0) { this.cullT = 0.2; this.cull(); }
    {
      const pp = this.game.player.position;
      const want = this.def?.id === 'vesper' && vesperPack.kit.size && this.insideCave(pp) ? 1 - this.lightAt(pp.x, pp.y, pp.z) : 0;
      this.caveFogK += (want - this.caveFogK) * Math.min(1, dt * 1.5);
    }
    WIND.value = t;
    // poça de mel gruda nos pés
    const pp = this.game.player.position;
    if (this.fruitFx.sticky(pp.x, pp.z)) this.game.player.speedMul *= 0.5;
    for (const n of this.nodes) if (n.dead) { this.snap(n); this.group.remove(n.object); }
    this.nodes = this.nodes.filter((n) => !n.dead);
  }
}

/** Liga a sombra do sol nos objetos sólidos (nada de vidro, brilho ou sprite). */
function markShadows(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    // instâncias já vêm marcadas (o cascalho miúdo não projeta sombra)
    if (!m.isMesh || (o as THREE.InstancedMesh).isInstancedMesh || o.userData.noShadow) return;
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material;
    const lit = mat && ('roughness' in mat || 'shininess' in mat || (mat as THREE.MeshLambertMaterial).isMeshLambertMaterial);
    if (!lit || mat.transparent || mat.blending !== THREE.NormalBlending || !mat.depthWrite) return;
    o.castShadow = true;
    o.receiveShadow = true;
  });
}

/** Ruído de valor 3D (para deformar pedras), entre -1 e 1. */
function noise3(x: number, y: number, z: number, salt: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = x - xi, fy = y - yi, fz = z - zi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const h = (a: number, b: number, c: number) => hash3(a + salt * 131, b * 7 + c * 53, c + salt);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const x00 = l(h(xi, yi, zi), h(xi + 1, yi, zi), u), x10 = l(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u);
  const x01 = l(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), x11 = l(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u);
  return l(l(x00, x10, v), l(x01, x11, v), w) * 2 - 1;
}

/**
 * Pedra natural: esfera deformada por ruído, com `cuts` planos de quebra (faces
 * lisas de rocha partida) e a base achatada (fica enterrada no chão).
 */
function boulder(salt: number, detail: number, cuts: number): THREE.BufferGeometry {
  const ico = new THREE.IcosahedronGeometry(1, detail);
  ico.deleteAttribute('normal');
  ico.deleteAttribute('uv');
  const g = mergeVertices(ico);
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const planes: [THREE.Vector3, number][] = [];
  for (let i = 0; i < cuts; i++) {
    const n = new THREE.Vector3(hash3(salt, i, 1) - 0.5, (hash3(salt, i, 2) - 0.3) * 0.9, hash3(salt, i, 3) - 0.5).normalize();
    planes.push([n, 0.62 + hash3(salt, i, 4) * 0.3]);
  }
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const r = 1 + noise3(v.x * 1.4, v.y * 1.4, v.z * 1.4, salt) * 0.32 + noise3(v.x * 3.3 + 7, v.y * 3.3, v.z * 3.3, salt + 5) * 0.1;
    v.multiplyScalar(r);
    for (const [n, d] of planes) { const k = v.dot(n); if (k > d) v.addScaledVector(n, d - k); }
    v.y *= 0.72;
    if (v.y < -0.22) v.y = -0.22 + (v.y + 0.22) * 0.35;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Lasca de gelo: cone de faces tortas, de pé (base em y = 0). */
function shard(salt: number, height: number, radius: number, top = 0): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(radius * top, radius, height, 6, 3);
  g.translate(0, height / 2, 0);
  const p = g.attributes.position as THREE.BufferAttribute;
  const seen = new Map<string, [number, number, number]>();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    let d = seen.get(key);
    if (!d) {
      const t = p.getY(i) / height;
      d = [(hash3(i, salt, 1) - 0.5) * radius * 0.45, (hash3(i, salt, 2) - 0.5) * height * 0.06, (hash3(i, salt, 3) - 0.5) * radius * 0.45];
      d[0] += t * t * radius * 0.6;
      seen.set(key, d);
    }
    p.setXYZ(i, p.getX(i) + d[0], p.getY(i) + d[1], p.getZ(i) + d[2]);
  }
  g.computeVertexNormals();
  return g;
}

/** Minérios (e o gelo): brotam do chão em vez de ficar soltos por cima. */
const ORE_IDS = new Set(['ferro', 'niquel', 'nucleo', 'cristal', 'gelo', 'hidrogenio']);
let rubbleGeos: THREE.BufferGeometry[] | null = null;
const rubbleMat = new THREE.MeshStandardMaterial({ color: 0x5c5650, roughness: 0.95, flatShading: true });
let crystalGeo: THREE.BufferGeometry | null = null;

/** Cascalho em volta do minério (como se a rocha tivesse rachado para ele sair). */
function rubble(rand: () => number): THREE.Mesh {
  rubbleGeos ??= [0, 1, 2].map((v) => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + hash3(v, i, 1) * 0.6;
      const d = 0.8 + hash3(v, i, 2) * 0.4;
      const sc = 0.12 + hash3(v, i, 3) * 0.22;
      const g = boulder(40 + v * 10 + i, 0, 2);
      g.scale(sc, sc * 0.8, sc);
      g.translate(Math.cos(a) * d, sc * 0.1, Math.sin(a) * d);
      parts.push(g);
    }
    return mergeGeometries(parts)!;
  });
  const m = new THREE.Mesh(rubbleGeos[Math.floor(rand() * 3) % 3], rubbleMat);
  m.name = 'rubble';
  m.rotation.y = rand() * 6.28;
  return m;
}

/** Cristal de energia: um aglomerado de prismas que sai do chão, um grande no meio. */
function crystalCluster(rand: () => number, color = 0x0d3b3a, glow = 0x3dffe2): THREE.Group {
  if (!crystalGeo) {
    const body = new THREE.CylinderGeometry(0.5, 0.5, 0.72, 6);
    body.translate(0, 0.36, 0);
    const tip = new THREE.ConeGeometry(0.5, 0.28, 6);
    tip.translate(0, 0.86, 0);
    crystalGeo = mergeGeometries([body, tip])!;
  }
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, emissive: glow, emissiveIntensity: 0.75, roughness: 0.2, flatShading: true });
  const n = 5 + Math.floor(rand() * 3);
  for (let i = 0; i < n; i++) {
    const main = i === 0;
    const m = new THREE.Mesh(crystalGeo, mat);
    const h = main ? 1.5 + rand() * 0.5 : 0.5 + rand() * 0.9, r = main ? 0.32 : 0.12 + rand() * 0.14;
    const a = rand() * Math.PI * 2, d = main ? 0 : 0.22 + rand() * 0.35, tilt = main ? 0.08 : 0.35 + rand() * 0.3;
    m.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
    m.scale.set(r * 2, h, r * 2);
    // inclinado para fora do centro
    m.quaternion.setFromAxisAngle(new THREE.Vector3(Math.sin(a), 0, -Math.cos(a)), -tilt);
    g.add(m);
  }
  g.userData.cluster = true;
  return g;
}

/**
 * Recurso no chão já em escala; `lift` = quanto a origem fica acima do chão.
 * Minério sai meio enterrado, com cascalho em volta (o mímico usa o mesmo disfarce).
 */
/** Vesper com o kit: os minérios usam as pedras do pacote (ver `oreObject`). */
let kitOres = false;
const KIT_ORE: Record<string, string> = { nucleo: 'minerio_nucleo', ferro: 'minerio_ferro', cristal: 'cristal_A' };

export function oreObject(item: string, rand: () => number): { model: THREE.Group; lift: number } {
  const kit = kitOres ? vesperPack.kit.get(KIT_ORE[item] ?? '') : undefined;
  if (kit) {
    // pedra do kit meio enterrada no cascalho (rocha preta com veios âmbar, placas de ferrugem, cristal turquesa)
    const model = new THREE.Group();
    for (const [geo, mat] of kit) model.add(new THREE.Mesh(geo, mat));
    model.scale.setScalar(item === 'cristal' ? 1.25 : 1.45);
    model.rotation.set((rand() - 0.5) * 0.3, rand() * 6, (rand() - 0.5) * 0.3);
    model.userData.real = true;
    const wrap = new THREE.Group();
    wrap.add(model);
    const rb = rubble(rand);
    rb.scale.setScalar(0.9);
    wrap.add(rb);
    return { model: wrap, lift: item === 'cristal' ? -0.08 : -0.28 };
  }
  const model = nodeModel(item, rand);
  const big = item === 'fruta' ? 1.8 : 2.6;
  if (!model.userData.real && !model.userData.cluster) model.scale.multiplyScalar(big);
  if (!ORE_IDS.has(item)) return { model, lift: model.userData.real ? -0.15 : 0.5 * big * 0.5 };
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const h = box.max.y - box.min.y, w = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
  model.position.y -= box.min.y + h * (model.userData.cluster ? 0.1 : 0.3);
  const wrap = new THREE.Group();
  wrap.add(model);
  const rb = rubble(rand);
  rb.scale.setScalar(Math.max(0.6, w * 0.55));
  wrap.add(rb);
  return { model: wrap, lift: 0 };
}

/** Sorteio com pesos usando o gerador dado (igual para a dupla). */
function pickW<T>(entries: [T, number][], r: number): T {
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let k = r * total;
  for (const [v, w] of entries) { k -= w; if (k <= 0) return v; }
  return entries[0][0];
}

/** Tom de cada minério sobre o modelo de pepitas (que é dourado). */
const ORE_TINT: Record<string, number> = { ferro: 0xc98d72, niquel: 0xbfd0c4, nucleo: 0x9a5ab8 };

/** Recurso no chão: minério e gelo usam modelos prontos; o resto, o modelo do item. */
function nodeModel(item: string, rand: () => number): THREE.Group {
  if (item === 'cristal') return crystalCluster(rand);
  // hidrogênio congelado embaixo do gelo: cristais rosados
  if (item === 'hidrogenio') { const c = crystalCluster(rand, 0x3a1030, 0xff8ae8); c.scale.setScalar(0.8); return c; }
  if (ORE_TINT[item]) {
    const m = readyModel('ouro', { tint: ORE_TINT[item], edit: (mat) => { if (item === 'nucleo') { mat.emissive.setHex(0xc23aa8); mat.emissiveIntensity = 0.22; } } });
    if (m) { m.scale.setScalar(1.25 + rand() * 0.4); m.userData.real = true; return m; }
  }
  if (item === 'gelo') {
    const m = readyModel('iceberg', { edit: (mat) => { mat.emissive.setHex(0x3f86a8); mat.emissiveIntensity = 0.45; } });
    if (m) { const c = m.children[0]; c.position.y = 0.45; m.scale.setScalar(1.6 + rand() * 0.6); m.userData.real = true; return m; }
  }
  return buildItemModel(item);
}

/** Tufo de capim: cinco lâminas finas abertas em leque. */
function grassTuft(): THREE.BufferGeometry {
  const pos: number[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2, lean = 0.25;
    const cx = Math.cos(a), cz = Math.sin(a), px = -cz * 0.05, pz = cx * 0.05;
    pos.push(px, 0, pz, -px, 0, -pz, cx * lean, 0.9 + (i % 2) * 0.3, cz * lean);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
