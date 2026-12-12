# Prédio dos Agentes

Visualização 3D dos agentes do Deriva. É uma ferramenta local, separada do jogo: nada daqui entra no build nem no site.

## Abrir

```
node predio/central.mjs
```

Depois abra `http://127.0.0.1:4317/`. A central só escuta nesta máquina. Precisa do `npm install` do projeto (usa o `three` e o `playwright` já instalados).

## De onde vêm as informações

O hook `predio/hooks/registrar.mjs` (ligado em `.claude/settings.json`) grava um resumo de cada evento do Claude Code em `predio/dados/eventos.jsonl`: hora, sessão, agente, ferramenta, arquivo ou comando encurtado. Não grava conteúdo de arquivos e mascara o que parece chave, senha ou e-mail. `predio/dados/` fica fora do git.

- **Manual:** pedida por você no terminal.
- **Autônoma:** disparada pela central (fase 2), marcada pela variável `PREDIO_TAREFA`.
- Sem sinal por 15 minutos, o agente volta a "parado".

## Testar sem gastar uso

```
node --test predio/testes/*.test.mjs     # lógica dos estados
node predio/testes/prints.mjs            # eventos falsos e prints em predio/dados/prints/
```

## Fases

1. Prédio, painéis e eventos (pronta).
2. Central com liga/desliga, agenda e aprovação pela mesa.
3. Reunião.
4. Primeira pessoa.
