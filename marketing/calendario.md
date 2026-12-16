# Calendário Instagram - Deriva

Status: rascunho. Nada é publicado ou agendado sem aprovação explícita do dono.
Regras: só conteúdo que existe no jogo hoje; Hydra não tem criaturas (exceto o chefe Ermitão-Guardião); um tema por dia; sem repetir tema em dias seguidos.
Captura: site publicado com `?teste=cinza`, `?teste=hydra` ou `?teste=vesper` (pousa direto no planeta, sem salvar).
Observação: `marketing/metricas.md` e `estilos.md` ainda não existem; ajustar o calendário quando houver dados.

| Data | Dia | Tema | Ideia do vídeo | Status |
|---|---|---|---|---|
| 2026-12-12 | sáb | planetas | Ficha dos três mundos em motion infográfico, sem capturas | briefing (nova versão, pedido do dono) |
| 2026-12-13 | dom | atmosfera | Céu da Hydra: aurora, sol baixo, naves caídas, cinturão | rascunho (vídeo pronto, aguarda revisão) |
| 2026-12-14 | seg | construção | "A energia chega suja": painel, cápsula e máquina explicados em animação, sem capturas | briefing (pedido do dono) |
| 2026-12-15 | ter | criaturas | "Em Cinza, o chão escuta": como os vermes caçam, em colagem de papel animada, sem capturas | briefing (pedido do dono; data proposta) |
| 2026-12-16 | qua | planetas | Como funciona cada mundo, em colagem de papel com capturas (co-op segue em 22) | briefing (pedido do dono; data proposta) |
| 2026-12-17 | qui | bastidores | Mundo, música e sons gerados por código | ideia |
| 2026-12-18 | sex | planetas | Vesper: selva brilhante, árvores-cogumelo e frutas | ideia |
| 2026-12-19 | sáb | criaturas | Escorpião de Vesper e minério-mímico | ideia |
| 2026-12-20 | dom | construção | Rede de energia: produtor, cápsula, máquinas | ideia |
| 2026-12-21 | seg | atmosfera | Tempestades: areia, nevasca, esporos | ideia |
| 2026-12-22 | ter | co-op | Descida conjunta e escavação em dupla | ideia |
| 2026-12-23 | qua | novidades | A definir com o dono (só o que já está no jogo) | ideia |
| 2026-12-24 | qui | planetas | Hydra: cemitério de naves e o chefe Ermitão-Guardião | ideia |
| 2026-12-25 | sex | bastidores | Como nasce um planeta (globos, descida, terreno) | ideia |

## 2026-12-15 - criaturas, colagem de papel só animação (slug: 2026-12-15-vermes-colagem)

Tipo de vídeo: só animação

Pedido do dono (palavra por palavra): "Precisamos de um Vídeo do Deriva com animações sem capturas de tela usando a skill motion-colagem-papel"

- Tema: criaturas (vermes da morte de Cinza). Vizinhos: construção (14) e planetas (16), sem repetição. A data é proposta.
- Título de trabalho: "Em Cinza, o chão escuta."
- Ângulo: guia de sobrevivência em recortes de papel. O astronauta anda na superfície, o verme cego ouve por baixo, e o público aprende o que faz barulho e como escapar.
- Objetivo: gerar salvamentos (vira guia), comentários ("você correria ou agacharia?") e seguidores. Sem métricas ainda (0 posts), então é hipótese.

### Briefing ao roteirista

Tipo de vídeo: só animação

