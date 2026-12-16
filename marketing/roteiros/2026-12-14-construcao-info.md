Tipo de vídeo: só animação

# Roteiro - 2026-12-14 - construção: "Sua energia chega suja."

Status: rascunho. Aprovação do revisor-conteudo: pendente. Aprovação do dono: pendente. Nada é publicado ou agendado sem aprovação explícita do dono.

## 1. Tema, objetivo e duração

- Tema: rede de energia da plataforma, no caminho gerador, cápsula, máquina.
- Objetivo: gerar salvamentos (guia de consulta) e seguidores. É hipótese, ainda sem métricas.
- Formato: vertical 9:16, 1080x1920, 30 fps, 20 s, sem locução.
- Mensagem central (só uma): a energia só serve depois de passar pela cápsula.
- Estilo: skill `motion-flat-infografico`, conforme a entrada do dia em `marketing/estilos.md`.
- Só animação: texto, formas, ícones, linhas e números desenhados para o vídeo.

## 2. Gancho (0-3 s)

- Texto na tela: **Sua energia chega suja.** (4 palavras). Na tela no quadro 10.
- Imagem: o diagrama já no lugar. Painel e gerador (ícones chapados) no alto, cápsula e tanque embaixo a 35% de opacidade. Um fio laranja grosso desce do alto e pulsa 2 vezes, com traços correndo.
- Sem logo, sem "olá". O quadro em 1,5 s serve de capa.

## 3. Cena a cena

| Tempo | Animação a criar | Texto na tela | Áudio |
|---|---|---|---|
| 0-3 s | Ícones em pop (quadro 0). Fio laranja se desenha em 0,5 s e pulsa (14 para 18 px). Cápsula e tanque esmaecidos. | Sua energia chega suja. | Zumbido grave e áspero; um toque por pulso |
| 3-7 s | Topo em destaque: painel (grade 3x2) e gerador (chama e plaquinha "H₂") lado a lado, unindo os fios laranja num só. À direita, contadores de 1 s: painel aos 3,2 s, gerador aos 3,8 s. | **Geradores mandam energia suja** / Painel solar +1,5/s / Gerador +5/s / queima hidrogênio | Clique em cada pop; zumbido áspero |
| 7-10,5 s | Cápsula em destaque. O fio laranja entra nela e, abaixo, sai azul. Medidor enche barra a barra (6 barras). Aos 8,8 s o acumulador entra em pop, preso à cápsula por um fio azul curto. | **A cápsula limpa e guarda** / Cápsula guarda 60 / Cada acumulador +150 | O zumbido fica limpo na troca de cor; clique no acumulador |
| 10,5-12,2 s | O fio certo para a máquina some. Um fio desce direto do gerador ao tanque, contornando a cápsula, e **continua laranja**. O tanque fica cinza, com X vermelho chapado e a etiqueta "sem energia". | **Ligou direto no gerador? Nada.** | Zumbido cai; um baque curto no X |
| 12,2-14 s | O fio errado se apaga ao contrário. O caminho se refaz passando pela cápsula, laranja em cima e azul embaixo. O X some e o tanque acende em azul. | **O fio certo passa pela cápsula** | Zumbido limpo sobe; um toque claro |
| 14-17 s | Os três nós a 100%. O tanque mostra algas e bolhas subindo, gota de água entrando e "O₂" saindo. À direita dele, contador até −0,5/s. Os números de cima continuam visíveis. Parado de 15,5 a 17 s, como quadro-guia. | **Energia limpa liga o tanque** / Tanque de algas −0,5/s / usa água · gera O₂ | Bolhas; zumbido limpo |
| 17-20 s | Círculo azul expande a partir da cápsula (9 quadros), seguido de um círculo escuro. DERIVA em pop; as outras linhas sobem com máscara, em cascata. Tudo parado de 18 a 20 s. | **DERIVA** / Co-op até 4 / Salve para montar sua base. / Siga o perfil. | Nota final sustentada, some em fade |

## 4. CTA e direção de arte

- CTA nos últimos 3 s (17-20 s): "Salve para montar sua base." (17,4 s) e "Siga o perfil." (17,6 s).
- Área segura: tudo entre y=250 e y=1670. Título em y 260-440, no máximo 2 linhas.
- Diagrama fixo: nós à esquerda (x≈300), com geradores em y≈640, cápsula em y≈1010 e tanque em y≈1380. Números e rótulos à direita (x 520-1000).
- Cores: fundo #0B0E17, texto #F2F2F2, rótulos #8A93A6, suja #FF9A1A, limpa #18C8FF, sem energia #FF3B5C. Turquesa #3FE0C5 só em DERIVA.
- Montserrat (OFL). Nada abaixo de 36 px. Unidade "/s" em 60% do número.
- Cada número fica parado por pelo menos 1,5 s depois do contador.
- **Ajuste ao briefing e ao `estilos.md`:** o fio da ligação errada não fica vermelho. No jogo, todo fio que encosta num gerador é laranja (`Wires.ts`). O vermelho vai só no X e na etiqueta "sem energia" do tanque.
- O acumulador aparece com fio, porque só soma se estiver ligado à cápsula.
- Áudio: som sintetizado original, sem música protegida. Se não for produzido, o vídeo sai mudo, com aviso no `.md` do vídeo.

## 5. Legenda

Ligou a máquina direto no gerador? Não vai funcionar.

Em Deriva, o caminho é gerador, cápsula, máquina.
Laranja é energia suja. Azul é energia limpa.
Cada fio custa 1 cabo e alcança até 3 placas.
Qual máquina você ligaria primeiro na sua base?

Hashtags: #deriva #jogoindie #indiegame #gamedevbrasil #sobrevivencia #construcaodebase #coop #jogosbr

## 6. Cenas para o captador-cenas

Sem capturas

## 7. Fatos conferidos no código

| Dado | Fonte |
|---|---|
| Caminho gerador, cápsula, máquina; máquina ligada só no gerador fica sem energia | `src/game/platform/Wires.ts` |
| Fio com gerador numa ponta é laranja; limpo é azul; sem energia é vermelho | `Wires.ts` (`refresh`) |
| Painel solar +1,5/s; gerador +5/s consumindo hidrogênio | `src/game/platform/modules.ts` |
| Cápsula guarda 60; acumulador +150, só quando ligado à rede | `modules.ts`, `src/game/survival/Survival.ts` |
| Tanque de algas −0,5/s, consome água, gera O₂ e um pouco de comida | `modules.ts` |
| Fio custa 1 cabo e alcança no máximo 3 placas | `Wires.ts` (`WIRE_COST`, `WIRE_MAX`) |
| Medidor de 6 barras na cápsula | `AGENTS.md` |
| Co-op até 4 | `src/game/net/NetSession.ts` (`MAX_PLAYERS`) |

A cápsula também gera 0,6/s sozinha. O vídeo não cita esse número nem diz o contrário.
