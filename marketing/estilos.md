# Estilos de vídeo do Deriva

Registro de estilo por vídeo. "Funcionou" só com dados ou avaliação do dono.

## 2026-12-12 · planetas · "Três mundos, uma plataforma à deriva"

- Slug: 2026-12-12-planetas
- Tema: Cinza, Hydra e Vesper; gancho "Você está à deriva."; fecho com título DERIVA, tagline e CTA "Siga o perfil".
- Skill de motion: motion-tipografia-cinetica (versão contida)
- Histórico: a primeira escolha do dia foi "Cinematográfico sóbrio (ffmpeg)", feita quando nenhuma skill `motion-*` estava disponível. Foi substituída agora que as skills existem. A grade de cor por planeta e os cortes secos daquele plano continuam, porque são tratamento das cenas e não do texto.
- Motivo: o vídeo tem pouco texto e é feito de blocos curtos (gancho de 4 palavras, nomes dos planetas, DERIVA, tagline, CTA), que é o uso da skill. Na versão contida, o texto vira acabamento por cima das cenas reais, sem fundo sólido e sem efeitos chamativos. Candidata avaliada e descartada como principal: motion-minimal-corporativo. Os movimentos calmos dela combinam com o clima, mas ela pede fundo claro, 40% da tela vazia, texto alinhado à esquerda e "cortina branca", com cara de institucional, e o gancho de reels perde força.
- Adaptação da skill: o fundo é a cena do jogo, não uma cor sólida. Fica fora o que a skill tem de enérgico: sem queda com quique, sem giro de 90°, overshoot fraco, shake só uma vez. Uma única cor de destaque.
- Orientações ao produtor-video:
  - Paleta: texto #F2F2F2; destaque único turquesa #3FE0C5, só em "DERIVA." do gancho e no título DERIVA do fecho. Para garantir leitura, um degradê escuro #0B0E17 a 40-50% atrás da faixa de texto e sombra suave (0 2 px 12 px, preto a 60%). Sem glow, sem neon, sem glitch. A grade das cenas continua: Cinza fria e acinzentada, Hydra azul-esverdeada, Vesper roxo com turquesa.
  - Tipografia: só uma família, Bebas Neue (OFL), tudo em maiúsculas, com tracking de +8 a +12% para dar ar e solidão. Tamanhos em 1080 de largura: gancho 110 px; CINZA/HYDRA/VESPER 180 px; DERIVA 220 px (palavra-chave, 1,3x); EXPLORE./CONSTRUA./SOBREVIVA. 100 px, empilhadas uma por linha; CO-OP ATÉ 4 JOGADORES 92 px; SIGA O PERFIL 90 px. Mínimo de 90 px. Conferir acentos (Ê, Á, À, É) no render.
  - Área segura: nenhum texto nos 150 px de cima nem nos 250 px de baixo. Na prática, use a faixa da skill, y=250 a y=1670. Gancho centralizado (y≈960). Nomes dos planetas no terço inferior (linha de base y≈1500), para deixar livres o céu da Hydra (aurora) e as copas de Vesper. DERIVA centralizado; SIGA O PERFIL com linha de base em y≈1620, acima do limite de 1670 e sem encostar nas linhas do fecho.
  - Ritmo (sem narração): 0,35-0,5 s por palavra e 0,6 s de pausa na pontuação. Entradas sincronizadas com os acentos do áudio ambiente. Cada nome de planeta entra 6 quadros depois do corte, fica cerca de 3 s e sai em 5 quadros antes do corte seguinte. Fecho: DERIVA 14-15,5 s; EXPLORE./CONSTRUA./SOBREVIVA. em cascata de 0,2 s, 15,5-16,6 s; CO-OP ATÉ 4 JOGADORES 16,6-17,8 s; SIGA O PERFIL 15-18 s. A frase "Explore. Construa. Sobreviva." numa linha só não cabe a 90 px ou mais, por isso fica empilhada.
  - Entradas (alternadas, nunca a mesma 3 vezes seguidas): gancho com digitação letra a letra (2 quadros por letra; o tom de "registro de bordo" ajuda o mistério); CINZA com subida por máscara (0,4 s, easeOutCubic); HYDRA com pop de overshoot fraco (escala 0,92→1,0, easeOutBack s≈1,2); VESPER com subida por máscara; DERIVA com pop 1,3x→1,0 e shake de 2 px por 6 quadros, o único shake do vídeo; tagline e CO-OP com subida por máscara em cascata; CTA com fade + deslize de 20 px. Nada linear.
  - Transições: corte seco entre os planetas (com o fade de 0,15 s do roteiro), sem wipe colorido. Para o fecho, corte seco para o último quadro de Vesper (ou o clipe parado da copa), escurecido em cerca de 60%. Saídas de texto em 4-6 quadros ou empurradas pelo bloco seguinte.
  - Técnica: 30 fps, H.264, yuv420p, CRF 18. Texto animado como função do tempo t, com easing explícito. Antes do render completo, gerar 3-4 quadros em tamanho real (0,8 s, 7 s, 14,5 s, 16,8 s) e conferir área segura e contraste.
