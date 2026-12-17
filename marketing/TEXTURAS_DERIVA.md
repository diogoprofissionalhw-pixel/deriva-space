# DERIVA: guia de texturas para IAs

Este documento explica como as texturas e a aparência das superfícies funcionam no jogo DERIVA. O jogo usa TypeScript, Three.js r170 e Vite, e está ligado ao Lovable.

Leia antes de criar, mudar ou depurar qualquer textura, material ou shader. Todos os caminhos são relativos à raiz do repositório. Levantamento feito no código da `main` em 17/12/2026.

---

## 1. Regras de ouro (não quebre)

1. **Quase nada é arquivo de imagem.** As texturas são pintadas em `<canvas>` na hora, geradas como `DataTexture` ou calculadas direto no shader. O usuário pediu "só código, sem créditos". Não crie PNG ou JPG novos para o jogo.
2. **Binário nunca entra no repositório.** Modelos, o céu de Vesper, o HDR, o vídeo e a música são *Lovable Assets*. No repositório fica só o ponteiro `src/assets/<nome>.asset.json`, carregado por `import.meta.glob`.
   - Todo asset é **opcional**: sem ele, o jogo cai no visual procedural antigo.
   - Nunca faça commit de binários.
3. **Visual estilizado e claro, não fotorrealista.** O jogador pediu duas vezes menos realismo e mais luz nos planetas. Não escureça nem "realize" o chão, a luz ou as cores. As exceções são de propósito:
   - o interior das naves caídas de Hydra;
   - as cavernas.
4. **Sem `PointLight` para brilho.** O que acende usa material emissivo, sprites aditivos ou feixes. As únicas luzes pontuais são os sinalizadores (`Flares.ts`, em pool) e a lanterna do capacete.
5. **Uma vez só, compartilhado.** Cada textura é criada uma vez e guardada:
   - por variável de módulo (`let tex: THREE.Texture | null`) ou por `Map`;
   - depois é reaproveitada por todos os objetos.
   - Nunca crie canvas ou textura por instância nem por quadro. A exceção é uma tela animada, que redesenha um canvas já existente e marca `needsUpdate`.
6. **Aleatório com semente.** Use `rng(seed)` ou `mulberry(seed)`, nunca `Math.random()` para desenho que precisa sair igual. Os dois jogadores da dupla precisam ver o mesmo mundo, e o visual não pode mudar a cada carregamento.
7. **Hydra:** a fauna é reservada para a equipe do usuário. Não crie bichos ou peles de criatura para Hydra.

---

## 2. Cadeia de cor e de render

Arquivos: `src/game/core/Game.ts`, `src/game/core/safePost.ts` e `src/game/core/atmospherePass.ts`.

| Etapa | Valor |
|---|---|
| Tone mapping | `ACESFilmicToneMapping` |
| Exposição | `1.05 × config.brightness` (ajuste "Brilho" do jogador) |
| Pixel ratio | até 2; a qualidade "alta" limita a 1.5; celular usa 1, 1.5 ou 2 conforme a qualidade |
| Pós-processamento | `RenderPass`, depois `AtmospherePass` (só no planeta e na qualidade alta), depois `UnrealBloomPass(512², força 0.55, raio 0.45, limiar 0.82)`, por fim `OutputPass` |
| Profundidade | os dois render targets do composer têm `DepthTexture`, usada pela atmosfera |
| Proteção contra tela preta | `guardBloom`: NaN vira 0 e o valor é limitado a 40 na entrada do bloom. `guardOutput`: limita antes do ACES, então infinito aparece branco |

**Espaço de cor (importante):**
- Textura de **cor**, como pintura, rótulos e telas: `t.colorSpace = THREE.SRGBColorSpace`.
- Textura de **dados**, como normal, máscara, ruído, cáusticas e rugosidade: `THREE.NoColorSpace`. Esse é o padrão do `CanvasTexture`; nesse caso, não atribua o sRGB.
- O céu de Vesper (`vesper_ceu.jpg`) usa `NoColorSpace` de propósito. O shader da cúpula manda os bytes direto para a tela, porque o céu não passa pelo tom do renderizador.

**Regra de shader que já causou bug:** nunca faça `pow()` de um valor que pode ficar negativo.
- Prenda a base antes com `clamp(x, 0., 1.)` ou `max(x, 0.)`.
- `vUv` passa de 1 nas bordas, e `dot` de vetores unitários pode passar de 1.
- Basta um pixel NaN para o bloom espalhá-lo e a tela inteira piscar de preto.