- **Skill obrigatória: `motion-colagem-papel`** (pedida pelo dono; não trocar). O produtor deve chamar a skill de fato. O analista-skills-video não escolhe outra, só adapta e registra em `estilos.md`.
- **Sem nenhuma captura de tela do jogo**, nova ou antiga: nada de prints, gravações, imagens de `marketing/cenas/`, renders, modelos 3D ou ícones tirados do jogo. O captador-cenas não é necessário. Todas as figuras são recortes desenhados ou gerados para este vídeo (astronauta, verme, plataforma, chão, sinalizador, bota). As regras de fotos e de "não desenhar criaturas" do vídeo de 16 não valem aqui.
- Os recortes são ilustração, não imitação da tela do jogo. O verme é enorme, segmentado, sem olhos, com a boca que abre em pétalas. Não mostrar HUD nem menus inventados como se fossem do jogo.
- Formato: vertical 9:16, 1080x1920, 20 a 25 s, sem locução. Conteúdo importante entre y=250 e y=1670. Desenhos a 12 por segundo com saída a 24 fps.
- Visual: um corte do terreno em camadas de papel (céu preto, chão cinza, subsolo), mantido no mesmo lugar do começo ao fim. O astronauta fica em cima e o verme embaixo. Ondas de barulho são anéis de papel que descem do pé até o verme: nenhum parado, pequeno agachado, grande correndo.
- Uma ideia por cena, título de até 7 palavras, texto parado ao menos 2 s, sempre sobre tira de papel lisa. Falar como quem joga.
- Áudio: sons de papel sintetizados e originais ou trilha muda (avisar no `.md` do vídeo). Fontes e texturas com licença livre ou geradas.

| Tempo | Cena | Texto na tela | Animação |
|---|---|---|---|
| 0-3 s | Gancho | "Em Cinza, o chão escuta." | passo do astronauta, anel desce, o verme vira a cabeça |
| 3-7 s | O perigo | "Três vermes cegos caçam pelo barulho." | o corte do chão revela dois vermes e um maior |
| 7-12 s | Barulho | "Correr chama. Agachar quase esconde." / "Parado: silêncio." | três anéis de tamanhos diferentes |
| 12-16 s | O bote | "Chão rachou? Saia daí." | rasgos no papel, o verme irrompe em arco e mergulha |
| 16-20 s | Truques | "Sinalizador serve de isca." / "Perto da nave, não ouvem." | o anel parte do sinalizador; o astronauta chega à plataforma |
| 20-23 s | Fecho | "DERIVA" / "Co-op até 4" / "Você corre ou agacha?" | folha kraft, letras recortadas |

Fatos e fonte (conferidos no código em 2026-12-13):

- Em Cinza andam três vermes: dois normais e um rei, maior; são cegos e caçam pelo barulho (`src/game/world/Worms.ts`).
- Barulho dos passos: parado 0, agachado 0,12, andando 0,5, correndo 1. [C] agacha (`Worms.ts`, `src/game/player/Player.ts`).
- Antes do bote o chão racha e cospe terra, e dá tempo de fugir (`Worms.ts`).
- O sinalizador queimando faz barulho e serve de isca. Ele é feito na Bancada de Expedição (`Worms.ts`, `AGENTS.md`).
- Dentro das cavernas e perto da plataforma não se é ouvido. Perto da plataforma os vermes também não saem do chão (`Worms.ts`).
- Se couber: a Bota Abafadora, feita com o tímpano de um verme abatido, deixa os passos 70% mais silenciosos (`src/game/resources/items.ts`, `src/game/crafting/recipes.ts`).
- Co-op até 4 (`MAX_PLAYERS`, `src/game/net/NetSession.ts`).

Não fazer:

- Não dizer que agachar ou ficar na nave deixa o jogador invencível. Agachado ainda faz um pouco de barulho.
- Não mostrar entradas de caverna, não citar Hydra nem criaturas de lá, não inventar data, preço ou plataformas.
- Não mostrar sangue nem pessoa sendo engolida.
- Legenda: primeira linha forte, 2 a 4 linhas, terminando na pergunta; 5 a 10 hashtags.

- Aprovação do revisor-conteudo: pendente. Aprovação do dono: pendente. Nada publicado nem agendado.

## 2026-12-16 - planetas, colagem de papel com capturas (slug: 2026-12-16-planetas-colagem)

