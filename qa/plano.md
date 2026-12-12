# Plano de QA do Deriva: 1ª varredura

Base: `main` em `fbb3d2f`. Data: 2026-12-12. Primeira passada, não exaustiva. **Co-op fora desta rodada.**

## Contexto

- Não há resultados nem bugs anteriores em `qa/`, e `marketing/comunidade/bugs.md` não existe.
- Mudanças mais recentes no jogo, portanto mais arriscadas: Ermitão-Guardião e cofre do HX-2 (`e9643c3`), luz e física da neve de Hydra (`da112c1`), céu de aurora (`b8572dc`).
- Prioridade: **P1** perda de progresso e travamentos; **P2** progressão e chefes; **P3** jogabilidade; **P4** desempenho; **P5** visual.
- Se o tempo apertar, faça os itens na ordem em que aparecem e liste o resto como não testado.

## Ordem de execução

| Onda | Testadores | Como |
|---|---|---|
| 1 | `analista-codigo-console`, `testador-save-compatibilidade`, `testador-equilibrio` | em paralelo |
| 2 | `testador-jogabilidade`, `testador-visual-3d` | em paralelo |
| 3 | `testador-desempenho` | **sozinho**: nenhum outro agente com navegador ou GPU; fechar os Chromes de teste antes |
| 4 | `relator-bugs` | depois de todos os resultados |
| 5 | `lider-qa` (consolidar em `qa/relatorio.md`) | depois do relator |

## Regras para todos

