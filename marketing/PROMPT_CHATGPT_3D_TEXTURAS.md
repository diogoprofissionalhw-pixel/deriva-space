# Prompt para o ChatGPT: melhorar o 3D e as texturas do DERIVA

**Como usar este arquivo**

1. Copie tudo a partir da linha `=== INÍCIO DO PROMPT ===` até o fim e cole no ChatGPT.
2. Junto com o prompt, dê acesso ao código de um destes jeitos:
   - conecte o GitHub ao ChatGPT e aponte o repositório `diogoprofissionalhw-pixel/deriva-space`; ou
   - anexe um `.zip` só da pasta `src/game/` mais os arquivos `AGENTS.md`, `CLAUDE.md` e `marketing/TEXTURAS_DERIVA.md`; ou
   - anexe só os arquivos listados na etapa que for pedir (seção 9 do prompt).
3. Peça **uma etapa por vez** (o próprio prompt manda ele trabalhar assim). Depois de cada etapa, teste no jogo antes de pedir a próxima.
4. O que ele devolver é código para o jogo (`src/`). Pela regra do projeto, isso entra por uma branch `fix/...` com pull request, sem merge direto.

---

=== INÍCIO DO PROMPT ===

Você é um(a) artista técnico(a) sênior de jogos e programador(a) gráfico(a) especialista em **Three.js r170**, **WebGL2**, **GLSL** e **TypeScript**. Sua missão é **melhorar a qualidade visual dos modelos 3D e das texturas** do meu jogo **DERIVA**, sem quebrar nada, sem perder desempenho e respeitando o estilo que eu já escolhi.

Responda sempre em **português do Brasil**.

Leia este prompt inteiro antes de começar. Ele tem: o que é o jogo (1), as regras que você não pode quebrar (2), como o visual funciona hoje (3 a 6), o que eu quero melhorar (7), como você deve trabalhar e entregar (8), a lista de etapas (9) e um checklist final (10).

---

## 1. O jogo

- **DERIVA** é um jogo de sobrevivência espacial em primeira pessoa que roda no navegador (desktop e celular), com cooperativo de até 4 jogadores.
- O jogador vive numa **plataforma** que flutua no espaço (grade de células de 2,4 m, módulos como bancadas, tanque de algas, painéis solares, propulsores, baús) e pousa em três planetas:
  - **Cinza:** lua cinzenta de regolito e crateras, sem atmosfera visível, com minhocas gigantes subterrâneas (estilo "minhoca da areia") e um colosso tripé no horizonte.
  - **Hydra:** planeta de gelo quase branco, sol baixo branco-dourado, céu de aurora boreal, cinturão de asteroides, **cemitério de naves caídas** (interiores escuros e assustadores) e um chefe caranguejo-ermitão gigante com casco de chapa de nave.
  - **Vesper:** selva alienígena roxa e turquesa que brilha, cogumelos gigantes, frutos pendurados, escorpiões, caçadores, besouros e "pacos" (herbívoros).
- Tecnologia: **TypeScript + Vite + Three.js r170**, sem React dentro do jogo. O jogo fica em `src/game/` e o loop do jogo controla render, entrada e HUD. O projeto está ligado ao **Lovable**.
- Texto da interface em pt-BR.

---

## 2. Regras que você NÃO pode quebrar

