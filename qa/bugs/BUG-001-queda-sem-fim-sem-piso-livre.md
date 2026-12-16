# BUG-001: Queda sem piso livre deixa o jogador caindo para sempre, e o save continua preso

- **Status:** corrigido (PR #1 aceito na main em 2026-12-13)
- **Gravidade:** crítica (save inutilizável; gatilho incomum)
- **Área:** espaço (segundo o testador, vale também para decolagem com o jogador fora da plataforma)
- **Origem:** QA, achado por dois testadores: [equilíbrio E2](../resultados/2026-12-12-equilibrio.md) e [código/console 1](../resultados/2026-12-12-codigo-console.md)
- **Issue/PR:** https://github.com/diogoprofissionalhw-pixel/deriva-space/pull/1

## Passos para reproduzir
1. Ocupar todas as placas da plataforma com módulos (no início são 7 livres).
2. Cair no vácuo.

## Esperado
Renascer na plataforma.

## Obtido
Morre uma vez, perde 30%, não é reposicionado e cai sem parar (y -520 após 30 s), sem segunda morte. Após salvar, recarregar e "Continuar", continua caindo e perde mais 30% (sucata 7 para 5).

## Evidência
- `src/game/core/Game.ts:308` só aceita `estrutura` sem nada em cima; `:328` não faz nada quando não acha.
- `src/game/player/Player.ts:132-135` marca `dead = true`; só `placeAt` desmarca.
- `src/game/core/Save.ts:153` salva a posição.

## Reproduzido?
Sim, com estado montado pelo console. Recarga testada pelo testador de código. Gatilho por meteoros destruindo as placas livres: suspeita, não reproduzido.

## Sugestão
Sem piso livre, renascer em cima da cápsula ou da placa mais próxima.
