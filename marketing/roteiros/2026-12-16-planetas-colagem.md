# Roteiro - 2026-12-16 - planetas, colagem de papel com capturas

Tipo de vídeo: com cenas do jogo

Slug: `2026-12-16-planetas-colagem`. Status: rascunho. Aprovação do revisor-conteudo: pendente. Aprovação do dono: pendente. Nada é publicado nem agendado sem aprovação explícita do dono.

## 1. Tema, objetivo e duração

- Tema: "Três mundos, três regras." Caderno de campo de um sobrevivente: como funciona Cinza, Hydra e Vesper.
- Objetivo: salvamentos (vira guia), comentários (qual mundo primeiro) e seguidores. Ainda sem métricas, então é hipótese.
- Duração: 28 s. Vertical 9:16, 1080x1920, sem locução. Desenhos a 12 por segundo, saída a 24 fps.
- Skill: `motion-colagem-papel` (pedida pelo dono), aplicada como na seção "2026-12-16" de `marketing/estilos.md`, que vale para cores, fontes, posições, tremido e transições.

## 2. Gancho (0-3 s)

- Texto na tela: **TRÊS MUNDOS, / TRÊS REGRAS.** (letras recortadas, completo até 1,0 s).
- Imagem: a capa kraft do caderno abre e três fotos reais caem em leque (Cinza, Hydra, Vesper).
- Sem logo e sem "olá".

## 3. Cena a cena

Os três mundos usam o mesmo layout e a mesma ordem: 1. o ar, 2. o que você faz, 3. o que ameaça. As tiras se acumulam na página. As letras entre colchetes são as capturas da seção 6.

| Tempo | Imagem | Texto na tela | Áudio |
|---|---|---|---|
| 0-3 s | Caderno abre; três fotos caem em leque [C1, H1, V1] | TRÊS MUNDOS, TRÊS REGRAS. | Folha virando, três "tocs" de papel |
| 3-5,5 s | Foto da plataforma chegando ao planeta [P1]; seta à mão para baixo | Voe até perto. / O planeta puxa você. | Papel deslizando, cliques de máquina de escrever |
| 5,5-7,5 s | Página 1: carimbo CINZA; chão com crateras [C1] | Sem ar: 60 s de traje* (nota pequena) | Carimbo, cliques |
| 7,5-9,3 s | Foto colada por cima: escavação [C2]; seta para o buraco | Cave para achar metais | Papel, cliques |
| 9,3-12 s | Foto por cima: verme saindo do chão [C3]; círculo largo | Vermes caçam pelo barulho. Agache. | Papel, cliques; rasgo no fim |
| 12-14 s | Página 2: carimbo HYDRA; aurora sobre a neve [H1] | -55 °C, 100 s de traje* | Carimbo, cliques |
| 14-15,8 s | Foto por cima: baú dentro da nave [H2]; seta para o baú | Saqueie os baús das naves caídas | Papel, cliques |
| 15,8-18,5 s | Foto por cima: nevasca [H3] | Nevasca: procure abrigo | Papel, cliques; rasgo no fim |
| 18,5-20,5 s | Página 3: carimbo VESPER; selva de cogumelos [V1] | Ar respirável, 24 °C | Carimbo, cliques |
| 20,5-22,3 s | Foto por cima: gancho puxando fruta [V2]; seta para a fruta | Puxe frutas com o gancho | Papel, cliques |
| 22,3-25 s | Foto por cima: escorpião na caverna [V3] | Tempestade de esporos. Escorpiões nas cavernas. | Papel, cliques; folha kraft no fim |
| 25-28 s | Fecho: as três fotos em leque [C1, H1, V1]; rabisco turquesa sob o título | DERIVA / Co-op até 4 / Qual você encara primeiro? Salve. | Três "tocs" leves e silêncio |

\* Nota em tira própria, logo abaixo da 1ª tira, em Cinza e Hydra: "traje básico, fora da película de oxigênio" (36 px ou mais).

Áudio: só sons de papel sintetizados e originais, em volume baixo, ou trilha muda. Sem trilha de terceiros. Avisar no `.md` do vídeo.

Mudança em relação ao briefing: a 3ª tira de Vesper era "Cuidado: escorpiões e esporos". No jogo, o escorpião só existe dentro das cavernas e os esporos vêm em tempestade. O novo texto diz onde está cada ameaça.

## 4. Mensagem central e CTA

- Mensagem central: cada mundo tem sua própria regra de sobrevivência.
- CTA (25,9-28 s): "Qual você encara primeiro? Salve."

## 5. Legenda e hashtags

Três mundos. Cada um mata de um jeito.

Em Cinza, o barulho chama os vermes. Em Hydra, o frio cobra caro entre as naves caídas. Em Vesper dá para respirar, mas não para relaxar.
Salve este guia para o próximo pouso. Qual mundo você encara primeiro?

Hashtags: #deriva #jogoindie #indiegame #gamedevbrasil #sobrevivencia #exploracaoespacial #jogosbr #ficcaocientifica #coop

## 6. Lista de cenas para o captador-cenas

### Regras gerais

