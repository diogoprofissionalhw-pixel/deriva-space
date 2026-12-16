# Relatório de QA do Deriva: varredura dos 20 commits (2026-12-15)

Escopo: `ef50c2b..e04ab16`. Só o que esse intervalo mudou. Jogo solo, Chrome headless, modelos vindos do site publicado.

## Veredito: não lançar antes de corrigir o achado 1

A Lâmina de plasma, arma nova, é apagada do inventário toda vez que o jogo é carregado. Os achados 2 a 4 têm contorno. Os críticos da rodada de 12/12 ([BUG-001](bugs/BUG-001-queda-sem-fim-sem-piso-livre.md), [BUG-002](bugs/BUG-002-desmontar-leme-pousado-prende-no-planeta.md)) não foram revalidados aqui.

## Achados reproduzidos

Os quatro são **novos**: nenhum está em `qa/bugs/`. Nenhum arquivo de bug foi criado.

### 1. Lâmina de plasma some ao carregar o jogo (crítica: perde item do save)

- **Passos:** ter `espada` no inventário, salvar, recarregar a página, Continuar.
- **Esperado:** a espada continua. **Obtido:** some. Adaga, lança, machado, capacete e cilindro vestidos voltam.
- **Causa:** `fc18f92` reutilizou o id `espada` (`src/game/crafting/recipes.ts:50`), e `src/game/core/Save.ts:304` ainda faz `delete g.inventory.items.espada`, migração da espada antiga. O jogador perde a arma e o custo (3 ligas, 2 cristais, 1 supercondutor, 1 fiação).
- **Reproduzido:** sim. Itens postos pelo console; salvar, recarregar e Continuar reais. `qa/save-compatibilidade/scripts/check-armas-e-equipamento.mjs`.
- **Direção:** id novo para a lâmina ou migração condicionada à versão do save.

### 2. "Continuar" em Vesper com rede lenta abre outro planeta (alta)

- **Passos:** salvar pousado em Vesper; recarregar com os arquivos `vesper_*` demorando 25 s; Continuar.
- **Esperado:** o mesmo mundo. **Obtido:** a versão procedural antiga, que não se corrige depois que o download termina (conferido ~35 s depois do fim do atraso).

| | ao salvar | ao reabrir |
|---|---|---|
| pacos / caçadores / escaravelhos | 15 / 4 / 4 | 0 / 0 / 0 |
| mímicos | 10 | 7 |
| frutos luminosos | 28 | 76 |
| lágrima-rubi e outros frutos novos | presentes | nenhum |
| bolsas d'água | 26 | 29 |

- **Causa:** `src/game/main.ts:32-35` só espera o pacote com `?teste=vesper`; no menu ele carrega em segundo plano e `Surface`/`Creatures` decidem uma vez só, ao montar o chão (`src/game/world/Surface.ts:1757`, `src/game/world/Creatures.ts:222`).
- **Reproduzido:** sim, com atraso de rede injetado. `qa/jogabilidade/scripts/check-vesper-continuar.mjs`.
- **Suspeita pela mesma causa, não testada:** no co-op, se só um dos dois baixou o pacote, cada um monta um Vesper diferente.

### 3. Dá para viajar sem ter leme (média)

- **Passos:** jogo novo, um propulsor ligado à cápsula, nenhum leme. `M`, depois "Traçar rota" em Cinza.
- **Esperado:** continuar exigindo o leme. **Obtido:** o piloto automático liga.
- **Causa:** `e04ab16` tirou o `piloting` da tecla M (`src/game/platform/Navigation.ts:265-270`), e `setAutopilot` (`:83-89`) nunca conferiu o leme, porque antes só se chegava ali por ele.
- **Reproduzido:** sim. Propulsor e fio postos pelo console; tecla e clique reais. `qa/jogabilidade/scripts/check-mapa-estelar.mjs`. O resto passou: M abre, o segundo M fecha.
- **Decisão do dono:** se abrir o mapa em qualquer lugar deve também permitir traçar rota sem leme.

### 4. Rampa vai parar debaixo do convés se houver uma placa abaixo dele (média)

