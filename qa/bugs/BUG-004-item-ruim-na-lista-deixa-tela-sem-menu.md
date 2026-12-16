# BUG-004: Um item ruim na lista de jogos deixa a tela inicial sem menu

- **Status:** corrigido (PR #3 aceito na main em 2026-12-13)
- **Gravidade:** alta (só com dados adulterados ou muito antigos)
- **Área:** tela inicial
- **Origem:** QA, [save e compatibilidade 2](../resultados/2026-12-12-save-compatibilidade.md)
- **Issue/PR:** https://github.com/diogoprofissionalhw-pixel/deriva-space/pull/3

## Passos para reproduzir
1. Fazer uma das três: `null` em `slots` de `deriva.saves.v1`; um item sem `name`; chave antiga `deriva.save.v2` = `{"version":2}`.
2. F5.

## Esperado
Ignorar o item ruim e mostrar o menu.

## Obtido
Menu vazio, sem "Novo jogo". Todos os jogos ficam inacessíveis até limpar o armazenamento à mão.

## Evidência
- Prints: [slot null](../prints/2026-12-12-save-compatibilidade/danificado-indiceSlotNull.png), [sem nome](../prints/2026-12-12-save-compatibilidade/danificado-indiceSemNome.png), [chave antiga](../prints/2026-12-12-save-compatibilidade/danificado-antigaSemCells.png)
- `src/game/core/Save.ts:99-101` e `:117`; `src/game/ui/TitleScreen.ts:59`

## Reproduzido?
Sim.
