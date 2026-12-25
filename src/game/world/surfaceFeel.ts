import * as THREE from 'three';
import type { Game } from '../core/Game';
import { JUMP } from '../player/Player';
import type { PlanetDef, PlanetId } from './planets';
import { vesperPack } from '../resources/vesperPack';

/**
 * Física do chão de cada planeta (plano Hydra 2.0, parte 3). Só vale pousado num planeta;
 * no espaço a plataforma continua igual. Hoje só Hydra tem: pulo baixo, neve funda que
 * segura o passo fora da trilha, ladeira íngreme que escorrega, queda que abaixa e treme
 * a câmera (e machuca acima de `hurtAt`) e pegadas na neve que somem em ~40 s.
 * O gelo liso dos lagos espera o kit de peças de Hydra (parte 2).
 */
interface Feel {
  /** Altura do pulo (m), com a gravidade do planeta. */
  jump: number;
  /** Velocidade na neve funda (fora do pouso e da trilha de pegadas recentes). */
  deep: number;
  /** A partir deste ângulo (graus) a ladeira escorrega; tudo escorrega 14° depois. */
  slide: number;
  /** Queda: acima desta velocidade (m/s) tira vida. */
  hurtAt: number;
  /** Deixa pegadas na neve. */
  prints: boolean;
  /** Cor das pegadas, quanto duram (s) e se brilham (somam luz em vez de escurecer). */
  printColor?: number; printLife?: number; glow?: boolean;
  /** Queda em cima de musgo: tira vida só acima desta velocidade, e o musgo quica um pouco. */
  softHurtAt?: number; softBounce?: number;
  /** Só as pegadas: o pulo, a queda e o passo continuam os de sempre. */
  printsOnly?: boolean;
}

const FEEL: Partial<Record<PlanetId, Feel>> = {
  hydra: { jump: 1.5, deep: 0.85, slide: 32, hurtAt: 11, prints: true },
  // Alísia: pulo de 1,6 m; cair de uma ilha machuca (na água, ver `AlisiaWorld`)
  alisia: { jump: 1.6, deep: 1, slide: 90, hurtAt: 13.5, prints: false },
  // areia: só deixa pegadas, que o vento apaga
  cinza: { jump: 0, deep: 1, slide: 90, hurtAt: Infinity, prints: true, printColor: 0x3f4044, printLife: 30, printsOnly: true },
};

/**
 * Vesper 2.0 (só com o kit do pacote do Blender): pulo de 1 m (o chapéu-mola leva
 * mais alto), queda que machuca a partir de ~6 m (12 m em cima de musgo, que quica
 * um pouco) e pegadas turquesa acesas que somem em 8 s. Sem neve funda nem escorregão.
 */
const VESPER2: Feel = { jump: 1, deep: 1, slide: 90, hurtAt: 10.7, prints: true, printColor: 0x3fffd8, printLife: 8, glow: true, softHurtAt: 15.1, softBounce: 0.35 };

/** Pegadas: quantas ficam ao mesmo tempo, a distância entre elas e quanto duram (s). */
const PRINTS = 256;
const STEP = 0.72;
const LIFE = 40;
/** Escorregando: velocidade máxima ladeira abaixo (m/s). */
const SLIDE_V = 6;
/** Pouso pesado: a partir desta velocidade (m/s) a câmera abaixa e treme. */
const THUD = 4.5;

const PRINT_VERT = /* glsl */ `
  attribute float aBorn; uniform float uTime; varying vec2 vUv; varying float vAge;
  void main(){
    vUv = uv; vAge = uTime - aBorn;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;
/** Sola de bota (frente + calcanhar, com gomos) afundada na neve: sombra azulada que some. */
const PRINT_FRAG = /* glsl */ `
  uniform vec3 uColor; uniform float uLife; varying vec2 vUv; varying float vAge;
  void main(){
    vec2 p = vUv * 2.0 - 1.0;
    float sole = 1.0 - smoothstep(0.7, 1.0, length(vec2(p.x / 0.9, (p.y - 0.22) / 0.74)));
    float heel = 1.0 - smoothstep(0.65, 1.0, length(vec2(p.x / 0.78, (p.y + 0.66) / 0.32)));
    float tread = 0.72 + 0.28 * step(0.5, fract(p.y * 4.5));
    float fade = 1.0 - smoothstep(uLife * 0.5, uLife, vAge);
    float a = max(sole, heel) * tread * fade * 0.5;
    if (a < 0.004) discard;
    gl_FragColor = vec4(uColor, a);
  }