Tipo de vídeo: com cenas do jogo

Pedido do dono (palavra por palavra): "Preciso de um vídeo usando o motion-colagem-papel para fazer um vídeo do deriva com capturas de telas explicando como funciona cada mundo"

- Tema: planetas. Vizinhos: criaturas (15) e bastidores (17), sem repetição. A data é proposta; o dono pode antecipar, desde que não saia colado a outro vídeo de planetas.
- Título de trabalho: "Três mundos, três regras."
- Ângulo: caderno de campo de um sobrevivente. Cada mundo é uma página, com fotos do jogo coladas e três anotações: o ar, o que você faz lá, o que te ameaça.
- Objetivo: gerar salvamentos (vira guia), comentários (qual mundo primeiro) e seguidores. Sem métricas ainda, então é hipótese.

### Briefing ao roteirista

Tipo de vídeo: com cenas do jogo

- **Skill obrigatória: `motion-colagem-papel`** (pedida pelo dono; não trocar). O produtor deve chamar a skill de fato. O analista-skills-video não escolhe outra, só adapta e registra em `estilos.md`.
- Formato: vertical 9:16, 1080x1920, 25 a 30 s, sem locução. Conteúdo importante entre y=250 e y=1670. Desenhos a 12 por segundo com saída a 24 fps (cada desenho duplicado).
- Imagem principal: capturas reais do jogo como fotos com borda irregular, fita adesiva e sombra, grandes (ao menos 60% da largura). Papel, carimbos, setas e rabiscos só emolduram; não desenhar planetas, criaturas ou itens no lugar de uma captura, nem redesenhar o jogo.
- Cor: papel kraft ou reciclado de fundo, com uma cor de apoio por mundo (Cinza grafite, Hydra azul petróleo, Vesper ameixa). Não alterar as cores das capturas a ponto de descaracterizar o jogo.
- Os três mundos usam o mesmo layout e a mesma ordem de anotações. Título de até 7 palavras, no máximo 3 anotações curtas por mundo, cada texto parado ao menos 2 s, sempre sobre tira de papel lisa. Falar como quem joga.
- Áudio: som de papel sintetizado original ou trilha muda (avisar no `.md` do vídeo). Fontes e texturas com licença livre ou geradas.

| Tempo | Cena | Texto na tela | Capturas a fazer |
|---|---|---|---|
| 0-3 s | Gancho: caderno abre, três fotos caem | "Três mundos, três regras." | uma foto de cada planeta |
| 3-5,5 s | Como chegar | "Voe até perto. O planeta puxa você." | plataforma chegando sobre um planeta ou descendo |
| 5,5-12 s | Cinza, lua rochosa | "Sem ar: 60 s de traje*" / "Cave para achar metais" / "Vermes caçam pelo barulho. Agache." | chão com crateras; escavação com a picareta; verme saindo do chão |
| 12-18,5 s | Hydra, mundo gelado | "-55 °C, 100 s de traje*" / "Saqueie os baús das naves caídas" / "Nevasca: procure abrigo" | céu com aurora; interior de nave com baú; nevasca |
| 18,5-25 s | Vesper, selva alienígena | "Ar respirável, 24 °C" / "Puxe frutas com o gancho" / "Cuidado: escorpiões e esporos" | selva de cogumelos; gancho puxando fruta; escorpião |
| 25-28 s | Fecho | "DERIVA" / "Co-op até 4" / "Qual você encara primeiro? Salve." | as três fotos lado a lado |

\* "traje básico, fora da película de oxigênio", em letra pequena, mas legível (36 px ou mais).

Captura: site publicado com `?teste=cinza`, `?teste=hydra` e `?teste=vesper`; chegada ao planeta a partir de um jogo novo. As cenas em `marketing/cenas/2026-12-12-planetas/` podem ser reaproveitadas se servirem. Se um momento não der para capturar (verme, escorpião, nevasca), o captador avisa e o texto muda junto com a imagem; nada é simulado.

