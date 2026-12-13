# Calendário Instagram - Deriva

Status: rascunho. Nada é publicado ou agendado sem aprovação explícita do dono.
Regras: só conteúdo que existe no jogo hoje; Hydra não tem criaturas (exceto o chefe Ermitão-Guardião); um tema por dia; sem repetir tema em dias seguidos.
Captura: site publicado com `?teste=cinza`, `?teste=hydra` ou `?teste=vesper` (pousa direto no planeta, sem salvar).
Observação: `marketing/metricas.md` e `estilos.md` ainda não existem; ajustar o calendário quando houver dados.

| Data | Dia | Tema | Ideia do vídeo | Status |
|---|---|---|---|---|
| 2026-12-12 | sáb | planetas | Ficha dos três mundos em motion infográfico, sem capturas | briefing (nova versão, pedido do dono) |
| 2026-12-13 | dom | atmosfera | Céu da Hydra: aurora, sol baixo, naves caídas, cinturão | rascunho (vídeo pronto, aguarda revisão) |
| 2026-12-14 | seg | construção | Plataforma, Fabricador Básico, Tanque de algas, cabos de energia | ideia |
| 2026-12-15 | ter | criaturas | Vermes da morte de Cinza: ruído, rachaduras, emboscada | ideia |
| 2026-12-16 | qua | co-op | Até 4 jogadores na mesma plataforma | ideia |
| 2026-12-17 | qui | bastidores | Mundo, música e sons gerados por código | ideia |
| 2026-12-18 | sex | planetas | Vesper: selva brilhante, árvores-cogumelo e frutas | ideia |
| 2026-12-19 | sáb | criaturas | Escorpião de Vesper e minério-mímico | ideia |
| 2026-12-20 | dom | construção | Rede de energia: produtor, cápsula, máquinas | ideia |
| 2026-12-21 | seg | atmosfera | Tempestades: areia, nevasca, esporos | ideia |
| 2026-12-22 | ter | co-op | Descida conjunta e escavação em dupla | ideia |
| 2026-12-23 | qua | novidades | A definir com o dono (só o que já está no jogo) | ideia |
| 2026-12-24 | qui | planetas | Hydra: cemitério de naves e o chefe Ermitão-Guardião | ideia |
| 2026-12-25 | sex | bastidores | Como nasce um planeta (globos, descida, terreno) | ideia |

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
