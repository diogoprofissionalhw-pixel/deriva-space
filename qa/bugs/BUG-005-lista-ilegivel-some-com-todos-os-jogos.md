# BUG-005: Lista de jogos ilegível faz todos os jogos sumirem, sem aviso

- **Status:** correção em PR (aguardando aprovação do dono; o #4 foi fechado por conflito e substituído pelo #5)
- **Gravidade:** alta
- **Área:** tela inicial
- **Origem:** QA, [save e compatibilidade 3](../resultados/2026-12-12-save-compatibilidade.md)
- **Issue/PR:** https://github.com/diogoprofissionalhw-pixel/deriva-space/pull/5

## Passos para reproduzir
1. Cortar o JSON de `deriva.saves.v1`.
2. F5 e iniciar um jogo novo.

## Esperado
Reconstruir a lista a partir das chaves `deriva.save.v2:*`, ou avisar.

## Obtido
Menu de primeira vez. O jogo novo vira "Jogo 1" e sobrescreve a lista; os dados antigos ficam órfãos no armazenamento.

## Evidência
- [print](../prints/2026-12-12-save-compatibilidade/indice-corrompido-menu.png)
- `src/game/core/Save.ts:72-77`

## Reproduzido?
Sim, com a lista adulterada.
