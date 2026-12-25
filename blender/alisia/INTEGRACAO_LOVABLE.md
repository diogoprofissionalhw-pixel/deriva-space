# Alísia: o planeta das ilhas voadoras (guia para o Lovable)

Planeta inteiro feito no Blender: planície com mata, rio, lagos, três morros com caverna, ilhas flutuantes ligadas por pontes de cipó, cachoeiras, pássaros e planadores. "Alísia" é nome provisório.

## Arquivos

| Arquivo | O que é | Onde pôr |
|---|---|---|
| `alisia_mundo.glb` | o mundo que se vê, com texturas e animações | Lovable Asset → `src/assets/alisia_mundo.glb.asset.json` |
| `alisia_colisao.glb` | só o que é sólido, uma malha simples | Lovable Asset → `src/assets/alisia_colisao.glb.asset.json` |
| `alisia_mundo.json` | posições de pouso, ilhas, quedas, pontes, cavernas, rio e lagos | `src/game/world/alisia_mundo.json` |
| `alisia_visual.js` | água, cachoeiras, nuvens, folhas, chão e corte por distância | `src/game/world/` |
| `alisia_colisao.js` | colisão por malha | `src/game/world/` |

Os dois `.glb` estão comprimidos (`EXT_meshopt_compression`): o `GLTFLoader` precisa de `loader.setMeshoptDecoder(MeshoptDecoder)`, de `three/examples/jsm/libs/meshopt_decoder.module.js`, que já vem no three. Sem isso eles não abrem.

Não ponha os `.glb` dentro do repositório. Os módulos `.js` podem virar `.ts`; mantenha a lógica e os nomes.

Para ver o mundo antes de mexer no jogo, abra `ver_alisia.html` no computador com dois cliques. Ele usa estes mesmos arquivos e serve de referência de como tudo deve ficar.

## Luz de referência

`ACESFilmicToneMapping`; céu 0x8fc4ee; `FogExp2(0xa9d0ee, 0.0007)`; `HemisphereLight(0xcfe6ff, 0x7a8a5a, 2)`; sol `DirectionalLight(0xffeed0, 3)` vindo da direção (0.4, 0.67, 0.6).

## Medidas

- Metros. No GLB: Y para cima. **No JSON as posições são do Blender: `[x, y, z]` vira `(x, z, -y)` no Three.js.**
- O pouso é o ponto (0, 0) do mapa, num campo plano de 24 m de raio. Encaixe o mundo para que `pouso` fique sob a plataforma.
- Tudo o que se visita está a até 420 m do pouso. Além disso é paisagem.
- **O mundo é fixo:** a mesma superfície em toda partida e em qualquer ponto de descida. Não use `mapPoint`, relevo por ruído, cavernas em grade nem decoração procedural aqui.

## Pedido pronto para colar no Lovable

> Adicione um quarto planeta, `alisia`, seguindo `INTEGRACAO_LOVABLE.md`. Não mude Cinza, Hydra nem Vesper. Sem os assets hospedados, o planeta não deve aparecer no espaço.
>
> 1. **Registro:** acrescente `'alisia'` a `PlanetId`, uma entrada em `PLANETS` (`planets.ts`), em `LOOKS` (`SurfaceMood.ts`), `ATMOSPHERE` (`Game.ts`), clima (`Weather.ts`), `SED_COLOR` (`Digging.ts`), `FEEL` (`surfaceFeel.ts`) e um globo verde com nuvens em `Globe.ts`. Gravidade 8, ar respirável (`consumoO2: 0`), 22 °C, céu 0x8fc4ee, neblina 0xa9d0ee com densidade 0.0007.
> 2. **Carga:** um `alisiaPack.ts` no estilo de `vesperPack.ts`, com `import.meta.glob('/src/assets/alisia_*.asset.json')`. Só baixe ao se aproximar do planeta e mostre o progresso na descida. Use `setMeshoptDecoder`.
> 3. **Superfície:** quando `def.id === 'alisia'`, `Surface.prepare/settle` não gera terreno, decoração, cavernas, relíquias nem veios. Adiciona a cena do GLB e chama:
>    ```js
>    const visual = aplicaAlisia(THREE, mundo, { sol: direcaoDoSol, dados });
>    visual.capturaReflexo(renderer, cena);      // uma vez, no fim da descida
>    // a cada quadro:
>    visual.update(dt, camera);
>    ```
>    Toque em laço os três clipes do GLB: `voos_60s`, `planador_voar`, `passaro_voar`.
> 4. **Colisão:** `const col = criaColisao(malhaDeColisao.geometry)`. O jogador usa `col.resolveSphere` para os pés e a cabeça, no lugar do piso por altura. `Surface.heightAt(x, z)` devolve `col.chao(x, z, y)`, passando a altura do jogador para funcionar debaixo de ilhas e dentro de cavernas. O gancho e a câmera usam `col.raio`. Ao descer ladeira ou ponte, cole o jogador no chão se houver piso até 35 cm abaixo dos pés; sem isso ele quica nas pontes. Deixe pular também quando ele está entalado entre duas paredes.
> 5. **Água:** ao entrar no rio ou nos lagos (`dados.lagos` = x, y, raio, nível, fundura), o jogador anda a 60% da velocidade. O fundo tem 1,05 m: dá para atravessar a pé, com a cabeça de fora. Não há nado.
> 6. **Movimento:** pulo de 1,6 m. Quem cai de uma ilha recebe o dano de queda normal do jogo.
> 7. **Desligado nesta primeira versão:** escavação, veios, minhocas e criaturas de combate.
> 8. **Limite de caminhada:** 420 m do pouso.
> 9. **Qualidade gráfica:** em `baixa`, passe `alcance: { chao: 45, moita: 110, troca: 50 }` e `anisotropia: 2`.
> 10. **Teste:** `?teste=alisia`, como os outros planetas, e cartões no laboratório (`TestLab.ts`) para o pouso, cada caverna e as ilhas A, B e C.
>
> Ao terminar: `tsc`, `build`, pousar, atravessar as três cavernas e subir a pé até a ilha A.

