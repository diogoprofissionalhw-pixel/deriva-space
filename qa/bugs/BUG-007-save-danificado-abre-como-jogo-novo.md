# BUG-007: Jogo com save cortado ou de outra versão abre em silêncio como jogo novo

- **Status:** corrigido (PR #2 aceito na main em 2026-12-13; junto com o BUG-003)
- **Gravidade:** média
- **Área:** menu, carregar jogo
- **Origem:** QA, [save e compatibilidade, relacionado ao achado 3](../resultados/2026-12-12-save-compatibilidade.md)
- **Issue/PR:** https://github.com/diogoprofissionalhw-pixel/deriva-space/pull/2

## Passos para reproduzir
1. Cortar o JSON de `deriva.save.v2:<id>`, ou mudar `version` para diferente de 2.
2. F5 e carregar o jogo.

## Esperado
Aviso de que o save não pôde ser lido.

## Obtido
Abre como jogo novo e cria um "Jogo 2". O original fica intacto na lista, mas o jogador pode achar que perdeu o progresso.

## Evidência
- Prints: [JSON cortado](../prints/2026-12-12-save-compatibilidade/danificado-jsonCortado.png), [version 3](../prints/2026-12-12-save-compatibilidade/danificado-version3.png)
- `src/game/ui/TitleScreen.ts:283-284`

## Reproduzido?
Sim, com dados adulterados.
