# Alísia: planeta das ilhas voadoras (guia dos fabricantes)

Quarto planeta do Deriva. Tom mágico, claro e acolhedor: céu azul, floresta, rios, ilhas de rocha
que flutuam pela energia dos **cristais turquesa** embaixo delas. Nome provisório ("Alísia").

**Decisões do dono:** sem crateras nem marcas no chão embaixo das ilhas; caminho misto (peças no
Blender, o jogo sorteia as posições); o máximo possível no Blender; ilhas gigantes e pequenas,
ligadas por cipós, com cachoeiras; planícies com árvores; o jogador sobe com o gancho e um jato curto.
Criaturas e nomes são nossos: nada copiado do filme Avatar.

## Regras
- Metros, Z para cima, peça na origem. Árvore/planta: pé em z = 0. Ilha: z = 0 é o nível médio da borda. Cipó/hera pendente: preso em z = 0, desce para −z.
- Use `comum.py` (cores, `M()`, `malha`, `ao`, `uv_caixa`, `foto`, `exporta`, `grade_colisao`). Não mude `comum.py`, `texturas.py` nem `ilha.py`: precisa de algo novo, faça no seu arquivo e conte no relatório.
- Só estes materiais, pelo nome: `M_rocha`, `M_grama`, `M_casca`, `M_folha`, `M_cristal` e, se precisar, `M_<nome>` de cor lisa com `material()`. O GLB sai sem imagens; o jogo põe as texturas pelo nome do material. Toda malha tem `Col` (cor que multiplica a textura) e `UV`.
- Atlas `folhas.png` 2×2 (na UV, v = 1 é o topo): em cima à esquerda ramo denso; em cima à direita cipó com folhas pendendo; embaixo à esquerda fronde; embaixo à direita capim. Fique 1% para dentro do quadro. Outras cores de folha: pelo `Col`.
- Copa: cartões em volta de um volume, com normais apontando para fora do centro da copa (normais personalizadas), senão fica retalhada na luz.
- Cada peça é uma raiz com nome único; poucas malhas por peça (idealmente uma por material).
- Render: no máximo 960×540, 16 a 24 amostras. **Olhe cada foto** e refaça até ficar bom. A máquina tem 4 núcleos divididos por todos: um render por vez, scripts de até ~1 minuto.
- Nada de binário no repositório: tudo o que é gerado vai para `$ALISIA_OUT`.

## Peças
| Arquivo | Conteúdo | Limite (triângulos por peça) |
|---|---|---|
| `ilhas.py` → `ilhas.glb`, `ilhas.json` | `gigante_a`, `gigante_b` (raio ~55 e ~45), `media_a..d` (18 a 28), `pequena_a..f` (4 a 10), pedras soltas `pedra_a..d`, `arco_a` (arco de rocha da planície) | 45k / 16k / 4k / 600 / 6k |
| `plantas.py` → `plantas.glb` | `arvore_mae` (~26 m, copa em guarda-chuva, raízes, cipós), `arvore_a..c` (8 a 14 m), `palmeira_a,b`, `arbusto_a,b`, `samambaia`, `planta_azul`, `flor_magenta`, `flor_laranja`, `flor_azul`, `capim_a,b`, `hera_a..c` (cortina na borda), `cipo_a..c` (pendentes), `ponte_cipo` (30 m entre (0,0,0) e (30,0,0), barriga de 3 m, com tábuas de raiz caminháveis de 1,6 m), `raizes_a` | 14k / 5k / 2,5k / 700 / 400 / 200 / 900 / ponte 5k |
| `vida.py` → `vida.glb` | `cristal_a..c` (cachos para pendurar em −z), `cristal_chao`, `minerio_ceu`, criatura voadora própria `planador` (asa ~5 m, esqueleto, clipes `voar`, `planar`), `passaro` (~0,8 m, clipe `voar`), `fruta_ceu`, `queda_a..c` (lâmina de cachoeira curva, altura 40, larguras 3/6/9), `nuvem_a..c` | 1,5k / 6k / 500 / 400 / 1,5k / 1,2k |

`ilhas.json`, por ilha: `colisao` (`grade_colisao`; passo 1 nas grandes, 0,5 nas pequenas), `rios` (linha 3D da superfície da água e largura), `quedas` (`pos` do lábio, `dir` para fora, `largura`), `cristais` (`pos`, `normal`, `escala`, embaixo), `ancoras` (pontos na borda para cipós e pontes, com `dir`), `plantio` (`pos` com inclinação < 25°, fora do rio e a 2 m ou mais da borda, `raio` livre).
A superfície da água entra no GLB como malha `<ilha>_agua` (material `M_agua`, v da UV correndo a favor da corrente, em metros).
