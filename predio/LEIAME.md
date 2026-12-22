# Prédio dos Agentes

Visualização 3D dos agentes do Deriva. É uma ferramenta local, separada do jogo: nada daqui entra no build nem no site.

## Abrir

```
node predio/central.mjs
```

Rode num terminal **seu**, fora do Claude Code, e abra o endereço que ela imprimir, com `#chave=...`. Sem a chave o prédio é só leitura. A central só escuta nesta máquina. Precisa do `npm install` do projeto (usa o `three` e o `playwright` já instalados).

## O prédio

Abre visto de fora, com o entorno. São três andares:

- **Térreo:** seu escritório (sua mesa e o interruptor da central), sala do orquestrador, sala de reunião, hall com os quadros (estatísticas, tokens por agente e mural), visitantes, entrada e copa.
- **1º andar:** Marketing, 9 salas.
- **2º andar:** QA, 9 salas.

Uso:

- **Trocar de vista:** tecla 0 mostra o prédio de fora; 1, 2 e 3 abrem o térreo, o Marketing e o QA. Os mesmos botões ficam na barra de tokens. Clicar na fachada de um andar também abre esse andar. Com um andar aberto, os de cima somem.
- **Câmera:** arrastar move a vista, o botão direito gira e a rodinha dá zoom. V enquadra de novo e F põe em tela cheia.
- **Clicar:** abre o que estiver embaixo do mouse: uma pessoa, a sala dela, um quadro, a sua mesa ou o interruptor.
- **Passar o mouse:** mostra o nome completo, o estado e a tarefa.
- **Avisos:** o botão de um andar escondido ganha um ponto âmbar se alguém de lá espera você, ou vermelho se deu erro. A janela da sala e a faixa da fachada também acendem. O aviso de aprovação na barra abre o térreo na sua mesa.
- **Reunião:** quem está em cima desce pelo elevador.
- **Emergência:** Ctrl+Shift+X desliga tudo, depois de confirmar.

Para ver uma branch do prédio com a central de verdade sem trocar a sua pasta, rode `node predio/testes/ver-branch.mjs` dentro da cópia da branch e abra `http://127.0.0.1:4321/#chave=...` (a mesma chave da central). O prédio de sempre continua em 4317.

## De onde vêm as informações

O hook `predio/hooks/registrar.mjs` (ligado em `.claude/settings.json`) grava um resumo de cada evento do Claude Code em `predio/dados/eventos.jsonl`: hora, sessão, agente, ferramenta, arquivo ou comando encurtado. Não grava conteúdo de arquivos e mascara o que parece chave, senha ou e-mail. `predio/dados/` fica fora do git.

- **Manual:** pedida por você, no terminal ou pela central.
- **Autônoma:** disparada pela agenda.
- Sem sinal por 15 minutos, o agente volta a "parado".

## Orquestrador

`.claude/agents/orquestrador.md` distribui o trabalho e não faz a tarefa de ninguém. No terminal: `claude --agent orquestrador`.

- **Marketing:** diretor-marketing → analista-skills-video → roteirista → captador-cenas → produtor-video → revisor-conteudo → publicador-instagram. Para em "Aguardando aprovação"; no máximo 2 devoluções do revisor. Seu pedido vai palavra por palavra a todos, e o captador-cenas só entra se o tipo de vídeo do briefing pedir cenas (não em "só animação").
- **QA:** lider-qa (plano) → testadores do plano → relator-bugs → lider-qa (relatório).
- **corretor-bugs:** só com o seu aval. No terminal o Claude Code pergunta; na central, com "Pedir aprovação" ligado, o pedido vai para **Sua mesa**; desligado, vale só a instrução do orquestrador.

## Central