## O caminho a pé até as ilhas

Pouso → caverna do `morro_c` (entrada ao sul) → a galeria sobe por dentro → patamar alto → 6 pontes → ilha B → 5 pontes → ilha C, que é oca → 8 pontes → ilha A. O gancho do jogo puxa objetos, não o jogador: por isso a subida é toda a pé.

O céu tem 183 ilhas. As `N…` (95, em arquipélagos perto do pouso) são sólidas, mas não têm caminho a pé: os cipós `ponte_ceu_…` entre elas são enfeite. As `F…` são paisagem distante, sem colisão, juntas em `ilha_Fbloco…`.

## O titã (boss do planeta)

A montanha a noroeste do pouso, a uns 480 m, é um titã dormindo, parte da paisagem. Ele nunca sai do lugar; acorda quando uma explosão o atinge.

- `alisia_tita.glb`: modelo com esqueleto e 11 clipes (dormindo, acordar, parado, rugido, pancada E/D, varrida E/D, mordida, morrer, adormecer). Vem sem imagens: usa as texturas de `alisia_mundo.glb`, que precisa estar carregado antes.
- `alisia_tita.json`: tempo dos golpes, cápsulas de colisão, posição dos olhos e da boca.
- `alisia_tita.js`: a luta pronta (estados, golpes com aviso no chão, vida, colisão, poeira, pedras). O topo do arquivo mostra como chamar.
- Lugar, giro e escala: chave `tita` de `alisia_mundo.json`. A clareira de 120 m em volta foi deixada livre. Fica além dos 420 m de caminhada: só se chega a ele de propósito.
- Regras: 4.000 de vida; olhos levam dano em dobro, boca aberta 1,5; abaixo de 40% ele fica mais rápido. Quem fica longe por 9 s faz ele voltar a dormir com a vida cheia.
- Falta no jogo: o item bomba (o jogo tem o sinalizador, que já é arremessado), som, recompensa e sincronia no co-op (o anfitrião simula; envie `estado`, `clipe`, tempo e `vida`, como o Ermitão-Guardião faz).

## A fauna

Quatro animais naturais (nada brilha), com cor por vértice e sem imagens.

| Arquivo | Bicho | Altura | Clipes |
|---|---|---|---|
| `alisia_bicho_pastador.glb` | antílope listrado | 1,7 m | parado, andar, correr, comer |
| `alisia_bicho_escalador.glb` | cabra de cauda longa | 1,3 m | parado, andar, correr, comer |
| `alisia_bicho_lago.glb` | tipo capivara grande | 1,0 m | parado, andar, correr, comer |
| `alisia_bicho_ave.glb` | ave montável, 6,7 m de envergadura | 2,3 m | parado, andar, bater, planar |

- `alisia_bichos.js`: rebanhos, fuga, voltas das aves no alto, montar, voar e pousar. O topo do arquivo mostra como chamar. Precisa de `SkeletonUtils.clone` e da colisão do mundo. Para o astronauta aparecer montado (sela, estribos e rédeas), passe `avatar: () => new Avatar(aparencia)` de `src/game/player/Avatar.ts`.
- O material `M_bicho_mecha` (pelos e penugem) é escondido além de 38 m para poupar desempenho.
- Falta no jogo: ligar o montar ao controle do jogador e ao avatar, som, caça ou recompensa e sincronia no co-op.

## Nomes dentro do GLB

- `chao_NN` (25 ladrilhos), `horizonte`, `morro_a`, `morro_b`, `morro_c`, `agua`
- `ilha_<id>…`, `queda_<ilha>`, `ponte_<de>_<para>`
- `<grupo>_<setor>` com filhos `<grupo>_<setor>__<peça>`: cópias em `EXT_mesh_gpu_instancing`, que o `GLTFLoader` lê sozinho
- Segundo UV: no chão e nos morros = peso de (areia, rocha); na água = (fundura, espuma); nas plantas = (vento, fase)

## Cuidados

- **Sem `alisia_visual.js` o mundo abre, mas pior:** água e folhas paradas, chão com emendas em triângulo e tudo desenhado sempre, até o que está longe.
- Os lagos refletem uma foto do cenário tirada no pouso; o jogador e os bichos não aparecem no reflexo.
- Não use a neblina baixa dos outros planetas: ela esconde as ilhas.
