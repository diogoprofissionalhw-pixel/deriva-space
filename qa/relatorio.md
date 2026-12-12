# Relatório de QA do Deriva: 1ª varredura (2026-12-12)

Base: `main` em `fbb3d2f`. Só jogo solo.

## Veredito: não liberar

Há dois bugs críticos confirmados que inutilizam um jogo salvo ([BUG-001](bugs/BUG-001-queda-sem-fim-sem-piso-livre.md) e [BUG-002](bugs/BUG-002-desmontar-leme-pousado-prende-no-planeta.md)). Mesmo corrigidos, esta rodada não basta para aprovar o lançamento: **jogabilidade, visual e desempenho não foram executados** (a rodada foi encerrada pelo dono depois da onda 1).

## Resumo

- 17 bugs: **2 críticos, 4 altos, 6 médios, 5 baixos**.
- **Passou:** salvar e carregar em uso normal (salvo a bolsa térmica); nenhum `pageerror` nem erro de shader nas cinco cenas em Chrome headless; `tsc` e `npm test` (há só 1 teste); nenhum objetivo até o motor de ionização depende de item inacessível.
- **Não passou:** save danificado trava, some da tela ou abre como jogo novo. `npm run lint` falha, quase só por formatação e fim de linha CRLF (6 erros de regra, sem defeito aparente).
- Muitas reproduções usaram estado montado pelo console ou dados adulterados; não são partidas jogadas à mão.

## Bugs por gravidade

| Bug | Gravidade | Problema | Observação |
|---|---|---|---|
| [001](bugs/BUG-001-queda-sem-fim-sem-piso-livre.md) | crítica | Cair sem piso livre: queda sem fim, que continua depois de recarregar | gatilho incomum |
| [002](bugs/BUG-002-desmontar-leme-pousado-prende-no-planeta.md) | crítica | Desmontar o leme pousado prende no planeta | escapa só quem já tem estoque; testado pela função de desmontar, não pela tecla `V` |
| [003](bugs/BUG-003-save-com-campo-ausente-tela-preta.md) | alta | Save com campo ausente: tela preta | dados adulterados |
| [004](bugs/BUG-004-item-ruim-na-lista-deixa-tela-sem-menu.md) | alta | Item ruim na lista de jogos: tela inicial sem menu | dados adulterados ou muito antigos |
| [005](bugs/BUG-005-lista-ilegivel-some-com-todos-os-jogos.md) | alta | Lista ilegível: todos os jogos somem sem aviso | dados ficam órfãos; dados adulterados |
| [006](bugs/BUG-006-excecao-no-laco-congela-o-jogo.md) | alta | Uma exceção no laço congela o jogo | falha injetada; nenhum erro natural encontrado |
| [007](bugs/BUG-007-save-danificado-abre-como-jogo-novo.md) | média | Save cortado abre em silêncio como jogo novo | original intacto |
| [008](bugs/BUG-008-duas-abas-sobrescrevem-e-jogo-apagado-volta.md) | média | Duas abas se sobrescrevem; jogo apagado volta | |
| [009](bugs/BUG-009-nao-salva-ao-ocultar-aba-nem-ao-pausar.md) | média | Não salva ao ocultar a aba nem ao pausar | até 30 s de perda; emulação |
| [010](bugs/BUG-010-aviso-fraco-armazenamento-cheio-ou-bloqueado.md) | média | Armazenamento cheio ou bloqueado: aviso fraco | |
| [011](bugs/BUG-011-retrato-botao-comecar-fora-da-tela.md) | média | Celular em retrato: "Começar" fora da tela | girar o aparelho; emulação |
| [012](bugs/BUG-012-geometrias-nao-liberadas-vazamento-memoria.md) | média | Geometrias não liberadas; memória de GPU só cresce | meteoros: suspeita |
| [013](bugs/BUG-013-bolsa-termica-se-perde-ao-carregar.md) | baixa | Bolsa térmica ativa se perde ao carregar | |
| [014](bugs/BUG-014-retrato-lista-cortada-e-botao-sobre-barra.md) | baixa | Retrato: lista cortada e "Lançar" sobre a barra | emulação |
| [015](bugs/BUG-015-aviso-suporte-de-vida-engana.md) | baixa | "Suporte de vida falhando" sugere conserto que não existe | o efeito do texto é avaliação do testador |
| [016](bugs/BUG-016-aviso-tononindexed-polui-console.md) | baixa | Aviso `toNonIndexed()` polui o console | |
| [017](bugs/BUG-017-firefox-pageerror-audio-ao-sair.md) | baixa | **Suspeita:** `pageerror` de áudio no Firefox ao sair | visto uma vez |

**Gravidades:** BUG-001 ficou crítica (um testador marcou alta), porque recarregar não resolve. BUG-003 a 005 ficam altas, e não críticas, porque só ocorreram com dados alterados à mão. Se aparecerem em saves reais, sobem para crítica.

**Outras suspeitas, sem arquivo de bug:** inventário fora do centro no Firefox em 844×390; destruição das placas livres por meteoros como gatilho do BUG-001.

## Desempenho

Não medido. O único indício é o BUG-012: em 15 pousos as geometrias passaram de 390 para 864. Não há dados de FPS, tempo de carregamento ou engasgo do salvamento automático.

## Equilíbrio: decisões pendentes do dono

Base em cálculo e simulação, não em partida jogada ([detalhes](resultados/2026-12-12-equilibrio.md)).

| Ponto | Decisão | Sugestão do testador |
|---|---|---|
| Água do tanque de algas consome quase todo o gelo do Campo de Sucata | reduzir o consumo? | não gastar água com O₂ cheio, ou 1 gelo render 4 águas |
| Viagem com um propulsor: Vesper ~27 min, Hydra ~18 min | encurtar ou só informar? | mostrar o ganho por propulsor ou subir o cruzeiro |
| Algas e bancada antes do painel param o fabricador (há saída) | avisar? | aviso claro ou prioridade ao fabricador |
| Ermitão-Guardião pode ser fácil demais (**suspeita**: robô que se teletransporta, 31 a 46 s) | endurecer? | jogar de verdade antes de mexer |

## Não testado

- **Jogabilidade (onda 2):** morte e queda em cada situação, ciclos de pouso e decolagem pelo leme, chefe e cofre com jogador real, começo sem console, minhocas, criaturas, tempestades, veios, cavernas, naufrágios, colisões.
- **Visual (onda 2):** céu, chão e nevasca de Hydra, telas pretas ao trocar qualidade ou redimensionar, todos os módulos, interface em toque. Os prints da compatibilidade não substituem essa revisão.
- **Desempenho (onda 3):** tudo.
- **Fora da rodada:** co-op, aparelhos móveis reais, áudio, sessão longa, campanha completa, WebKit e Firefox em parte das resoluções.

## Próximos passos

1. Corrigir BUG-001 e BUG-002 (`corretor-bugs`, em branch `fix/`; merge só com aprovação do dono).
2. Corrigir BUG-003 a 007 juntos no que for leitura de save, e proteger o laço do jogo (BUG-006).
3. Decidir os quatro pontos de equilíbrio.
4. Rodar jogabilidade, visual e, sozinho, desempenho. Revalidar as correções antes de um novo veredito.

Nenhuma issue foi aberta no GitHub.