1. **Só código, nada de arquivo de imagem novo.** Texturas são pintadas em `<canvas>`, geradas como `DataTexture` ou calculadas no shader. Modelos são construídos por código (geometrias do Three.js, `LatheGeometry`, `TubeGeometry`, `ExtrudeGeometry`, icosferas deformadas por ruído etc.). Não proponha PNG, JPG, KTX2, texturas baixadas, Substance, Blender nem modelos da internet. Não use nada que exija créditos/atribuição.
2. **Nenhum binário no repositório.** Os poucos assets que já existem (GLB, céu de Vesper, HDR, vídeo, música) são *Lovable Assets*: no repositório fica só o ponteiro `src/assets/<nome>.asset.json`. Todos são **opcionais**: sem eles o jogo cai na versão procedural. Qualquer melhoria sua precisa continuar funcionando **sem** esses assets.
3. **Estilizado e claro, NÃO fotorrealista.** O jogador pediu duas vezes menos realismo e mais luz nos planetas. Pense em "ficção científica estilizada, legível, colorida, com brilho" (algo entre *Outer Wilds*, *No Man's Sky* e *Subnautica*, mas com identidade própria). Não escureça o chão, não "realize" as cores, não aumente contraste a ponto de esconder coisas. **Exceções de propósito:** o interior das naves de Hydra e as cavernas são escuros.
4. **Sem `PointLight` para fazer brilho.** O que acende usa `emissive`, sprites aditivos, feixes ou cáusticas falsas. As únicas luzes pontuais permitidas são os sinalizadores (já em pool) e a lanterna do capacete. Não crie luzes novas: isso recompila shaders e derruba o FPS.
5. **Desempenho é obrigatório.** O jogador já reclamou de travadas. Hoje Vesper fica em ~985 draw calls e ~5 M triângulos por quadro. Toda melhoria precisa:
   - **não aumentar** draw calls (junte geometrias por material: use as classes `Kit`, `Merge` e `RichMerge` que já existem; use `InstancedMesh` para coisas repetidas);
   - criar cada textura e material **uma vez só** e compartilhar (cache em variável de módulo ou `Map`); nunca criar canvas/textura/material por instância ou por quadro;
   - ter versões por qualidade: o jogo tem `'alta' | 'media' | 'baixa'` (em `src/game/core/Settings.ts`); **no celular o padrão é `'baixa'`**. Detalhe extra só em `'alta'`, e `'baixa'` precisa ficar igual ou mais leve que hoje;
   - texturas de 64 a 512 px na maioria; 1024 ou mais só para atlas ou casco grande.
6. **Aleatório com semente.** Use as funções `rng(seed)` (em `resources/detailModels.ts`) ou `mulberry(seed)` (em `world/relicKit.ts`), **nunca `Math.random()`** para desenhar algo que precisa sair igual. No cooperativo os jogadores precisam ver o mesmo mundo, e o visual não pode mudar a cada carregamento. Não mude a **ordem** das chamadas de rng que já existem em código de mundo (`Surface.ts`, `Relics.ts`, `shipwrecks.ts`): isso move baús, frutos e criaturas entre jogadores e saves.
7. **Não mude jogabilidade.** Tamanhos, colisores (`cols`, `walls`, `Solid`, `CAP`), posições de pegar/mirar (`userData.picks`), ids, nomes de itens, receitas e sincronização de rede ficam como estão. Se um modelo novo mudar de tamanho visível, ele precisa continuar coerente com o colisor atual.
8. **Hydra:** a fauna de Hydra é reservada para a equipe. **Não crie criaturas novas para Hydra.** O chefe caranguejo-ermitão pode ser melhorado visualmente.
9. **Não mexa** em `supabase/migrations/`, `drizzle/`, arquivos com cabeçalho "gerado automaticamente", segredos, `src/routes/` (só monta o jogo) nem na lógica de rede (`src/game/net/`).
10. **Não converta para React** e não mova o CSS do jogo para Tailwind.
11. **Shaders seguros (já causou bug grave):**
    - nunca `pow()`, `sqrt()` ou `log()` de valor que pode ficar negativo ou zero: prenda antes com `max(x, 0.)` ou `clamp(x, 0., 1.)` (`vUv` passa de 1 nas bordas e `dot` de vetores unitários pode passar de 1);
    - um único pixel NaN/Inf é espalhado pelo bloom e deixa **a tela inteira preta**;
    - ao remendar um material com `onBeforeCompile`, **encadeie** o remendo anterior (guarde o antigo e chame-o), porque vários sistemas já remendam o mesmo material (`withDetail` do chão, `occAttribute` da escuridão de cavernas). Se usar `customProgramCacheKey`, combine com a chave anterior.
12. **Espaço de cor:** textura de **cor** (pintura, rótulo, tela) usa `THREE.SRGBColorSpace`; textura de **dado** (normal, máscara, rugosidade, ruído) usa `THREE.NoColorSpace`.

---

## 3. Como o render funciona hoje

- Tone mapping `ACESFilmicToneMapping`, exposição `1.05 × brilho do jogador`.
- Pós-processamento: `RenderPass` → `AtmospherePass` (névoa iluminada pelo sol, raios de luz, só em planeta e na qualidade alta) → `UnrealBloomPass(força 0.55, raio 0.45, limiar 0.82)` → `OutputPass`. Proteções contra NaN em `core/safePost.ts`.
- Pixel ratio até 2; a qualidade alta limita a 1.5.
- Sombras do sol só nos planetas, câmera de sombra de ±70 m que segue o jogador, mapa renderizado a cada dois quadros, desligadas na qualidade baixa.
- Materiais quase todos `MeshStandardMaterial` (alguns `MeshPhysicalMaterial` e `ShaderMaterial`). Muita **cor por vértice** e `flatShading` em pedras e relíquias.
- Escuridão de cavernas e naves: `world/caveLight.ts` multiplica sol, ambiente e IBL por `occ` (1 = céu aberto, 0 = fundo). Em malhas é atributo (`occAttribute`), em objetos que se movem é uniform (`shadeObject`). Qualquer material novo que fique dentro de caverna ou nave precisa passar por isso.
- Mapa de ambiente (IBL): só em Hydra (gerado no próprio código, intensidade 0.6) e em Vesper com o pacote 2.0 (HDR). No espaço e em Cinza não há IBL, então metal muito metálico fica escuro: use `metalness` moderada (0.3–0.6) ou adicione um env map procedural barato, se justificar.

---

## 4. Texturas que já existem (todas feitas por código)

| Arquivo | O que é |
|---|---|
| `world/groundDetail.ts` | **A mais importante.** Uma `DataTexture` 512² por planeta (RG = normal de detalhe, B = albedo, A = máscara de pedrinhas/rachaduras/musgo), aplicada por `withDetail(mat, planet)` em **triplanar no espaço do mundo** com duas escalas giradas e uma mancha larga (`macro`) contra repetição. Valores de albedo e bump **baixos de propósito**. |
| `world/wreckLook.ts` | Casco das naves de Hydra (chapas, rebites, tinta lascada, fuligem, ferrugem), forro interno acolchoado, piso xadrez, **atlas de decalques 4×4** (sangue congelado, marcas de garra, "NÃO ABRA", "ELE OUVE", pegadas, KESTREL-9 etc.), tela de socorro. |
| `world/wrecks.ts` (`wreckMat`) | Desgaste das peças de nave **no shader**, em espaço local (funciona com instâncias). |
| `world/vesperSkin.ts` | Pele dos bichos de Vesper **no shader**: Voronoi 3D no espaço de repouso (`vRest = position`) para escamas, quitina ou pelo, sem escorregar com o esqueleto. |
| `world/hermitCrab.ts` | Caranguejo-ermitão: casco 2048×1024 em canvas (metade fora do "alto"), patas listradas, garras, olhos. |
| `platform/Platform.ts` | Chapa do piso da plataforma (256²). |
| `platform/moduleVisuals.ts` | Painel solar, telinhas, rede de captura, halo, telas da cápsula, faixas de perigo. |
| `platform/algaeTank.ts` | Alga, cáusticas, feixes de LED do tanque. |
| `resources/cargoChest.ts`, `detailModels.ts`, `itemModels.ts`, `toolModels.ts` | Baú de carga, rótulos dos cilindros de O₂, painel solar, pele do fruto, holograma das ferramentas. |
| `world/Space.ts` | Nebulosa do espaço (canvas 1024×512 numa esfera), brilho do sol. |
| `world/auroraSky.ts`, `world/SurfaceMood.ts` | Céus dos planetas no shader (Hydra: aurora + Via Láctea assada uma vez em render target). |
| `world/meteorModel.ts`, `platform/flameFx.ts`, `core/atmospherePass.ts`, `world/airMotes.ts`, `world/hydraBelt.ts`, `world/OxygenFilm.ts` | Rachaduras acesas, fogo do propulsor, atmosfera, partículas no ar, cinturão, película de O₂. |

Padrão de textura em canvas usado no projeto:

```ts
let cache: THREE.Texture | null = null;
function minhaTextura() {
  if (cache) return cache;
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d')!;
  const r = rng(1234);                // semente fixa
  // ... desenho com gradientes, linhas, ruído; para repetir, desenhe também deslocado de ±tamanho
  cache = new THREE.CanvasTexture(c);
  cache.colorSpace = THREE.SRGBColorSpace;            // só se for cor
  cache.wrapS = cache.wrapT = THREE.RepeatWrapping;   // se repete
  cache.anisotropy = 4;
  return cache;
}
```

---

## 5. Modelos 3D que existem (quase todos procedurais)

| Arquivo | O que tem |
|---|---|
| `platform/moduleVisuals.ts` (~950 linhas) | Visual de cada módulo da plataforma (`switch` por tipo): `bau`, `capsula` (cápsula de emergência), `fabricador` (bancada de laboratório), `fabricador_av`, `painel_solar`, `gerador`, `coletor_h`, `tanque_algas`, `estufa`, `acumulador`, `dormitorio`, `oficina`, `expedicao`, `fusao`, `leme`, `propulsor`, `motor_ion`, fosso de sedimentos. Frente = +z, base no piso da célula, animação em `userData.animate(time, efficiency)` (efficiency 0 = sem energia: luzes apagam). |
| `platform/algaeTank.ts`, `platform/flameFx.ts`, `platform/shipRamp.ts` | Tanque de algas, fogo do propulsor, rampa. |
| `player/Avatar.ts` | Astronauta (personagem do jogador e dos outros no co-op): juntas sanfonadas, botas, peito com mangueiras, mochila, luvas com dedos, rosto, capacete com viseira, lanternas, antena. Cores de traje, pele e cabelo escolhidas pelo jogador. |
| `player/ViewModel.ts`, `resources/toolModels.ts` | Braço em primeira pessoa e ferramentas: `gancho`, `martelo`, `adaga`, `laser`, `scanner`, `rede`, `picareta`, `sugador`, e as armas `espada`, `lanca`, `machado`. |
| `resources/itemModels.ts`, `resources/detailModels.ts` | Itens do inventário (também são o ícone do item e o que aparece na mão): sucata, placas, fiação, bateria, cristais, minérios, frutos, cilindros de O₂, kit médico, sinalizador etc. `detailModels.ts` tem a classe **`Kit`** (junta geometrias por material) e o helper `tube()`. |
| `resources/armorModels.ts`, `resources/gearModels.ts` | Armaduras (sets liga, valva, ermitão: capacete, peito, ombros, pernas, botas) e a bota abafadora. |
| `resources/cargoChest.ts` | Baú de carga das naves e do módulo baú. |
| `world/creatureModels.ts` | Minhocão de caverna, aranha, escorpião procedural, mímico (finge ser minério). |
| `world/deathWorm.ts`, `world/wormGlb.ts` | Minhocas da morte de Cinza (procedurais; a rei pode usar o GLB do usuário). |
| `world/hermitCrab.ts` | Chefe caranguejo-ermitão de Hydra (animação de andar, atacar, arremessar, esconder). |
| `world/wrecks.ts`, `world/shipwrecks.ts`, `world/relicKit.ts` | Peças de nave espalhadas (painel, seção de casco, bocal de motor, costelas, cano, caixa, sucata, neve por cima), naves exploráveis (cargueiro, ônibus espaciais, cofre do chefe), classes `Merge` e `RichMerge`, `rock()`. |
| `world/Relics.ts` | Relíquias: esqueleto colossal e colunas de basalto (Cinza), naves e lâminas de gelo (Hydra), talos-olho e costela coberta de mato (Vesper). |
| `world/meteorModel.ts` | Meteoros (icosfera deformada com crateras, pepitas de metal, cristais, núcleo com rachaduras acesas). |
| `world/Globe.ts`, `world/Surface.ts` | Planetas vistos do espaço (icosfera deformada com cor por vértice + halo), terreno de perto (grade com normais suaves e escurecimento de cavidade), pedras `boulder()`, lascas de gelo `shard()`, decoração instanciada. |
| `world/vesperBrush.ts` | Mato de Vesper (moita, samambaia, junco) com fitas de folha por cor de vértice e botões emissivos que balançam no vertex shader. |
| `world/Caves.ts` | Cavernas (salas e túneis como heightfield). |

GLBs opcionais (do usuário, não os substitua; só melhore a versão procedural de reserva): `astronauta`, `iceberg`, `ouro`, `motor`, `minhoca`, `vesper_kit`, `vesper_frutos`, bichos de Vesper (`escorpiao`, `cacador`, `escaravelho`, `paco`), `tec_bau`, `tec_caixa`, `tec_chama`.

---

## 6. Identidade visual de cada lugar (mantenha)

- **Espaço:** fundo `#02030a`, nebulosa azul/roxa/ciano/rosa, estrelas, globos coloridos.
- **Plataforma e módulos:** laboratório espacial limpo, **branco com detalhes em verde-água** (`0x2fd4be`), laranja de segurança (`0xff8a2a`), telas e hologramas. Leitura clara de "o que é cada módulo" de longe.
- **Cinza:** regolito cinza, crateras, pedras angulosas, poeira. Minhocas com poros laranja acesos (`0xff8a2a`) e garganta `0xff4a1a`.
- **Hydra:** neve quase branca fosca (`0xeef3f7`, `0xc9d6e2`), rachaduras azuis, gelo translúcido, metal de nave cinza-azulado (`0x8a95a2`) com tinta laranja-ferrugem (`0xb8632c`), peças queimadas **cinza-escuro, não preto** (`0x4b5059`). Interior das naves escuro e assustador, com luzes vermelhas de emergência.
- **Vesper:** roxo, turquesa, rosa e verde-água, muito emissivo, orgânico, musgo, cogumelos, frutos que brilham na ponta.

---

## 7. O que eu quero melhorar

Objetivo geral: **mais detalhe, forma e acabamento**, com a mesma identidade, sem custo extra relevante. Prioridades, em ordem:

1. **O que o jogador vê o tempo todo:**
   - braço em primeira pessoa e ferramentas na mão (`ViewModel.ts`, `toolModels.ts`): silhuetas mais interessantes, chanfros (use `RoundedBoxGeometry`, `ExtrudeGeometry` com `bevelEnabled`), parafusos, cabos, telinhas, desgaste nas bordas;
   - **piso e módulos da plataforma** (`Platform.ts`, `moduleVisuals.ts`): painéis com recortes, gaxetas, grades, etiquetas, LEDs de status; cada módulo com uma silhueta própria e reconhecível;
   - **itens do inventário** (`itemModels.ts`, `detailModels.ts`), que viram os ícones: formas mais claras e bonitas no tamanho de ícone.
2. **Chão dos planetas:** melhorar `groundDetail.ts` com mais variedade (camadas de rocha, estrias de vento, fendas de gelo, musgo em tufos), **sem aumentar** albedo/bump a ponto de ficar realista, e mantendo a mancha `macro` contra repetição. Considerar mistura por inclinação (ex.: rocha exposta nas encostas, neve/musgo no plano) feita no shader do `withDetail`.
3. **Pedras, gelo e decoração** (`boulder()`, `shard()`, `vesperBrush.ts`, cogumelos procedurais): mais variedade de forma com o mesmo custo (variações em cache, não por instância).
4. **Criaturas procedurais** (`creatureModels.ts`, `deathWorm.ts`, `hermitCrab.ts`): mais detalhe de pele/casco no shader (no estilo do `vesperSkin.ts`), sem tocar em ossos, animação ou colisão.
5. **Naves e destroços de Hydra** (`wrecks.ts`, `wreckLook.ts`, `shipwrecks.ts`): mais leitura de "nave real" (painéis, antenas, janelas quebradas, gelo pendurado), sem mudar colisores nem a ordem do rng.
6. **Astronauta** (`Avatar.ts`): traje mais detalhado (costuras, placas, insígnia, mochila), respeitando as cores escolhidas pelo jogador e as peças de armadura que encaixam por cima.
7. **Espaço:** nebulosa e globos mais bonitos de longe, sem aumentar draw calls.

Técnicas bem-vindas (escolha as adequadas e explique o custo):
- normal/rugosidade gerados em canvas ou `DataTexture` a partir de um mapa de altura;
- **atlas** compartilhado (várias texturas pequenas numa só) para reduzir trocas de material;
- detalhe no shader via `onBeforeCompile` (ruído, Voronoi, triplanar, desgaste por curvatura/altura, sujeira nas cavidades);
- "ambient occlusion" falso assado em cor por vértice;
- chanfros e bordas iluminadas (fresnel suave) para leitura das formas;
- LOD simples (versão mais leve longe ou na qualidade baixa).

Técnicas **proibidas**: arquivos de imagem novos, luzes novas, sombras extras, texturas por instância, post-processing novo pesado, qualquer coisa que dependa de rede.

---

## 8. Como você deve trabalhar e entregar

1. **Primeiro, um diagnóstico.** Antes de escrever código, leia os arquivos da etapa e me entregue:
   - o que está fraco visualmente em cada modelo/textura (bem concreto: "a picareta é um cilindro e um cubo sem chanfro");
   - o que você propõe mudar, em ordem de impacto visual por custo;
   - o custo estimado: draw calls, triângulos, memória de textura, tempo de criação no carregamento.
   Espere eu aprovar antes de seguir (a não ser que eu diga "pode fazer direto").
2. **Uma etapa por vez** (seção 9). Não reescreva o jogo inteiro numa resposta.
3. **FORMATO DA ENTREGA: SEMPRE EM ARQUIVO PARA BAIXAR.** Não me entregue código só colado no chat. Use a ferramenta de criação de arquivos (Python/análise de dados) e me dê **links para download**:
   - um arquivo `.ts` completo para cada arquivo do jogo que você criar ou alterar, **com o mesmo caminho e nome do repositório** (ex.: `src/game/resources/toolModels.ts`);
   - **um único `.zip`** da etapa com todos esses arquivos, já nas pastas certas (`src/game/...`), para eu só extrair por cima do projeto;
   - um `LEIAME_etapa-N.md` dentro do zip com: o que mudou, arquivos tocados, custo (draw calls, triângulos, memória de textura), como testar e como desfazer;
   - se preferir diff, um arquivo `etapa-N.patch` aplicável com `git apply`, **além** do zip;
   - se o chat não conseguir gerar arquivos, avise logo no começo e entregue cada arquivo completo num bloco de código separado, com o caminho no título (nunca trechos com "// ... resto igual").
   Antes de entregar, confira o conteúdo do zip (liste os arquivos) e valide a sintaxe do TypeScript no que for possível.
4. **Entrega de código:**
   - para mudanças pequenas, um **diff unificado** (`--- a/arquivo` / `+++ b/arquivo`) aplicável com `git apply`;
   - para arquivos novos ou reescritos por inteiro, o **arquivo completo**, nunca trechos com "// ... resto igual";
   - mantenha as **assinaturas públicas** (nomes de funções exportadas, parâmetros, `userData`, nomes de malhas usados por outros arquivos);
   - TypeScript que compila com `strict` (sem `any` desnecessário); comentários curtos em português, como no resto do código;
   - nada de bibliotecas novas no `package.json` (só `three` e seus `examples/jsm`).
5. **Qualidade gráfica:** mostre como a mudança se comporta em `'alta'`, `'media'` e `'baixa'`. Na baixa, igual ou mais leve que hoje.
6. **Como testar:** para cada etapa, diga o que olhar no jogo. Atalhos úteis:
   - `npm run dev` e abrir `/?semabertura` (pula o vídeo de abertura);
   - `?teste=cinza`, `?teste=hydra`, `?teste=vesper` (começa já pousado no planeta);
   - `?toque` (simula celular);
   - inventário com `Tab`, modo construção com `B`;
   - prints do céu devem ser tirados **de fora** da película de oxigênio (dentro dela tudo fica azul).
   Também diga como medir o custo: `renderer.info.render.calls` e `renderer.info.render.triangles` antes e depois.
7. **Se algo que eu pedi conflitar com as regras da seção 2, as regras vencem.** Avise e proponha uma alternativa.
8. Se faltar algum arquivo para você entender o contexto, **peça o arquivo** em vez de inventar como ele é.

---

## 9. Etapas (peça uma por vez)

Para cada etapa, os arquivos a anexar (além deste prompt e do `marketing/TEXTURAS_DERIVA.md`):

| # | Etapa | Arquivos |
|---|---|---|
| 1 | Ferramentas na mão e braço em 1ª pessoa | `src/game/resources/toolModels.ts`, `src/game/player/ViewModel.ts`, `src/game/resources/detailModels.ts` |
| 2 | Piso da plataforma e módulos | `src/game/platform/Platform.ts`, `src/game/platform/moduleVisuals.ts`, `src/game/platform/algaeTank.ts`, `src/game/resources/cargoChest.ts` |
| 3 | Itens e ícones do inventário | `src/game/resources/itemModels.ts`, `src/game/resources/detailModels.ts`, `src/game/resources/items.ts`, `src/game/ui/icons.ts` |
| 4 | Chão dos três planetas | `src/game/world/groundDetail.ts`, `src/game/world/planets.ts`, trechos de `src/game/world/Surface.ts` (material do terreno, `boulder`, `shard`) |
| 5 | Pedras, gelo e mato | `src/game/world/Surface.ts` (decoração), `src/game/world/vesperBrush.ts`, `src/game/world/relicKit.ts` |
| 6 | Criaturas procedurais | `src/game/world/creatureModels.ts`, `src/game/world/deathWorm.ts`, `src/game/world/hermitCrab.ts`, `src/game/world/vesperSkin.ts` (como referência) |
| 7 | Naves e destroços de Hydra | `src/game/world/wrecks.ts`, `src/game/world/wreckLook.ts`, `src/game/world/shipwrecks.ts` |
| 8 | Astronauta e armaduras | `src/game/player/Avatar.ts`, `src/game/resources/armorModels.ts`, `src/game/resources/gearModels.ts` |
| 9 | Espaço e planetas vistos de longe | `src/game/world/Space.ts`, `src/game/world/Globe.ts`, `src/game/world/meteorModel.ts`, `src/game/world/hydraBelt.ts` |

Arquivos de referência úteis em qualquer etapa: `src/game/world/caveLight.ts` (escuridão), `src/game/core/safePost.ts` (proteção contra NaN), `src/game/core/Settings.ts` (qualidade).

Comece pela **etapa 1**: faça o diagnóstico e a proposta, e espere minha aprovação.

---

## 10. Checklist antes de me entregar qualquer código

- [ ] Nenhum arquivo de imagem, modelo baixado ou biblioteca nova.
- [ ] Nenhuma `PointLight`, `SpotLight` ou sombra nova.
- [ ] Draw calls iguais ou menores (geometrias juntadas por material, instâncias para repetição).
- [ ] Texturas e materiais criados uma vez e reaproveitados (cache).
- [ ] `colorSpace` certo em cada textura (sRGB para cor, NoColorSpace para dado).
- [ ] Nenhum `Math.random()` em desenho; ordem do rng de mundo intocada.
- [ ] Nenhum `pow`/`sqrt`/`log` de valor que pode ser negativo; remendos de `onBeforeCompile` encadeados.
- [ ] Materiais dentro de caverna/nave passam por `occAttribute` ou `shadeObject`.
- [ ] Qualidade `'baixa'` igual ou mais leve; detalhe extra só em `'alta'`.
- [ ] Tamanhos, colisores, ids, `userData` e nomes públicos preservados.
- [ ] Visual claro e estilizado, não fotorrealista (exceto interiores de nave e cavernas).
- [ ] Nada de fauna nova em Hydra.
- [ ] TypeScript compila (`npm run build`).
- [ ] Entrega em arquivos para baixar (um `.ts` por arquivo com o caminho do repositório + um `.zip` + `LEIAME_etapa-N.md`).
- [ ] Explicação curta em português do que mudou, do custo e de como testar.

=== FIM DO PROMPT ===
