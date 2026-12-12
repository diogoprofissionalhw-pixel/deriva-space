# BUG-015: "Suporte de vida falhando" sugere um conserto que não existe

- **Status:** novo (queda medida no jogo; que o texto engana é avaliação do testador)
- **Gravidade:** baixa
- **Área:** cápsula, avisos
- **Origem:** QA, [equilíbrio E6](../resultados/2026-12-12-equilibrio.md)
- **Issue/PR:** nenhuma

## Passos para reproduzir
1. Jogar cerca de 10 minutos.

## Esperado
O aviso deixar claro se há conserto.

## Obtido
`capsuleHealth` cai até 0,25 e nada o recupera. A dica "suporte de vida falhando" sugere que `G` consertaria. A queda em si é aceita como regra.

## Evidência
- `src/game/core/Survival.ts:71`

## Reproduzido?
Sim (queda da saúde da cápsula). Falta o dono decidir se o texto muda.