**Filtragem:**
- Texturas repetidas usam `RepeatWrapping` e `anisotropy` 4. O chão dos planetas usa 8.
- Céus e equirretangulares usam `generateMipmaps = false` e `minFilter = LinearFilter`.

---

## 3. Inventário: texturas pintadas em canvas

Padrão comum a quase todas:

```ts
let cache: THREE.Texture | null = null;
function minhaTextura() {
  if (cache) return cache;
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d')!;
  // ... desenho com gradientes, linhas, ruído com rng(seed) ...
  cache = new THREE.CanvasTexture(c);
  cache.colorSpace = THREE.SRGBColorSpace;   // só se for cor
  cache.wrapS = cache.wrapT = THREE.RepeatWrapping; cache.anisotropy = 4; // se repete
  return cache;
}
```

| Arquivo | Função | Tamanho (px) | O que é |
|---|---|---|---|
| `src/game/platform/Platform.ts` | `deckTexture` | 256² | Chapa do piso da plataforma (sRGB, aniso 4) |
| `src/game/platform/moduleVisuals.ts` | `solarTexture` | 128×64 | Células do painel solar |
| idem | `screenTexture(color)` | 128×64 | Telinhas dos módulos |
| idem | `netTexture` | 256² | Rede de captura (cordas bege `#d9c89a`) |
| idem | `haloTexture` | 64² | Halo radial (sprite aditivo) |
| idem | `podScreenTexture(accent)` | 256×192 | Telas de análise da Cápsula de emergência, com linha de varredura animada |
| idem | `hazardTexture` | 128×16 | Faixas de perigo do Fosso de sedimentos (repete 3×) |
| idem | `leverLabel` | 128×48 | Plaquinha da alavanca do fosso |
| `src/game/platform/algaeTank.ts` | `noiseCanvas`, `kelpCanvas`, cáusticas | 256² e outros | Tanque de algas: alga, grama, fronde, cáusticas (dados, repetidas 2× e 3×), feixes de LED |
| `src/game/world/Space.ts` | construtor | 1024×512 | Nebulosa do espaço: esfera de raio 900, `BackSide`, quatro manchas radiais azul, roxa, ciano e rosa sobre `#02030a` |
| idem | `glowTexture(color)` | 128² | Brilho radial genérico (sol, faróis) |
| `src/game/world/Weather.ts` | `softDot` | 32² | Partícula das tempestades |
| `src/game/world/Descent.ts` | `cloudTexture` | 128² | Nuvens da descida (poeira cinza em Cinza) |
| `src/game/world/Digging.ts` | `grain` | 32² | Grão das partículas do sugador e da ejeção |
| `src/game/world/HermitBoss.ts` | `markTexture` | 128² | Marca vermelha no chão que avisa o ataque do chefe |
| `src/game/world/hermitCrab.ts` | `textures(hi)` e `shellMaps` | casco 2048×1024 (metade fora do "alto") | Caranguejo-ermitão: casco de chapa de nave com rebites, patas listradas, garras, olhos, sombra de contato |
| `src/game/world/fruitFx.ts` | (topo) e `glowSprite` | 32² | Cacos, sementes acesas, brilho da lágrima |
| `src/game/world/wreckLook.ts` | `hullTextures` | 512² (cor e bump) | Casco das naves de Hydra: chapas 2×1 m desencontradas, costuras com rebites, tinta lascada, fuligem, ferrugem, escorridos. `HULL_TILE = 4` m por repetição |
| idem | forro interno | 512² (cor e bump) | Forro acolchoado de dentro das naves |
| idem | piso | 256² (cor e bump) | Chapa xadrez do piso |
| idem | `decalAtlas` | 1024² (4×4 casas de 256) | Decalques. Índices em `DECAL`: 0 sangue, 1 arrasto, 2 mãos, 3 garras, 4 "NÃO ABRA", 5 "ELE OUVE", 6 "A CONTAGEM NÃO PARA", 7 "DIA 27", 8 pegadas, 9 faixa de perigo, 10 KESTREL-9, 11 HX-4471, 12 queimado, 13 poça, 14 SOS, 15 talho. Use `decalUV(tile)` |
| idem | `screenTexture` | 512×256 | Tela de socorro ao vivo |
| `src/game/resources/cargoChest.ts` | `bodyTexture`, `labelTexture` | 512×256 e 512×128 | Baú de carga: painéis, manchas, etiqueta |
| `src/game/resources/detailModels.ts` | `solarTex` | 256×160 | Painel solar danificado (item) |
| idem | `tankLabel(text, color)` | 256×128 | Rótulo dos cilindros de O₂ (repete em x) |
| `src/game/resources/itemModels.ts` | `solarTex` | 128×80 | Painel solar simples |
| idem | `fruitSkin` | W×H | Fruto de Vesper: `map` (topo ameixa escuro) e `glow` (ponta turquesa acesa) |
| `src/game/resources/toolModels.ts` | `hologramTexture` | 256×192 | Holograma das ferramentas |
| `src/game/player/Avatar.ts` | `nameTag` | 256×64 | Nome do jogador sobre a cabeça (co-op) |
| `src/game/player/ropeMesh.ts` | `braidTexture` | 64² | Trança da corda do gancho (repete, aniso 4) |

