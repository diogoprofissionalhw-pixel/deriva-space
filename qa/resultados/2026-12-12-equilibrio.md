# QA de equilíbrio: 2026-12-12

Base `fbb3d2f`, só jogo solo. Grau de certeza de cada ponto:

- **jogo**: medido no jogo em execução (Chrome headless, `localhost:8080`, `?teste=`), com estado preparado pelo console (`window.__game`) e o laço avançado por `step`/`update`. Não é partida jogada à mão.
- **cálculo**: só leitura do código e conta.

Scripts em `%TEMP%\deriva-qa\equilibrio\run.mjs`. O `npm install` do playwright na pasta temporária foi bloqueado pelo hook (ele não expande `$TEMP` e tratou a pasta como o repositório). Não repeti o comando: nada foi instalado, o script importou o `playwright-core` já presente em `%TEMP%\deriva-qa\codigo`.

## Resumo

| # | Ponto | Marca | Certeza | Gravidade |
|---|---|---|---|---|
| E1 | Desmontar o leme pousado prende o jogador no planeta | **travado** | jogo | crítica |
| E2 | Piso todo ocupado + queda no vácuo = queda sem fim | **travado** | jogo | alta |
| E3 | Água do tanque de algas consome quase todo o gelo do Campo de Sucata | **difícil demais** | cálculo + simulação | média |
| E4 | Viagem a Vesper e Hydra com um propulsor (27 e 18 min) | **difícil demais** | cálculo | baixa |
| E5 | Consumidores ligados só na cápsula param o fabricador | difícil (há saída) | cálculo | baixa |
| E6 | Suporte de vida da cápsula cai a 25% e não se repara | ok como regra, aviso engana | jogo | baixa |
| E7 | Chefe: o robô matou em 31 a 46 s com a adaga | suspeita de **fácil demais** | simulação, baixa confiança | a confirmar |

## Travas

### E1. Leme desmontado com a nave pousada (travado)

- **Área:** planetas (Cinza, Vesper, Hydra), construção.
- **Passos:** pousar, pegar o martelo, mirar no leme, apertar `V`.
- **Esperado:** dá para reconstruir o leme, ou o jogo impede desmontá-lo pousado.
- **Obtido:** o reembolso foi `placa 2, fiacao 1` e **nenhum painel** (`floor(1/2) = 0`). Reconstruir responde "faltam materiais". Decolar só existe com `P` no leme.
- **Por que não há saída:** falta 1 `painel` (só vem da sucata no espaço), mais 2 `placa` e 2 `fiacao`. Em Cinza e Vesper não há fonte de sucata nem de cabo. Os baús de Hydra não têm painel (`shipwrecks.ts:60`, `:81`). Só escapa quem já tiver o estoque. O autosave grava o estado.
- **Evidência:** `platform/BuildMode.ts:263-283` (reembolso na linha 280), `platform/Navigation.ts:128-133`, `platform/modules.ts:48`. Teste `leme`: `{"leme":0,"refunded":{"placa":2,"fiacao":1},"why":"faltam materiais"}`. O teste chamou `build.deconstruct` direto, a mesma função da tecla `V`.
- **Reproduzido?** sim.
- **Ajuste sugerido:** recusar desmontar o leme com `surface.active` (como o fosso cheio), ou devolver 100% do custo do leme.

### E2. Todo o piso ocupado e queda da plataforma (travado)

- **Área:** espaço.
- **Passos:** ocupar todas as placas com módulos (no início são 7 livres) e cair no vácuo.
- **Esperado:** renascer na plataforma.
- **Obtido:** `freeFloorNear` devolve nulo, o jogador não é reposicionado e `dead` continua verdadeiro. Depois de 30 s estava em y = -520 e caindo, com vida 60 e sem segunda morte. A posição é salva (`core/Save.ts:153`), então recarregar não deve resolver (recarga não testada).
- **Evidência:** `core/Game.ts:304-313`, `:325-328`, `player/Player.ts:132-135`. Teste `queda` (módulos adicionados pelo console).
- **Reproduzido?** sim.
- **Ajuste sugerido:** sem piso livre, renascer em cima da cápsula ou da placa mais próxima.

### Progressão até o motor de ionização

Nenhum objetivo tem item inacessível ou fonte que acabe.

