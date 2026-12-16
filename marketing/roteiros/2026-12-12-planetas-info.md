# Roteiro - 2026-12-12 - planetas (versão sem capturas)

Status: rascunho. Aprovação do revisor-conteudo: pendente. Aprovação do dono: pendente. Nada é publicado ou agendado sem aprovação explícita do dono.

## 1. Tema, objetivo e duração

- Tema: "Três mundos. Qual você encara primeiro?" Ficha de sobrevivência de Cinza, Hydra e Vesper.
- Objetivo: apresentar o Deriva e gerar salvamentos, comentários e seguidores (hipótese, ainda sem métricas).
- Formato: vertical 9:16, 1080x1920, 30 fps, 20 s, sem locução.
- Mensagem central (só uma): três mundos, três jeitos de sobreviver.
- Estilo: skill `motion-flat-infografico`, conforme `marketing/estilos.md`.
- Sem capturas: nada de prints, gravações, renders ou modelos do jogo. Só texto, formas, ícones, barras e contadores desenhados para o vídeo.

## 2. Gancho (0-3 s)

- Texto na tela: **Qual planeta te mata primeiro?** (5 palavras). Legível até 0,5 s.
- Imagem: os três círculos (cinza, azul-gelo, roxo) já aparecem no quadro 0, em 60% do tamanho, e crescem em cascata (4 quadros entre um e outro) até 0,6 s. Nomes abaixo de cada um em 0,8 s.
- Sem logo, sem "olá". O quadro em 1,5 s serve de capa.

## 3. Cena a cena

| Tempo | Elementos gráficos | Texto na tela | Áudio |
|---|---|---|---|
| 0-3 s | Três círculos chapados em linha, pop em cascata. Aos 2,7 s o círculo cinza expande e cobre a tela (transição de 8-10 quadros). | Qual planeta te mata primeiro? / CINZA · HYDRA · VESPER | Drone grave; três toques curtos, um por círculo |
| 3-7,5 s | Ficha Cinza, cor #B8BDC6. Círculo com três crateras (círculos menores). Linha do chão com ondas de som concêntricas se espalhando por baixo dela. | CINZA / Lua rochosa / Gravidade 0,3 g / Temperatura -40 °C / Ar no traje 60 s / **Vermes caçam pelo seu barulho** | Vento seco; três pulsos graves com as ondas |
| 7,5-12 s | Ficha Hydra, cor #8FD3F4. Círculo com faixas de gelo. Neve em pontos e traços; três silhuetas geométricas de casco partido (polígonos chapados) no chão. | HYDRA / Mundo gelado / Gravidade 0,8 g / Temperatura -55 °C / Ar no traje cerca de 100 s / **Nevasca e naves caídas no gelo** | Vento gelado; estalo metálico leve |
| 12-16,5 s | Ficha Vesper, cor #B04CC8 com acento #3FE0C5. Círculo com manchas. Pontos turquesa chapados pulsando (frutos) e partículas rosadas cruzando a tela (esporos). Ícone de folha no campo do ar. | VESPER / Selva alienígena / Gravidade 1,0 g / Temperatura 24 °C / Ar respirável / **Tempestade de esporos entope o filtro** | Zumbido suave; cintilar nos pontos |
| 16,5-17 s | Fundo escuro. Três barras horizontais nas cores dos planetas crescem (easeOutCubic, 0,6 s). | Gravidade / Cinza 0,3 g · Hydra 0,8 g · Vesper 1,0 g | Drone sobe |
| 17-20 s | As barras permanecem. Título entra com pop acima; três círculos pequenos voltam abaixo. Tudo parado de 18 a 20 s. | **DERIVA** / Co-op até 4 / Qual você escolhe? / Siga o perfil | Nota final sustentada, some em fade |

Rodapé fixo em todos os quadros, do 0 ao 20 s, 32 px, cor #8A93A6: **Dados do traje básico, fora da película.**

## 4. CTA e direção de arte

- CTA nos últimos 3 s (17-20 s): "Qual você escolhe?" (17,0 s) e "Siga o perfil" (17,3 s).
- Layout igual nas três fichas, de cima para baixo (área y=250 a y=1670):
  1. Nome (y≈330) e tipo (y≈430).
  2. Círculo do planeta com o elemento próprio dele (y≈470-760).
  3. Três linhas de dados (y≈820-1340), sempre nesta ordem: gravidade (seta para baixo), temperatura (termômetro), ar no traje (cilindro; folha em Vesper). Rótulo 40-48 px, número 180-220 px ExtraBold.
  4. Frase de perigo (y≈1400-1540).
  5. Rodapé (y≈1630).
- "cerca de" em letra menor, junto de "100 s". "respirável" ocupa o lugar do número, sem símbolo de infinito.
- Entradas: dados em cascata rápida; contadores de no máximo 0,8 s, com vírgula decimal. Tudo assentado em até 1,5 s de cada ficha, para sobrar 3 s de leitura.
- Fundo #0B0E17, texto #F2F2F2, fonte Montserrat ou Poppins (OFL). Formas chapadas, sem gradiente, brilho ou sombra. Ícones de traço 6 px.
- Sem nota, porcentagem ou medidor de perigo. A barra do fecho mede só gravidade.
- Áudio: som sintetizado original, sem letra e sem música protegida. Se não for produzido, o vídeo sai mudo, com aviso no `.md` do vídeo.

## 5. Legenda

Três mundos. Qual você encara primeiro?

Cinza, Hydra e Vesper mudam a gravidade, o frio e o ar que te resta.
Em Deriva, você sobrevive sozinho ou em co-op com até 4 jogadores.
Em qual planeta você pousaria primeiro?

Hashtags: #deriva #jogoindie #indiegame #gamedevbrasil #sobrevivencia #exploracaoespacial #coop #jogosbr

## 6. Cenas para o captador-cenas

Nenhuma. O vídeo é todo gráfico, por pedido do dono.

## 7. Fatos conferidos no código

| Dado | Fonte |
|---|---|
| Gravidade 3,2 / 7,5 / 9,5 m/s², exibida como 0,3 / 0,8 / 1,0 g | `src/game/world/planets.ts`, `src/game/ui/StarMap.ts` |
| Temperatura -40 / -55 / 24 °C; tipos "Lua rochosa", "Mundo gelado", "Selva alienígena" | `planets.ts` |
| Ar: traje básico 60 s, consumo 1 (Cinza) e 0,6 (Hydra, 100 s); 0 em Vesper (respirável) | `planets.ts`, `src/game/survival/Survival.ts` |
| Traje reforçado dá 150 s, por isso o rodapé | `Survival.ts` |
| Vermes de Cinza são cegos e caçam pelo barulho | `AGENTS.md` (`src/game/world/Worms.ts`) |
| Nevasca na Hydra; "os esporos entopem o filtro" em Vesper | `src/game/world/Weather.ts` |
| Naves caídas na Hydra; frutos luminosos em Vesper | `AGENTS.md` |
| Co-op até 4 | `AGENTS.md` (`MAX_PLAYERS`) |

Criaturas e chefe da Hydra não são citados.
