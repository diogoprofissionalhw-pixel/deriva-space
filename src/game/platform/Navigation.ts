import * as THREE from 'three';
import type { Game } from '../core/Game';
import { bus } from '../core/EventBus';
import { regionAt, DEEP_SPACE, REGIONS, type Region } from '../world/regions';
import { PLANETS, type PlanetDef } from '../world/planets';
import { ENTRY_ALT, spaceAltitude } from '../world/Descent';

/** Abaixo desta altitude (m) a gravidade do planeta puxa a plataforma. */
export const PULL_ALT = 350;

export interface Destination { id: string; nome: string; kind: 'planeta' | 'regiao'; pos: THREE.Vector3; chegada: number }

/** Todos os destinos do mapa estelar. */
export function destinations(): Destination[] {
  return [
    ...PLANETS.map((p) => ({ id: p.id, nome: p.nome, kind: 'planeta' as const, pos: p.pos, chegada: p.raio + ENTRY_ALT })),
    ...REGIONS.map((r) => ({ id: r.id, nome: r.nome, kind: 'regiao' as const, pos: r.center, chegada: r.radius * 0.5 })),
  ];
}

/**
 * Navegação: no Leme [E], W/S aceleram e A/D giram. [R] liga a navegação
 * automática (a plataforma segue em frente sozinha, W/S mudam a potência).
 * [M] abre o mapa estelar e traça rota (cruzeiro 3x fora das regiões).
 * A 100 m do globo de um planeta começa a descida automática até o chão
 * (ver `Descent`); pousada, [P] no leme decola.
 * Cada propulsor ligado por fio deixa a plataforma mais rápida.
 */
export class Navigation {
  piloting = false;
  velocity = new THREE.Vector3();
  yawRate = 0;
  throttle = 0;
  steer = 0;
  region: Region = DEEP_SPACE;
  visited = new Set<string>(['sucata']);
  autopilot: Destination | null = null;
  /** Navegação automática em frente: potência 0 (desligada) a 1. */
  cruise = 0;
  /** Planeta à vista (até 4 km da superfície) e a altitude sobre ele. */
  nearPlanet: PlanetDef | null = null;
  planetAlt = Infinity;
  private lastRegionId = '';
  /** Comandos do leme vindos do convidado (quem hospeda aplica). */
  remoteInput: { throttle: number; steer: number; t: number } | null = null;
  private sendAcc = 0;

  constructor(private game: Game) {}

  get speed() { return this.velocity.length(); }
  get landed() { return this.game.surface.active; }
  /** Propulsores que empurram: só os ligados por fio à rede elétrica. */
  thrusters() { return this.game.platform.poweredCount('propulsor'); }
  /** Motor de ionização ligado à rede. */
  private hasMotor() { return this.game.platform.poweredCount('motor_ion') > 0; }
  /** Bônus dos propulsores melhorados. */
  private boost() { return this.game.inventory.has('propulsores') ? 1.6 : 1; }

  /** Aviso quando não há propulsor que funcione. */
  private noThrustReason(): string {
    const total = this.game.platform.count('propulsor');
    return total === 0 ? 'Sem propulsores: construa ao menos um para a plataforma se mover'
      : 'Propulsores sem energia: ligue-os com um fio até a cápsula [martelo → Q → Fio de energia]';
  }

  /** Algo capaz de mover a plataforma (propulsor ou motor ligado). */
  canMove() { return this.thrusters() > 0 || this.hasMotor(); }

  enter() {
    if (!this.canMove()) bus.emit('toast', { text: this.noThrustReason(), tone: 'warn' });
    this.piloting = true;
    this.game.player.inputEnabled = false;
  }

  exit() {
    this.piloting = false;
    this.throttle = 0;
    this.steer = 0;
    this.game.player.inputEnabled = true;
    if (this.cruise > 0) bus.emit('toast', { text: `A plataforma segue em frente no automático (${Math.round(this.cruise * 100)}%). Volte ao leme para virar ou parar.`, tone: 'info' });
  }

  setAutopilot(d: Destination | null) {
    // o mapa abre de qualquer lugar, mas viajar continua exigindo o leme (também para o convidado)
    if (d && this.game.platform.count('leme') === 0) { bus.emit('toast', { text: 'Construa um leme para viajar', tone: 'warn' }); return; }
    if (this.game.net?.isGuest) { this.game.net.act({ k: 'route', id: d?.id ?? null }); return; }
    if (d && !this.canMove()) { bus.emit('toast', { text: this.noThrustReason(), tone: 'warn' }); return; }
    if (this.landed || this.game.descent.busy) { bus.emit('toast', { text: this.landed ? 'Decole primeiro [P no leme]' : 'Espere o pouso terminar', tone: 'warn' }); return; }
    this.autopilot = d;
    if (d) { this.cruise = 0; bus.emit('toast', { text: `Rota traçada: ${d.nome}. Você pode andar pela plataforma durante a viagem.`, tone: 'good' }); }
  }