Dicas de desenho em canvas para textura repetida:
- Desenhe deslocado de ±S para a costura não aparecer. Exemplo: `wrap()` em `wreckLook.ts`.
- Bump em canvas separado, com cinza 50% (`#808080`) como base.

---

## 4. `DataTexture` do chão dos planetas (a mais importante)

Arquivo: `src/game/world/groundDetail.ts`.

- **Uma textura por planeta**: `detailTexture('cinza' | 'hydra' | 'vesper')`, 512×512 RGBA.
  - Repete, com mipmaps e `anisotropy` 8.
  - Usa `NoColorSpace`, porque é dado.
  - Sementes: Cinza 2203, Hydra 9133, Vesper 4471.
- **Canais:**
  - **R, G**: normal de detalhe (xy, codificada 0–255 → −1..1, calculada do relevo `H`).
  - **B**: variação de albedo.
  - **A**: máscara (pedrinhas e crateras em Cinza, rachaduras de gelo e neve soprada em Hydra, musgo e raízes em Vesper).
- **Aplicação:** `withDetail(mat, planet, scale?)` remenda um `MeshStandardMaterial` com `onBeforeCompile`.
  - Usa projeção **triplanar em coordenadas do mundo**, relativa a `detailOrigin`, para não perder precisão longe da origem.
  - Combina **duas escalas giradas** (`fine` e `coarse`) e uma **mancha larga** (`macro`) que quebra a repetição.
  - Funciona em malha comum e em instanciada.
- **Ajustes por planeta (`LOOKS`):**

| Planeta | fine (m) | coarse (m) | macro (m) | albedo | bump | rugosidade | tint |
|---|---|---|---|---|---|---|---|
| cinza | 4.5 | 19 | 170 | 0.17 | 0.16 | 0.95–1.05 | nenhum |
| hydra | 5 | 28 | 210 | 0.15 | 0.12 | 0.75–1.5 | `0x2f6fae` × 0.2 (rachaduras azuis) |
| vesper | 4 | 17 | 150 | 0.20 | 0.18 | 0.9–1.05 | `0x1d6a5c` × 0.32 (musgo) |

- Os valores de albedo e bump são **baixos de propósito** (visual suave). Não aumente muito.
- As cores-base do chão vêm da paleta `chao` de cada planeta em `planets.ts`, aplicadas como **cor por vértice**, com escurecimento nas cavidades.
- O globo visto do espaço (`Globe.ts`) usa `vertexColors: true` e `flatShading: true`, com rugosidade 0.45 em Hydra e 0.9 nos outros.

---

## 5. "Texturas" que só existem no shader (sem imagem)

