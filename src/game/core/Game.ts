import { ShipRamp } from '../platform/shipRamp';
import { armorDefense, o2Bonus, coldProof } from '../resources/gear';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { TOUCH } from './device';
import { AutoRes } from './autoRes';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { guardBloom, guardOutput } from './safePost';
import { AtmospherePass, type AtmosphereLook } from './atmospherePass';
import { AirMotes } from '../world/airMotes';
import { Input } from './Input';
import { bus } from './EventBus';
import { Space, followCamera } from '../world/Space';
import { Player } from '../player/Player';
import { Platform, type Cell } from '../platform/Platform';
import { Debris } from '../world/Debris';
import { Inventory, STARTER_KIT, type Bag } from '../resources/Inventory';
import { Tools, WEAPONS, type WeaponId } from '../player/Tools';
import { HUD } from '../ui/HUD';
import { Crafting } from '../crafting/Crafting';
import { CraftUI } from '../ui/CraftUI';
import { ChestUI } from '../ui/ChestUI';
import { Digging, isDigTool, FOSSO_CAP, mixTotal, tankTotal } from '../world/Digging';
import { CHEST_SLOTS, usedSlots } from '../platform/Chest';
import { InventoryUI } from '../ui/InventoryUI';
import { Menu } from '../ui/Menu';
import { PauseMenu } from '../ui/PauseMenu';
import { config, onConfig } from './Settings';
import { MODULES } from '../platform/modules';
import { isElectric } from '../platform/Wires';
import type { StationId } from '../crafting/recipes';
import { O2_BELT, Survival } from '../survival/Survival';
import { ITEMS } from '../resources/items';
import { BuildMode } from '../platform/BuildMode';
import { Nets, NET_CAP } from '../platform/Nets';
import { Effects } from '../world/Effects';
import { Meteors, type Meteor } from '../world/Meteors';
import { Radar } from '../ui/Radar';
import { OxygenFilm } from '../world/OxygenFilm';
import { ScannerTool } from '../crafting/ScannerTool';
import { Eco } from '../story/Eco';
import { EventSystem } from '../events/EventSystem';
import { Navigation } from '../platform/Navigation';
import { buildLandmarks } from '../world/regions';
import type { Target } from '../world/targets';
import { Surface, type SurfaceGround } from '../world/Surface';
import { Creatures } from '../world/Creatures';
import { Worms } from '../world/Worms';
import { HermitBoss } from '../world/HermitBoss';
import { AlisiaTita } from '../world/alisia/AlisiaTita';
import { alisiaPack, startAlisiaPack } from '../resources/alisiaPack';
import { Weather } from '../world/Weather';
import { Flares } from '../world/Flares';
import type { PlanetDef } from '../world/planets';
import { buildPlanetGlobes, buildSkyPlanets } from '../world/Globe';
import { Descent, aboveAtmosphere, spaceAltitude, ENTRY_ALT } from '../world/Descent';
import { StarMap } from '../ui/StarMap';
import { TouchControls } from '../ui/TouchControls';
import type { Collider } from '../player/Player';
import type { NetSession } from '../net/NetSession';
import type { Appearance } from '../player/Avatar';
import { chestTitle, lootText } from '../world/shipwrecks';

/** Só o primeiro item de uma carga, 1 unidade (uma puxada do gancho = um item). */
export function oneItem(loot: Record<string, number>): Record<string, number> {
  const first = Object.entries(loot).find(([, n]) => n > 0);
  return first ? { [first[0]]: 1 } : {};
}

/**
 * Orquestrador: renderer (com bloom), cena, loop e sistemas. Os sistemas
 * se comunicam pelo barramento de eventos (core/EventBus).
 */
