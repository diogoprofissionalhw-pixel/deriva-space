# BUG-002: Desmontar o leme com a nave pousada prende o jogador no planeta

- **Status:** confirmado
- **Gravidade:** crítica
- **Área:** planetas (Cinza, Vesper, Hydra), construção
- **Origem:** QA, [equilíbrio E1](../resultados/2026-12-12-equilibrio.md)
- **Issue/PR:** nenhuma

## Passos para reproduzir
1. Pousar num planeta sem estoque de painel, placa e fiação.
2. Com o martelo, mirar no leme e apertar `V`.

## Esperado
Dar para reconstruir o leme, ou o jogo impedir a desmontagem com a nave pousada.

## Obtido
Reembolso de 2 placas e 1 fiação, nenhum painel (`floor(1/2) = 0`). Reconstruir responde "faltam materiais". Só se decola com `P` no leme. Painel só vem de sucata no espaço, então não há saída. O autosave grava o estado.

## Evidência
- `src/game/platform/BuildMode.ts:263-283` (reembolso na linha 280)
- `src/game/platform/Navigation.ts:128-133`
- `src/game/platform/modules.ts:48`
- `src/game/world/shipwrecks.ts:60` e `:81` (baús de Hydra sem painel)

## Reproduzido?
Sim, no jogo, chamando `build.deconstruct` pelo console (mesma função da tecla `V`).

## Sugestão
Recusar a desmontagem com `surface.active`, ou devolver 100% do custo do leme.
