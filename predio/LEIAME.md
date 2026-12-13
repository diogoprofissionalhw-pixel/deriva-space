# Prédio dos Agentes

Visualização 3D dos agentes do Deriva. É uma ferramenta local, separada do jogo: nada daqui entra no build nem no site.

## Abrir

```
node predio/central.mjs
```

Rode num terminal **seu**, fora do Claude Code, e abra o endereço que ela imprimir, com `#chave=...`. Sem a chave o prédio é só leitura. A central só escuta nesta máquina. Precisa do `npm install` do projeto (usa o `three` e o `playwright` já instalados).

## De onde vêm as informações

O hook `predio/hooks/registrar.mjs` (ligado em `.claude/settings.json`) grava um resumo de cada evento do Claude Code em `predio/dados/eventos.jsonl`: hora, sessão, agente, ferramenta, arquivo ou comando encurtado. Não grava conteúdo de arquivos e mascara o que parece chave, senha ou e-mail. `predio/dados/` fica fora do git.

- **Manual:** pedida por você, no terminal ou pela central.
- **Autônoma:** disparada pela agenda.
- Sem sinal por 15 minutos, o agente volta a "parado".

## Orquestrador

`.claude/agents/orquestrador.md` distribui o trabalho e não faz a tarefa de ninguém. No terminal: `claude --agent orquestrador`.

- **Marketing:** diretor-marketing → analista-skills-video → roteirista → captador-cenas → produtor-video → revisor-conteudo → publicador-instagram. Para em "Aguardando aprovação"; no máximo 2 devoluções do revisor. Seu pedido vai palavra por palavra a todos, e o captador-cenas só entra se o tipo de vídeo do briefing pedir cenas (não em "só animação").
- **QA:** lider-qa (plano) → testadores do plano → relator-bugs → lider-qa (relatório).
- **corretor-bugs:** só com o seu aval. No terminal o Claude Code pergunta; na central o pedido vai para **Sua mesa**, mesmo com "Pedir aprovação" desligado.

## Central

- **LIGAR** mostra as tarefas pendentes e interrompidas (agente, pedido, quando parou e em que etapa) e um campo para uma mensagem nova. Cada uma tem **Continuar** e **Excluir**; marque várias para **Continuar as marcadas**. Sem vaga, a tarefa entra na fila e começa sozinha. Com a central ligada, o botão **Tarefas paradas** reabre a lista.
- **Excluir** pede confirmação e tira a tarefa da lista e da fila. Os arquivos que ela produziu não são apagados.
- **DESLIGAR** encerra na hora as tarefas da central e o que elas abriram. Fechar a central faz o mesmo. Pedidos feitos no seu terminal não são afetados.
- Cada tarefa é um `claude -p` (até 3 ao mesmo tempo). Em "Nova tarefa", **Orquestrador** usa o agente; **Conversa livre** roda sem agente. Sem perguntar, ela só lê dentro do projeto e escreve em `marketing/` ou `qa/`. O resto aparece em **Sua mesa** para aprovar (vale uma vez) ou negar; sem resposta em 30 minutos, é negado.
- As tarefas não carregam suas permissões pessoais do Claude Code nem seus conectores (Gmail, Drive etc.). Fora do QA, elas recebem só os plugins `motion-*` sincronizados na sua conta.
- A chave de aprovação existe só na memória da central e no endereço impresso. Não a cole no chat de um agente nem rode a central por um agente.
- **Agenda:** `predio/agenda.json` (os exemplos vêm desligados). Todo item roda como `claude -p --agent orquestrador` e precisa de `"fluxo": "marketing"` ou `"qa"`. Com `"agente"`, o orquestrador chama só ele; sem, roda o fluxo inteiro. Cabe uma tarefa do orquestrador por fluxo de cada vez. Só roda com a central aberta e ligada; horário perdido não é reposto. `corretor-bugs` nunca entra na agenda.
- Cada tarefa gasta o uso do seu plano.

## Pedir aprovação

Interruptor no topo do painel esquerdo. A central **lembra a última escolha** (`dados/modo.json`); na primeira vez, abre LIGADA.

