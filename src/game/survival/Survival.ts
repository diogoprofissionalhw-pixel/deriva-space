import * as THREE from 'three';
import { bus } from '../core/EventBus';
import type { Platform } from '../platform/Platform';
import type { Player } from '../player/Player';
import type { Inventory } from '../resources/Inventory';
import { MODULES } from '../platform/modules';
import { clamp } from '../core/util';
import { itemName } from '../resources/items';
import { takeFruit, fruitHint } from '../resources/vesperFruits';
import type { OxygenFilm } from '../world/OxygenFilm';

/**
 * Sobrevivência em dois níveis:
 *  - Plataforma: energia armazenada, tanque de O₂ e estoque de comida,
 *    produzidos/consumidos pelos módulos.
 *  - Kael: saúde, O₂ do traje, saciedade e temperatura corporal.
 */
/** Quantos tanques de O₂ cabem no cinto do traje. */
export const O2_BELT = 10;

export class Survival {
  // plataforma
  energy = 50;
  energyCap = 80;
  energyIn = 0;
  energyOut = 0;
  /** Fração da demanda atendida (0..1). */
  powerRatio = 1;
  oxygen = 140;
  oxygenCap = 200;
  oxygenRate = 0;
  food = 20;
  foodCap = 100;
  /** Consumo extra pontual (laser etc.) neste frame, em energia/s. */
  extraDemand = 0;
  /** Desgaste do suporte de vida da cápsula (1 → 0,25). */
  capsuleHealth = 1;

  // Kael
  health = 100;
  /** Reserva de O₂ do traje (segundos fora da película). */
  suitO2 = 60;
  suitO2Max = 60;
  /** Tanques de O₂ no cinto do traje (equipados no inventário [Tab]; [T] usa um). */
  o2Tanks = 0;
  /** Ar a mais no traje pelo cilindro das costas (s) e frio barrado pela armadura do Ermitão (ver `gear.ts`). */
  o2Bonus = 0;
  coldProof = false;
  satiety = 80;
  temperature = 21;
  pressurized = true;
  /** Segundos de calor da bolsa térmica. */
  warmth = 0;
  /** O ar do traje acabou fora da película (o jogo tenta um tanque de O₂). */
  onAirOut: (() => void) | null = null;
  cause = '';
  private warned: Record<string, number> = {};
  /** Planeta onde a plataforma está pousada (ar, frio). */
  /** Mastigando um fruto demorado (cabaça): aplica quando o tempo acaba. */
  private chew: { t: number; id: string; fome: number; vida: number } | null = null;
  planet: () => import('../world/planets').PlanetDef | null = () => null;

  constructor(private platform: Platform, private player: Player, private inventory: Inventory, private film: OxygenFilm) {}

  get hasSuit() { return this.inventory.has('traje'); }

  /** Falso no convidado (a plataforma vem de quem hospeda). */
  platformSim = true;
  remoteEat: (() => void) | null = null;

  update(dt: number) {
    if (this.chew && (this.chew.t -= dt) <= 0) { const c = this.chew; this.chew = null; this.ateFruit(c.id, c.fome, c.vida); }
    if (this.platformSim) this.simulatePlatform(dt); else this.extraDemand = 0;
    this.simulateKael(dt);
  }