| Objetivo | Precisa | Fonte | Situação |
|---|---|---|---|
| Sucata, placas | 2 sucata por placa | sucata flutuante | infinita |
| Rede | placa 1, cabo 3, sucata 2 | sucata | infinita |
| Painel solar + fio | painel 1, placa 1, fiacao 1, cabo 1 | sucata (painel 9% das peças) | infinita |
| Tanque de algas | placa 3, fiacao 1, gelo 3, água | caixas (5% das peças), meteoro gelado | infinita, lenta (E3) |
| Leme, propulsor | placa 7, fiacao 5, painel 1, sucata 4 | sucata | infinita |
| Nuvem de Gelo, Cinza | propulsor ligado | 1,1 km e 4,8 km | ok |
| Scanner, fragmentos | placa 2, fiacao 2, painel 1; 19 scans no total | destroços (6% das peças, mais no Cemitério) | infinita; `frag_fusao` sai em metade dos destroços |
| Fusão | placa 5, fiacao 3, ferro 6, cristal 1 | veios de Cinza, meteoros, cavernas | veio tirado não volta, mas há outros pousos e as cavernas repõem |
| Fabricador Avançado | placa 6, fiacao 4, bateria 2, liga 2 | idem | ok |
| Motor de ionização | placa 8, supercondutor 2, liga 4, núcleo iônico 1 | ao todo cerca de ferro 28, níquel 11, cristal 7, minério do núcleo 3 | núcleo: Vesper, meteoro de núcleo ou cofre de Hydra |

Observação (cálculo): o gancho traz só o minério principal (`core/Game.ts:59-62`, `:668`). No espaço, **níquel e hidrogênio** só saem com laser ou rede. Há outras fontes (veios, cavernas), então não trava, mas o jogador pode não descobrir.

### Saídas de emergência

| Situação | Há saída? | Certeza |
|---|---|---|
| Morte (perde 30%) | sim; `floor` preserva pilhas de 1 a 3, ferramentas não caem | cálculo |
| O₂ da plataforma zerado sem algas | sim, gancho e fabricador continuam; gelo segue passando. Zera em 32 min sem algas | jogo (`firstOut` = 1938 s) |
| Fome | sim; renascer repõe saciedade para 40 no mínimo | cálculo |
| Energia zerada só com a cápsula e o fabricador | sim, atendimento de 75%, o fabricador funciona | jogo |
| Pousado sem ar nem água | sim, decolar não gasta recurso (exceto E1) | cálculo |

## Sobrevivência

| Medida | Valor | Marca | Certeza |
|---|---|---|---|
| Sem algas, tanque de O₂ da plataforma | sobe a 165, zera aos 32 min | ok | jogo |
| Saciedade 80 a 0 | 12 min; depois 0,4/s de dano | ok | cálculo |
| Ar do traje | Cinza 60 s, Hydra 100 s (250 s com traje), Vesper sem consumo | apertado em Hydra, há tanques e cinto | cálculo |
| Frio em Hydra sem traje | dano a partir de 40 s, 1,5/s aos 100 s | ok | cálculo |
| Tempestade, totalmente exposto | areia ~98, nevasca ~85, esporos ~73 de dano | severa, com 30 s de aviso e abrigo | cálculo |

**E3. Água (difícil demais).** O tanque consome 1,2 água/min, ou seja, 0,6 gelo/min (`modules.ts:40`), inclusive com o O₂ cheio (`Survival.ts:118`). Em 10 min simulados no Campo de Sucata passaram a até 30 m 6 gelos numa rodada e 4 no Cemitério: cobre no máximo o tanque, sem sobra para tanque de O₂, kit ou estufa. **Sugestão:** não consumir água com o tanque de O₂ cheio, ou derreter 1 gelo em 4 águas. A Nuvem de Gelo e os veios de Hydra aliviam (não medidos).

**E5 (cálculo).** Com a cápsula desgastada (0,15/s), ligar algas e bancada antes do painel deixa o atendimento em ~14%, abaixo dos 20% que o fabricador exige (`Game.ts:317`). Saída: tirar os fios. **Sugestão:** um aviso que diga isso, ou dar prioridade ao fabricador.

**E6 (jogo).** `capsuleHealth` cai até 0,25 em 10 min (`Survival.ts:71`) e nada o recupera; a dica "suporte de vida falhando" sugere que `G` consertaria. **Sugestão:** ajustar o texto.

## Economia e tempo até os marcos

Vazão medida (simulação de 10 min, plataforma parada, peças a até 30 m, captura de 100%):

| Região | sucata | cabo | painel | gelo | ração | destroços (25 m) |
|---|---|---|---|---|---|---|
| Campo de Sucata | 91 | 27 | 12 | 6 | 1 | 5 |
| Cemitério (pesos aplicados) | 117 | 31 | 22 | 4 | 1 | 27 |

Estimativas a partir dessa vazão. Um jogador real deve levar 1,5x.