- A conversa principal deixa `node_modules` e o servidor de desenvolvimento prontos. **Ninguém instala no repositório, inicia outro `dev` nem encerra o servidor.** Cada um recebe a URL no pedido.
- Ferramentas e scripts numa subpasta temporária própria (`<temp>\deriva-qa\<area>\`), com `playwright-core` e Chrome instalado (`channel: 'chrome'`), perfil novo.
- Com vários Chromes abertos, janelas cobertas são desaceleradas. Use `--disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows`.
- Os modelos e o vídeo (`/__l5e/...`) podem não carregar localmente. Confirme antes de registrar modelo ausente.
- Atalhos: `?teste=hydra|cinza|vesper` (pousado, **não salva**). Para cenários com save, use "Novo jogo" e depois `__game.land(__planets.find(p => p.id === 'cinza'), true)`.
- Preparo de cenário pelo console: `__game.inventory.add(id, n)`, `__game.platform.add(x, y, z, tipo)`, `__game.platform.wires.autoWire()`, `__game.survival`, `__game.boss`, `__game.worms`, `__game.weather`. Diga no achado quando o estado foi alterado assim.
- Confira no `AGENTS.md` se é intencional. Sem reprodução, o achado é "não (só análise de código)".

---

## Onda 1

### A. `testador-save-compatibilidade` (P1)

Saída: `qa/resultados/2026-12-12-save-compatibilidade.md`; prints em `qa/prints/2026-12-12-save-compatibilidade/`.

Como chegar: "Novo jogo" com `?semabertura`; ler e adulterar o `localStorage` pelo console e recarregar. Chaves: `deriva.saves.v1` e `deriva.save.v2:<id>`.

1. **Ida e volta** em três estados: no espaço, pousado (com escavação e item em baú) e salvo no meio da descida. Conferir inventário, barra, equipamento, peças, fios, fosso, veios, buracos, objetivo e posição. Depois de carregar pousado, decolar e conferir onde a plataforma volta.
2. **Saves danificados.** São suspeitas vindas do código, a confirmar:
   - `version: 2` sem `survival`, `crafting`, `eco` ou `cells`: `Save.read` (`src/game/core/Save.ts:195`) só protege o `JSON.parse`, e `TitleScreen.ts:283` o chama depois de remover o menu. Pode ficar tela presa.
   - JSON ilegível: `begin` segue como jogo novo, sem aviso. O jogador pode achar que perdeu o progresso.
   - `deriva.saves.v1` corrompido: a lista é refeita vazia (`Save.ts:74`). Ver se os jogos antigos somem da tela mesmo com os dados presentes.
   - Peça com `type` desconhecido, planeta inexistente em `platform.landed`.
3. **Janela de perda:** o autosave é a cada 30 s e o resto depende de `beforeunload` (`Game.ts:675`). Testar F5, fechar a aba, "voltar ao menu" (com e sem salvar) e aba em segundo plano. Em celular, registrar como risco não testado em aparelho.
4. **Armazenamento cheio ou bloqueado:** aviso aparece, o save anterior continua íntegro e o jogo não quebra.
5. **Vários jogos:** criar, "Continuar" abre o mais recente, renomear, apagar. Migração da chave antiga `deriva.save.v2`.
6. **Compatibilidade (rápida):** menu e uma cena `?teste=hydra` em Chrome e Edge; Firefox e WebKit se der para instalar na pasta temporária; 1366×768, 1920×1080 e `?toque` em paisagem e retrato.

**Aprovação:** nenhum estado do item 1 perde ou duplica dados; save danificado nunca trava nem apaga outros jogos, e o jogador é avisado; perda máxima ao fechar normalmente é zero no desktop; os navegadores disponíveis chegam à cena sem erro.

### B. `analista-codigo-console` (P1)

Saída: `qa/resultados/2026-12-12-codigo-console.md`.

1. `npx tsc --noEmit`, `npm run lint`, `npm test` (sem `--fix`). No lint, separar o que é de `src/game/`.
2. Console por pelo menos 1 minuto em: menu, "Novo jogo" no espaço, `?teste=hydra`, `?teste=cinza`, `?teste=vesper`. Fazer um pouso e uma decolagem. Capturar `error`, `warn`, `pageerror`, rede e shader.
3. Código, só nestes pontos:
   - Exceção dentro do laço do jogo: um erro em `step` congela tudo? Há proteção?
   - Morte e renascimento (`Game.ts:320`): se `freeFloorNear` não achar piso, o jogador fica preso ou caindo.
   - Pousar, decolar e pousar de novo: estado que sobra (chefe, minhocas, criaturas, clima, `scene.environment`, listeners, `dispose`).
   - `HermitBoss.ts`, `surfaceFeel.ts` e `auroraSky.ts` (novos): nulos, `NaN`, divisão por zero, `pow` de base negativa.

Não duplicar a análise de leitura de save (é do item A).

**Aprovação:** zero `pageerror` e zero erro de shader nas cinco cenas; `tsc` e testes passando; cada risco com `arquivo:linha` e cenário concreto.

### C. `testador-equilibrio` (P2)

Saída: `qa/resultados/2026-12-12-equilibrio.md`.

Como chegar: principalmente pelo código (`recipes.ts`, `modules.ts`, `fragments.ts`, `planets.ts`, `Survival.ts`, `Creatures.ts`, `Worms.ts`, `HermitBoss.ts`, `Eco.ts`); no jogo, só para confirmar pontos duvidosos.

1. **Travas de progressão:** para cada um dos objetivos da ECO, até o motor de ionização, listar os itens necessários, a fonte de cada um e se ela é finita, rara ou bloqueada. Atenção a gelo e água iniciais, `frag_fusao` nos destroços, `fragmento_anel`, núcleos e itens que só vêm de veios ou baús.
2. **Saída de emergência:** depois de morrer (perde 30%) ou ficar sem O₂, energia ou comida no espaço e em cada planeta, ainda há como se recuperar?
3. **Começo do jogo:** minutos estimados até placa, rede, painel solar ligado, algas, leme com propulsor, primeiro pouso.
4. **Combate:** golpes e tempo para matar e morrer contra escorpião, mímico, minhoca normal e rei, e Ermitão-Guardião (um jogador, adaga e laser).

**Aprovação:** nenhum objetivo com item inacessível ou fonte esgotável sem reposição; todo inimigo pode ser vencido ou evitado. O chefe muito difícil é pedido do dono: sinalizar só se for impossível.

---

## Onda 2

### D. `testador-jogabilidade` (P1 a P3)

Saída: `qa/resultados/2026-12-12-jogabilidade.md`; prints em `qa/prints/2026-12-12-jogabilidade/`.

Ler antes os resultados da onda 1 e tentar reproduzir as suspeitas de travamento ou progressão.

1. **(P1) Morte e queda:** morrer no espaço, em cada planeta, ao leme, em caverna, em naufrágio e com o menu ou inventário aberto. Cair da plataforma. Renascer com a plataforma cheia de módulos em volta da cápsula.
2. **(P1) Pouso e decolagem:** 3 ciclos seguidos, incluindo os três planetas. "Novo jogo", montar leme e propulsor pelo console, descer e decolar com `P`. Procurar atravessar o chão, ficar preso nas âncoras ou na plataforma, sobras do planeta anterior.
3. **(P2) Ermitão-Guardião** (`?teste=hydra`, `__game.boss`): acordar, atacar, esconder, fugir além do limite, vencer (pode reduzir a vida pelo console), baús do cofre trancados antes e abertos depois, concha permanece.
4. **(P2) Começo de um jogo novo sem console:** os 3 primeiros objetivos (puxar sucata, fabricar placas, construir rede).
5. **(P3) Perigos:** minhocas da morte perto da nave e longe (Cinza), escorpião e mímico (Vesper), uma tempestade, veio enterrado até puxar o minério.
6. **(P3) Colisões:** neve funda e encostas em Hydra, rampa de caverna, interior de naufrágio, buraco cavado fundo (dá para sair?).

**Aprovação:** nenhum travamento, queda infinita ou posição sem saída; a morte sempre devolve o controle; o chefe completa o ciclo dormir, lutar, morrer e libera o cofre; objetivos avançam.

### E. `testador-visual-3d` (P5)

Saída: `qa/resultados/2026-12-12-visual.md`; prints em `qa/prints/2026-12-12-visual/`.

Chrome com GPU e com janela, qualidade `alta` salvo indicação.

1. **Tela preta ou estourada:** menu, espaço, descida, três planetas, pausa; trocar qualidade e redimensionar a janela.
2. **Hydra** (mais mudanças): céu de aurora (fotografar de fora do filme de oxigênio), chão, nevasca, chefe com as marcas de ataque no relevo, cofre, um naufrágio.
3. **Uma volta por** Cinza, Vesper, uma caverna, fileira com todos os módulos (montada pelo console), inventário, baú.
4. **Interface** em 1366×768 e `?toque` em paisagem: HUD, barra do chefe, inventário, construção, pausa.

**Aprovação:** nenhuma tela preta; sem textura faltando; botões e textos essenciais visíveis e clicáveis. Cada problema com print conferido. Cosméticos isolados são gravidade `baixa`.

---

## Onda 3

### F. `testador-desempenho` (P4), sozinho

Saída: `qa/resultados/2026-12-12-desempenho.md`.

Como chegar: `npm run build` + `npm run preview` em outra porta (se o preview não funcionar com este build, medir no `dev` e dizer isso). Conferir ao final que o `git status` só mostra `qa/`.

1. Registrar renderizador WebGL, resolução e pixel ratio. SwiftShader invalida o FPS.
2. FPS médio e 1% pior em `alta` e `baixa`: espaço, Hydra (campo de naufrágios e chefe), Cinza (minhocas), Vesper. `__game.renderer.info` em cada uma.
3. Tempo até o menu e até a cena; tempo do primeiro pouso (travada ao gerar o planeta).
4. Engasgo do salvamento automático (renderiza, gera miniatura e serializa a cada 30 s) em "Novo jogo" pousado e com escavações.
5. Heap e contagem de geometrias e texturas após 5 ciclos de pouso e decolagem.

**Aprovação:** nesta máquina com GPU, 60 FPS de média e 1% pior acima de 30 em `alta`; salvamento sem engasgo acima de 100 ms; geometrias, texturas e heap estabilizam entre os ciclos.

---

## Onda 4

### G. `relator-bugs`

Entrada: todos os `qa/resultados/2026-12-12-*.md`. Saída: `qa/bugs/BUG-NNN-*.md`, começando em 001. Unir pela mesma causa; só análise de código fica como `novo` e marcado como suspeita. Não abrir issue no GitHub sem aprovação do dono.

**Aprovação:** um arquivo por causa, sem duplicados, com gravidade, evidência e "Reproduzido?".

## Fora desta rodada

Co-op, aparelhos móveis reais, áudio, controle de sensibilidade fino, sessão longa de horas e campanha completa jogada do início ao fim.