  private simulatePlatform(dt: number) {
    this.capsuleHealth = Math.max(0.25, this.capsuleHealth - dt / 800);
    let produced = 0;
    let demand = this.extraDemand;
    let cap = 0;
    let o2Cap = 200;
    let foodCap = 100;
    const cells = [...this.platform.cells.values()];
    // só o que está ligado por fios à cápsula entra na rede elétrica
    const live = new Set(cells.filter((c) => this.platform.powered(c)));
    // 1) geração e demanda
    for (const c of cells) {
      const d = MODULES[c.type];
      if (c.type === 'tanque_algas') o2Cap += 100;
      if (c.type === 'estufa') foodCap += 60;
      if (!live.has(c)) continue;
      cap += d.armazenaEnergia ?? 0;
      const e = d.energia ?? 0;
      if (e > 0) {
        let out = e * (c.type === 'capsula' ? this.capsuleHealth : 1);
        if (d.consomeItem && !this.itemsAvailable(d.consomeItem, dt)) out = 0;
        produced += out;
        c.efficiency = out > 0 ? 1 : 0;
      } else if (e < 0) {
        demand += -e;
      }
    }
    // 2) baterias cobrem déficit
    this.energyCap = cap;
    const net = produced - demand;
    this.energy = Math.min(this.energy, cap);
    let ratio = 1;
    if (net >= 0) this.energy = Math.min(cap, this.energy + net * dt);
    else if (this.energy >= -net * dt) this.energy += net * dt;
    else { ratio = demand > 0 ? clamp((produced + this.energy / dt) / demand, 0, 1) : 1; this.energy = 0; }
    this.powerRatio = ratio;
    this.energyIn = produced;
    this.energyOut = demand;

    // 3) produção dos módulos
    let o2 = 0;
    for (const c of cells) {
      const d = MODULES[c.type];
      if (!live.has(c)) { c.efficiency = 0; c.issue = this.platform.wires.why(c); continue; }
      const e = d.energia ?? 0;
      let eff = e < 0 ? ratio : 1;
      c.issue = e < 0 && ratio < 0.99 ? `energia insuficiente (${Math.round(ratio * 100)}%)` : '';
      if (c.type === 'capsula') { eff = this.capsuleHealth; c.issue = this.capsuleHealth < 0.6 ? 'suporte de vida falhando' : ''; }
      if (d.consomeItem) {
        const missing = Object.keys(d.consomeItem).filter((k) => this.inventory.count(k) < d.consomeItem![k] * dt);
        if (missing.length) c.issue = `falta ${missing.map(itemName).join(', ')}`;
        if (!this.itemsAvailable(d.consomeItem, dt)) eff = 0;
        else for (const [k, v] of Object.entries(d.consomeItem)) this.inventory.items[k] = Math.max(0, this.inventory.count(k) - v * dt * (e > 0 ? 1 : eff));
      }
      if (e < 0) c.efficiency = eff;
      if (d.oxigenio) o2 += d.oxigenio * eff;
      if (d.comida) this.food = Math.min(foodCap, this.food + d.comida * eff * dt);
      if (d.produzItem) for (const [k, v] of Object.entries(d.produzItem)) this.inventory.items[k] = this.inventory.count(k) + v * eff * dt;
    }
    this.oxygenCap = o2Cap;
    this.foodCap = foodCap;
    this.oxygenRate = o2;
    this.oxygen = clamp(this.oxygen + o2 * dt, 0, o2Cap);
    this.extraDemand = 0;
  }

  private itemsAvailable(bag: Record<string, number>, dt: number) {
    return Object.entries(bag).every(([k, v]) => this.inventory.count(k) >= v * dt);
  }

  private simulateKael(dt: number) {
    const p = this.player;
    const suit = this.hasSuit;
    // 60 s de ar fora da película (150 s com o traje reforçado)
    this.suitO2Max = (suit ? 150 : 60) + this.o2Bonus;
    if (this.suitO2 > this.suitO2Max) this.suitO2 = this.suitO2Max;
    // dentro da película de oxigênio Kael respira o ar da plataforma
    const chest = p.position.clone().add(new THREE.Vector3(0, -0.6, 0));
    this.pressurized = this.film.contains(chest) && this.oxygen > 0.5;

    if (this.pressurized) {
      this.oxygen = Math.max(0, this.oxygen - 0.2 * dt);
      const refill = Math.min(this.suitO2Max - this.suitO2, 15 * dt, this.oxygen);
      this.suitO2 += refill;
      this.oxygen -= refill * 0.2;
    } else {
      // no planeta o consumo depende do ar local (Vesper é respirável)
      const planet = this.planet();
      const drain = planet ? planet.consumoO2 : 1;
      this.suitO2 = drain === 0 ? Math.min(this.suitO2Max, this.suitO2 + 5 * dt) : Math.max(0, this.suitO2 - dt * drain);
      if (this.suitO2 <= 0.5 && drain > 0) this.onAirOut?.();
    }

    this.satiety = Math.max(0, this.satiety - 0.11 * dt);

    // temperatura: aquecida dentro da bolha com energia; o vácuo resfria
    const heated = this.pressurized && (this.energy > 0 || this.powerRatio > 0.3);
    const planet = this.planet();
    this.warmth = Math.max(0, this.warmth - dt);
    let target = heated ? 21 : this.pressurized ? 0 : planet ? Math.max(planet.temperatura, this.coldProof ? 12 : suit ? -5 : -40) : suit || this.coldProof ? 2 : -30;
    if (this.warmth > 0) target = Math.max(target, 22);
    const rate = suit ? 0.15 : 0.4;
    this.temperature += clamp(target - this.temperature, -rate * dt, rate * 2 * dt);

    // dano
    let dmg = 0;
    this.cause = '';
    if (this.suitO2 <= 0 && !this.pressurized) { dmg += 8; this.cause = 'Fora da película de oxigênio'; }
    if (this.satiety <= 0) { dmg += 0.4; this.cause ||= 'Fome'; }
    if (this.temperature < 5) { dmg += (5 - this.temperature) * 0.06; this.cause ||= 'Hipotermia'; }
    if (dmg > 0) this.health -= dmg * dt;
    else {
      const nearDorm = [...this.platform.cells.values()].some((c) => c.type === 'dormitorio') && this.pressurized;
      this.health = Math.min(100, this.health + (this.pressurized ? (nearDorm ? 2 : 1) : 0) * dt);
    }

    this.warn('frio', this.temperature < 8, 'Temperatura corporal caindo', 'warn');
    this.warn('fome', this.satiety < 20, 'Com fome — aperte [F] para comer', 'warn');
    this.warn('energia', this.powerRatio < 0.5, 'Falta de energia na plataforma', 'warn');
    this.warn('tanque', this.oxygen < 30, 'Tanque de O₂ da plataforma quase vazio — construa um tanque de algas', 'bad');

    if (this.health <= 0) {
      this.health = 0;
      bus.emit('playerDied', { cause: this.cause || 'Ferimentos' });
    }
  }