Fatos e fonte (conferidos no código em 2026-12-13):

- Ar do traje fora da película: 60 s; Cinza consumo 1, Hydra 0,6 (cerca de 100 s), Vesper 0, respirável (`planets.ts`, `survival/Survival.ts`).
- Temperatura do ar: Cinza -40, Hydra -55, Vesper 24 °C. Gravidade, se couber: 0,3 g, 0,8 g, 1,0 g (`planets.ts`, `ui/StarMap.ts`).
- A menos de 350 m o planeta puxa a plataforma; a 100 m a descida é automática (`world/Navigation.ts`, `world/Descent.ts`).
- Minérios ficam enterrados e saem cavando; pontos brilhando no chão dão a pista (`world/oreVeins.ts`). Cinza: ferro, níquel, cristal.
- Vermes de Cinza são cegos e caçam pelo som; [C] agacha e faz menos barulho (`world/Worms.ts`).
- Baús nas naves de Hydra (`world/shipwrecks.ts`); nevasca e esporos machucam quem está sem abrigo (`world/Weather.ts`).
- Frutas penduradas nos pés de cogumelo, puxadas com o gancho (`world/Surface.ts`); escorpião patrulha Vesper (`world/Creatures.ts`).
- Co-op até 4 (`MAX_PLAYERS`, `net/NetSession.ts`).

Não fazer:

- Não mostrar nem citar criaturas na Hydra, incluindo o chefe (fica para o vídeo de 24) e o cofre dele.
- Não dizer que há lagos escorregadios, não mostrar entradas de caverna (são escondidas de propósito) e não inventar data, preço ou plataformas.
- Não tremer demais nem encher a tela de recortes: a captura é o que importa.
- Legenda: primeira linha forte, 2 a 4 linhas, terminando na pergunta sobre o mundo; 5 a 10 hashtags.

- Aprovação do revisor-conteudo: pendente. Aprovação do dono: pendente. Nada publicado nem agendado.

## 2026-12-14 - construção, só animação (slug: 2026-12-14-construcao-info)

Tipo de vídeo: só animação

Pedido do dono (2026-12-12): "Quero um vídeo do Deriva sem capturas de tela, só com informações e animações, usando a skill de motion."

- Tema: construção (rede de energia da plataforma). Vizinhos no calendário: atmosfera (13) e criaturas (15), sem repetição. O tema planetas sem capturas já tem vídeo (`videos/2026-12-12-planetas-info.mp4`), por isso este é um assunto novo.
- Título de trabalho: "Sua energia chega suja."
- Ângulo: um diagrama animado que mostra o caminho gerador, cápsula, máquina, a regra que o jogador precisa entender para a base funcionar.
- Objetivo: gerar salvamentos (vira guia de consulta) e seguidores. Sem métricas ainda (0 posts), então é hipótese.

### Briefing ao roteirista

Tipo de vídeo: só animação

- **Sem nenhuma captura de tela do jogo**, nova ou antiga: nada de prints, gravações, imagens de `marketing/cenas/`, renders ou modelos 3D do jogo. Só texto, formas, ícones, linhas e números desenhados para o vídeo. O captador-cenas não é necessário.
- Formato: vertical 9:16, 1080x1920, 30 fps, 18 a 22 s, sem locução. Conteúdo importante entre y=250 e y=1670.
- Estilo: usar de fato uma skill `motion-*`. Sugestão: `motion-flat-infografico` em fundo escuro; o analista-skills-video decide e registra em `estilos.md`.
- Imagem principal: um diagrama que se monta aos poucos, sempre no mesmo lugar (painel, cápsula, máquina), com a energia correndo pelos fios. Cores do jogo: laranja = suja, azul = limpa, vermelho = sem energia.
- Uma ideia por cena, título de até 7 palavras, tempo para ler cada número. Falar como quem joga, sem jargão.
- Ordem sugerida:
  1. Gancho (0-3 s): "Sua energia chega suja." Fio laranja pulsando.
  2. Geradores: Painel solar +1,5/s. Gerador +5/s, queima hidrogênio.
  3. Cápsula: a energia passa por ela, o fio fica azul. Guarda 60; cada acumulador soma +150.
  4. O erro: máquina ligada direto no gerador não funciona. Fio vermelho na ligação errada, depois corrigido (painel, cápsula, máquina).
  5. Exemplo de máquina: Tanque de algas gasta 0,5 de energia/s, consome água e produz oxigênio.
  6. Fecho (últimos 3 s): "DERIVA" · "Co-op até 4" · "Salve para montar sua base. Siga o perfil."
