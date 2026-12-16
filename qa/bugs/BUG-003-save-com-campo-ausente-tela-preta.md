# BUG-003: Save com campo ausente deixa a tela preta para sempre

- **Status:** corrigido (PR #2 aceito na main em 2026-12-13; junto com o BUG-007)
- **Gravidade:** alta (só obtido com dados adulterados)
- **Área:** menu, "Continuar"
- **Origem:** QA, [save e compatibilidade 1](../resultados/2026-12-12-save-compatibilidade.md)
- **Issue/PR:** https://github.com/diogoprofissionalhw-pixel/deriva-space/pull/2

## Passos para reproduzir
1. Criar um jogo.
2. No console, apagar `survival`, `crafting`, `eco`, `events`, `player` ou `cells` de `deriva.save.v2:<id>` (ou pôr `null` dentro de `cells`).
3. F5 e "Continuar".

## Esperado
Aviso e volta ao menu.

## Obtido
Cortina preta permanente e `pageerror` em `Save.read`. O jogo nunca carrega; o save original fica intacto. Sem `time`, o menu some e o laço de renderização morre (ver BUG-006).

## Evidência
- [print](../prints/2026-12-12-save-compatibilidade/danificado-semSurvival.png)
- `src/game/core/Save.ts:197-202` só protege o `JSON.parse`
- `src/game/ui/TitleScreen.ts:277-283` remove o menu antes de ler
- `src/game/ui/Radar.ts:45` (caso sem `time`)

## Reproduzido?
Sim.