- Código local (`npm run dev`) com `?teste=cinza`, `?teste=hydra` ou `?teste=vesper`, ou o site publicado. 1080x1920, sem HUD, sem menu, avisos ou erros.
- Salvar em `marketing/cenas/2026-12-16-planetas-colagem/`, com o código da cena no nome (ex.: `C1.png`).
- A foto entra numa moldura quase quadrada (cerca de 860x740). Deixar o assunto inteiro dentro de um recorte de 1080x930 do quadro vertical, sem esticar. Informar no LEIAME a altura (y) do recorte de cada foto.
- Cores originais do jogo. Nada simulado, desenhado ou retocado.
- Fotos paradas são o padrão. C3 e H3 pedem também clipe de até 2 s, em velocidade normal.
- `marketing/scripts/capturar-cenas.mjs` posiciona a câmera, mas esconde a mão e não faz ações. Para C2, C3, H3, V2 e V3, usar os recursos do próprio jogo via `window.__game` na partida de teste (que não salva). Não alterar arquivos do jogo.
- Capturar as fotos de tempo limpo logo após pousar, antes de qualquer tempestade.

### Cenas

| Código | Planeta | O que capturar | Reaproveitamento e cuidados | Se não der |
|---|---|---|---|---|
| P1 | Cinza | Plataforma no espaço, sobre o globo do planeta, chegando ou descendo: convés e planeta no mesmo quadro | O `?teste=` começa pousado. Decolar (P no leme) e fotografar lá em cima, ou voar até o planeta num jogo novo | Plataforma recém-pousada vista de fora, e avisar: a tira continua, sem a seta para o planeta |
| C1 | Cinza | Chão cinza com crateras bem visíveis e horizonte, fora da película | `2026-12-12-planetas/A-cinza-giro-foto.png` só serve de reserva: as crateras quase não aparecem | Usar a reserva |
| C2 | Cinza | Buraco cavado com a picareta, com o minério à mostra ou os pontos brilhantes em cima; a picareta na mão, se couber | A partida de teste não vem com a picareta: colocá-la no inventário de teste. Cavar mais de 14 m além da borda da área de pouso | Buraco com os pontos brilhando, sem a picareta (texto igual) |
| C3 | Cinza | Verme saindo do chão, de corpo erguido, a uma distância em que caiba inteiro. Foto e clipe de até 2 s | O verme vem pelo som: gerar barulho longe da plataforma (mais de 40 m) e repetir até sair | Cratera aberta pelo verme ou rachaduras e gêiseres; a tira vira "O barulho atrai vermes. Agache." |
| H1 | Hydra | Aurora sobre a neve, com destroços | Reaproveitar `2026-12-13-atmosfera/aurora-f.png` ou `2026-12-12-planetas/B-hydra-destrocos-foto.png` | Já existe |
| H2 | Hydra | Interior de cargueiro ou nave pequena com um baú em destaque, legível | O interior é escuro; a lanterna do capacete acende sozinha. Sem corpos congelados no quadro. Nunca o cofre do chefe (porão HX-2, caixas douradas, luzes âmbar) | Exterior da nave caída; a tira vira "Explore as naves caídas" |
| H3 | Hydra | Nevasca, fora da película, com neve no vento e uma silhueta de nave ainda visível. Foto e clipe de até 2 s | Disparar a tempestade do próprio jogo (`__game.weather`); a força total leva cerca de 8 s | Neve aberta sem tempestade; a tira vira "Frio de matar. Cuide do ar." |
| V1 | Vesper | Selva de cogumelos com frutas brilhantes | Reaproveitar `2026-12-12-planetas/C-vesper-selva-foto.png` | Já existe |
| V2 | Vesper | Cabo do gancho preso numa fruta, sendo puxada, com o lançador visível | O script de câmera esconde a mão: deixar o gancho selecionado nesta cena | Gancho apontado para a fruta, antes do disparo (texto igual) |
| V3 | Vesper | Escorpião dentro de uma sala de caverna, visível à luz da lanterna | Fotografar de dentro, sem a boca da caverna no quadro | Tempestade de esporos; a tira vira "Tempestade de esporos: procure abrigo" |

Em todas as cenas da Hydra: fora da película de oxigênio, sem o chefe nem qualquer criatura. Em nenhuma cena: entrada de caverna.

Se algum momento não sair, o captador avisa qual alternativa usou, e o texto muda junto com a imagem.

## 7. Fatos usados (conferidos no código em 2026-12-13)

- Traje fora da película: 60 s; Hydra consome 0,6 (100 s); Vesper consome 0, ar respirável. Temperaturas -55 e 24 °C (`src/game/world/planets.ts`, `src/game/survival/Survival.ts`).
- Planeta puxa a plataforma abaixo de 350 m; descida automática a 100 m (`src/game/world/Navigation.ts`, `Descent.ts`).
- Minérios enterrados (`oreVeins.ts`); vermes caçam pelo som e [C] agacha (`Worms.ts`).
- Baús nas naves (`shipwrecks.ts`); nevasca e esporos (`Weather.ts`).
- Frutas puxadas com o gancho (`Surface.ts`); escorpiões criados só nas cavernas de Vesper (`Creatures.ts`).
- Co-op até 4 (`MAX_PLAYERS`, `src/game/net/NetSession.ts`).