- Legenda: primeira linha forte, 2 a 4 linhas, pergunta no fim; 5 a 10 hashtags.

Fatos e fonte (conferidos no código em 2026-12-12):

- Caminho gerador, cápsula, máquina; máquina só num gerador fica sem energia; cores laranja, azul e vermelho (`src/game/platform/Wires.ts`).
- Painel solar 1,5/s; gerador 5/s consumindo hidrogênio; cápsula guarda 60; acumulador +150; Tanque de algas -0,5/s, consome água, gera O₂ e um pouco de comida (`src/game/platform/modules.ts`).
- Se couber: cada fio custa 1 cabo e alcança no máximo 3 placas (`Wires.ts`).
- Co-op até 4 (`MAX_PLAYERS`, `src/game/net/NetSession.ts`).

Não fazer:

- Não dizer que a cápsula não gera energia (ela gera 0,6/s sozinha), nem que a máquina só liga com painel.
- Não afirmar que o painel depende de sol ou de dia e noite.
- Não inventar data de lançamento, preço, plataformas ou recursos; não citar criaturas da Hydra.
- Não usar logo, fonte, ícone ou música sem direito de uso. Áudio: som sintetizado original ou trilha muda (avisar no `.md` do vídeo).

- Aprovação do revisor-conteudo: pendente. Aprovação do dono: pendente. Nada publicado nem agendado.

## 2026-12-12 - planetas, versão sem capturas (slug: 2026-12-12-planetas-info)

Vídeo do dia. Substitui, como candidato do dia, a versão com cenas capturadas (abaixo), que fica guardada e não foi publicada. Não sobrescrever os arquivos dela.

- Tema: planetas. Amanhã é atmosfera, sem repetição em dias seguidos.
- Título de trabalho e ângulo: "Três mundos. Qual você encara primeiro?" Ficha de sobrevivência comparando Cinza, Hydra e Vesper só com dados do jogo.
- Objetivo: apresentar o Deriva e gerar salvamentos, comentários (escolha de planeta) e seguidores. Sem métricas ainda (0 posts), então é hipótese.
- Restrição do dono: **sem capturas de tela**. Nada de prints, gravações do jogo, cenas capturadas, imagens de `marketing/cenas/`, renders ou modelos 3D do jogo. Só texto, tipografia, formas, ícones e gráficos animados desenhados para o vídeo. Neste vídeo, isso vale no lugar da regra "só cenas reais do jogo" do produtor-video; o captador-cenas não é necessário.

### Briefing ao roteirista

- Formato: vertical 9:16, 1080x1920, 30 fps, 18 a 22 s, sem locução. Conteúdo importante entre y=250 e y=1670.
- Estilo sugerido: skill `motion-flat-infografico` (o analista-skills-video confirma e registra em `estilos.md`; o produtor deve chamar a skill de fato). Adaptar a paleta a fundo escuro de espaço: Cinza em cinza-claro, Hydra em azul-gelo, Vesper em roxo/magenta com turquesa. Planetas como círculos chapados.
- Coluna "cena do jogo a capturar" do roteiro: trocar por "elementos gráficos". Sem lista de cenas para captura.
- Uma cartela por ideia, até ~7 palavras no título; números grandes. Os três planetas usam o mesmo layout e a mesma ordem de dados, para comparar.
- Mensagem central: três mundos, três jeitos de sobreviver.

