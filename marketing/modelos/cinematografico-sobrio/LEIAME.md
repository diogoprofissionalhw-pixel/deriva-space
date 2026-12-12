# Modelo "cinematográfico sóbrio"

`node marketing/modelos/cinematografico-sobrio/montar.mjs marketing/videos/<data-tema>.json`

Campos do JSON (caminhos relativos a ele):
- `saida`: nome do mp4.
- `clipes[]`: `arquivo`, `inicio` (s), `dur` (s), `cor` (filtro de ffmpeg, opcional). Entram em ordem, com fade de 0,15 s.
- `textos[]`: `texto` (`\n` quebra linha), `de` e `ate` (s no vídeo final), `y` (px do topo), `tam` (px), `peso` e `espaco` opcionais.

Saída 1080×1920, 30 fps, H.264 + AAC (trilha muda).
