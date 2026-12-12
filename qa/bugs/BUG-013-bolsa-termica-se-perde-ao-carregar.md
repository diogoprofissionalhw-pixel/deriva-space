# BUG-013: Bolsa térmica ativa se perde ao carregar

- **Status:** confirmado
- **Gravidade:** baixa
- **Área:** saves, sobrevivência
- **Origem:** QA, [save e compatibilidade 7](../resultados/2026-12-12-save-compatibilidade.md)
- **Issue/PR:** nenhuma

## Passos para reproduzir
1. Usar a bolsa térmica, salvar e recarregar.

## Esperado
O calor restante continua.

## Obtido
`survival.warmth` = 0, e o item já foi gasto.

## Evidência
- `src/game/core/Save.ts:70`: `warmth` fora de `SURVIVAL_KEYS`.

## Reproduzido?
Sim, com estado posto pelo console.