  /** Aviso com intervalo mínimo para não poluir a tela. */
  private warn(key: string, cond: boolean, text: string, tone: 'warn' | 'bad') {
    const now = performance.now();
    if (cond && now - (this.warned[key] ?? 0) > 15000) {
      this.warned[key] = now;
      bus.emit('toast', { text, tone });
    }
  }

  /** [F] comer: estoque de comida da plataforma ou uma ração. */
  eat(): boolean {
    if (this.chew) return false;
    if (this.satiety > 90) { bus.emit('toast', { text: 'Sem fome agora', tone: 'info' }); return false; }
    if (this.remoteEat) { this.remoteEat(); return true; }
    if (this.food >= 10) { this.food -= 10; this.satiety = Math.min(100, this.satiety + 30); }
    else {
      // frutos de Vesper (os comuns primeiro; os que curam por último) e depois a ração
      const f = takeFruit(this.inventory);
      if (f) {
        // a cabaça é grande: leva 2 s para comer (ver `update`)
        if (f.id === 'cabaca') { this.chew = { t: 2, ...f }; bus.emit('toast', { text: 'Comendo a cabaça-espiral…', tone: 'info' }); return true; }
        this.ateFruit(f.id, f.fome, f.vida);
        return true;
      }
      if (this.inventory.remove('racao')) this.satiety = Math.min(100, this.satiety + 35);
      else { bus.emit('toast', { text: fruitHint(this.inventory) ?? 'Nada para comer — procure caixas de suprimentos ou cultive algas', tone: 'warn' }); return false; }
    }
    bus.emit('toast', { text: 'Você comeu', tone: 'good' });
    return true;
  }

  /** Fruto mastigado: mata a fome, cura (ou espeta) e o efeito especial de cada um. */
  ateFruit(id: string, fome: number, vida: number, quiet = false) {
    this.satiety = Math.min(100, this.satiety + fome);
    this.health = Math.max(1, Math.min(100, this.health + vida));
    this.fruitEffect(id);
    if (!quiet) bus.emit('toast', { text: `Você comeu: ${itemName(id)}${vida > 0 ? ` (+${vida} de vida)` : vida < 0 ? ' (espetou!)' : ''}${id === 'noz_eclipse' ? ' — dois golpes de picareta e a casca abriu' : ''}`, tone: 'good' });
  }

  /** Efeito do fruto em quem comeu (também na dupla: ver 'ate' na rede). */
  fruitEffect(id: string) {
    if (id === 'bulbo_mel') { this.player.boost = 1.2; this.player.boostT = 30; bus.emit('toast', { text: 'Mel aceso: você corre 20% mais rápido por 30 s', tone: 'good' }); }
  }

  respawn() {
    this.health = 60;
    this.suitO2 = this.suitO2Max;
    this.satiety = Math.max(this.satiety, 40);
    this.temperature = 18;
  }
}
