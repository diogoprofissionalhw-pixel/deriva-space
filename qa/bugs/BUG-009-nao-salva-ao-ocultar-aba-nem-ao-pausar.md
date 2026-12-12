# BUG-009: Não salva ao ocultar a aba nem ao pausar

- **Status:** confirmado (em emulação)
- **Gravidade:** média
- **Área:** saves, principalmente celular
- **Origem:** QA, [save e compatibilidade 5](../resultados/2026-12-12-save-compatibilidade.md)
- **Issue/PR:** nenhuma

## Passos para reproduzir
1. Ganhar itens.
2. Fechar a página sem `beforeunload` (como o celular matando a aba, ou queda do navegador).

## Esperado
Salvar ao esconder a aba e ao pausar.

## Obtido
Perda de até 30 s. `visibilitychange`, `pagehide` e o menu de pausa não salvam (após 31 s pausado, save com 17 de sucata e memória com 20). Fechar normalmente no desktop não perde nada.

## Evidência
- `src/game/core/Game.ts:675-684`; não há ouvinte de `visibilitychange` nem `pagehide`.
- [print](../prints/2026-12-12-save-compatibilidade/sair-sem-salvar.png)

## Reproduzido?
Sim, na emulação. Não testado em iOS ou Android reais.