- **LIGADO:** tudo que não é pré-liberado vai para a sua mesa.
- **DESLIGADO:** a central aprova sozinha só o que reconhece como rotina (`nucleo/automatico.mjs`):
  - ler dentro do projeto, `git status/log/diff/show`;
  - criar e editar em `marketing/` e `qa/`;
  - `npm run dev/build/preview/test/lint`, `npx tsc --noEmit`, `npx vitest run`;
  - `node` de um script que está em `marketing/` ou `qa/`, com caminhos só nessas pastas;
  - `npm install -D <pacote>` (altera `package.json`);
  - `ffmpeg` (o oficial: `winget install Gyan.FFmpeg --scope machine`), só para `captador-cenas` e `produtor-video`, lendo do projeto e gravando em `marketing/` ou `qa/`;
  - ler as pastas `motion-*` da conta, só para `diretor-marketing`, `analista-skills-video` e `produtor-video`.
- **`marketing/scripts/` e `qa/lib/`:** criar ou alterar sempre pede o seu aval (mesmo com o botão ligado ou desligado). Com o botão desligado, rodar um script de lá é automático **se ele estiver igual ao último commit**.
- Comando com variável, redirecionamento, heredoc, `&`, `find`, `sed` ou `node -e` sempre vai para a mesa: não dá para conferir.
- Todo o resto vai para a mesa, com o motivo no cartão.
- Cada aprovação automática aparece em **Aprovadas sozinhas**, no histórico do agente e em `dados/aprovacoes-automaticas.jsonl`.
- Vale só para as tarefas da central. O seu terminal não muda.

**Limite:** um script é código. A central lê o texto dele (e o que ele importa) atrás de publicação, git, PR/issue e chaves, mas não tem como garantir o que ele faz ao rodar: um script em `qa/` poderia apagar ou alterar arquivos sem passar pela mesa. O mesmo vale para a instalação de um pacote. Se isso não for aceitável numa rodada, deixe LIGADO.

## Aviso de entrega

Quando um agente termina (inclusive cada etapa de um fluxo) e quando a tarefa acaba: balão sobre a pessoa, aviso no canto da tela, som curto e a frase lida em português pela voz do navegador (sem custo). **Voz e som** no painel esquerdo desliga os dois; o navegador lembra a escolha. O navegador só toca depois de um clique na página, e só com a página aberta: o que passou com ela fechada fica no mural.

## Mural

Na parede do térreo (as três últimas) e no botão **Mural** (todas, da mais recente para a mais antiga, com filtros por área, status e data). Ao abrir um cartão: seu pedido, as etapas, o resultado, os problemas, os arquivos (botão **Abrir**, só com a chave) e as aprovações pedidas.

- Entram as tarefas da central e os pedidos do terminal em que algum agente do projeto trabalhou. Conversa comum com o Claude não entra.
- O histórico fica em `predio/dados/historico.json` (até 500), fora do git.
- A central pede a cada tarefa um fecho (título, resumo em linguagem simples, problemas e situação). Sem o fecho (pedidos do terminal), o resumo são as primeiras frases da resposta.
- **Aguardando aprovação** vira concluída sozinha quando o post em `marketing/posts/` deixa de dizer isso.

## Reunião

- As tarefas da central pausam e voltam de onde pararam quando você encerra. O que foi pedido no seu terminal continua rodando.
- Os resumos saem de **uma** chamada `claude -p` com Haiku, sem ferramentas, a partir dos eventos de hoje e dos arquivos produzidos. Quem não fez nada diz uma frase pronta, sem custo.
- Cada pergunta é outra chamada Haiku, que só pode ler (`Read`, `Grep`, `Glob`). Ela não mexe na sessão do agente.
- Durante a reunião não começam tarefas novas; horários da agenda que chegarem rodam quando ela terminar.

## Testar sem gastar uso

```
node --test --test-concurrency=1 predio/testes/*.test.mjs     # estados e central (com um claude falso)
node predio/testes/prints.mjs            # eventos falsos e prints em predio/dados/prints/ (toca o aviso com voz)
```

## Fases

1. Prédio, painéis e eventos (pronta).
2. Central com liga/desliga, agenda e aprovação pela mesa (pronta).
3. Reunião (pronta).
4. Tela cheia: botão no topo do painel ou tecla F (pronta).