| Arquivo | O que faz |
|---|---|
| `world/vesperSkin.ts` (`detailFauna`) | Pele dos bichos de Vesper 2.0. Voronoi 3D no **espaço de repouso** da malha (`vRest = position`), para o desenho não escorregar com o esqueleto. Faz escamas, quitina ou pelo curto, relevo por derivadas de tela, fendas, barriga clara, borda e pintas acesas. Estilos por sufixo de material em `SKINS`: `_pele`, `_placa`, `_casco`, `_pluma`, `_chifre` |
| `world/wrecks.ts` (`wreckMat`) | Desgaste das peças de nave em espaço local (funciona em instâncias): costuras com rebites, ferrugem, fuligem (mais em `burnt`), riscos, tinta lascada. `WRECK_COLORS.burnt` é cinza-escuro, **não preto** |
| `world/caveLight.ts` | Escuridão das cavernas e naves: luz do sol, ambiente e IBL multiplicados por `occ` (1 = céu aberto, 0 = fundo). Atributo por vértice (`occAttribute`) ou uniform (`shadeObject`). Piso mínimo de 0.2 na caverna |
| `world/Globe.ts` | Globos dos planetas: relevo deslocado, cor por vértice, halo de atmosfera, buraco no globo sob a plataforma (`uHoleDir`/`uHoleCos`) e `polygonOffset` |
| `world/auroraSky.ts` | Céu de Hydra (do `ceu_aurora.blend` do usuário). A Via Láctea é **assada uma vez** num `WebGLRenderTarget` 2048×512 (equirretangular do hemisfério de cima). As estrelas são Voronoi por pixel, com disco ≥ 1 px e brilho limitado a 2.5. Três cortinas aditivas (verde, verde-água, violeta). O mapa de ambiente é gerado com `PMREMGenerator.fromScene` |
| `world/SurfaceMood.ts` | Cúpula do céu de cada planeta (degradê, eclipse de Vesper, Anel Fantasma). Com o pacote Vesper 2.0, pinta `vesper_ceu.jpg` (`uUseMap`, `uTint` nas tempestades) |
| `world/meteorModel.ts` | Rachaduras magenta acesas no meteoro de núcleo (`crackMaterial`); o resto é cor por vértice |
| `platform/flameFx.ts` | Fogo do propulsor: três cascas aditivas com turbulência e diamantes de choque, mais faíscas |
| `core/atmospherePass.ts` | Névoa iluminada pelo sol, raios de luz (desfoque radial da máscara do céu), saturação, sombras tingidas, vinheta |
| `world/airMotes.ts` | Partículas no ar (esporos de Vesper, poeira de Cinza, brilho de gelo de Hydra), animadas no vertex shader |
| `world/hydraBelt.ts` | Faixa de poeira do cinturão de Hydra |
| `world/OxygenFilm.ts` | Película de oxigênio. Ela **tinge tudo de azul** quando a câmera está dentro: tire prints de fora dela |
| `world/wormDust.ts`, `world/oreVeins.ts`, `world/Digging.ts`, `world/regions.ts`, `world/surfaceFeel.ts` | Poeira das minhocas, lascas que denunciam veios, partículas da escavação, regiões, pegadas |
| `world/wormGlb.ts` (`vcolMat`) | Minhoca-rei do usuário: o GLB não tem materiais. Usa **cor por vértice**, e o **alfa da cor é a rugosidade**. Poros emissivos `0xff8a2a`, garganta `0xff4a1a` |

Encadeamento: `withDetail` e `occAttribute` podem estar no mesmo material, como nas malhas de caverna. Ao remendar um material que já tem `onBeforeCompile`, **encadeie**: guarde o anterior e chame-o, para não sobrescrever.

---

## 6. Arquivos externos (Lovable Assets, todos opcionais)

| Ponteiro em `src/assets/` | Tipo | Como é usado |
|---|---|---|
| `vesper_ceu.jpg` | JPEG 4096×2048 sRGB | Céu de Vesper 2.0. Vem do EXR 4k tonemapeado com ACES, exposição 1.05. Orientação: centro = +X, direita = +Z, eclipse em az 60°, el 24°. `NoColorSpace`, sem mipmap |
| `vesper_env_1k.hdr` | HDR equirretangular | `RGBELoader` → PMREM → `scene.environment` (intensidade 1) em Vesper |
| `vesper_kit.glb` | GLB, 32 peças `vk_*` | Texturas embutidas. "Assado" por peça numa geometria por material (`KitPart`) |
| `vesper_frutos.glb`, `vesper_escorpiao/cacador/escaravelho/paco.glb` | GLB | Frutos e bichos (pele refinada por `vesperSkin.ts`) |
| `tec_bau.glb`, `tec_caixa.glb`, `tec_chama.glb` | GLB | Baú, caixa de suprimentos, chama (`M_bau_tela` vira a lâmpada da trava) |
| `minhoca.glb` | GLB sem materiais | Ver `wormGlb.ts` (cor por vértice) |
| `astronauta.glb`, `iceberg.glb`, `ouro.glb`, `motor.glb` | GLB | Modelos com materiais próprios |
| `abertura.mp4`, `trilha.mp3` | vídeo e áudio | Não são texturas |