- **LIGAR** mostra as tarefas pendentes e interrompidas (agente, pedido, quando parou e em que etapa) e um campo para uma mensagem nova. Cada uma tem **Continuar** e **Excluir**; marque várias para **Continuar as marcadas**. Sem vaga, a tarefa entra na fila e começa sozinha. Com a central ligada, o botão **Tarefas paradas** reabre a lista.
- **Excluir** pede confirmação e tira a tarefa da lista e da fila. Os arquivos que ela produziu não são apagados.
- **DESLIGAR** encerra na hora as tarefas da central e o que elas abriram. Fechar a central faz o mesmo. Pedidos feitos no seu terminal não são afetados.
- Cada tarefa é um `claude -p` (até 3 ao mesmo tempo). Em "Nova tarefa", **Orquestrador** usa o agente; **Conversa livre** roda sem agente. Com "Pedir aprovação" ligado, sem perguntar ela só lê dentro do projeto e escreve em `marketing/` ou `qa/`; o resto aparece em **Sua mesa** para aprovar (vale uma vez) ou negar; sem resposta em 30 minutos, é negado.
- As tarefas não carregam suas permissões pessoais do Claude Code nem seus conectores (Gmail, Drive etc.). Fora do QA, elas recebem só os plugins `motion-*` sincronizados na sua conta.
- A chave de aprovação existe só na memória da central e no endereço impresso. Não a cole no chat de um agente nem rode a central por um agente.
- **Agenda:** `predio/agenda.json` (os exemplos vêm desligados). Todo item roda como `claude -p --agent orquestrador` e precisa de `"fluxo": "marketing"` ou `"qa"`. Com `"agente"`, o orquestrador chama só ele; sem, roda o fluxo inteiro. Cabe uma tarefa do orquestrador por fluxo de cada vez. Só roda com a central aberta e ligada; horário perdido não é reposto. `corretor-bugs` nunca entra na agenda.
- Cada tarefa gasta o uso do seu plano.

## Pedir aprovação

Interruptor na **sua mesa**. A central **lembra a última escolha** (`dados/modo.json`); na primeira vez, abre LIGADA.

- **LIGADO:** tudo que não é pré-liberado vai para a sua mesa. Criar ou alterar em `marketing/scripts/` e `qa/lib/` também.
- **DESLIGADO:** a central aprova sozinha **tudo** o que o Claude Code perguntaria, inclusive comandos com recursos de shell e caminhos fora do projeto, para todos os agentes. Vêm para a mesa só:
  - **git push na main** (sempre, qualquer que seja o comando ou script);
  - **merge na main** (`git merge`, `git pull`, mesmo dentro de um script) e **merge de PR** (`gh pr merge`);
  - o que um agente pede com `pedir-aprovacao`;
  - comando que tentaria desligar a trava do push (`--no-verify`, `core.hooksPath`, `GIT_CONFIG_*`).
- Cada aprovação automática aparece em **Aprovadas sozinhas**, no cartão da tarefa no mural (com o comando) e em `dados/aprovacoes-automaticas.jsonl`.
- Vale só para as tarefas da central. O seu terminal não muda.

### Regras de conduta

No topo de cada `.claude/agents/*.md` (o mesmo texto de `nucleo/regras.mjs`; um teste confere). Antes de push/merge/PR/issue, apagar, alterar `src/`, escrever fora do projeto (menos a Temp), instalar programas globais, usar senhas ou chaves, publicar, gastar dinheiro, alterar `.claude/` ou `predio/` e encerrar processos alheios, o agente roda:

```
node predio/pedir-aprovacao.mjs "o que quer fazer e por quê"
```

O pedido aparece na sua mesa e o script espera; só `APROVADO` autoriza, e sem resposta em 30 minutos é negado. No terminal (sem central) o script nega e manda perguntar na conversa.

**São regras, não travas.** Com o botão DESLIGADO, um agente que erre ou que seja enganado por um texto que leu (comentário, arquivo, página) consegue apagar, publicar ou ler o que quiser sem passar por você. Continuam valendo, fora da aprovação: o `.claude/hooks/guard-writes.mjs` (QA e marketing só escrevem em `qa/`, `marketing/` e Temp, e só o corretor-bugs usa git, em branch `fix/`) , o `so-pastas.mjs` (abaixo) e o push e o merge na main. Essas travas são hooks do git (`pre-push` e `reference-transaction`) ligados só nas tarefas, mais a conferência do comando na central: protegem contra engano, não contra quem resolva burlar (um `git reset` ou `update-ref` que mova a main não é um merge, e um `gh pr merge` escondido num script não é visto).

Merge negado dentro de um script deixa a main onde estava, mas os arquivos do merge podem ficar na pasta (`git merge --abort`, ou veja o `git status`).

**Quem lê texto de fora** (gestor-comunidade e analista-metricas) só tem Read, Write e Edit, e o `.claude/hooks/so-pastas.mjs` só deixa usar em `marketing/comunidade/` e `marketing/metricas.md`, no terminal e na central.

## Ponto de restauração

Antes de cada tarefa da central (suas ou da agenda) e depois dela, o projeto é fotografado em `refs/predio/restauracao/` (local: não é branch nem vai em push). Entra tudo o que o git acompanha e também vídeos e imagens de `marketing/` e `qa/`; ficam de fora `marketing/trabalho/`, `qa/prints/`, temporários e `node_modules`. Guarda as 30 últimas.