  /** Liga/ajusta (v > 0) ou desliga (0) a navegação automática em frente. */
  setCruise(v: number, quiet = false) {
    if (this.game.net?.isGuest) { this.game.net.act({ k: 'cruise', v }); return; }
    v = THREE.MathUtils.clamp(Math.round(v * 4) / 4, 0, 1);
    if (v > 0 && !this.canMove()) { bus.emit('toast', { text: this.noThrustReason(), tone: 'warn' }); return; }
    if (v > 0 && (this.landed || this.game.descent.busy)) { bus.emit('toast', { text: this.landed ? 'Decole primeiro [P no leme]' : 'Na atmosfera a plataforma desce sozinha', tone: 'warn' }); return; }
    const was = this.cruise;
    this.cruise = v;
    if (v > 0) this.autopilot = null;
    if (quiet) return;
    if (v > 0 && was === 0) bus.emit('toast', { text: `Navegação automática ligada (${Math.round(v * 100)}%): a plataforma segue em frente sozinha. Pode soltar o leme.`, tone: 'good' });
    else if (v === 0 && was > 0) bus.emit('toast', { text: 'Navegação automática desligada', tone: 'info' });
  }

  /**
   * Velocidade máxima atual (m/s). Cresce com cada propulsor ligado
   * (rendimento um pouco decrescente, sem teto fixo).
   */
  maxSpeed(power = 1, withCruise = true) {
    const n = this.thrusters();
    const cruise = withCruise && this.autopilot && this.region === DEEP_SPACE ? 3 : 1;
    return (3 * Math.pow(n, 0.8) * this.boost() + (this.hasMotor() ? 14 : 0)) * power * cruise;
  }

  /** Velocidade de cruzeiro da rota no mapa (para estimar o tempo). */
  routeSpeed() { return Math.max(0.1, this.maxSpeed(1, false) * 3); }

