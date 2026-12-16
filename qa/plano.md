# Plano de QA do Deriva: varredura dos 20 commits (2026-12-15)

Escopo: `ef50c2b..e04ab16` (20 commits, 57 arquivos). `git rev-parse HEAD`: `18ae5fec2124af5b69652f22ce796a27517b10f7`; entre `e04ab16` e o HEAD não muda nada em `src/`, `public/`, `package.json` nem `vite.config.ts`. A rodada de 12/12 (`fbb3d2f`) não é repetida.

Executada pelo próprio lider-qa (a pedido), numa cópia de `e04ab16` na pasta temporária, com o Vite na porta 5391.

| Área | O que mudou | O que cobrir | Como chegar | Aprova se |
|---|---|---|---|---|
| código e console | tudo | typecheck, teste, build; shaders e WebGL nos 3 planetas | `?teste=hydra\|cinza\|vesper`, qualidade alta, redimensionando | tudo passa, zero `pageerror` e zero erro de shader |
| save | armas, armaduras, cilindros | salvar, recarregar, Continuar | Novo jogo + itens pelo console | armas e equipamento voltam |
| jogabilidade | mapa com M | abrir/fechar, pousado, sem leme | Novo jogo | mesmas travas de antes |
| jogabilidade | rampa | descer, subir com W, plataforma com peça abaixo do convés | `__game.land(cinza)` | sempre dá para embarcar por ela |
| jogabilidade | Vesper 2.0 | Continuar num save pousado em Vesper com rede lenta | atrasar `/__l5e/*vesper_*` em 25 s | volta o mesmo mundo |
| visual | Vesper 2.0, rampa, astronauta, armaduras | dois prints de sanidade | `?teste=vesper` | sem tela preta nem modelo faltando |

Fora: desempenho (FPS), co-op, toque, equilíbrio das armas e armaduras, partida jogada à mão.

Scripts: `qa/{save-compatibilidade,jogabilidade,codigo-console}/scripts/check-*.mjs` e a sonda `qa/visual/scripts/sonda-20-commits.mjs`.
