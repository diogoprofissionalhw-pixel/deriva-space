# Código e console: 2026-12-12

Base: `main` em `fbb3d2f`. Item B da onda 1 de `qa/plano.md`. Chrome instalado, headless, GPU real (ANGLE, GTX 1650, D3D11), perfil novo, 1280×720, dev server em `localhost:8080`. Scripts e logs: `%TEMP%\deriva-qa\codigo\`.

## Verificações estáticas

| Verificação | Resultado |
|---|---|
| `npx tsc --noEmit` | passou |
| `npm test` | passou (1 arquivo, 1 teste: a cobertura é praticamente nula) |
| `npm run lint` | **falhou**: 32.925 erros e 6 avisos |

Do lint, quase tudo é `prettier/prettier`. Cerca de 26 mil vêm do fim de linha CRLF (`core.autocrlf=true` nesta máquina). Ignorando o CRLF sobram 6.907 erros: 6.901 de formatação (6.648 em `src/game/`) e 6 de regra, todos em `src/game/`:

- `events/EventSystem.ts:53` `no-case-declarations`
- `ui/icons.ts:34`, `world/wreckLook.ts:110` e `:243` `no-unused-expressions`
- `world/Surface.ts:236` `no-this-alias`
- `world/deathWorm.ts:598` `prefer-const`

Nenhum dos 6 parece causar defeito. Os 6 avisos são de `src/components/ui/`.

## Erros observados em execução

Cenas: menu, abertura, "Novo jogo" no espaço, `?teste=hydra|cinza|vesper` (cerca de 2 min cada, com tempestade forçada, chefe morto pelo console, minhocas atraídas por ruído e decolagem) e 6 descidas automáticas reais com decolagem.

**Nenhum `pageerror`, travamento ou erro de compilação de shader nessas cenas. Nenhum `NaN` em posição ou rotação de objetos da cena nos momentos amostrados.**

Mensagens agrupadas:

| Mensagem | Onde | Vezes | Avaliação |
|---|---|---|---|
| 404 de `ouro.glb`, `motor.glb`, `iceberg.glb` + `Modelo X não carregou: HttpError` | todas as cenas | 1 por modelo | ambiente local; o jogo usa a versão procedural |
| 404 de `abertura.mp4` | `/` | 1 | ambiente local; a abertura é pulada e o menu aparece |
| `THREE.BufferGeometry.toNonIndexed(): BufferGeometry is already non-indexed.` | todas, mais nos planetas | 58 a 100 por cena pousada; 1.507 em 15 pousos | gravidade baixa: polui o console. Origem provável `resources/itemModels.ts:44` (poliedros já não têm índice) |
| `WebGLProgram: Program Info Log ... X3577: value cannot be NaN, isnan() may not be necessary` | menu e abertura | 1 | aviso do compilador D3D sobre `core/safePost.ts:16`. Testei injetando um pixel `0/0` e `1/0` (estado alterado): a tela não ficou preta (brilho médio 76 antes, 77 e 78 depois). Sem efeito nesta GPU |

## Achados

### 1. Queda sem piso livre deixa o jogador caindo para sempre, e o save continua preso

- **Área:** espaço (vale também para decolagem com o jogador fora da plataforma).
- **Passos:** (estado montado pelo console) pôr um módulo em cima de todas as placas; sair da plataforma.
- **Esperado:** renascer na plataforma.
- **Obtido:** morre uma vez, perde 30%, não é reposicionado e cai sem parar (y de -69 a -430 em 20 s, sem nova morte). Depois de salvar, recarregar e "Continuar": continua caindo e perde mais 30% (sucata 7 para 5).
- **Causa:** `core/Game.ts:308` só aceita `estrutura` sem nada em cima; `core/Game.ts:328` não faz nada quando não acha; `player/Player.ts:132-133` marca `dead = true` e só `placeAt` desmarca. Ao carregar, a posição salva é restaurada e o ciclo se repete.
- **Gravidade:** crítica (save inutilizável), com gatilho incomum. Também pode acontecer se meteoros destruírem as placas livres (não reproduzido).
- **Reproduzido?** sim, com estado montado pelo console.

### 2. Uma única exceção no laço congela o jogo de vez

- **Área:** qualquer cena.
- **Passos:** (falha injetada) fazer `__game.weather.update` lançar um erro uma vez.
- **Esperado:** o quadro falha e o jogo continua, ou o jogador é avisado.
- **Obtido:** `game.time` parou em 3,53 s e não voltou. Sem mensagem na tela.
- **Causa:** `core/Game.ts:876-910`: `requestAnimationFrame(loop)` é a última linha, sem `try/catch`. O autosave (`setInterval`) segue rodando e pode gravar o estado pela metade (isto último só por análise).
- **Gravidade:** alta (amplifica qualquer erro futuro). Não encontrei exceção natural que dispare isso.
- **Reproduzido?** sim, com falha injetada.

### 3. Sucata que some do espaço não libera a geometria (memória cresce o tempo todo)

- **Área:** espaço.
- **Passos:** começar um jogo e ficar parado por 3 minutos.
- **Esperado:** número de geometrias na GPU estável, já que há sempre 46 peças.
- **Obtido:** `renderer.info.memory.geometries` de 291 para 365 em 160 s; 98 geometrias fora da cena e sem `dispose` aos 160 s (cerca de 1 por segundo depois que as primeiras peças saem de alcance).
- **Causa:** `world/Debris.ts:53` cria um modelo novo por peça; `world/Debris.ts:103` e `:140` e `core/Game.ts:421` só fazem `scene.remove`. O mesmo padrão em `world/Meteors.ts:143` e `:251` (geometria criada em `:163-169`): para meteoros, só análise de código.
- **Gravidade:** média (sessão longa; pior no celular).
- **Reproduzido?** sim (sucata).

### 4. Âncoras do pouso e partes das minhocas não são liberadas a cada pouso

- **Área:** todos os planetas.
- **Obtido:** 15 pousos e decolagens: geometrias no espaço de 390 para 864, sem estabilizar. Nas 6 descidas reais: 384, 431, 490, 538, 580, 622. Texturas e programas estabilizam (cerca de 60 e 260 no máximo); o heap oscila sem tendência clara. Parte do crescimento é o item 3.
- **Causas confirmadas:** 4 âncoras = 20 geometrias e 4 materiais por pouso (`world/Descent.ts:287`, `:448`, criação a partir de `:454`); 3 minhocas de Cinza deixam as membranas e a goela, 6 geometrias (`world/deathWorm.ts:683`, `dispose` só libera materiais; goela em `:506`).
- **Gravidade:** média/baixa. O desempenho deve confirmar o impacto.
- **Reproduzido?** sim.

## Riscos vistos só no código

- `core/Game.ts:463-468`: se `takeoff` lançar erro dentro do `setTimeout`, `transitioning` fica `true` e não dá mais para decolar; a cortina "Decolando de…" fica na tela. Gravidade baixa (depende de outro erro).
- `core/Game.ts:326`: `find(... 'capsula')!` lança `TypeError` na morte se não houver cápsula. Hoje a cápsula é protegida (`platform/Platform.ts:188-191`, `platform/BuildMode.ts:267`); só quebraria com um save adulterado ou antigo sem ela. Confirmado removendo a cápsula pelo console (estado artificial).

## Verificado sem problema

- `HermitBoss.ts`, `surfaceFeel.ts`, `auroraSky.ts`: não vi acesso a nulo, divisão por zero nem `pow` de base negativa nos trechos lidos (leitura parcial do chefe). Ciclo do chefe terminou em `dead` com o cofre liberado.
- Hydra gerou cofre e chefe em 20 de 20 sementes testadas (um ponto de pouso por semente).
- Chefe, minhocas, criaturas, clima, `scene.environment` e gravidade são desfeitos ao decolar; filhos da cena voltam a 38 em todo ciclo.
- `Settings.ts` protege o JSON do `localStorage`; `requestPointerLock`, tela cheia e `video.play` têm `catch`.
- `?toque&teste=hydra` por cerca de 70 s: nenhuma mensagem além das já listadas.

## Não testado

- Co-op e validação de dados de rede no host (fora desta rodada).
- Leitura de save danificado (item A).
- Cavernas, naufrágios, baús, construção completa, pilotagem pelo leme e tecla `P` (a decolagem foi chamada por `__game.takeoff()`; nas descidas a plataforma foi posta perto do globo pelo console).
- Morte com menu ou inventário aberto.
- Edge, Firefox, WebKit, aparelho real, GPU que não seja esta, janela visível (foi tudo headless).
- Console do servidor (SSR).
- Sessão de mais de poucos minutos por cena.