- Reserva: motion-minimal-corporativo adaptada ao escuro (fundo = cena, texto #F2F2F2, fade + deslize de 20-40 px com easeInOutCubic em 0,5-0,8 s, fade cruzado no lugar da cortina branca, sem overshoot e sem shake). Usar caso a tipografia cinética pareça agitada demais ou com "cara de reels" para o clima solitário.
- Resultado: pendente
- Lições: (a preencher após avaliação do dono ou dados)

## 2026-12-12 · planetas · "Três mundos. Qual você encara primeiro?" (versão sem capturas)

- Slug: 2026-12-12-planetas-info
- Tema: ficha comparando Cinza, Hydra e Vesper (gravidade, temperatura, ar no traje, perigo de cada um), fecho DERIVA + co-op até 4 + CTA.
- Skill de motion: motion-flat-infografico
- Exceção registrada: pedido do dono (anotado em `calendario.md`) de vídeo sem capturas, só texto, formas, ícones e gráficos. Aqui o estilo não é acabamento sobre cenas do jogo; é o vídeo inteiro.
- Motivo: o vídeo é comparação de dados (números grandes, barras, ícones, uma ideia por cena), exatamente o uso da skill. Layout fixo repetido nos três planetas facilita comparar. Candidata avaliada e descartada como principal: motion-neon-glitch (combina com games, mas glow e glitch atrapalham a leitura de números e puxam um clima de "cyber" que não é o do Deriva, solitário e misterioso).
- Adaptação: fundo escuro de espaço no lugar do off-white da skill, mantendo tudo chapado (sem gradiente, sem glow, sem sombra).
- Orientações: fundo #0B0E17; Cinza #B8BDC6, Hydra #8FD3F4, Vesper #B04CC8 com acento turquesa #3FE0C5; texto #F2F2F2, rótulo secundário #8A93A6. Montserrat ou Poppins (OFL), números em ExtraBold 180-220 px, rótulos 40-48 px, "traje básico" em 32 px. Ícones de traço uniforme 6 px. Pop com easeOutBack, barras com easeOutCubic em 0,6 s, contadores em 1 s com vírgula decimal, cascata de 4 quadros. Transição: círculo do planeta seguinte expande do centro e cobre a tela (8-10 quadros).
- Reserva: motion-neon-glitch, com glitch só nas transições (no máximo 3 por vídeo) e glow fraco, caso o flat escuro pareça frio ou "corporativo" demais.
- Resultado: pendente
- Lições: (a preencher após avaliação do dono ou dados)

## 2026-12-13 · atmosfera · "O céu da Hydra não dorme"

- Slug: 2026-12-13-atmosfera
- Skill de motion: motion-tipografia-cinetica
- Motivo: frases curtas de impacto ("O CÉU NÃO DORME.") casam com o formato reels. O texto fica no céu escuro e não esconde a aurora nem as naves.
- Orientações: Impact, branco com destaque verde-aurora #5CFFB0; entradas alternadas (pop, queda com quique, digitação, giro 90°, subida com máscara); shake de 4 px nas palavras-chave; wipe verde para a cartela; saídas em 5 quadros.
- Reserva: motion-neon-glitch (games/tecnologia), caso o texto limpo pareça frio demais.
- Resultado: pendente
- Lições: (a preencher após avaliação do dono ou dados)
