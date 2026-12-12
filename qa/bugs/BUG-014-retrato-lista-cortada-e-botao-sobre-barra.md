# BUG-014: Celular em retrato: lista de jogos cortada e "Lançar" sobre a barra

- **Status:** confirmado (em emulação)
- **Gravidade:** baixa
- **Área:** lista de jogos e HUD, toque em retrato
- **Origem:** QA, [save e compatibilidade 9](../resultados/2026-12-12-save-compatibilidade.md)
- **Issue/PR:** nenhuma

## Passos para reproduzir
1. Abrir com `?toque` em 390×844.
2. Ver "Jogos salvos" e depois entrar no jogo.

## Esperado
Nomes e botões legíveis; botão sem cobrir a barra.

## Obtido
O nome do jogo some e o resto vira "me..." e "salv...". "Lançar" cobre os espaços 9 e 0.

## Evidência
- [lista](../prints/2026-12-12-save-compatibilidade/compat-chrome-cel-retrato-390x844-lista.png)
- [jogo](../prints/2026-12-12-save-compatibilidade/compat-chrome-cel-retrato-390x844-jogo.png)

## Reproduzido?
Sim, em emulação.
