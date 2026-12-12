# BUG-011: Celular em retrato: botão "Começar" fica fora da tela

- **Status:** confirmado (em emulação)
- **Gravidade:** média (contorno: girar o aparelho)
- **Área:** criador de personagem, toque em retrato
- **Origem:** QA, [save e compatibilidade 8](../resultados/2026-12-12-save-compatibilidade.md)
- **Issue/PR:** nenhuma

## Passos para reproduzir
1. Abrir com `?toque` em 390×844, 360×740 ou 430×932.
2. "Jogar assim mesmo" e "Novo jogo".

## Esperado
Criador empilhado ou rolável.

## Obtido
Só o boneco 3D aparece. Opções e "Começar" ficam à direita da tela, e arrastar não rola.

## Evidência
- [print](../prints/2026-12-12-save-compatibilidade/retrato-criador-390x844.png)
- `src/game/ui/style.css:249-251`

## Reproduzido?
Sim, em emulação (Chrome, Edge, WebKit). Não testado em aparelho real.
