# BUG-012: Objetos removidos não liberam geometria e a memória de GPU só cresce

- **Status:** confirmado
- **Gravidade:** média (sessão longa; pior no celular; impacto em desempenho não medido)
- **Área:** espaço e planetas
- **Origem:** QA, [código/console 3 e 4](../resultados/2026-12-12-codigo-console.md), mesma causa: remoção sem `dispose`
- **Issue/PR:** nenhuma

## Passos para reproduzir
1. Ficar parado no espaço por 3 minutos e acompanhar `renderer.info.memory.geometries`.
2. Pousar e decolar várias vezes.

## Esperado
Número de geometrias estável.

## Obtido
- Sucata: de 291 para 365 em 160 s.
- 15 pousos e decolagens: de 390 para 864, sem estabilizar (parte vem da sucata).

## Evidência
- Sucata: `src/game/world/Debris.ts:53` (cria), `:103` e `:140`, `src/game/core/Game.ts:421` (só `scene.remove`).
- Âncoras do pouso (20 geometrias e 4 materiais por pouso): `src/game/world/Descent.ts:287`, `:448`, `:454`.
- Minhocas de Cinza (6 geometrias): `src/game/world/deathWorm.ts:506`, `:683`.
- Meteoros: `src/game/world/Meteors.ts:143`, `:163-169`, `:251` (suspeita, só análise de código).

## Reproduzido?
Sim (sucata, âncoras e minhocas). Meteoros não.