No mural, **↩ Desfazer esta tarefa** mostra o que vai mudar e pede confirmação. Arquivo alterado depois da tarefa fica como está. **Não desfaz:** commits, branches, pushes, PRs, o que foi publicado, programas instalados e nada fora do projeto. Se outra tarefa rodou ao mesmo tempo, a tela avisa: os arquivos dela podem estar na lista. Sem conseguir criar o ponto, a tarefa não começa.

## Aviso de entrega

Quando um agente termina (inclusive cada etapa de um fluxo) e quando a tarefa acaba: balão sobre a pessoa, aviso dentro da barra de tokens, som curto e a frase lida em português pela voz do navegador (sem custo). **Voz e som**, no interruptor do seu escritório, desliga os dois (e o toque de aprovação nova); o navegador lembra a escolha. O navegador só toca depois de um clique na página, e só com a página aberta: o que passou com ela fechada fica no mural.

## Mural

No quadro do hall (as três últimas; clique nele para ver todas, da mais recente para a mais antiga, com filtros por área, status e data). Ao abrir um cartão: seu pedido, as etapas, o resultado, os problemas, os arquivos (botão **Abrir**, só com a chave) e as aprovações pedidas.

- Entram as tarefas da central e os pedidos do terminal em que algum agente do projeto trabalhou. Conversa comum com o Claude não entra.
- O histórico fica em `predio/dados/historico.json` (até 500), fora do git.
- A central pede a cada tarefa um fecho (título, resumo em linguagem simples, problemas e situação). Sem o fecho (pedidos do terminal), o resumo são as primeiras frases da resposta.
- **Aguardando aprovação** vira concluída sozinha quando o post em `marketing/posts/` deixa de dizer isso.

## Reunião

- As tarefas da central pausam e voltam de onde pararam quando você encerra. O que foi pedido no seu terminal continua rodando.
- Os resumos saem de **uma** chamada `claude -p` com Haiku, sem ferramentas, a partir dos eventos de hoje e dos arquivos produzidos. Quem não fez nada diz uma frase pronta, sem custo.
- Cada pergunta é outra chamada Haiku, que só pode ler (`Read`, `Grep`, `Glob`). Ela não mexe na sessão do agente.
- Durante a reunião não começam tarefas novas; horários da agenda que chegarem rodam quando ela terminar.

## Modelos gratuitos

Três tarefas só de texto rodam num modelo gratuito (OpenRouter ou NVIDIA NIM), sem o Claude Code: **gestor-comunidade**, **analista-metricas** e **relator-bugs**. O modelo recebe o texto e devolve texto; a central confere e grava o arquivo. O resumo da reunião fica no Claude (Haiku).

- **Nova tarefa** direto para um dos três: a central chama o modelo antes de abrir o Claude.
- **Orquestrador e agenda:** antes de chamar um dos três, o orquestrador roda `node predio/pedir-gratis.mjs <agente> [arquivos]` e a central faz a chamada. É o único Bash que ele tem, além do `pedir-aprovacao` (`guard-writes.mjs`).
- **Terminal, sem central:** continua no Claude.

No **seu** terminal, fora do Claude Code:

```
node predio/chaves.mjs                   # salva as chaves em %USERPROFILE%\.deriva\chaves.json
node predio/medicao/medir.mjs depois     # testa os modelos, escolhe um por tarefa, mede e mostra a tabela
node predio/medicao/medir.mjs escolher   # refaz a escolha (os catálogos gratuitos mudam)
```

- **A NVIDIA está desativada.** Para religar: `ativo: true` em `PROVEDORES` (`predio/nucleo/gratis.mjs`), `node predio/chaves.mjs`, `node predio/medicao/medir.mjs escolher` e reabra a central.
- A escolha fica em `predio/dados/modelos-gratis.json`. Apague uma tarefa de lá para ela voltar ao Claude; apague o arquivo para voltarem todas.
- Não há modelo reserva: se o escolhido falhar, a tarefa vai direto para o Claude. Se a falha for 429, o cartão do mural avisa que voltou por limite.
- Também volta para o Claude se a API falhar, demorar mais de 2 minutos, devolver algo inválido, trouxer uma métrica que não está no seu pedido ou se o pedido precisar de ferramentas. O cartão do mural diz o motivo.
- As chaves não vão para variáveis de ambiente nem para os processos do Claude Code. `.claude/hooks/sem-chaves.mjs` e uma regra em `.claude/settings.json` impedem os agentes de ler a pasta `.deriva`. O hook confere caminho e comando: não segura um script escrito para burlar.
- Planos gratuitos podem guardar o que é enviado ou usar para treino. O texto das tarefas (inclusive comentários com @ de usuários) vai para o provedor escolhido.

## Testar sem gastar uso