`;

export class SurfaceFeel {
  private feel: Feel | null = null;
  private time = 0;
  private prints: THREE.InstancedMesh;
  private born: THREE.InstancedBufferAttribute;
  /** Onde cada pegada está (x, z) e quando nasceu, para achar a trilha. */
  private spots = new Float32Array(PRINTS * 3);
  private next = 0;
  private walked = 0;
  private foot = 1;
  private last = new THREE.Vector3();
  private hasLast = false;

  constructor(private game: Game) {
    const geo = new THREE.PlaneGeometry(0.17, 0.34);
    geo.rotateX(Math.PI / 2);
    this.born = new THREE.InstancedBufferAttribute(new Float32Array(PRINTS).fill(-1e6), 1);
    geo.setAttribute('aBorn', this.born);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0x52677f) }, uLife: { value: LIFE } },
      vertexShader: PRINT_VERT, fragmentShader: PRINT_FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.prints = new THREE.InstancedMesh(geo, mat, PRINTS);
    this.prints.frustumCulled = false;
    this.prints.count = 0;
    this.spots.fill(-1e6);
  }

  /** Pousou (depois da gravidade do planeta valer). */
  enter(p: PlanetDef) {
    this.leave();
    const f = (this.feel = (p.id === 'vesper' && vesperPack.kit.size ? VESPER2 : FEEL[p.id]) ?? null);
    if (!f) return;
    const pl = this.game.player;
    if (!f.printsOnly) pl.jumpSpeed = Math.sqrt(2 * pl.gravity * f.jump);
    const m = this.prints.material as THREE.ShaderMaterial;
    m.uniforms.uColor.value.setHex(f.printColor ?? 0x52677f);
    m.uniforms.uLife.value = f.printLife ?? LIFE;
    m.blending = f.glow ? THREE.AdditiveBlending : THREE.NormalBlending;
    if (f.prints) this.game.scene.add(this.prints);
  }

  /** Decolou: tudo volta ao normal e as pegadas somem. */
  leave() {
    const pl = this.game.player;
    pl.jumpSpeed = JUMP;
    pl.speedMul = 1;
    pl.push.set(0, 0, 0);
    this.feel = null;
    this.prints.removeFromParent();
    this.prints.count = 0;
    this.next = 0;
    this.born.array.fill(-1e6);
    this.born.needsUpdate = true;
    this.spots.fill(-1e6);
    this.hasLast = false;
  }

  update(dt: number) {
    const f = this.feel;
    if (!f) return;
    const g = this.game, pl = g.player, s = g.surface;
    this.time += dt;
    (this.prints.material as THREE.ShaderMaterial).uniforms.uTime.value = this.time;
    pl.speedMul = 1;
    pl.push.set(0, 0, 0);

    // o chapéu-mola devolveu o pulo: nada de pouso pesado
    if (s.takeSpring()) pl.impact = 0;
    // pouso pesado: a câmera afunda e treme; acima de `hurtAt` machuca (no musgo, bem depois)
    if (pl.impact > THUD && !f.printsOnly) {
      const v = pl.impact;
      const soft = f.softHurtAt !== undefined && s.mossAt(pl.feet.x, pl.feet.z);
      pl.kick(Math.min(0.5, (v - THUD) * (soft ? 0.03 : 0.07)));
      g.effects.shake = Math.max(g.effects.shake, Math.min(1.2, (v - THUD) * (soft ? 0.05 : 0.14)));
      const hurt = soft ? f.softHurtAt! : f.hurtAt;
      if (v > hurt && !s.alisia?.naAgua) g.hurtPlayer(Math.round((v - hurt) * 7), 'Queda', false);
      if (soft && f.softBounce) { pl.velocity.y = v * f.softBounce; pl.grounded = false; }
    }

    // pisando na neve aberta? (fora do pouso, das naves, das cavernas e da plataforma)
    const feet = pl.feet;
    const x = feet.x, z = feet.z;
    const ground = s.heightAt(x, z);
    const pad = s.pad;
    // descendo ladeira com a gravidade baixa os pés flutuam uns centímetros: perto já conta
    const onSnow = Math.abs(feet.y - ground) < 0.35 && (pl.grounded || pl.velocity.y < 1)
      && (!pad || Math.hypot(x - pad.x, z - pad.z) > pad.r + 1)
      && !s.relics.blocked(x, z, 0.5)
      && s.lightAt(x, feet.y + 0.5, z) > 0.6;
    // distância andada desde o último passo (no ar ela espera o pouso; fora da neve zera)
    const moved = this.hasLast ? Math.hypot(x - this.last.x, z - this.last.z) : 0;
    this.last.copy(feet);
    this.hasLast = true;
    if (moved > 2) this.walked = 0;
    if (!onSnow) { if (pl.grounded) this.walked = 0; return; }

    // ladeira íngreme: escorrega (menos onde o chão foi cavado, para ninguém ficar preso no buraco)
    const e = 0.6;
    const hx = (s.heightAt(x + e, z) - s.heightAt(x - e, z)) / (2 * e);
    const hz = (s.heightAt(x, z + e) - s.heightAt(x, z - e)) / (2 * e);
    const sl = Math.hypot(hx, hz);
    const ang = THREE.MathUtils.radToDeg(Math.atan(sl));
    if (ang > f.slide && !s.sunk(x, z)) {
      const k = Math.min(1, (ang - f.slide) / 14) * SLIDE_V / sl;
      pl.push.set(-hx * k, 0, -hz * k);
    }

    // neve funda: mais devagar, a não ser em cima das pegadas de antes (a trilha)
    if (!this.onTrail(x, z)) pl.speedMul = f.deep;

    // pegadas, na direção em que o jogador anda
    if (!f.prints || moved > 2) return;
    this.walked += moved;
    const v = Math.hypot(pl.velocity.x, pl.velocity.z);
    if (this.walked < STEP || v < 0.3) return;
    this.walked = 0;
    this.foot = -this.foot;
    this.stamp(x, z, pl.velocity.x / v, pl.velocity.z / v, hx, hz);
  }

  /** Perto (0,9 m) de uma pegada com mais de 1,5 s e ainda visível. */
  private onTrail(x: number, z: number) {
    const sp = this.spots, now = this.time;
    for (let i = 0; i < PRINTS; i++) {
      const age = now - sp[i * 3 + 2];
      if (age < 1.5 || age > LIFE) continue;
      const ddx = sp[i * 3] - x, ddz = sp[i * 3 + 1] - z;
      if (ddx * ddx + ddz * ddz < 0.81) return true;
    }
    return false;
  }

  private stamp(x: number, z: number, fx: number, fz: number, hx: number, hz: number) {
    const s = this.game.surface;
    const px = x - fz * 0.16 * this.foot, pz = z + fx * 0.16 * this.foot;
    const up = new THREE.Vector3(-hx, 1, -hz).normalize();
    const fwd = new THREE.Vector3(fx, 0, fz);
    fwd.addScaledVector(up, -fwd.dot(up)).normalize();
    const right = new THREE.Vector3().crossVectors(up, fwd).multiplyScalar(this.foot);
    const m = new THREE.Matrix4().makeBasis(right, up, fwd);
    m.setPosition(px, s.heightAt(px, pz) + 0.02, pz);
    const i = this.next;
    this.next = (i + 1) % PRINTS;
    this.prints.setMatrixAt(i, m);
    this.prints.instanceMatrix.needsUpdate = true;
    this.born.setX(i, this.time);
    this.born.needsUpdate = true;
    this.spots[i * 3] = px; this.spots[i * 3 + 1] = pz; this.spots[i * 3 + 2] = this.time;
    this.prints.count = Math.max(this.prints.count, i + 1);
  }
}
