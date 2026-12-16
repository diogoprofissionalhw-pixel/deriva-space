# Capturas 2026-12-16 - planetas, colagem de papel (roteiro marketing/roteiros/2026-12-16-planetas-colagem.md)

Jogo do código local (`npm run dev`, porta 8080), `?teste=cinza|hydra|vesper`, sem HUD, sem menu e sem som. Cores originais, sem retoque. H1 e V1 são reaproveitadas. Nenhum plano B foi usado.

## Recorte para a moldura

Fotos 1080x1920: recorte de 1080x930 a partir da altura `y`. Fotos 1920x1080 (16:9 alto): recorte de 1255x1080 a partir de `x`. Nada deve ser esticado.

| Arquivo | Tamanho | Recorte | O que mostra | Local | Cena |
|---|---|---|---|---|---|
| P1.png | 1920x1080 | x=332 | Plataforma no espaço sobre o globo de Cinza | Espaço, 650 m do chão de Cinza | 3-5,5 s |
| C1.png | 1920x1080 | x=200 | Cratera grande, horizonte e sol baixo | Cinza | 5,5-7,5 s e leque |
| C2.png | 1920x1080 | x=600 | Buraco cavado, minério à mostra (níquel, pela cor) e picareta na mão | Cinza | 7,5-9,3 s |
| C3.png | 1080x1920 | y=220 | Verme de corpo erguido saindo do chão, com poeira | Cinza | 9,3-12 s |
| C3.mp4 | 1080x1920, 2,0 s, 30 fps | y=220 | O mesmo bote, em velocidade normal | Cinza | 9,3-12 s |
| H1.png | 1080x1920 | y=500 | Aurora sobre a neve, com destroços | Hydra | 12-14 s e leque |
| H2.png | 1080x1920 | y=600 | Baú fechado dentro de uma nave caída | Hydra | 14-15,8 s |
| H3.png | 1080x1920 | y=620 | Nevasca com a nave em silhueta, fora da película | Hydra | 15,8-18,5 s |
| H3.mp4 | 1080x1920, 2,0 s, 30 fps | y=620 | A mesma nevasca, neve no vento | Hydra | 15,8-18,5 s |
| V1.png | 1080x1920 | y=250 | Selva de cogumelos com frutas brilhantes | Vesper | 18,5-20,5 s e leque |
| V2.png | 1920x1080 | x=600 | Cabo do gancho preso numa fruta solta do talo, lançador visível | Vesper | 20,5-22,3 s |
| V3.png | 1080x1920 | y=540 | Escorpião numa sala de caverna, sem a boca no quadro | Vesper | 22,3-25 s |

## Como foram feitas

Script próprio em `marketing/trabalho/colagem/run.mjs` e cenas `.mjs` ao lado (o `capturar-cenas.mjs` esconde a mão e não faz ações). A câmera é posta por script, e o ar e a saúde ficam cheios durante os takes.

- P1: decolagem pelo próprio jogo (`takeoff`), plataforma levada por `nav.moveTo`, câmera livre fora do convés.
- C1: câmera a 5 m do chão, mais alta que os olhos de um jogador em pé.
- C2: picareta colocada no inventário de teste; buraco cavado com os golpes da própria ferramenta.
- C3: **diferente do roteiro**, o bote não foi provocado com barulho. Uma minhoca foi posta no ponto e acionada com o plano de bote do próprio jogo, e as outras duas ficaram surdas. A animação é a do jogo.
- H3: tempestade do próprio jogo, ligada direto na fase de nevasca e mantida em 70% da força.
- V2: gancho disparado pelo jogo, com o jogo pausado no instante em que a fruta vinha pelo cabo.
- H1: `marketing/cenas/2026-12-13-atmosfera/aurora-f.png`. V1: `marketing/cenas/2026-12-12-planetas/C-vesper-selva-foto.png`.
