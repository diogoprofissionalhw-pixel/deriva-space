# QA do Deriva: regras comuns

Todos os agentes de QA leem este arquivo e o `AGENTS.md` antes de começar.

## Pastas

- `qa/plano.md`: plano de testes e prioridades (lider-qa).
- `qa/ultima-rodada.json`: commit da última rodada consolidada (lider-qa).
- `qa/<area>/`: pasta própria de cada testador (`jogabilidade`, `codigo-console`, `visual`, `desempenho`, `equilibrio`, `save-compatibilidade`), com o relatório `AAAA-MM-DD.md`, `prints/`, `scripts/` e `tmp/`. Cada testador salva **só** na sua.
- `qa/bugs/BUG-NNN-titulo-curto.md`: um arquivo por bug (relator-bugs).
- `qa/relatorio.md`: relatório consolidado (lider-qa).
- `qa/resultados/` e `qa/prints/`: histórico da 1ª rodada. Não grave nada novo lá.

Prints e `tmp/` ficam só na máquina (`.gitignore`), porque o repositório é público e uma rodada gera centenas de MB.

## Regra geral

- Testadores **só leem o código**. Não editam `src/`, `supabase/`, `drizzle/`, `public/`, configurações nem `package.json`/lockfiles. Só escrevem em `qa/`.
- Scripts de teste ficam em `qa/<area>/scripts/`, para enxergarem o `node_modules` do projeto.
- Só o `corretor-bugs` altera código, sempre numa branch separada. Merge na `main` só com aprovação explícita do dono.

## Como rodar o jogo

1. Se não existir `node_modules`: `npm install --no-package-lock` (não cria nem altera lockfile).
2. `npm run dev` em segundo plano e use a URL que o Vite imprimir. Se já houver um servidor de outro agente, reaproveite. Encerre só o que você iniciou.
3. Navegador: use o `playwright` do projeto (devDependency), sem instalar outro. Chrome e Edge instalados (`channel: 'chrome'` ou `'msedge'`); Firefox e WebKit com `npx playwright install firefox webkit`. Sempre com perfil novo, para não tocar nos saves do dono.
4. Atalhos de URL: `?teste=hydra|cinza|vesper` (jogo descartável já pousado, sem menu e sem salvar), `?semabertura`, `?toque`, `?mouse`.
5. No console, `window.__game` e `window.__planets` expõem o estado do jogo. Use para preparar cenários e medir; diga no resultado quando um achado dependeu de alterar o estado assim.
6. Sem bloqueio de ponteiro, o jogo entra em modo de mouse livre (arrastar com o botão direito para olhar).
7. Os modelos 3D e o vídeo são assets do Lovable (`src/assets/*.asset.json`, URLs `/__l5e/...`) e dão 404 no servidor local. Todo script de teste usa o helper `qa/lib/assets-publicados.mjs`, que busca **só** esses arquivos no site publicado (`page.route`):

   ```js
   import { usarAssetsPublicados } from '../../lib/assets-publicados.mjs'; // de qa/<area>/scripts/
   await usarAssetsPublicados(context); // antes de page.goto
   ```

   **Um modelo ou vídeo ainda não publicado vai dar 404 nos testes**, mesmo que o código local já aponte para ele. Nesse caso, registre como "asset não publicado", não como bug do jogo.

## Rodadas com scripts (testadores)

Para gastar pouco, o que já foi testado uma vez vira script e roda sem IA.

1. Com o jogo no ar: `node qa/lib/rodar.mjs <area> <url>`.
2. **Tudo passou:** escreva um relatório de duas linhas e termine. Não abra logs, prints nem código.
3. **Falhou algo:** analise só essas falhas. Se o erro for do script (o jogo mudou de propósito), corrija o script.
4. **`SEM SCRIPTS` (primeira rodada):** escreva os `check-*.mjs` em `qa/<area>/scripts/`, um por tema, e rode-os. Depois, só acrescente scripts para o que o plano apontar como novo.

Regras dos scripts: leem `process.env.DERIVA_URL`, usam o `playwright` do projeto e `usarAssetsPublicados`, saem com 0 se passou e 1 se falhou, imprimem só uma linha `FALHOU: ...` por problema (com o print, se houver) e fecham o navegador. Valores esperados ficam em `qa/<area>/referencia.json`; imagens de referência em `qa/<area>/referencia/` (só locais). Referência só é atualizada quando a mudança for intencional.

## Formato de um achado

- **Título**
- **Área** e cena (planeta, espaço, menu...)
- **Passos para reproduzir**
- **Esperado** e **obtido**
- **Gravidade**: `crítica` (trava, fecha, perde save), `alta` (impede uma função), `média` (atrapalha, há contorno), `baixa` (cosmético)
- **Evidência**: print, log do console ou `arquivo:linha`
- **Reproduzido?** sim / não (só análise de código) / intermitente

Antes de registrar, confira no `AGENTS.md` se o comportamento é intencional (ex.: Hydra sem criaturas, cavernas escondidas, interior de naufrágio escuro, sem aviso de O₂).
Informe o que **não** conseguiu testar. Não apresente análise de código como teste executado.

## Trava de escrita

O hook `.claude/hooks/guard-writes.mjs` (ligado em `.claude/settings.json`) aplica estas regras aos agentes de QA e de marketing:

- Testadores, `lider-qa`, `relator-bugs` e marketing escrevem só em `qa/`, `marketing/` e na pasta temporária, e não executam comandos git que alterem o repositório.
- `corretor-bugs` altera código e faz commit/push só numa branch `fix/`. Merge, force push e push para a `main` são bloqueados.
- O `orquestrador` segue a regra dos testadores, e chamar o `corretor-bugs` por ele sempre pede o aval do dono.
- A conversa principal não é afetada.

Write e Edit são conferidos pelo caminho. Em comandos de terminal a checagem é por padrões e não pega um script que grave arquivos por dentro. Agente novo precisa ser incluído na lista do hook.
