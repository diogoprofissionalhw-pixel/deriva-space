# BUG-017: Firefox: `pageerror` "Closed before resume completed" ao sair da cena

- **Status:** novo (visto uma vez)
- **Gravidade:** baixa (sem efeito visível)
- **Área:** Firefox, saída da cena por navegação
- **Origem:** QA, [save e compatibilidade, nota 1](../resultados/2026-12-12-save-compatibilidade.md)
- **Issue/PR:** nenhuma

## Passos para reproduzir
1. No Firefox, sair da cena por navegação. Falta repetir para fixar os passos.

## Esperado
Nenhum erro.

## Obtido
Um `pageerror: Closed before resume completed`.

## Evidência
- Causa suspeita, só por análise de código: `AudioContext` fechado com `resume()` pendente (`src/game/ui/Ambience.ts:96` e `:145`).

## Reproduzido?
Intermitente / uma ocorrência.
