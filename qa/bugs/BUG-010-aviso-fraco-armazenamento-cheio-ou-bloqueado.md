# BUG-010: Armazenamento cheio ou bloqueado tem aviso fraco e mensagens trocadas

- **Status:** confirmado
- **Gravidade:** média
- **Área:** saves, menu de pausa
- **Origem:** QA, [save e compatibilidade 6](../resultados/2026-12-12-save-compatibilidade.md)
- **Issue/PR:** nenhuma

## Passos para reproduzir
1. Encher ou bloquear o `localStorage`.
2. Jogar, abrir a pausa e usar "Salvar e sair".

## Esperado
Aviso claro e persistente, com a causa certa.

## Obtido
O save anterior fica íntegro, mas:
- o aviso aparece uma única vez, por 3 s;
- a pausa continua dizendo "Salva sozinho a cada 30 s";
- com armazenamento bloqueado, o autosave diz "está cheio"; com cheio, "Salvar e sair" diz "o navegador bloqueou";
- jogo novo com disco cheio não é salvo e se perde ao sair;
- (baixa) a migração da chave antiga falha em silêncio e o jogo antigo não aparece (`Save.ts:93`).

## Evidência
- Prints: [aviso](../prints/2026-12-12-save-compatibilidade/armazenamento-cheio-toast.png), [sair](../prints/2026-12-12-save-compatibilidade/armazenamento-cheio-sair.png), [bloqueado](../prints/2026-12-12-save-compatibilidade/armazenamento-bloqueado-toast.png), [migração](../prints/2026-12-12-save-compatibilidade/migracao-disco-cheio.png)
- `src/game/core/Game.ts:678-682`; `src/game/ui/PauseMenu.ts:95` e `:120`

## Reproduzido?
Sim.
