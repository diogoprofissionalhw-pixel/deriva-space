# 2026-12-15 · vermes-colagem · "Em Cinza, o chão escuta." (rascunho)

Skill de motion: motion-colagem-papel
Tipo de vídeo: só animação

- Vídeo: `2026-12-15-vermes-colagem.mp4`, 1080×1920, 24 fps (12 desenhos por segundo, cada um em 2 quadros), H.264 (CRF 18, yuv420p) + AAC 160k, 24,0 s, cerca de 25,5 MB.
- Roteiro: `marketing/roteiros/2026-12-15-vermes-colagem.md`. Estilo: `marketing/estilos.md`, entrada "2026-12-15 · criaturas".
- Cenas: nenhuma captura do jogo. Tudo é recorte de papel desenhado em canvas por `marketing/videos/2026-12-15-vermes-colagem/cena.js` (corte do terreno em camadas, astronauta de papel, três vermes, anéis de barulho, sinalizador, plataforma, mão, folha kraft). Nada vem de `marketing/cenas/`.
- Partes (em segundos): gancho 0-3, perigo 3-7, barulho 7-12, bote 12-16, truques 16-20,5, fecho 20,5-24. Cada parte é um mp4, juntados com concat -c copy.
- Comando: `node marketing/scripts/montar-video.mjs 2026-12-15-vermes-colagem` (prévias: `--previa 1.5,5,9,14,18,22`, salvas em `marketing/trabalho/vermes-previa-*.png`). Temporários em `marketing/trabalho/vermes-render/`.
- Conferências feitas pelo render: texto entre y=266 e y=1646 (área segura 250-1670). A boca do verme fica a no mínimo 251 px do astronauta. As cabeças viram para o som em 0,75 s (passo), 7,4-7,8 s (corrida), 12,8 s (corrida) e 17 s (sinalizador). Cada tira de texto fica parada ao menos 2 s.
- Áudio: sons originais sintetizados no próprio `render.mjs` (ruído filtrado e senos, sem amostras, sem música, sem trilha de terceiros): toc de passo (alto correndo, quase mudo agachado), ronco grave quando o anel toca o verme, folha deslizando, papel rasgando, baque no mergulho, estalo e chiado do sinalizador, folha kraft. Pico em cerca de -6 dBFS. Sem locução.
- Fontes (todas OFL 1.1, pacotes @fontsource, em `marketing/trabalho/colagem-fontes/`): Alfa Slab One e Archivo Black (letras recortadas) e Courier Prime Bold (tiras). São as mesmas do vídeo de 16.
- Desvio: a entrega padrão pede 30 fps, e o `conferir-arquivos.mjs` acusa "24.00 fps, deveria ser 30". O briefing, o roteiro e o `estilos.md` pedem saída a 24 fps (12 desenhos duplicados), então o vídeo saiu a 24 fps. Se precisar de 30 fps, basta trocar `FPS = 30` no `render.mjs` (os desenhos passam a ficar 2 ou 3 quadros) e renderizar de novo.
- Ajustes nesta sessão (em `cena.js`): o verme do gancho desceu para y=1110 e foi para x=360, para a boca ficar a pelo menos 250 px do astronauta correndo sem deixar de ouvir o primeiro passo. O sinalizador ficou 1,4× maior, com chama em gota (antes quase não aparecia). Depois do mergulho, o verme termina enrolado e com a cabeça virada para o sinalizador.
- Pendente: revisor-conteudo e aprovação do dono. Nada foi publicado.
