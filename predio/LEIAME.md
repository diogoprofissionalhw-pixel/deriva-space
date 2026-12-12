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

## Central

- **LIGAR** pergunta: continuar o que foi interrompido ou começar com uma mensagem nova.
- **DESLIGAR** encerra na hora as tarefas da central e o que elas abriram. Fechar a central faz o mesmo. Pedidos feitos no seu terminal não são afetados.
- Cada tarefa é um `claude -p` (até 3 ao mesmo tempo). Sem perguntar, ela só lê dentro do projeto e escreve em `marketing/` ou `qa/`. O resto aparece em **Sua mesa** para aprovar (vale uma vez) ou negar; sem resposta em 30 minutos, é negado.
- As tarefas não carregam suas permissões pessoais do Claude Code nem seus conectores (Gmail, Drive etc.).
- A chave de aprovação existe só na memória da central e no endereço impresso. Não a cole no chat de um agente nem rode a central por um agente.
- **Agenda:** `predio/agenda.json` (os exemplos vêm desligados). Só roda com a central aberta e ligada; horário perdido não é reposto. `corretor-bugs` nunca entra na agenda.
- Cada tarefa gasta o uso do seu plano.

## Reunião

- As tarefas da central pausam e voltam de onde pararam quando você encerra. O que foi pedido no seu terminal continua rodando.
- Os resumos saem de **uma** chamada `claude -p` com Haiku, sem ferramentas, a partir dos eventos de hoje e dos arquivos produzidos. Quem não fez nada diz uma frase pronta, sem custo.
- Cada pergunta é outra chamada Haiku, que só pode ler (`Read`, `Grep`, `Glob`). Ela não mexe na sessão do agente.
- Durante a reunião não começam tarefas novas; horários da agenda que chegarem rodam quando ela terminar.

## Testar sem gastar uso

```
node --test --test-concurrency=1 predio/testes/*.test.mjs     # estados e central (com um claude falso)
node predio/testes/prints.mjs            # eventos falsos e prints em predio/dados/prints/
```

## Fases

1. Prédio, painéis e eventos (pronta).
2. Central com liga/desliga, agenda e aprovação pela mesa (pronta).
3. Reunião (pronta).
4. Tela cheia: botão no topo do painel ou tecla F (pronta).
