# BUG-008: Duas abas se sobrescrevem e jogo apagado volta

- **Status:** confirmado
- **Gravidade:** média
- **Área:** saves
- **Origem:** QA, [save e compatibilidade 4](../resultados/2026-12-12-save-compatibilidade.md)
- **Issue/PR:** nenhuma

## Passos para reproduzir
1. Abrir o mesmo jogo em duas abas.
2. (a) Ganhar 50 de sucata na aba B e salvar; depois a aba A salva.
3. (b) Apagar o jogo numa terceira aba; depois a aba A salva.

## Esperado
Aviso, ou a aba antiga não gravar por cima.

## Obtido
(a) O save fica com 1 de sucata em vez de 51, sem aviso. (b) O jogo apagado reaparece como "Jogo 2".

## Evidência
- `src/game/core/Save.ts:175-182`

## Reproduzido?
Sim.