**Não usados do pacote do usuário:** os `.blend`, os EXR 2k e 4k, as texturas soltas (já estão dentro dos GLB), as sprite sheets e os renders.

**Teste local sem hospedar:** crie temporariamente `src/assets/vesper_*.asset.json` ou `tec_*.asset.json` apontando para `/__l5e/assets-v1/teste-.../<arquivo>`, e roteie essa URL no Playwright para os arquivos locais.
- Esses arquivos estão ignorados pelo git via `.git/info/exclude`.
- Nunca faça commit deles.

---

## 7. Por planeta: o que define a aparência

- **Espaço:** fundo `#02030a`, nebulosa em canvas, estrelas, brilho do sol, globos com cor por vértice, cinturão de Hydra.
- **Cinza:** regolito cinza com pedrinhas e crateras (`groundDetail`), poeira cinza na descida e nas tempestades de areia. Sem atmosfera visível no céu.
- **Hydra:**
  - Chão quase branco (`chao` `0xeef3f7` / `0xc9d6e2` / `0xf6f9fb`) com rugosidade 0.72 (neve fosca) e rachaduras azuis.
  - Sol baixo branco-dourado e céu de aurora.
  - IBL só lá, com `environmentIntensity` 0.6.
  - Naves com texturas de `wreckLook.ts`.
  - **Interior das naves escuro de propósito.**
- **Vesper:** selva roxa e turquesa com brilho. Musgo verde-água no chão (`groundDetail`), frutos com mapa de brilho, cogumelos do kit e mato procedural (`vesperBrush.ts`, cor por vértice mais botões emissivos que balançam no vertex shader).
  - Com o pacote 2.0 entram o céu JPEG e o HDR.

---

## 8. Como criar uma textura nova (checklist)

1. Ela é mesmo necessária? Prefira cor por vértice ou um detalhe no shader se o objeto for instanciado ou muito repetido.
2. Gere em código: canvas ou `DataTexture` com `rng(seed)` fixo. Não use arquivo.
3. Faça cache em variável de módulo e compartilhe material e textura entre instâncias.
4. Escolha o `colorSpace` certo: sRGB para cor, `NoColorSpace` para dados.
5. Se repetir: `RepeatWrapping` e `anisotropy` 4, mais desenho "com volta" nas bordas.
6. Tamanho: 64–512 px na maioria; 1024 ou mais só para atlas e casco grande. Pense no celular, onde a qualidade "baixa" é o padrão.
7. Se brilhar, use `emissive` ou um sprite aditivo, nunca `PointLight`.
8. Se ficar dentro de caverna ou nave, use `occAttribute` ou `shadeObject` para escurecer junto.
9. No shader, prenda tudo antes de `pow`, `sqrt` e `log`.
10. Teste no navegador nos três níveis de qualidade e no modo celular (`?toque`). Atalhos: `?teste=hydra`, `?teste=cinza` e `?teste=vesper`.
11. Código do jogo (`src/`) vai sempre em branch `fix/...` com PR, **sem merge**. Respeite o `AGENTS.md`: não reescreva histórico e não mexa em `supabase/migrations`, `drizzle` nem em arquivos gerados.

---

## 9. Armadilhas conhecidas

- **Tela piscando de preto:** NaN ou infinito num shader (veja a seção 2).
- **Céu ou print azulado:** a câmera estava dentro da película de O₂.
- **Textura "escorregando" em bicho animado:** use o espaço de repouso (`position`), não o espaço do mundo.
- **Repetição visível no chão:** a camada `macro` existe para isso. Não diminua o `macro` de `LOOKS`.
- **Perda de precisão longe da origem:** o detalhe do chão é relativo a `detailOrigin` (perto do pouso).
- **Decor sumindo ou piscando:** decorações instanciadas são divididas em pedaços (`Surface.chunkDecor`) e escondidas pela distância (`Surface.cull`). Uma textura nova de decoração deve passar por `this.decor`.
- **Muitas texturas grandes:** o caranguejo já usa um casco de 2048×1024 no "alto". Evite somar mais mapas desse tamanho.