/** Atmosfera de cada planeta (ver `AtmospherePass`). */
const ATMOSPHERE: Record<string, AtmosphereLook> = {
  cinza: { sun: 0xfff2e2, scatter: 0.16, rays: 0.25, density: 0.001, shadow: 0x3e4148, saturation: 1 },
  hydra: { sun: 0xfff1d6, scatter: 0.8, rays: 1.3, density: 0.003, shadow: 0x1f5a7a, saturation: 1.08 },
  vesper: { sun: 0xff5a8a, scatter: 1.3, rays: 0.9, density: 0.004, shadow: 0x3a1a5a, saturation: 1.15 },
  alisia: { sun: 0xfff0d0, scatter: 0.3, rays: 0.55, density: 0.0008, shadow: 0x4a6a8a, saturation: 1.06 },
};

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(75, 1, 0.05, 9000);
  readonly input: Input;
  readonly space: Space;
  readonly player: Player;
  readonly platform: Platform;
  readonly debris: Debris;
  /** Meu inventário. */
  private ownInv = new Inventory();
  /** Durante uma ação de outro jogador da sala, o inventário dele (ver `asPlayer`). */
  private invOverride: Inventory | null = null;
  /** Quem hospeda, durante a ação de um convidado: id dele (os avisos vão para a tela dele). */
  actingPeer: string | null = null;
  /**
   * Quem hospeda: inventário de cada convidado, pela chave do jogador (o nome).
   * Fica no jogo salvo: quem volta à sala com o mesmo nome recupera o seu.
   */
  readonly bags = new Map<string, Inventory>();
  readonly tools: Tools;
  readonly hud: HUD;
  readonly crafting: Crafting;
  readonly craftUI: CraftUI;
  readonly chestUI: ChestUI;
  /** Picareta, sugador e fosso de sedimentos. */
  readonly digging: Digging;
  readonly inventoryUI: InventoryUI;
  readonly survival: Survival;
  readonly build: BuildMode;
  readonly nets: Nets;
  readonly effects: Effects;
  readonly meteors: Meteors;
  readonly radar: Radar;
  readonly film: OxygenFilm;
  readonly ramp: ShipRamp;
  readonly eco: Eco;
  readonly events: EventSystem;
  readonly nav: Navigation;
  readonly surface: Surface;
  /** Bichos das cavernas do planeta onde a plataforma pousou. */
  readonly creatures: Creatures;
  /** Minhocas da Morte de Cinza (caçam pelo barulho). */
  readonly worms: Worms;
  /** Ermitão-Guardião de Hydra (chefe). */
  readonly boss: HermitBoss;
  /** Titã de Alísia (o morro que dorme) e as bombas de pedra. */
  readonly tita: AlisiaTita;
  /** Tempestades na superfície. */
  readonly weather: Weather;
  /** Sinalizadores arremessados (Bancada de Expedição). */
  readonly flares: Flares;
  /** Último uso automático do tanque de O₂ (evita repetir no mesmo instante). */
  private autoTankAt = -1e9;
  readonly descent: Descent;
  readonly scanner: ScannerTool;
  /** Sessão do modo dupla (null = jogo solo). */
  net: NetSession | null = null;
  look: Appearance | null = null;
  private mineAcc = 0;
  readonly starMap: StarMap;
  private globes: ReturnType<typeof buildPlanetGlobes>;
  /** Os outros planetas no céu, quando a plataforma está num planeta. */
  readonly skyPlanets: ReturnType<typeof buildSkyPlanets>;
  private fade = document.createElement('div');
  /** Fade de transição ligado (decolagem etc.); o laboratório de teste espera ele acabar. */
  transitioning = false;
  /** Célula da plataforma sob a mira (até 5 m). */
  aimedCell: Cell | null = null;
  time = 0;
  /** Semente do mundo deste jogo: o relevo e as cavernas de cada planeta (outra em cada jogo novo). */
  worldSeed = Math.floor(Math.random() * 2147483646) + 1;
  paused = false;
  /** Tela inicial: câmera de cinema girando em volta da plataforma, sem HUD nem mão. */
  cinematic = false;
  private cineT = 0;
  private cineFocus: { center: THREE.Vector3; r: number } | null = null;
  readonly pause: PauseMenu;
  /** Joystick e botões na tela (só no celular/tablet). */
  private touch: TouchControls | null = null;
  /** Quando o jogo foi salvo pela última vez (performance.now; 0 = ainda não). */
  lastSaveAt = 0;
  private saver: ((g: Game) => boolean) | null = null;
  /** Saindo para a tela inicial: não salvar de novo ao recarregar a página. */
  private leaving = false;
  private composer: EffectComposer;
  private fxaa: ShaderPass;
  /** Resolução automática (configuração `autoRes`). */
  private autoRes = new AutoRes(() => this.resize());
  private autoKey = '';
  /** Atmosfera dos planetas (só qualidade alta) e partículas no ar. */
  private atmo: AtmospherePass;
  private motes = new AirMotes(900);
  private bloom: UnrealBloomPass;
  private landmarks: { group: THREE.Group; update: (t: number) => void };
  private vignette = document.createElement('div');
  private pauseHint = document.createElement('div');
  private raycaster = new THREE.Raycaster();
  private clock = new THREE.Clock();
  /** Lanterna do capacete: acende sozinha no escuro das cavernas. */
  private lamp = new THREE.PointLight(0xfff4e8, 0, 34, 1);
  /** Lanterna do capacete acesa (0..1): o caçador cristalino enxerga a luz. */
  lampK = 0;

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: !TOUCH, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    // sombras do sol (só nos planetas há algo que projeta; ver `Surface.updateShadows`)
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);
    this.input = new Input(this.renderer.domElement);
    this.space = new Space(this.scene);
    {
      const sh = this.space.light.shadow, cam = sh.camera;
      cam.left = -70; cam.right = 70; cam.top = 70; cam.bottom = -70; cam.near = 1; cam.far = 600;
      cam.updateProjectionMatrix();
      sh.bias = -0.0004;
      // sombra mais clara (a luz ambiente ainda chega): dá para ver o que está nela
      sh.intensity = 0.62;
      sh.normalBias = 0.06;
    }
    this.scene.add(this.camera);
    this.lamp.position.set(0.3, 0.2, -0.1);
    this.camera.add(this.lamp);
    this.landmarks = buildLandmarks(this.scene);
    this.globes = buildPlanetGlobes(this.scene);
    this.skyPlanets = buildSkyPlanets(this.scene);

    // pós-processamento: brilho das luzes neon
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // profundidade da cena para a atmosfera dos planetas (raios de sol, névoa iluminada)
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) rt.depthTexture = new THREE.DepthTexture(rt.width, rt.height);
    this.atmo = new AtmospherePass();
    this.composer.addPass(this.atmo);
    this.scene.add(this.motes.points);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.55, 0.45, 0.82);
    guardBloom(this.bloom);
    this.composer.addPass(this.bloom);
    const output = new OutputPass();
    guardOutput(output);
    this.composer.addPass(output);
    // bordas lisas: o antialias do canvas não vale para a cena (ela é desenhada num buffer à parte)
    this.fxaa = new ShaderPass(FXAAShader);
    this.composer.addPass(this.fxaa);

    this.platform = new Platform(this.scene);
    this.createStartingPlatform();
    this.film = new OxygenFilm(this.platform);
    this.ramp = new ShipRamp(this.platform);
    // colisão: plataforma + chão do planeta (quando pousado)
    const platform = this.platform;
    const collider: Collider = {
      resolveSphere: (pos, r, vel) => Math.max(platform.resolveSphere(pos, r, vel), this.ramp.resolveSphere(pos, r, vel), this.surface?.ready ? this.surface.resolveSphere(pos, r, vel) : -Infinity),
      distanceTo: (p) => platform.distanceTo(p),
      lowestY: () => (this.surface?.active ? -1e9 : platform.lowestY()),
    };
    this.player = new Player(this.camera, this.input, collider);
    this.flares = new Flares(this.scene, (pos, r, vel) => collider.resolveSphere(pos, r, vel), () => this.player.gravity);
    this.player.placeAt(this.platform.floorTop(this.platform.get(0, 0, 1)!));
    // equipamento inicial (como no Raft): corda com gancho e martelo
    this.inventory.add('gancho', 1, true);
    this.inventory.add('martelo', 1, true);

    this.debris = new Debris(this.scene, () => this.platform.group.position);
    this.effects = new Effects(this.scene);
    this.meteors = new Meteors(this.scene, this.platform, this.effects);
    this.tools = new Tools(this.input, this.player, this.inventory, this.camera, this.scene);
    // gancho que bate em algo sólido: poeira no chão do planeta, faíscas no metal
    this.tools.onHookHit = (p) => {
      this.effects.burst(p, this.surface?.ready ? 0xb9c2cc : 0xffc070, 10, 3, 0.45, 0.16);
      this.worms?.noiseAt(p.x, p.z, 0.45, 0.4);
    };
    this.tools.onHookThrow = () => this.worms?.bump(0.35);
    this.tools.addSource(this.debris);
    this.tools.addSource(this.meteors);
    this.tools.handlers.laser = (t, holding, dt) => this.useLaser(t, holding, dt);
    this.tools.handlers.rede = (t) => this.fireNet(t);
    this.survival = new Survival(this.platform, this.player, this.inventory, this.film);
    this.platform.chargeOf = () => (this.survival.energyCap > 0 ? this.survival.energy / this.survival.energyCap : 0);
    // o ar do traje acabou fora da película: usa um tanque de O₂ se tiver
    // (primeiro os do cinto, depois os da mochila)
    this.survival.onAirOut = () => {
      if (this.time - this.autoTankAt < 2) return;
      if (this.survival.o2Tanks > 0) { this.autoTankAt = this.time; this.useBeltTank(true); return; }
      if (!this.inventory.has('tanque_o2')) return;
      this.autoTankAt = this.time;
      this.useItem('tanque_o2');
    };
    this.crafting = new Crafting(this.inventory);
    this.crafting.canWork = (s) => this.stationPowered(s);
    this.crafting.invOf = (who) => this.bagOf(who);
    this.hud = new HUD(this);
    this.craftUI = new CraftUI(this);
    this.chestUI = new ChestUI(this);
    this.inventoryUI = new InventoryUI(this);
    this.nav = new Navigation(this);
    this.surface = new Surface(this);
    this.descent = new Descent(this);
    this.tools.addSource(this.surface);
    this.creatures = new Creatures(this);
    this.worms = new Worms(this);
    this.boss = new HermitBoss(this);
    this.tita = new AlisiaTita(this);
    this.weather = new Weather(this);
    this.tools.addSource(this.creatures);
    this.tools.addSource(this.worms);
    this.tools.addSource(this.boss);
    this.tools.addSource(this.tita);
    // sinalizador batendo no chão e queimando: isca para as minhocas
    this.flares.onImpact = (p) => this.worms.noiseAt(p.x, p.z, 1.4, 0.8);
    this.tools.handlers.adaga = (t, w) => this.swingSword(t, w);
    this.digging = new Digging(this);
    this.tools.handlers.dig = (t, fire, dt) => this.digging.use(t, fire, dt);
    this.tools.onUseItem = (id) => this.useItem(id);
    this.starMap = new StarMap(this);
    this.survival.planet = () => this.surface.planet;
    this.fade.className = 'fade';
    document.body.appendChild(this.fade);
    this.build = new BuildMode(this);
    this.nets = new Nets(this);
    this.radar = new Radar(this);
    this.scanner = new ScannerTool(this);
    this.tools.handlers.scanner = (t, h, dt) => this.scanner.handle(t, h, dt);
    this.eco = new Eco(this);
    this.events = new EventSystem(this);
    this.debris.wantedFragments = () => this.crafting.pendingFragments();
    this.debris.pendingLogs = () => this.eco.pendingLogs();
    this.debris.regionWeights = () => this.nav.region.debris;
    this.debris.travel = () => this.nav.velocity;
    this.meteors.regionWeights = () => this.nav.region.meteors;

    this.vignette.className = 'vignette';
    document.body.appendChild(this.vignette);
    this.pauseHint.className = 'paused-hint';
    this.pauseHint.textContent = 'Clique na tela para continuar';
    document.body.appendChild(this.pauseHint);
    bus.on('playerDied', ({ cause }) => this.onDeath(cause));
    this.pause = new PauseMenu(this);
    if (this.input.touch) this.touch = new TouchControls(this);

    window.addEventListener('resize', () => this.resize());
    onConfig(() => this.applyConfig());
    this.applyConfig();
    this.renderer.domElement.addEventListener('inputfallback', () => this.hud.toast('Mouse livre: arraste com o botão direito para olhar', 'info'));
  }

  /** Plataforma de reparo danificada: piso 3x3, com a cápsula e o fabricador por cima (já ligados por um fio). */
  private createStartingPlatform() {
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) this.platform.add(x, 0, z, 'estrutura', x === -1 && z === 1 ? 0.3 : 1);
    const cap = this.platform.add(0, 1, -1, 'capsula')!;
    const fab = this.platform.add(1, 1, -1, 'fabricador')!;
    this.platform.wires.add(cap, fab);
  }

  /** Piso livre (sem módulo em cima) mais próximo de uma célula. Sem nenhum, o topo livre de qualquer bloco mais próximo (em cima de um módulo), para nunca deixar o jogador sem onde renascer. */
  freeFloorNear(x: number, y: number, z: number) {
    let best: Cell | null = null, top: Cell | null = null;
    let bestD = Infinity, topD = Infinity;
    for (const c of this.platform.cells.values()) {
      if (this.platform.get(c.x, c.y + 1, c.z)) continue;
      const d = Math.hypot(c.x - x, (c.y - y) * 2, c.z - z);
      if (c.type === 'estrutura') { if (d < bestD) { bestD = d; best = c; } }
      else if (d < topD) { topD = d; top = c; }
    }
    return best ?? top;
  }

  stationPowered(s: StationId): boolean {
    const type = s === 'basico' ? 'fabricador' : s === 'avancado' ? 'fabricador_av' : s === 'expedicao' ? 'expedicao' : 'fusao';
    return this.survival.powerRatio > 0.2 && this.platform.poweredCount(type) > 0;
  }

  private onDeath(cause: string) {
    if (this.nav.piloting) this.nav.exit();
    // em grupo o inventário do convidado fica com quem hospeda: ela é quem tira a parte perdida
    if (this.net?.isGuest) this.net.act({ k: 'died' });
    else this.inventory.loseFraction(0.3, (id) => ITEMS[id]?.categoria === 'ferramenta');
    const cells = [...this.platform.cells.values()];
    const spot = cells.find((c) => c.type === 'dormitorio') ?? cells.find((c) => c.type === 'capsula')!;
    const floor = this.freeFloorNear(spot.x, spot.y - 1, spot.z);
    if (floor) this.player.placeAt(this.platform.floorTop(floor));
    this.survival.respawn();
    this.hud.toast(`Você morreu (${cause}). 30% da carga foi perdida.`, 'bad');
  }

  private updateInteraction() {
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    this.raycaster.far = 4.5;
    const hit = this.raycaster.intersectObjects(this.platform.pickables, false)[0];
    this.aimedCell = (hit?.object.userData.cell as Cell | undefined) ?? null;
    const def = this.aimedCell ? MODULES[this.aimedCell.type] : null;
    this.tools.clickBlocked = false;
    if (this.input.uiCapture) { this.hud.setHint(''); return; }
    if (this.input.wasPressed('KeyF')) this.survival.eat();
    if (this.input.wasPressed('KeyT')) this.useBeltTank();
    if (this.input.wasPressed('Tab')) { this.inventoryUI.show(); return; }
    if (this.nav.piloting) { this.hud.setHint(''); return; }
    if (this.build.active) return;
    const c = this.aimedCell;
    if (c?.type === 'rede') {
      const n = c.store?.length ?? 0;
      this.hud.setHint(`Rede coletora · ${n}/${NET_CAP} peças${n ? ' · <kbd>E</kbd> recolher' : ''}`);
      if (n && this.input.wasPressed('KeyE')) {
        if (this.net?.isGuest) this.net.act({ k: 'collect', x: c.x, y: c.y, z: c.z });
        else this.nets.collect(c);
      }
    } else if (c?.type === 'fosso') {
      const n = mixTotal(c.sed);
      if (hit?.object.userData.lever) {
        // alavanca: [E] ou clique (a ferramenta na mão não dispara)
        this.tools.clickBlocked = true;
        const why = !this.digging.inSpace ? ' · <span class="bad">só abre no espaço</span>' : !n ? ' · fosso vazio' : ' · <span class="ok">pronto para ejetar</span>';
        this.hud.setHint(`Alavanca do fosso · <b>${n}/${FOSSO_CAP}</b> · <kbd>E</kbd> puxar${why}`);
        if (this.input.wasPressed('KeyE') || this.input.mouseClicked(0)) this.digging.pullLever(c);
      } else {
        const k = tankTotal(this.inventory);
        const pour = k ? `<kbd>E</kbd> despejar o sugador (${k})` : this.inventory.has('sugador') ? 'tanque do sugador vazio' : 'traga terra no Sugador de solo';
        this.hud.setHint(`Fosso de sedimentos · <b>${n}/${FOSSO_CAP}</b> · ${pour} · no espaço, puxe a alavanca`);
        if (this.input.wasPressed('KeyE')) this.digging.pour(c);
      }
    } else if (c?.type === 'bau') {
      this.hud.setHint(`Mini baú espacial · ${usedSlots(c.chest)}/${CHEST_SLOTS} espaços · <kbd>E</kbd> abrir`);
      if (this.input.wasPressed('KeyE')) this.chestUI.openFor(c);
    } else if (c && def?.interativo) {
      this.hud.setHint(`<kbd>E</kbd> ${c.type === 'leme' ? 'Assumir o leme' : `Usar ${def.nome}`}${c.issue ? ` · <span class="bad">${c.issue}</span>` : ''}`);
      if (this.input.wasPressed('KeyE')) {
        if (c.type === 'leme') this.nav.enter();
        else this.craftUI.openStation(c.type === 'fabricador' ? 'basico' : c.type === 'fusao' ? 'fusao' : c.type === 'expedicao' ? 'expedicao' : 'avancado');
      }
    } else if (c?.type === 'capsula') {
      const s = this.survival;
      this.hud.setHint(`${def!.nome} · central de energia ⚡ <b>${Math.floor(s.energy)}/${s.energyCap}</b> limpa${s.energyIn > 0 ? ` · chegando ${s.energyIn.toFixed(1)}/s` : ''}${c.issue ? ` · <span class="bad">${c.issue}</span>` : ''}`);
    } else if (c && def && c.type !== 'estrutura') {
      const st = isElectric(c.type) ? this.platform.wires.state(c) : null;
      const tag = st === 'enviando' ? ' · <span class="ok">mandando energia suja para a cápsula</span>' : st === 'limpa' && c.type !== 'acumulador' && (def.energia ?? 0) < 0 ? ' · <span class="ok">energia limpa</span>' : '';
      this.hud.setHint(`${def.nome}${tag}${c.issue ? ` · <span class="bad">${c.issue}</span>` : ''}${c.hp < def.hp * 0.6 ? ' · <span class="bad">danificado</span>' : ''}`);
    } else if (!c && this.surface?.active && this.tools.current !== 'picareta' && this.stuckOreHint()) {
      // minério de caverna preso na rocha (precisa da picareta)
    } else if (!c && this.surface?.active && this.wreckChest()) {
      // baú de nave (Hydra)
    } else if (!c && isDigTool(this.tools.current)) this.hud.setHint(this.digging.hint(this.tools.current));
    else this.hud.setHint('');
  }

  private stuckOreHint(): boolean {
    const h = this.digging.stuckHint();
    if (h) this.hud.setHint(h);
    return !!h;
  }

  /** Baú de nave na mira: dica e [E] abre (os itens vão para a mochila de quem abriu). */
  private wreckChest(): boolean {
    const ch = this.surface.relics.aimChest(this.raycaster);
    if (!ch) return false;
    const name = chestTitle(ch.kind);
    if (ch.open) { this.hud.setHint(`${name} · vazio`); return true; }
    if (this.surface.relics.locked(ch)) { this.hud.setHint(`${name} · <b>trancado</b> — a trava magnética está ligada à concha do Ermitão-Guardião`); return true; }
    this.hud.setHint(`${name} · <kbd>E</kbd> abrir`);
    if (this.input.wasPressed('KeyE')) {
      if (this.net?.isGuest) this.net.act({ k: 'loot', id: ch.id });
      else {
        const got = this.surface.relics.loot(ch.id);
        if (got) this.hud.toast(lootText(got, name), 'good', ch.kind === 'nave' ? 3000 : 7000);
      }
    }
    return true;
  }

  /**
   * O espaço some (sucata, meteoros, marcos e globos): a plataforma chegou
   * ao planeta e o globo virou chão (ver `Descent`).
   */
  enterAtmosphere() {
    for (const p of this.debris.pieces) { p.dead = true; this.scene.remove(p.object); }
    this.debris.pieces = [];
    for (const m of this.meteors.list) { m.dead = true; this.scene.remove(m.object); }
    this.meteors.list = [];
    this.landmarks.group.visible = false;
    this.globes.group.visible = false;
  }

  /** Pouso imediato, sem descida (carregar um jogo pousado ou entrar numa sala já pousada). */
  land(planet: PlanetDef, _instant = true, seed?: number, ground?: SurfaceGround | null) {
    if (!planet || this.surface.active) return;
    // Alísia só existe depois de baixar o pacote (quem chama espera antes; o convidado tenta de novo a cada estado)
    if (planet.id === 'alisia' && !alisiaPack.pronto) { void startAlisiaPack(); return; }
    this.enterAtmosphere();
    this.nav.velocity.set(0, 0, 0);
    this.surface.land(planet, ground?.seed ?? seed, ground);
    this.descent.landedNow(planet);
  }

  /** Decola: a plataforma volta ao espaço, perto do globo. */
  takeoff() {
    if (this.transitioning || !this.surface.active) return;
    const planet = this.surface.planet!;
    this.transition(`Decolando de ${planet.nome}…`, () => {
      const pl = this.player;
      const aboard = this.platform.distanceTo(pl.feet) < 6;
      if (!this.net?.isGuest) {
        // ponto de volta guardado na descida (se ainda estiver fora do planeta) ou um novo
        const sp = this.descent.spacePos;
        this.nav.moveTo(sp && spaceAltitude(sp, planet) > ENTRY_ALT + 80 ? sp : aboveAtmosphere(planet, this.platform.group.position), 0);
        this.nav.velocity.set(0, 0, 0);
      }
      this.surface.takeoff();
      this.descent.reset();
      this.landmarks.group.visible = true;
      this.globes.group.visible = true;
      // quem estava andando no chão volta para a plataforma
      if (!aboard) { const sp = this.freeFloorNear(0, 0, 1); if (sp) pl.placeAt(this.platform.floorTop(sp)); }
    });
  }

  private transition(text: string, mid: () => void) {
    this.transitioning = true;
    this.fade.textContent = text;
    this.fade.classList.add('on');
    this.effects.shake = 1.2;
    setTimeout(() => {
      mid();
      setTimeout(() => { this.fade.classList.remove('on'); this.transitioning = false; }, 500);
    }, 1300);
  }

  hurtPlayer(dmg: number, cause = 'Explosão', shake = true) {
    if (this.survival.health <= 0) return;
    // a armadura vestida bloqueia parte do dano (ver `gear.ts`)
    this.survival.health -= dmg * (1 - armorDefense(this.ownInv.gear));
    if (shake) this.effects.shake = Math.max(this.effects.shake, 0.8);
    if (this.survival.health <= 0) bus.emit('playerDied', { cause });
  }

  /** Itens de sobrevivência usados com um clique (na mão). O convidado pede o item a quem hospeda. */
  useItem(id: string) {
    const s = this.survival;
    const why = id === 'tanque_o2' ? (s.pressurized ? 'Dentro da película o traje já se recarrega' : s.suitO2 > s.suitO2Max - 2 ? 'O traje está cheio de ar' : '')
      : id === 'kit_medico' ? (s.health >= 99 ? 'Saúde já está cheia' : '')
      : id === 'bomba' ? (!this.surface.active ? 'Bombas de pedra só fora da nave, num planeta' : this.tita.recarregando ? ' ' : '')
      : id === 'bolsa_termica' ? (s.warmth > 100 ? 'A bolsa térmica ainda está quente' : '') : '';
    if (why) { if (why !== ' ') this.hud.toast(why, 'info'); return; }
    if (!this.inventory.has(id)) return;
    if (this.net?.isGuest) { this.net.act({ k: 'use', id }); return; }
    this.inventory.remove(id);
    this.applyItem(id);
  }

  /** Põe tanques de O₂ da mochila no cinto do traje (até 10). O convidado pede a quem hospeda. */
  equipTanks(n: number) {
    const s = this.survival;
    const k = Math.min(n, O2_BELT - s.o2Tanks, Math.floor(this.inventory.count('tanque_o2')));
    if (k <= 0) { if (s.o2Tanks >= O2_BELT) this.hud.toast(`O cinto já tem ${O2_BELT} tanques`, 'info'); return; }
    if (this.net?.isGuest) { this.net.act({ k: 'belt', n: k }); return; }
    if (this.inventory.remove('tanque_o2', k)) s.o2Tanks += k;
  }

  /** Tira tanques do cinto e devolve à mochila. */
  unequipTanks(n: number) {
    const s = this.survival;
    const k = Math.min(n, s.o2Tanks);
    if (k <= 0) return;
    s.o2Tanks -= k;
    if (this.net?.isGuest) this.net.act({ k: 'belt', n: -k });
    else this.inventory.add('tanque_o2', k, true);
  }

  /** [T]: puxa o ar de um tanque do cinto para o traje. */
  useBeltTank(auto = false) {
    const s = this.survival;
    if (s.o2Tanks <= 0) {
      if (!auto) this.hud.toast(this.inventory.has('tanque_o2') ? 'Nenhum tanque no cinto: equipe no personagem [Tab]' : 'Nenhum tanque de O₂ no cinto', 'warn');
      return;
    }
    const why = auto ? '' : s.pressurized ? 'Dentro da película o traje já se recarrega' : s.suitO2 > s.suitO2Max - 2 ? 'O traje está cheio de ar' : '';
    if (why) { this.hud.toast(why, 'info'); return; }
    s.o2Tanks--;
    this.applyItem('tanque_o2');
  }

  /** Efeito de um item de sobrevivência em quem usou. */
  applyItem(id: string) {
    const s = this.survival;
    switch (id) {
      case 'tanque_o2': s.suitO2 = Math.min(s.suitO2Max, s.suitO2 + 60); this.hud.toast('Tanque de O₂ conectado: +60 s de ar', 'good'); break;
      case 'kit_medico': s.health = Math.min(100, s.health + 40); this.hud.toast('Kit médico: +40 de saúde', 'good'); break;
      case 'bolsa_termica': s.warmth = 120; this.hud.toast('Bolsa térmica ativada: 2 minutos de calor', 'good'); break;
      case 'sinalizador':
        this.tools.viewModel.trigger('throw');
        this.flares.throw(this.player.position.clone().addScaledVector(this.player.forward, 0.6), this.player.forward);
        break;
      case 'bomba':
        this.tools.viewModel.trigger('throw');
        this.tita.arremessa(this.player.position.clone().addScaledVector(this.player.forward, 0.9), this.player.forward);
        break;
    }
  }

  /** Golpe de adaga: curto e rápido; acerta o bicho na mira, se estiver ao alcance. */
  private swingSword(target: Target | null, weapon: WeaponId = 'adaga') {
    const { dano, alcance } = WEAPONS[weapon];
    if (this.surface.active) this.worms.bump(0.55);
    if (this.tita.has(target)) {
      if (target.object.position.distanceTo(this.player.position) - target.radius > alcance) return;
      this.tita.arma(target, dano);
      this.effects.shake = Math.max(this.effects.shake, 0.3);
      return;
    }
    if (this.boss.has(target)) {
      if (target.object.position.distanceTo(this.player.position) - target.radius > alcance) return;
      if (this.net?.isGuest) { this.net.act({ k: 'bhit', id: target.id!, dmg: dano }); this.effects.burst(target.object.position, 0x7fc4ff, 10, 4, 0.45, 0.28); }
      else this.boss.damage(target, dano, this.player.position);
      this.effects.shake = Math.max(this.effects.shake, 0.3);
      return;
    }
    if (this.worms.has(target)) {
      if (target.object.position.distanceTo(this.player.position) - target.radius > alcance) return;
      if (this.net?.isGuest) { this.net.act({ k: 'whit', id: target.id!, dmg: dano }); this.effects.burst(target.object.position, 0xd9a04a, 14, 4, 0.5, 0.32); }
      else this.worms.damage(target, dano, this.player.position);
      this.effects.shake = Math.max(this.effects.shake, 0.3);
      return;
    }
    const t = this.creatures.has(target) ? target : null;
    if (!t || t.object.position.distanceTo(this.player.position) - t.radius > alcance) return;
    const dmg = dano;
    if (this.net?.isGuest) {
      this.net.act({ k: 'hit', id: t.id!, dmg });
      this.effects.burst(t.object.position.clone().add(new THREE.Vector3(0, 0.8, 0)), t.spec.blood, 16, 4, 0.5, 0.28);
      t.flash = 1;
    } else this.creatures.damage(t, dmg, this.player.position);
    this.effects.shake = Math.max(this.effects.shake, 0.25);
  }

  private useLaser(target: Target | null, holding: boolean, dt: number) {
    if (!holding) return;
    if (this.surface.active) this.worms.bump(0.45);
    if (this.net?.isGuest) {
      if (this.tita.has(target)) {
        this.tools.drawBeam(target.object.position, 0xff5078, 0.1);
        this.mineAcc += dt;
        if (this.mineAcc > 0.1) { this.tita.arma(target, 30 * this.mineAcc); this.mineAcc = 0; }
        return;
      }
      if (this.boss.has(target)) {
        this.tools.drawBeam(target.object.position, 0xff5078, 0.1);
        this.mineAcc += dt;
        if (this.mineAcc > 0.1) { this.net.act({ k: 'bhit', id: target.id!, dmg: 30 * this.mineAcc }); this.mineAcc = 0; }
        return;
      }
      if (this.worms.has(target)) {
        this.tools.drawBeam(target.object.position, 0xff5078, 0.1);
        this.mineAcc += dt;
        if (this.mineAcc > 0.1) { this.net.act({ k: 'whit', id: target.id!, dmg: 30 * this.mineAcc }); this.mineAcc = 0; }
        return;
      }
      this.tools.drawBeam(target ? target.object.position : this.player.position.clone().addScaledVector(this.player.forward, 30), 0xff5078, 0.1);
      this.mineAcc += dt;
      if (target?.mineable && target.id !== undefined && this.mineAcc > 0.1) { this.net.act({ k: 'mine', id: target.id, dt: this.mineAcc }); this.mineAcc = 0; }
      if (this.creatures.has(target) && this.mineAcc > 0.1) { this.net.act({ k: 'hit', id: target.id!, dmg: 30 * this.mineAcc }); this.mineAcc = 0; }
      return;
    }
    const powered = this.survival.energy > 1 || this.survival.powerRatio > 0.5;
    this.survival.extraDemand += 2.5;
    const end = target ? target.object.position : this.player.position.clone().addScaledVector(this.player.forward, 30);
    this.tools.drawBeam(end, 0xff5078, powered ? 0.1 : 0.6);
    if (this.creatures.has(target)) { this.creatures.damage(target, (powered ? 30 : 12) * dt, this.player.position); return; }
    if (this.worms.has(target)) { this.worms.damage(target, (powered ? 30 : 12) * dt, this.player.position); return; }
    if (this.boss.has(target)) { this.boss.damage(target, (powered ? 30 : 12) * dt, this.player.position); return; }
    if (this.tita.has(target)) { this.tita.arma(target, (powered ? 30 : 12) * dt); return; }
    if (!target?.mineable) return;
    this.meteors.mine(target as Meteor, dt, powered ? 1 : 0.25, this.player.position, (d) => this.hurtPlayer(d), (id, n) => this.inventory.add(id, n));
  }

  /** Rede de captura: prende qualquer meteoro ou sucata e o traz com segurança. */
  private fireNet(target: Target | null) {
    if (!target) return;
    if (target.creature) { this.hud.toast(`${target.label.split(' · ')[0]}: a rede não segura bichos`, 'warn'); return; }
    if (this.net?.isGuest && target.id !== undefined) {
      if (!target.fragment) this.net.act({ k: 'net', id: target.id, src: this.srcOf(target) });
      this.effects.burst(target.object.position, 0xa78bfa, 40, 3, 0.8, 0.5);
      return;
    }
    if (target.fragment) { this.hud.toast('Destroços grandes não cabem na rede — escaneie-os', 'warn'); return; }
    target.netted = true;
    target.hooked = true;
    this.effects.burst(target.object.position, 0xa78bfa, 40, 3, 0.8, 0.5);
    this.tools.drawBeam(target.object.position, 0xa78bfa);
  }

  private srcOf(t: Target): 'd' | 'm' | 'n' | 'c' {
    return this.debris.pieces.includes(t as never) ? 'd' : this.meteors.list.includes(t as never) ? 'm' : this.creatures.has(t) ? 'c' : 'n';
  }

  /** Aplica o personagem escolhido (cor da manga, nome nas falas e telas). */
  setAppearance(look: Appearance) {
    this.look = look;
    this.tools.viewModel.setSuit(look.suit);
    this.eco.playerName = look.name.split(' ')[0] || 'Kael';
  }

  /** O que estou vestindo num espaço de equipamento (`botas`, `capacete`...). */
  gear(slot: string): string | null { return this.ownInv.gear[slot] ?? null; }

  /** O que está vestido muda o traje: ar a mais (cilindro das costas) e frio (Ermitão). */
  private syncGear() {
    const worn = this.ownInv.gear;
    this.survival.o2Bonus = o2Bonus(worn);
    this.survival.coldProof = coldProof(worn);
  }

  /** Meu inventário (mesmo durante a ação de outro jogador). */
  get ownInventory(): Inventory { return this.ownInv; }

  /** Inventário de quem está agindo agora: o meu ou, numa ação de outro jogador, o dele. */
  get inventory(): Inventory { return this.invOverride ?? this.ownInv; }

  /** Inventário de um convidado (cria com o equipamento inicial na primeira vez). */
  bagOf(key: string, items?: Bag): Inventory {
    let inv = this.bags.get(key);
    if (!inv) {
      inv = new Inventory();
      inv.quiet = true;
      inv.items = { ...(items ?? STARTER_KIT) };
      this.bags.set(key, inv);
    }
    return inv;
  }

  /** Executa `fn` como se fosse o jogador dono de `inv` (null = eu): ganhos e gastos vão para ele. */
  asPlayer<T>(inv: Inventory | null, fn: () => T): T {
    const prev = this.invOverride;
    this.invOverride = inv;
    try { return fn(); } finally { this.invOverride = prev; }
  }

  /** Liga o modo dupla. O convidado passa a espelhar o mundo de quem hospeda. */
  attachNet(net: NetSession) {
    this.net = net;
    if (net.isGuest) {
      this.survival.platformSim = false;
      this.survival.remoteEat = () => net.act({ k: 'eat' });
      this.crafting.remote = (a) => net.act(a);
      this.eco.passive = true;
      this.tools.onLatch = (t) => { if (t.id !== undefined) net.act({ k: 'hook', id: t.id, src: this.srcOf(t) }); };
      this.tools.onRelease = (t) => { if (t.id !== undefined) net.act({ k: 'unhook', id: t.id, src: this.srcOf(t) }); };
    }
  }

  private onMeteorCollected(m: Meteor) {
    // gancho: um item por puxada (o minério principal); a rede de captura traz a carga inteira
    const loot = m.netted ? m.loot : oneItem(m.loot);
    // puxado por um convidado: vai para o inventário dele
    this.asPlayer(this.net?.ownerInv(m) ?? null, () => { for (const [id, n] of Object.entries(loot)) if (n > 0) this.inventory.add(id, n); });
    bus.emit('meteorCaptured', { type: m.type });
    if (m.type === 'nucleo') this.meteors.attraction += 1;
  }

  enableAutosave(save: (g: Game) => boolean) {
    this.saver = save;
    let warned = false;
    setInterval(() => {
      if (this.paused || this.saveNow() || warned) return;
      warned = true;
      this.hud.toast('Não foi possível salvar: o armazenamento do navegador está cheio. Apague jogos antigos na tela inicial.', 'bad');
    }, 30000);
    window.addEventListener('beforeunload', () => { if (!this.leaving) this.saveNow(); });
  }

  /** Perigo para a trilha (0–1): chuva de meteoros, fora da película com pouco O₂, vida baixa. */
  get danger(): number {
    const s = this.survival;
    let k = this.events.phase === 'shower' ? 0.75 : this.events.phase === 'warning' ? 0.3 : 0;
    if (!s.pressurized) k = Math.max(k, s.suitO2 < 15 ? 1 : 0.35);
    if (s.health < 35) k = Math.max(k, 0.9);
    if (this.surface.active) k = Math.max(k, this.creatures.threat, this.worms.threat, this.boss.threat, this.tita.threat, this.weather.k * this.weather.exposure * 0.6);
    return k;
  }

  /** Miniatura da cena atual (JPEG pequeno, recorte 16:9) para a lista de jogos salvos. */
  snapshot(w = 192, h = 108): string | null {
    try {
      // desenha um quadro e copia na mesma hora (antes do navegador limpar o buffer)
      this.composer.render();
      const src = this.renderer.domElement;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      if (!ctx || !src.width || !src.height) return null;
      const cw = Math.min(src.width, (src.height * w) / h);
      const ch = (cw * h) / w;
      ctx.drawImage(src, (src.width - cw) / 2, (src.height - ch) / 2, cw, ch, 0, 0, w, h);
      return c.toDataURL('image/jpeg', 0.72);
    } catch { return null; }
  }

  /** Este jogador salva o mundo (sozinho ou hospedando; o convidado não). */
  get canSave() { return !!this.saver; }

  saveNow(): boolean {
    if (!this.saver?.(this)) return false;
    this.lastSaveAt = performance.now();
    return true;
  }

  /**
   * Volta à tela inicial recarregando a página (sem repetir a abertura).
   * Com `save`, salva antes; devolve false se não conseguiu salvar.
   */
  exitToMenu(save: boolean): boolean {
    if (save && !this.saveNow()) return false;
    this.leaving = true;
    try { sessionStorage.setItem('deriva.skipOpening', '1'); } catch { /* sem sessionStorage: a abertura toca de novo */ }
    location.reload();
    return true;
  }

  /** Um quadro da tela inicial: órbita lenta em volta da plataforma, com a sucata passando. */
  private cinematicFrame(dt: number) {
    this.cineT += dt;
    if (!this.cineFocus) {
      const box = new THREE.Box3().setFromObject(this.platform.group);
      const center = box.getCenter(new THREE.Vector3());
      this.cineFocus = { center, r: Math.max(10, box.getSize(new THREE.Vector3()).length() * 0.95) };
    }
    const { center, r } = this.cineFocus;
    const t = this.cineT;
    const a = 2.2 + t * 0.04;
    this.camera.position.set(center.x + Math.cos(a) * r, center.y + r * 0.28 + Math.sin(t * 0.12) * 0.8, center.z + Math.sin(a) * r);
    this.camera.lookAt(center.x, center.y - 1, center.z);
    // em tela larga a plataforma fica no terço direito, deixando o menu à esquerda
    if (this.camera.aspect > 1.25) this.camera.rotateY(0.3);
    this.debris.update(dt, center, () => {});
    this.platform.animate(t);
    this.landmarks.update(t);
    this.effects.update(dt);
  }

  /**
   * Atmosfera dos planetas: raios de sol e névoa iluminada (só qualidade alta) e as
   * partículas no ar (média e alta). Apaga no alto da descida, dentro das cavernas e
   * das naves caídas e na tempestade.
   */
  private updateAtmosphere() {
    const s = this.surface, id = s.active ? s.def?.id ?? null : null;
    const look = id ? ATMOSPHERE[id] : undefined;
    const c = this.camera.position;
    const lit = id ? THREE.MathUtils.clamp(s.lightAt(c.x, c.y, c.z) * s.relics.shelter(c.x, c.y, c.z), 0, 1) : 0;
    const storm = 1 - this.weather.k * 0.7;
    const k = lit * s.air * storm;
    this.atmo.enabled = !!look && config.quality === 'alta' && k > 0.02;
    if (this.atmo.enabled) this.atmo.setup(this.camera, s.mood.sunDir, look!, k);
    // as partículas continuam na caverna (mais fracas)
    const mk = id && config.quality !== 'baixa' ? s.air * (0.45 + 0.55 * lit) * storm : 0;
    this.motes.points.visible = mk > 0.02;
    if (this.motes.points.visible) {
      this.motes.points.geometry.setDrawRange(0, config.quality === 'alta' ? 900 : 450);
      this.motes.update(c, this.time, mk, this.renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))));
    }
    if (id !== this.motesPlanet) { this.motesPlanet = id; this.motes.setPlanet(id); }
  }
  private motesPlanet: string | null = null;
  private shadowFrame = 0;

  /** Aplica as configurações de imagem (chamado ao abrir e a cada mudança). */
  applyConfig() {
    const dpr = window.devicePixelRatio || 1;
    // celular: tela pequena, então a resolução mínima pode ser a nativa (1×)
    this.pixelRatio = this.input.touch
      ? Math.min(config.quality === 'alta' ? 2 : config.quality === 'media' ? 1.5 : 1, dpr)
      : config.quality === 'alta' ? Math.min(1.5, dpr) : config.quality === 'media' ? Math.min(1.25, dpr) : Math.min(0.75, dpr);
    this.bloom.enabled = config.quality !== 'baixa';
    this.fxaa.enabled = config.quality !== 'baixa';
    // na baixa a resolução também pode subir se o aparelho aguentar
    const key = `${config.quality}|${config.autoRes}`;
    if (key !== this.autoKey) { this.autoKey = key; this.autoRes.reset(0.6, config.quality === 'baixa' ? Math.min(1.35, dpr / this.pixelRatio) : 1); }
    const light = this.space.light, size = config.quality === 'alta' ? 2048 : 1024;
    light.castShadow = config.quality !== 'baixa';
    if (light.shadow.mapSize.x !== size) { light.shadow.mapSize.set(size, size); light.shadow.map?.dispose(); light.shadow.map = null; }
    this.renderer.toneMappingExposure = 1.05 * config.brightness;
    if (this.camera.fov !== config.fov) { this.camera.fov = config.fov; this.camera.updateProjectionMatrix(); }
    this.resize();
  }

  /** Compila os shaders de um objeto para o mesmo alvo em que a cena é desenhada. */
  compileFor(o: THREE.Object3D): Promise<THREE.Object3D> {
    const r = this.renderer, before = r.getRenderTarget();
    r.setRenderTarget(this.composer.readBuffer);
    try { return r.compileAsync(o, this.camera, this.scene); } finally { r.setRenderTarget(before); }
  }

  /** Resolução da imagem (multiplica os pixels da janela). */
  private pixelRatio = 1;
  /** Tamanho aplicado por último ao canvas: [largura, altura, resolução]. */
  private viewSize = [0, 0, 0];

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const r = this.pixelRatio * this.autoRes.scale;
    // mudar o tamanho do canvas apaga o quadro e recria os buffers do pós-processamento:
    // só quando mudou de verdade (o celular manda vários "resize" iguais, e qualquer
    // ajuste — até o volume da música — passava por aqui)
    const [w0, h0, r0] = this.viewSize;
    if (w === w0 && h === h0 && r === r0) return;
    this.viewSize = [w, h, r];
    this.renderer.setPixelRatio(r);
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(r);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w / 2, h / 2);
    (this.fxaa.material.uniforms.resolution.value as THREE.Vector2).set(1 / (w * r), 1 / (h * r));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.tools.setResolution(w, h);
    this.worms?.dust.setScreen(h * r);
  }

  step(dt: number) {
    if (this.net?.isGuest) { this.guestStep(dt); return; }
    this.time += dt;
    this.nav.update(dt);
    this.descent.update(dt);
    this.player.update(dt);
    this.tools.update(dt);
    this.updateInteraction();
    this.build.update();
    this.crafting.update(dt);
    this.syncGear();
    this.survival.update(dt);
    this.crafting.speed = this.platform.count('oficina') > 0 ? 1.4 : 1;
    const region = this.nav.region;
    this.debris.population = region.debrisPopulation;
    this.film.update(this.time, this.survival.oxygen);
    this.ramp.update(dt, !!this.surface.planet);
    if (this.descent.inAtmosphere) {
      this.surface.update(dt, this.tools.hand, (loot, node) => this.asPlayer(this.net?.ownerInv(node) ?? null, () => { for (const [id, n] of Object.entries(loot)) this.inventory.add(id, n); }));
      if (this.surface.active) { this.creatures.update(dt); this.worms.update(dt); this.boss.update(dt); this.tita.update(dt); }
    } else {
      this.nets.update();
      this.debris.update(dt, this.tools.hand, (p) => {
        if (this.nets.deposit(p)) return;
        this.asPlayer(this.net?.ownerInv(p) ?? null, () => { for (const [id, n] of Object.entries(p.loot)) this.inventory.add(id, n); });
        if (p.kind === 'gravador') bus.emit('logFound', { logId: '' });
      });
      this.meteors.aimedChance = Math.min(0.05, 0.015 + this.time / 12000);
      this.meteors.intensity = this.events.phase === 'shower' ? this.meteors.intensity : region.meteorRate;
      this.meteors.update(dt, this.tools.hand, this.player.position, (d) => this.hurtPlayer(d), (m) => this.onMeteorCollected(m));
      this.events.update(dt);
    }
    this.weather.update(dt);
    this.flares.update(dt, this.time);
    this.effects.update(dt);
    this.digging.update(dt);
    this.updateLamp(dt);
    this.eco.update(dt);
    this.platform.animate(this.time);
    this.landmarks.update(this.time);
    this.net?.update(dt);
  }

  /** Lanterna do capacete: acende conforme o escuro onde a câmera está. */
  private updateLamp(dt: number) {
    const c = this.camera.position;
    let dark = 0;
    if (this.surface.active) {
      // dentro das naves caídas a lanterna rende menos (o escuro de lá é para dar medo)
      const ship = 1 - this.surface.relics.shelter(c.x, c.y, c.z);
      dark = Math.max(1 - this.surface.lightAt(c.x, c.y, c.z) - ship * 0.42, 0);
    }
    this.lampK += (dark - this.lampK) * Math.min(1, dt * 2.5);
    // a rocha de Alísia é clara e as cavernas de lá têm luz própria: lanterna fraca
    this.lamp.intensity = this.lampK * (this.surface.alisia ? 5 : 20);
  }

  /** Passo do convidado: só o próprio jogador é simulado; o mundo vem da rede. */
  private guestStep(dt: number) {
    this.time += dt;
    this.nav.update(dt);
    this.descent.guestUpdate(dt);
    this.player.update(dt);
    this.tools.update(dt);
    this.updateInteraction();
    this.build.update();
    this.syncGear();
    this.survival.update(dt);
    this.film.update(this.time, this.survival.oxygen);
    this.ramp.update(dt, !!this.surface.planet);
    if (this.surface.active) { this.surface.update(dt, this.tools.hand, () => {}); this.creatures.guestUpdate(dt); this.worms.guestUpdate(dt); this.boss.guestUpdate(dt); this.tita.update(dt); }
    this.weather.guestUpdate(dt);
    this.flares.update(dt, this.time);
    this.effects.update(dt);
    this.digging.update(dt);
    this.updateLamp(dt);
    this.eco.update(dt);
    this.platform.animate(this.time);
    this.landmarks.update(this.time);
    this.net!.update(dt);
  }

  start() {
    const loop = () => {
      // quadros longos (máquinas lentas) viram vários sub-passos de no máx. 50 ms
      const frame = Math.min(0.25, this.clock.getDelta());
      if (config.autoRes) this.autoRes.frame(performance.now());
      const steps = Math.max(1, Math.ceil(frame / 0.05));
      const dt = frame / steps;
      this.pause.update();
      if (this.cinematic) this.cinematicFrame(frame);
      else if (!this.paused) {
        this.tools.updateViewModel(frame, this.time);
        for (let i = 0; i < steps; i++) {
          this.step(dt);
          if (i === 0) this.input.endFrame();
        }
      }
      this.pauseHint.style.display = (!this.paused || this.pause.resumePending) && !this.input.locked && !this.input.fallback && !Menu.current ? 'block' : 'none';
      this.hud.update(frame);
      this.touch?.update();
      this.radar.update();
      if (this.effects.shake > 0 && config.shake && !this.cinematic) {
        const s = this.effects.shake * 0.12;
        this.camera.position.add(new THREE.Vector3((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s));
      }
      followCamera(this.space, this.camera);
      this.globes.update(this.camera.position, this.time);
      this.skyPlanets.update(this.camera.position);
      const s = this.survival;
      const cls = s.health < 35 || (!s.pressurized && s.suitO2 < 10) ? 'hurt' : s.temperature < 8 ? 'cold' : '';
      this.vignette.className = `vignette ${cls}`;
      this.vignette.style.opacity = cls ? '1' : '0';
      this.updateAtmosphere();
      // desempenho: a sombra do sol é redesenhada em quadros alternados (o mapa da
      // sombra é o passe mais pesado depois da cena; a 30 Hz não se nota)
      const sh = this.space.light.shadow;
      sh.autoUpdate = false;
      sh.needsUpdate = (this.shadowFrame = (this.shadowFrame + 1) & 1) === 0;
      this.composer.render();
      if (!this.cinematic) this.tools.viewModel.render(this.renderer);
      this.input.endFrame();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
}
