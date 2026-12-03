<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

# DERIVA (project rules)

- The game lives in `src/game/` as framework-free TypeScript + Three.js; do not convert it to React — the game loop owns rendering, input and HUD every frame.
- `src/routes/index.tsx` only mounts it: `src/game/main` is dynamic-imported in `useEffect` because Three.js and the game touch `window`/`document` and must never run during SSR.
- Game CSS stays in `src/game/ui/style.css` (imported by `src/game/main.ts`); do not move it into Tailwind.
- 3D models and the opening video are Lovable Assets pointers in `src/assets/*.asset.json`; keep binaries out of the repo.
- Co-op uses Lovable Cloud Realtime broadcast: the route sets `window.DERIVA_SUPABASE` to the Cloud client before starting the game (no tables needed). The old WebSocket relay was dropped since the app has no long-running server.
- Game saves and character look stay in browser localStorage by design (no accounts in the game).
- Saves are multi-slot (`src/game/core/Save.ts`): each game is `deriva.save.v2:<id>`, listed in `deriva.saves.v1` (name, summary, JPEG thumbnail from `Game.snapshot()`). The old single key `deriva.save.v2` is migrated to "Jogo 1" on first read. The start screen shows the latest game in "Continuar" and all of them under "Jogos salvos" (load, rename, delete); "Novo jogo" makes a new slot.
- Empty hand: `Tools.selected = -1` (H, or the selected number again); the first-person arm hides.
- Mini space chest: module `bau` (20 slots = two hotbar rows, 99 per slot, tools can't be stored). Logic in `src/game/platform/Chest.ts`, window in `src/game/ui/ChestUI.ts`; saved in the cell (`chest`), synced to the co-op guest in the cells list, and guest moves go to the host as the `chest` action. Dismantling returns the contents.
- Planets in space are `src/game/world/Globe.ts`: displaced icosphere globes painted with the ground palette (Cinza craters, Hydra ice ridges, Vesper glowing jungle) plus an atmosphere halo on every planet (`halo`/`haloAltura` in `planets.ts`). Below 1600 m a detailed patch of ground (warped grid + instanced rocks, ice spikes or trees, planet-fixed points) replaces the globe under the platform; the globe shader discards that area (`uHoleDir`/`uHoleCos`) and has polygonOffset so the patch wins at the edge. Planet centers sit below the flight plane (`FLIGHT_Y` = 0), tops 40 m under it, so the platform arrives over the ground. `surfaceAltitude` (re-exported as `spaceAltitude`) is the distance to that relief, and the compass, altimeter and descent all use it.
- Planet landing has no button: `src/game/world/Descent.ts` drives it. Below 350 m (`PULL_ALT` in `Navigation.ts`) the planet pulls the platform down. At 100 m (`ENTRY_ALT`) the automatic descent starts: the platform plunges while a cloud overlay (grey dust on airless Cinza) covers the screen. Hidden behind it (`COVER`), the globe is swapped for the flat terrain at the same altitude (`Surface.prepare(..., exact)`). The landing animation then runs straight from there (`LAND_TIME`): it settles the platform on a flattened pad and fires four anchors. P at the helm only takes off, back to `descent.spacePos` on the flight plane, 500 m from the ground. Terrain in `src/game/world/Surface.ts` is world-anchored noise (`prepare` → `settle` → `activate`). While on a planet, `Game.skyPlanets` (`buildSkyPlanets` in `Globe.ts`) draws the other planets fixed in the sky: real horizontal direction, chosen elevation, pale under an atmosphere. Saving mid-descent stores `spacePos`; a landed save also stores `platform.space` (ignored on takeoff if it is now too close to the planet). The co-op host sends the descent state as `ds` in the world snapshot and the guest mirrors it.
- Caves: `src/game/world/Caves.ts` lays out 3–4 caves per landing (from seed + relief origin, 125–315 m away, mouth facing the pad): elliptical rooms joined by tunnels, a ramp mouth and a rock hill on top. They are heightfields: floor `F = base − depth·floorK(m)`, ceiling `F + room·ceilK(m)`, hill top `hillTop`. The main terrain mesh has holes over each cave box (`caveRects`), filled by the cave's own finer mesh. Darkness is `occ` (distance through air to the open sky), applied by the shader patch in `caveLight.ts` (attribute for cave meshes, uniform via `shadeObject` for moving things); the helmet lamp in `Game.updateLamp` follows `Surface.lightAt`. Ores live in caves (`cavernas` in `planets.ts`); the open ground keeps `recursos`. Resource picks use the seeded `pickW` so the co-op guest gets the same items.
- Creatures (`src/game/world/Creatures.ts`, models in `creatureModels.ts`): Cinza worm (hides underground, tunnels to whoever walks in its cave and bursts out), ore mimic on every planet (looks like an ore node; the hook, the scanner, a hit or getting close reveals it), Hydra ice spider (drops from the ceiling), Vesper scorpion (patrols). Each has `sense`, `leash` (loses aggro beyond it or when the player leaves the cave, then goes home/burrows) and respawns later. They are a `TargetSource` (`Target.creature`); the dagger (`adaga`, crafted at the Bancada de Expedição, `Game.swingSword`) and the laser damage them. The host simulates; the snapshot key `mob` mirrors them, guest hits are the `hit` action, guest hooks use src `c`, and bites on the guest are the `hurt` message.
- Storms (`src/game/world/Weather.ts`): sandstorm on Cinza, blizzard on Hydra, spore storm on Vesper; first at 150–240 s, then every 300–480 s, 30 s warning, ~70 s storm. Fog (`Surface.weatherFog`), screen haze, wind particles, wind push and damage while exposed; shelter = inside the film or deep in a cave (`lightAt` < 0.45). Snapshot key `we`.
- A landed save and the co-op world snapshot carry `Surface.groundState()` (seed, relief origin, ground level, pad), so loading or joining rebuilds the exact same ground, caves, ores and creatures.
- The Estação de Fusão (`fusao`) is locked until the `frag_fusao` fragment (Fornalha de fusão, 2 scans) is completed; while pending it is on half of the wreck pieces (`Debris`). Saves that already built one keep it unlocked.
- Planet mood: `src/game/world/SurfaceMood.ts` (`LOOKS` per planet) sets the sun direction/colour, hemisphere and fill lights (exposed on `Space`), a sky dome drawn before the world (opaque list, `CustomBlending`, no depth) over the stars, the Anel Fantasma as a huge eye-like ring in its real direction, the Hydra aurora and the Vesper red eclipse; `leave()` restores space lighting. Fog is `HeightFog` (`heightFog.ts`): it replaces three's linear-fog shader chunks (only the surface uses linear fog) with distance fog plus ground mist that fills the valleys; its four parameters are packed into `fogNear`/`fogFar` (see `HeightFog.sync`).
- Relics (`src/game/world/Relics.ts`, from seed + pad, same for the co-op pair): a monolith circle on every planet (scanning the obelisk once per planet gives a `fragmento_anel` and an ECO line, flag `monolito:<planet>`), a colossal skeleton and basalt columns (Cinza), a giant creature frozen in ice and ice blades (Hydra), eye stalks that follow the player and an overgrown ribcage (Vesper). Vertical cylinder colliders in `Relics.collide`. `src/game/world/Stalkers.ts` is local to each player: the Vigia (a tall silhouette at the fog edge that vanishes when stared at or approached, and creeps closer when unseen) and the Colosso (a huge tripod walking around the horizon; footsteps boom and shake). Sounds are Web Audio in `SurfaceSound.ts` (follows the `ambience` setting).
- Bancada de Expedição (module `expedicao`, station `expedicao`): tanque de O₂ básico (+45 s; used automatically via `Survival.onAirOut` when the suit runs dry), adaga, kit médico, sinalizador (thrown light, `src/game/world/Flares.ts`, pooled PointLights so nothing recompiles), bolsa térmica (`Survival.warmth`) and ração. Usable items are clicked with the item in hand (`Tools.onUseItem` → `Game.useItem`); the co-op guest sends the `use` action and the host answers `used`. The old free sword is gone: loading a save removes `espada`.
- The start screen is `src/game/ui/TitleScreen.ts` (menu, co-op lobby; keep the 3D model credits there) with the orbiting cinematic camera in `Game.cinematic` and a synthesized Web Audio ambience in `src/game/ui/Ambience.ts` (no audio files).
- In-game music is generative Web Audio in `src/game/ui/Music.ts` (no audio files): four slow, lonely/eerie pieces with short gaps and a heartbeat layer driven by `Game.danger`. Volume is the `music` setting (0 = off).
- Player settings (mouse sensitivity, invert Y, FOV, brightness, graphics quality, screen shake, opening video) live in `src/game/core/Settings.ts` (localStorage key `deriva.config.v1`); the form is `src/game/ui/SettingsPanel.ts`, used by the in-game pause menu (`src/game/ui/PauseMenu.ts`, Esc or the ☰ button) and the start screen. Going back to the start screen reloads the page and skips the opening via `sessionStorage['deriva.skipOpening']`.
- tsconfig relaxes noUncheckedIndexedAccess, noPropertyAccessFromIndexSignature, exactOptionalPropertyTypes and noImplicitOverride: the imported game code was written under plain `strict`.