| Marco | Minutos acumulados | Gargalo | Marca |
|---|---|---|---|
| Primeira placa | ~1 | nada | ok |
| Rede coletora | ~2 | cabo | ok |
| Painel solar ligado | 3 a 4 | cabo, painel | ok |
| Tanque de algas | 6 a 8 | gelo | ok |
| Leme + propulsor | 10 a 12 | cabo (20 no total) | ok |
| Nuvem de Gelo | ~16 | viagem | ok |
| Primeiro pouso (Cinza) | 25 a 30 | viagem de ~11 min | ok |
| Fusão | 40 a 70 | scanner e fragmento | ok |
| Motor de ionização | 2 h ou mais | 19 scans, Vesper | ok |

**E4. Viagem (cálculo, `Navigation.ts` `maxSpeed`).** Rota automática: Vesper ~27 min com 1 propulsor, ~11 min com 3; Hydra ~18 e ~8 min. Nada ensina que mais propulsores encurtam tanto. **Sugestão:** mostrar no mapa o ganho por propulsor, ou subir o multiplicador de cruzeiro de 3 para 4 ou 5.

Planetas são muito mais generosos que o espaço (veios de 1 a 3 unidades a cada poucos metros, minério de caverna que volta a cada pouso). Não quebra a progressão. Baús de Hydra modestos, como o dono pediu.

## Combate

Jogador: 100 de vida (60 ao renascer), sem armadura. Adaga 26 a cada 0,38 s (68/s). Laser 30/s (12/s sem energia). Kit médico +40.

| Inimigo | Vida | Adaga: golpes / tempo | Laser | Dano dele | Golpes até te matar / tempo | Marca | Certeza |
|---|---|---|---|---|---|---|---|
| Mímico | 100 | 4 / 1,5 s | 3,3 s | 10 a cada 1,3 s | 10 / ~12 s | fácil (serve de susto) | cálculo |
| Escorpião-lume | 120 | 5 / 1,9 s | 4 s | 14 a cada 1,6 s | 8 / ~12 s | ok | cálculo |
| Minhoca da Morte | 520 (cabeça x1,5) | 14 a 20 / 3 a 5 botes | ~17 s exposta | 55 (mergulho 33) | 2 botes | difícil, evitável | cálculo |
| Minhoca-Rei | 1500 | 39 a 58 / 8 ou mais botes | ~50 s exposta | 80 (mergulho 48) | 2 botes | difícil, evitável | cálculo |
| Ermitão-Guardião | 3200 | ver abaixo | ver abaixo | 32 (38 em fúria), pedra 26, investida 34, saída da concha 22 | 4 golpes de garra | ver E7 | simulação |

Todos podem ser evitados: correr (6,8 m/s) é mais rápido que escorpião, mímico e chefe (3,4 a 4,6 m/s); o aviso do bote dá para sair do raio; o chefe desiste além de 62 m. Minhocas são opcionais (só a bota depende delas).

### Ermitão-Guardião

Covil a 103 m do pouso neste mundo. A adaga alcança todas as partes, inclusive cabeça e olhos (jogo).

| Cenário (robô que se recoloca a cada passo) | Tempo | Acertos | Vezes na concha | Dano levado sem desviar |
|---|---|---|---|---|
| Adaga nas patas | 46 s | 110 | 5 | 0 |
| Adaga na cabeça | 31 s | 72 | 3 | 134 |
| Laser nas patas (robô ao alcance da adaga) | 111 s | 272 | 7 | 0 |

- **Possível:** sim. Não está travado.
- **E7, suspeita:** o robô se teletransporta, então os tempos são o **piso teórico**, não o que um jogador faz. Dois sinais para o teste de jogabilidade conferir: (a) colado nas patas laterais ele não levou nenhum golpe (a garra só dispara com o jogador à frente e a pedra só a mais de 9 m); (b) o atordoamento precisa de 3 golpes de adaga nos olhos (`STUN` 70, `HermitBoss.ts:50`) e ocupou de 11 a 22 s da luta. Se um humano conseguir ficar na lateral, fica **fácil demais** para o pedido "muito difícil"; sugestão: um golpe de patas lateral e `STUN` ~130. Não mexer antes de jogar de verdade.
- **Ar e frio:** 100 s de ar em Hydra mais ~36 s de ida e volta deixam pouca margem sem tanques. Uma luta humana de 2 a 3 min exige 1 ou 2 tanques ou o traje. Coerente com um chefe difícil; recuar além de 62 m o faz curar 5%/s.

Em grupo (cálculo): a vida cresce 60% por jogador extra (3200, 5120, 7040, 8960) e o dano total cresce 100% por jogador, então o tempo para matar cai a 80%, 73% e 70% do solo. Co-op não foi testado.

## Não testado

- Partida jogada à mão do começo ao fim; os tempos até os marcos são estimativas.
- Combate real com escorpião, mímico e minhocas (só cálculo); chefe com jogador humano desviando.
- Rendimento de veios, cavernas, Nuvem de Gelo e viagem (só cálculo).
- Recarga do save em queda (E2), co-op, toque.