| Tempo | Cena | Texto na tela | Animação |
|---|---|---|---|
| 0-3 s | Gancho | "Qual planeta te mata primeiro?" | três círculos entram em cascata |
| 3-7,5 s | Cinza, lua rochosa | 0,3 g · -40 °C · ar no traje: 60 s · "Vermes caçam pelo seu barulho" | ondas de som sob o chão |
| 7,5-12 s | Hydra, mundo gelado | 0,8 g · -55 °C · ar no traje: 100 s · "Nevasca e naves caídas" | neve em formas simples, silhuetas geométricas de casco |
| 12-16,5 s | Vesper, selva alienígena | 1,0 g · 24 °C · ar respirável · "Frutos brilham. Esporos entopem o filtro." | pontos luminosos e partículas |
| 16,5-20 s | Fecho | "DERIVA" · "Co-op até 4" · "Qual você escolhe? Siga o perfil" | barras comparando gravidade, depois título |

Fatos e fonte (conferidos no código em 2026-12-12):

- Gravidade, como o mapa do jogo mostra: 0,3 g, 0,8 g, 1,0 g (`src/game/world/planets.ts`, `src/game/ui/StarMap.ts`).
- Temperatura do ar fora da película: -40, -55 e 24 °C (`planets.ts`).
- Ar: traje básico, fora da película: 60 s em Cinza, cerca de 100 s em Hydra (consumo 0,6), respirável em Vesper (`planets.ts`, `src/game/survival/Survival.ts`). Deixar "traje básico" legível em letra pequena.
- Tempestades: areia em Cinza, nevasca em Hydra, esporos em Vesper (`src/game/world/Weather.ts`).
- Minérios enterrados, se couber uma linha: Cinza ferro, níquel, cristal; Hydra gelo, hidrogênio, cristal, níquel; Vesper cristal, núcleo, ferro (`planets.ts`).
- Co-op até 4 (`MAX_PLAYERS` em `src/game/net/NetSession.ts`); vermes de Cinza e frutos de Vesper (`AGENTS.md`).

Não fazer:

- Não citar criaturas nem o chefe na Hydra.
- Não inventar números, data de lançamento, preço, plataformas ou recursos; não comparar "perigo" com nota ou porcentagem.
- Não usar logo, fonte, ícone ou música sem direito de uso. Áudio: som sintetizado original ou trilha muda (avisar no `.md` do vídeo).
- Legenda: primeira linha forte, 2 a 4 linhas, terminando na pergunta sobre o planeta; 5 a 10 hashtags.

- Aprovação do revisor-conteudo: pendente. Aprovação do dono: pendente. Nada publicado nem agendado.

## 2026-12-12 - planetas, versão com capturas (slug: 2026-12-12-planetas) - guardada

- Ângulo: "Três mundos, uma plataforma à deriva". Primeiro contato visual com o jogo, um planeta por corte.
- Objetivo: apresentar o Deriva e fazer o público seguir o perfil (prioridade: seguidores e salvamentos).
- Briefing ao roteirista: ver resposta do coordenador (resumo abaixo).
  - Vídeo vertical 9:16, 15 a 20 s, sem diálogo, texto curto na tela.
  - Gancho (0-2 s): plataforma descendo sobre um planeta. Três cortes de ~4 s: Cinza (poeira, crateras), Hydra (neve, aurora), Vesper (selva brilhante). Fecho (3 s): título "DERIVA" + "co-op até 4 jogadores".
  - Não mostrar criaturas na Hydra nem prometer o que não existe.
- Aprovação do revisor-conteudo: pendente. Aprovação do dono: pendente.
