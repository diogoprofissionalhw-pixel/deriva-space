# BUG-006: Uma única exceção no laço congela o jogo de vez

- **Status:** confirmado
- **Gravidade:** alta (amplifica qualquer erro futuro)
- **Área:** qualquer cena
- **Origem:** QA, [código/console 2](../resultados/2026-12-12-codigo-console.md)
- **Issue/PR:** nenhuma

## Passos para reproduzir
1. No console, fazer `__game.weather.update` lançar um erro uma vez.

## Esperado
O quadro falha e o jogo continua, ou o jogador é avisado.

## Obtido
`game.time` para e não volta, sem mensagem na tela.

## Evidência
- `src/game/core/Game.ts:876-910`: `requestAnimationFrame(loop)` é a última linha, sem `try/catch`.
- O autosave segue rodando e pode gravar estado pela metade (suspeita, só análise de código).
- Caso semelhante com save sem `time`: BUG-003.
- Risco relacionado, só no código: `Game.ts:463-468`, erro em `takeoff` deixaria `transitioning` preso em `true`.

## Reproduzido?
Sim, com falha injetada. Nenhuma exceção natural foi encontrada.
