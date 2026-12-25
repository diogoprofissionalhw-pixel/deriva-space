import * as THREE from 'three';
import type { Input } from '../core/Input';
import { clamp } from '../core/util';
import { config } from '../core/Settings';
import { bus } from '../core/EventBus';

export interface Collider {
  /**
   * Empurra a esfera para fora dos sólidos. Retorna a maior componente
   * "para cima" das normais de contato (-Infinity se não houve contato).
   */
  resolveSphere(pos: THREE.Vector3, radius: number, vel: THREE.Vector3): number;
  /** Distância até a estrutura mais próxima. */
  distanceTo(pos: THREE.Vector3): number;
  /** Altura (y) da base mais baixa da plataforma. */
  lowestY(): number;
}

const EYE = 1.6;       // altura dos olhos acima dos pés
const R = 0.38;        // raio das esferas do corpo
const WALK = 4.2;
const RUN = 6.8;
/** Andando agachado [C]: devagar e quase sem barulho (as minhocas de Cinza). */
const SNEAK = 1.9;
/** Velocidade do pulo na plataforma (~3,8 m de altura com a gravidade 7,5); cada planeta pode trocar (`jumpSpeed`). */
export const JUMP = 7.6;

/**
 * Kael Voss anda sobre a plataforma. As placas geram gravidade artificial;
 * ninguém voa. Se cair da borda, se perde no vácuo e morre.
 * O corpo são duas esferas (pés e cabeça) colidindo com a grade.
 */
export class Player {
  /** Posição dos olhos (câmera). */
  position = new THREE.Vector3(0, 2.8, 2.4);
  velocity = new THREE.Vector3();
  yaw = 0;
  pitch = -0.1;
  grounded = false;
  /** Andando / correndo neste quadro (para o braço em 1ª pessoa). */
  moving = false;
  running = false;
  /** Agachado [C] (liga e desliga; correr desliga). */
  sneak = false;
  private crouch = 0;
  /** Desliga WASD/pulo (ex.: pilotando no leme). */
  inputEnabled = true;
  /** Gravidade atual: fraca na plataforma (pulos altos), varia em cada planeta. */
  gravity = 7.5;
  /** Velocidade inicial do pulo (o chão de cada planeta ajusta, ver `SurfaceFeel`). */
  jumpSpeed = JUMP;
  /** Multiplica a velocidade de andar (ex.: neve funda). */
  speedMul = 1;
  /** Fôlego de um fruto (bulbo-de-mel): multiplica a velocidade até `boostT` acabar. */
  boost = 1;
  boostT = 0;
  /** Velocidade extra no chão (ex.: escorregando ladeira abaixo). */
  push = new THREE.Vector3();
  /** Velocidade (m/s, para baixo) com que tocou o chão neste passo; 0 se não pousou agora. */
  impact = 0;
  /** Chão logo abaixo dos pés (até 0,35 m): descer ladeira e degrau sem quicar (só Alísia liga). */
  snap: ((feet: THREE.Vector3) => number) | null = null;
  /** Câmera abaixada por um pouso pesado (m); volta sozinha. */
  private dip = 0;
  private bob = 0;
  private dead = false;

  constructor(private camera: THREE.PerspectiveCamera, private input: Input, public collider: Collider) {}

