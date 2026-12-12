# BUG-016: Aviso de `toNonIndexed()` polui o console

- **Status:** confirmado
- **Gravidade:** baixa
- **Área:** todas as cenas, mais nos planetas
- **Origem:** QA, [código/console, erros em execução](../resultados/2026-12-12-codigo-console.md)
- **Issue/PR:** nenhuma

## Passos para reproduzir
1. Abrir o console e pousar (`?teste=cinza`).

## Esperado
Console sem avisos repetidos.

## Obtido
`THREE.BufferGeometry.toNonIndexed(): BufferGeometry is already non-indexed.` de 58 a 100 vezes por cena pousada (1.507 em 15 pousos).

## Evidência
- Origem provável (suspeita): `src/game/resources/itemModels.ts:44`.

## Reproduzido?
Sim.