  update(dt: number) {
    const g = this.game;
    const inp = g.input;
    if (g.net?.isGuest) { this.guestUpdate(dt); return; }
    const helm = [...g.platform.cells.values()].find((c) => c.type === 'leme');
    if (this.piloting && (!helm || inp.wasPressed('KeyE') || inp.wasPressed('Escape'))) this.exit();
    if (!helm && this.cruise > 0) this.setCruise(0);
    if (!helm && this.autopilot) { this.autopilot = null; bus.emit('toast', { text: 'Piloto automático desligado: a plataforma está sem leme', tone: 'warn' }); }

    // planeta à vista: a 100 m do globo começa a descida automática
    const group = g.platform.group;
    const descent = g.descent;
    this.findPlanet();
    if (!this.landed && !descent.busy && this.nearPlanet && this.planetAlt <= ENTRY_ALT) descent.enter(this.nearPlanet);
    if (this.piloting && inp.wasPressed('KeyP')) {
      if (this.landed) { g.takeoff(); return; }
      bus.emit('toast', { text: descent.busy ? 'A descida é automática: segure-se' : 'Para pousar, leve a plataforma até 100 m de um planeta', tone: 'info' });
    }
    this.mapKey();
    // pousada ou descendo: quem move a plataforma é a descida
    if (this.landed || descent.busy) {
      if (this.landed) for (const c of g.platform.cells.values()) if (c.type === 'propulsor') c.mesh.userData.thrust = 0;
      return;
    }
    const inAir = descent.inAtmosphere;

    const n = this.thrusters();
    const motor = this.hasMotor();
    if (n === 0 && !motor && this.cruise > 0) { this.cruise = 0; bus.emit('toast', { text: `Navegação automática parou: ${this.noThrustReason().toLowerCase()}`, tone: 'warn' }); }
    let wantThrottle = 0;
    let wantSteer = 0;
    if (this.piloting && !inp.uiCapture) {
      if (inp.wasPressed('KeyR') && !inAir) this.setCruise(this.cruise > 0 ? 0 : 1);
      if (this.cruise > 0) {
        // automático: W/S mudam a potência em passos de 25%
        if (inp.wasPressed('KeyW')) this.setCruise(this.cruise + 0.25, true);
        if (inp.wasPressed('KeyS')) this.setCruise(this.cruise - 0.25);
      } else {
        if (inp.isDown('KeyW')) wantThrottle += 1;
        if (inp.isDown('KeyS')) wantThrottle -= 0.5;
      }
      if (inp.isDown('KeyA')) wantSteer += 1;
      if (inp.isDown('KeyD')) wantSteer -= 1;
      if ((wantThrottle !== 0 || wantSteer !== 0) && this.autopilot) { this.autopilot = null; bus.emit('toast', { text: 'Piloto automático desligado', tone: 'info' }); }
    }
    const ri = this.remoteInput;
    if (!this.piloting && ri && performance.now() - ri.t < 500) {
      if (this.cruise === 0) wantThrottle = ri.throttle;
      wantSteer = ri.steer;
      if ((wantThrottle !== 0 || ri.steer !== 0) && this.autopilot) this.autopilot = null;
    }
    if (this.cruise > 0) wantThrottle = this.cruise;

    // piloto automático: vira para o destino e acelera
    if (this.autopilot) {
      const to = this.autopilot.pos.clone().sub(group.position);
      to.y = 0;
      const dist = to.length();
      // planeta: segue direto até o globo (a descida desliga o piloto automático)
      if (dist < this.autopilot.chegada && this.autopilot.kind !== 'planeta') {
        bus.emit('toast', { text: `Chegamos: ${this.autopilot.nome}`, tone: 'good' });
        this.autopilot = null;
        this.velocity.multiplyScalar(0.2);
      } else {
        const targetYaw = Math.atan2(-to.x, -to.z);
        const diff = Math.atan2(Math.sin(targetYaw - group.rotation.y), Math.cos(targetYaw - group.rotation.y));
        wantSteer = THREE.MathUtils.clamp(diff * 2, -1, 1);
        // desacelera ao se aproximar
        const brake = this.autopilot.kind === 'planeta' ? 1 : THREE.MathUtils.clamp((dist - this.autopilot.chegada) / 250, 0.15, 1);
        wantThrottle = Math.abs(diff) < 0.4 ? brake : 0.15;
      }
    }

    this.throttle += (wantThrottle - this.throttle) * Math.min(1, dt * 3);
    this.steer += (wantSteer - this.steer) * Math.min(1, dt * 4);

    const effort = Math.abs(this.throttle);
    const boost = this.boost();
    g.survival.extraDemand += effort * (n * 0.3 * (boost > 1 ? 0.7 : 1) + (motor ? 2 : 0));
    const powered = g.survival.energy > 1 || g.survival.powerRatio > 0.4;
    const power = powered ? 1 : 0.45;

    const maxSpeed = this.maxSpeed(power) * Math.max(0.25, Math.abs(this.cruise > 0 ? this.cruise : 1));
    const accel = ((n > 0 ? 0.4 + n * 0.3 : 0) * boost + (motor ? 1.5 : 0)) * (this.autopilot && this.region === DEEP_SPACE ? 3 : 1);
    const forward = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), group.rotation.y);
    this.velocity.addScaledVector(forward, this.throttle * accel * power * dt);
    // no ar a plataforma freia mais e não passa de 12 m/s (o pouso fica perto)
    this.velocity.multiplyScalar(Math.exp(-(inAir ? 0.35 : 0.12) * dt));
    const cap = inAir ? Math.min(12, Math.max(maxSpeed, 4)) : maxSpeed;
    if (this.velocity.length() > Math.max(cap, 0.01)) this.velocity.setLength(Math.max(cap, this.velocity.length() - dt * 4));
    const targetYaw = n > 0 || motor ? this.steer * (0.18 + Math.min(0.25, n * 0.04)) * power : 0;
    this.yawRate += (targetYaw - this.yawRate) * Math.min(1, dt * 2);

    for (const c of g.platform.cells.values()) {
      if (c.type === 'propulsor') c.mesh.userData.thrust = Math.max(0, this.throttle) * power;
      if (c.type === 'leme') c.mesh.userData.steer = this.steer;
    }

    // perto do chão de um planeta a gravidade puxa a plataforma, até a descida começar
    const pull = this.gravityPull();
    if (this.velocity.lengthSq() < 1e-6 && Math.abs(this.yawRate) < 1e-5 && !pull) { if (!inAir) this.checkRegion(); return; }

    const next = group.position.clone().addScaledVector(this.velocity, dt);
    if (pull && this.nearPlanet) next.addScaledVector(this.nearPlanet.pos.clone().sub(group.position).normalize(), pull * dt);
    // não atravessar planetas (no espaço); a descida começa antes, a 100 m do chão
    if (!inAir) for (const p of PLANETS) {
      const alt = spaceAltitude(next, p);
      if (alt < 40) { next.add(next.clone().sub(p.pos).normalize().multiplyScalar(40 - alt)); this.velocity.multiplyScalar(0.5); }
    }
    this.moveTo(next, this.yawRate * dt);
    g.meteors.platformVelocity.copy(this.velocity);
    if (!inAir) this.checkRegion();
  }

  /** Velocidade (m/s) com que o planeta puxa a plataforma: de 6 m/s a `PULL_ALT` m até 24 m/s aos 100 m. */
  gravityPull() {
    if (!this.nearPlanet || this.planetAlt > PULL_ALT || this.landed || this.game.descent.busy) return 0;
    return 6 + 18 * THREE.MathUtils.clamp(1 - (this.planetAlt - ENTRY_ALT) / (PULL_ALT - ENTRY_ALT), 0, 1);
  }

  /** Planeta mais próximo a até 4 km da superfície (para o HUD e o início da descida). */
  private findPlanet() {
    this.nearPlanet = null;
    this.planetAlt = Infinity;
    if (this.landed || this.game.descent.inAtmosphere) return;
    for (const p of PLANETS) {
      const alt = spaceAltitude(this.game.platform.group.position, p);
      if (alt < 4000 && alt < this.planetAlt) { this.nearPlanet = p; this.planetAlt = alt; }
    }
  }

  /** Move a plataforma (e quem está em cima dela) até `pos`, girando `dYaw`. */
  moveTo(pos: THREE.Vector3, dYaw: number) {
    const g = this.game;
    const group = g.platform.group;
    const prevPos = group.position.clone();
    group.position.copy(pos);
    group.rotation.y += dYaw;
    group.updateMatrixWorld(true);
    const pl = g.player;
    if (pl.grounded || g.platform.distanceTo(pl.feet) < 6) {
      const rel = pl.position.clone().sub(prevPos).applyAxisAngle(new THREE.Vector3(0, 1, 0), dYaw);
      pl.position.copy(group.position).add(rel);
      pl.yaw += dYaw;
    }
  }

  /** [M] abre o mapa estelar de qualquer lugar da nave (não só no leme), mas só no espaço. */
  private mapKey() {
    const g = this.game;
    if (!g.input.wasPressed('KeyM') || g.input.uiCapture) return;
    if (this.landed || g.descent.inAtmosphere || g.descent.busy) { bus.emit('toast', { text: 'O mapa estelar só funciona no espaço', tone: 'info' }); return; }
    g.starMap.show();
  }

  moveBy(delta: THREE.Vector3, dYaw: number) { this.moveTo(this.game.platform.group.position.clone().add(delta), dYaw); }

  /** Convidado: o leme envia comandos; a plataforma vem de quem hospeda. */
  private guestUpdate(dt: number) {
    const g = this.game;
    const inp = g.input;
    const helm = [...g.platform.cells.values()].find((c) => c.type === 'leme');
    if (this.piloting && (!helm || inp.wasPressed('KeyE') || inp.wasPressed('Escape'))) this.exit();
    this.findPlanet();
    this.mapKey();
    if (this.piloting) {
      if (inp.wasPressed('KeyP')) { if (this.landed) g.net!.act({ k: 'takeoff' }); else bus.emit('toast', { text: g.descent.busy ? 'A descida é automática: segure-se' : 'Para pousar, leve a plataforma até 100 m de um planeta', tone: 'info' }); }
      let th = 0, st = 0;
      if (!inp.uiCapture) {
        if (inp.wasPressed('KeyR') && !g.descent.inAtmosphere) this.setCruise(this.cruise > 0 ? 0 : 1);
        if (this.cruise > 0) {
          if (inp.wasPressed('KeyW')) this.setCruise(this.cruise + 0.25);
          if (inp.wasPressed('KeyS')) this.setCruise(this.cruise - 0.25);
        } else {
          if (inp.isDown('KeyW')) th += 1;
          if (inp.isDown('KeyS')) th -= 0.5;
        }
        if (inp.isDown('KeyA')) st += 1;
        if (inp.isDown('KeyD')) st -= 1;
      }
      this.sendAcc += dt;
      if (this.sendAcc > 0.1) { this.sendAcc = 0; g.net!.act({ k: 'nav', th, st }); }
    }
    if (!g.descent.inAtmosphere) this.checkRegion();
  }

  private checkRegion() {
    const r = regionAt(this.game.platform.group.position) ?? DEEP_SPACE;
    this.region = r;
    const id = r === DEEP_SPACE ? 'aberto' : r.id;
    if (id === this.lastRegionId) return;
    const first = this.lastRegionId === '';
    this.lastRegionId = id;
    if (first) return;
    this.game.hud.banner(r.nome, r.descricao);
    if (r !== DEEP_SPACE && !this.visited.has(r.id)) {
      this.visited.add(r.id);
      bus.emit('regionEntered', { regionId: r.id });
    }
  }
}