  get forward() { return new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion); }
  get feet() { return this.position.clone().add(new THREE.Vector3(0, -EYE, 0)); }

  /** Coloca o jogador em pé sobre um ponto do piso. */
  placeAt(floorTop: THREE.Vector3) {
    this.position.copy(floorTop).add(new THREE.Vector3(0, EYE + 0.02, 0));
    this.velocity.set(0, 0, 0);
    this.dead = false;
  }

  /** Abaixa a câmera de uma vez (pouso pesado). */
  kick(d: number) { this.dip = Math.max(this.dip, d); }

  update(dt: number) {
    const inp = this.input;
    this.impact = 0;
    if (inp.active) {
      const sens = 0.0022 * config.sensitivity;
      this.yaw -= inp.mouseDX * sens;
      this.pitch = clamp(this.pitch - inp.mouseDY * sens * (config.invertY ? -1 : 1), -1.45, 1.45);
    }

    // andar (relativo à direção horizontal do olhar)
    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const wish = new THREE.Vector3();
    // joystick da tela: analógico, e empurrado até o fim corre
    const stick = this.inputEnabled ? Math.min(1, Math.hypot(inp.stickX, inp.stickY)) : 0;
    if (stick > 0) wish.addScaledVector(fwd, -inp.stickY).addScaledVector(right, inp.stickX);
    else if (this.inputEnabled) {
      if (inp.isDown('KeyW')) wish.add(fwd);
      if (inp.isDown('KeyS')) wish.sub(fwd);
      if (inp.isDown('KeyD')) wish.add(right);
      if (inp.isDown('KeyA')) wish.sub(right);
    }
    if (this.inputEnabled && inp.wasPressed('KeyC')) this.sneak = !this.sneak;
    const run = inp.isDown('ShiftLeft') || stick > 0.94;
    if (run && wish.lengthSq() > 0) this.sneak = false;
    if (this.boostT > 0 && (this.boostT -= dt) <= 0) this.boost = 1;
    const speed = (run ? RUN : this.sneak ? SNEAK : WALK) * this.boost;
    if (wish.lengthSq() > 0) wish.normalize().multiplyScalar((stick > 0 ? speed * Math.max(0.35, stick) : speed) * this.speedMul);
    const walking = wish.lengthSq() > 0;
    wish.add(this.push); // quem liga o empurrão (`SurfaceFeel`) só liga rente ao chão
    const control = this.grounded ? 12 : 3.5; // algum controle no ar
    const k = 1 - Math.exp(-control * dt);
    this.velocity.x += (wish.x - this.velocity.x) * k;
    this.velocity.z += (wish.z - this.velocity.z) * k;

    if (this.inputEnabled && this.grounded && inp.wasPressed('Space')) { this.velocity.y = this.jumpSpeed; this.grounded = false; }
    this.velocity.y = Math.max(-18, this.velocity.y - this.gravity * dt);

    this.position.addScaledVector(this.velocity, dt);
    const wasGrounded = this.grounded, fallV = -this.velocity.y;

    // colisão: pés e cabeça (duas esferas)
    const feetC = this.position.clone().add(new THREE.Vector3(0, -EYE + R, 0));
    const up = this.collider.resolveSphere(feetC, R, this.velocity);
    this.position.copy(feetC).add(new THREE.Vector3(0, EYE - R, 0));
    const headC = this.position.clone().add(new THREE.Vector3(0, -0.25, 0));
    const before = headC.clone();
    const headUp = this.collider.resolveSphere(headC, R, this.velocity);
    this.position.add(headC.sub(before));
    if (headUp !== -Infinity && headUp < -0.5 && this.velocity.y > 0) this.velocity.y = 0; // bateu a cabeça
    this.grounded = up > 0.6;
    if (this.snap && wasGrounded && !this.grounded && this.velocity.y <= 0) {
      const f = this.feet, h = f.y - this.snap(f);
      if (h > 0 && h < 0.35) { this.position.y -= h; this.grounded = true; }
    }
    if (this.grounded && !wasGrounded && fallV > 0) this.impact = fallV;
    if (this.grounded && this.velocity.y < 0) this.velocity.y = 0;

    // caiu da plataforma
    if (!this.dead && this.feet.y < this.collider.lowestY() - 10) {
      this.dead = true;
      bus.emit('playerDied', { cause: 'Caiu da plataforma no vácuo' });
    }

    // câmera com leve balanço ao andar
    const moving = this.grounded && walking;
    this.moving = moving;
    this.running = moving && speed > WALK;
    this.bob += moving ? dt * (speed > WALK ? 13 : speed < WALK ? 5 : 9) : 0;
    const bobY = moving ? Math.sin(this.bob) * (this.sneak ? 0.02 : 0.04) : 0;
    this.crouch += ((this.sneak ? 1 : 0) - this.crouch) * Math.min(1, dt * 8);
    this.dip *= Math.exp(-6 * dt);
    this.camera.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    this.camera.position.copy(this.position).add(new THREE.Vector3(0, bobY - this.crouch * 0.45 - this.dip, 0));
  }
}