```
node --test --test-concurrency=1 predio/testes/*.test.mjs     # estados e central (com um claude falso)
node predio/testes/prints.mjs            # eventos falsos, usa cada vista e cada interação e tira prints em predio/dados/prints/ (toca o aviso com voz)
```

## Fases

1. Prédio, painéis e eventos (pronta).
2. Central com liga/desliga, agenda e aprovação pela mesa (pronta).
3. Reunião (pronta).
4. Tela cheia: tecla F (pronta).
5. Prédio de três andares com vista de fora, sem personagem: câmera livre e clique (pronta).

## Limite diário de tokens

Todos os agentes do prédio juntos têm um limite de tokens por dia, com contador na barra do topo: `Hoje: 142.000 de 300.000 tokens (47%) · degrau 15%`, mais `gratuito: X tokens`. A barra fica amarela a partir de 80% e vermelha em 100%; o gasto de cada agente, do maior para o menor, fica no **quadro de tokens** do hall.

- **O que conta:** entrada + saída + criação de cache de tudo que roda pelo Claude (agentes, orquestrador com seus subagentes, reunião e tarefa gratuita que voltou para o Claude). A **leitura de cache** aparece à parte e não soma: ela é muito maior que o resto e custa pouco do plano. Tarefas do modelo gratuito (OpenRouter) ficam só em "gratuito".
- **Tempo real:** a central soma cada mensagem do `claude -p` enquanto a tarefa roda (sem contar a mesma mensagem duas vezes) e confere com o `result` no fim. Se a tarefa morre antes do `result`, o que já passou pelo stream foi contado.
- **Zera à meia-noite de Brasília** e o degrau volta a 15%. O contador fica em `predio/dados/limite-uso.json` e os registros (hora, agente, modelo haiku/sonnet/opus, tokens) em `predio/dados/limite-registros.jsonl`; ambos sobrevivem a reinício da central e ficam fora do git.
- **Limite:** `predio/limite.json` com `limite_base_tokens` (300000, provisório), `percentual_base` (15) e `degrau` (15). Cada degrau vale `limite_base_tokens`: 15% = 300.000, 30% = 600.000, 45% = 900.000.
- **Ao bater no limite:** tudo para na hora (como o DESLIGAR, matando a árvore de processos) e as tarefas ficam guardadas como pausadas. Aparece um pedido em **Sua mesa**, mesmo com "Pedir aprovação" desligado:
  - **Continuar até 30%** (45%, 60%...): sobe um degrau, liga a central e retoma as pausadas;
  - **Parar até amanhã:** segue tudo parado até zerar. Sem resposta em 30 minutos vale esta.
- À meia-noite o contador zera, o degrau volta a 15% e você escolhe o que retomar pelo **LIGAR**, como sempre.

### Ver o contador e calibrar

```
node predio/limite.mjs mostrar                       # contador e limite de agora
node predio/limite.mjs marcar                        # anota o instante "antes" da rodada
node predio/limite.mjs calibrar <antes> <depois>     # ex.: calibrar 12 15
```

Para trocar o 300.000 provisório por um número seu:

1. Olhe a porcentagem de uso do plano na tela de uso do Claude e anote (`antes`). Rode `node predio/limite.mjs marcar`.
2. Rode **só** uma rodada de agentes do prédio.
3. Olhe a porcentagem de novo (`depois`) e rode `node predio/limite.mjs calibrar <antes> <depois>`.

O comando soma os tokens que o contador registrou desde o `marcar` (sem `marcar`, desde a meia-noite de Brasília), e faz a regra de 3: `tokens_por_1_porcento = tokens / (depois - antes)` e `limite_base_tokens = tokens_por_1_porcento × 15`. Mostra o valor novo e **pede confirmação** (`s`) antes de gravar em `predio/limite.json`.

Cuidados que mudam o resultado:

- **A porcentagem da tela do plano vale por janela, não por dia.** Ela não zera à meia-noite; a janela do plano tem outro horário. O limite do prédio é por dia, a calibração só diz quantos tokens equivalem a 1% da sua janela.
- **Todo uso do Claude entra nessa porcentagem**, também o chat, outras sessões e este terminal. O contador só vê o prédio. Se você usar o Claude em outro lugar durante a rodada, a porcentagem sobe mais que os tokens contados e o limite sai maior do que deveria. Faça a calibração sem usar o Claude em outro lugar, e prefira uma rodada grande (pelo menos 2 ou 3 pontos de diferença): a tela mostra a porcentagem arredondada.
- A leitura de cache não entra na conta, e os modelos (haiku, sonnet, opus) pesam diferente no plano; o log guarda o modelo de cada registro para ponderar depois.