- **Passos:** jogo novo, construir uma placa em `(0,-1,-1)` (abaixo do convés, no fundo), pousar.
- **Esperado:** rampa numa borda por onde se embarca. **Obtido:** ela pula para essa placa, que tem piso em cima, e termina numa parede sob a nave.
- **Causa:** `src/game/platform/shipRamp.ts:69-70` só considera o andar mais baixo e não confere se a célula de cima está livre.
- **Reproduzido:** sim quanto à posição da rampa (lida do jogo; a placa foi posta pelo console já pousado). Não filmei o jogador batendo na parede. Na plataforma inicial a rampa funciona: desce e se sobe andando com W. `qa/jogabilidade/scripts/check-rampa.mjs`.

## Suspeitas (só leitura de código, não reproduzidas)

- **Baixa a média.** A placa de concha do Ermitão só sai dos baús do cofre (`src/game/world/shipwrecks.ts:86`). Em save antigo com o chefe morto e os baús já abertos, o conjunto do Ermitão e o machado podem ficar inacessíveis naquele pouso. Conferir: testador-equilibrio.
- **Baixa.** Caçador perseguindo quem entrou na área da nave não consegue andar até lá (`src/game/world/Creatures.ts:948`) e não desiste enquanto o alvo está dentro do alcance: música e batimento de perigo podem ficar ligados. Conferir: testador-jogabilidade.
- **Baixa.** O paco come 60% dos frutos que arranca, sem exceção para a lágrima-rubi, única no pouso (`src/game/world/Creatures.ts:707`). Conferir: testador-jogabilidade.
- **Baixa.** Trocar de armadura remove as peças sem `dispose` (`src/game/player/Avatar.ts:332`). Mesma família do [BUG-012](bugs/BUG-012-geometrias-nao-liberadas-vazamento-memoria.md), já existente. Conferir: testador-desempenho.

## A verificar

- No inventário em 1024×576, a linha de equipamento e a dica do `T` vazam pela borda de baixo do painel (`qa/visual/prints/2026-12-15-personagem-armadura.png`). Não comparei com a versão anterior, então não sei se é regressão dos 5 espaços. Conferir: testador-visual-3d.

## O que foi executado

| Verificação | Resultado |
|---|---|
| `npx tsc --noEmit` | passou |
| `npm test` (1 teste) | passou |
| `npm run build` | passou |
| Hydra, Cinza e Vesper em qualidade alta, com redimensionamento e propulsor acrescentado | nenhum `pageerror`, erro de shader nem erro de WebGL capturado |
| Armas e equipamento: salvar, recarregar, Continuar | **falhou** só na Lâmina de plasma (achado 1) |
| Mapa estelar com M | **falhou** só no caso sem leme (achado 3) |
| Rampa | desce e se sobe com W; **falhou** com placa abaixo do convés (achado 4) |
| Vesper: Continuar com pacote atrasado | **falhou** (achado 2) |
| Prints: Vesper 2.0 com nave e rampa; astronauta com conjunto do Ermitão e cilindro | renderizam, sem tela preta |

## Desempenho e equilíbrio

Não medidos. Os commits de desempenho (`a2e02a9`, `b28046f`) só tiveram a checagem de que não geram erro.

## Não testado

- FPS, travada no pouso e memória.
- Co-op (inclui frutos, dano de armas e armadura no convidado).
- Toque, celular, Firefox, Safari, áudio e a trilha nova.
- Descida automática jogada do leme (os pousos foram por `__game.land` ou `?teste=`).
- Combate jogado: fauna nova, dano das armas, defesa das armaduras, efeitos dos frutos.
- Aparência em detalhe: meteoros, corda, cápsula, chama do propulsor, baús, destroços de Hydra, cavernas de Vesper.
- `src/integrations/supabase/previewAuthStorage.ts` (só funciona dentro do preview do Lovable).

## Próximos passos

1. Corrigir o achado 1 (`corretor-bugs`, branch `fix/`; merge só com aprovação do dono). É pequeno.
2. Corrigir o achado 2.
3. O dono decide o achado 3; corrigir o 4.
4. Rodar de novo: `node qa/lib/rodar.mjs save-compatibilidade <url>`, `jogabilidade` e `codigo-console`.
5. Rodada de desempenho, sozinha, que segue pendente desde 12/12.
