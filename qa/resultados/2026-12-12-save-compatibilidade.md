# Save e compatibilidade: 2026-12-12

Base `main` (`fbb3d2f`), servidor de desenvolvimento em `http://localhost:8080`, Playwright na pasta temporária, perfil novo em cada execução. Chrome, Edge, Firefox e WebKit em modo headless, Windows 11, GTX 1650. **Celular e tablet são emulação (`?toque`), não aparelho real.** Vários cenários foram preparados pelo console (`__game.inventory.add`, `platform.add`, `land`, `descent.enter`, `localStorage` adulterado).

## Aprovação do item A (`qa/plano.md`)

| Critério | Resultado |
|---|---|
| Ida e volta sem perder nem duplicar dados | **Passa** (ressalva: bolsa térmica, achado 7) |
| Save danificado nunca trava nem apaga outros jogos, e avisa o jogador | **Não passa** (achados 1 a 3) |
| Perda zero ao fechar normalmente no desktop | **Passa** (F5, fechar aba, salvar e sair) |
| Navegadores disponíveis chegam à cena sem erro | **Passa** no que foi testado (ressalva: nota 1 da matriz) |

## Ida e volta (passou)

- Espaço: inventário, arrumação dos espaços, bota equipada, peças, fios, fosso, baú, sobrevivência, ECO, visitados. Única diferença: energia 51 para 52.
- Pousado em Cinza: chão escavado, veio tirado, 3 buracos de minhoca (feitos por `worms.dig`), peças, baú e posição iguais. Só os túneis das minhocas cresceram durante o carregamento.
- Decolagem depois de carregar: a plataforma volta ao mesmo ponto de antes de salvar.
- Salvo na descida (fases `entry` e `landing`): carrega no espaço, no ponto de retorno, jogador no convés, sem perda.
- Jogador fora da plataforma (Hydra) e dentro de caverna: mesma posição (variação de 0,1 m).
- Fila de fabricação: mantida.
- Vários jogos: criar, "Continuar" abre o último jogado, carregar pela lista, renomear (Enter, Esc, vazio, perder foco, HTML escapado), apagar com confirmação, apagar todos.
- Migração de `deriva.save.v2`: vira "Jogo 1", não duplica no segundo F5.

## Achados

### 1. Save com campo ausente deixa a tela preta para sempre
- **Área:** menu, "Continuar".
- **Passos:** criar um jogo; no console apagar `survival`, `crafting`, `eco`, `events`, `player` ou `cells` de `deriva.save.v2:<id>` (ou pôr `null` dentro de `cells`); F5; "Continuar".
- **Esperado:** aviso e volta ao menu.
- **Obtido:** cortina preta permanente, `pageerror` em `Save.read`. F5 volta ao menu, mas o jogo nunca carrega. O save original fica intacto. Sem `time`, o menu some e o laço de renderização morre (0 quadros em 2 s, erro em `src/game/ui/Radar.ts:45`).
- **Gravidade:** alta (é travamento, mas só foi obtido com dados adulterados).
- **Evidência:** `qa/prints/2026-12-12-save-compatibilidade/danificado-semSurvival.png`; `src/game/core/Save.ts:197-202` só protege o `JSON.parse`; `src/game/ui/TitleScreen.ts:277-283` remove o menu antes de ler.
- **Reproduzido?** sim.

### 2. Um item ruim na lista de jogos deixa a tela inicial sem menu
- **Passos:** (a) `deriva.saves.v1` com `null` em `slots`; (b) um item sem `name`; (c) chave antiga `deriva.save.v2` = `{"version":2}`. F5.
- **Esperado:** ignorar o item ruim e mostrar o menu. **Obtido:** menu vazio, nem "Novo jogo"; todos os jogos ficam inacessíveis até limpar o armazenamento à mão.
- **Gravidade:** alta (só com dados adulterados ou muito antigos).
- **Evidência:** `danificado-indiceSlotNull.png`, `danificado-indiceSemNome.png`, `danificado-antigaSemCells.png`; `Save.ts:99-101`, `Save.ts:117`, `TitleScreen.ts:59`.
- **Reproduzido?** sim.

### 3. Lista de jogos ilegível faz todos os jogos sumirem, sem aviso
- **Passos:** cortar o JSON de `deriva.saves.v1`; F5; iniciar um jogo novo.
- **Esperado:** reconstruir a lista a partir das chaves `deriva.save.v2:*`, ou avisar.
- **Obtido:** menu como de primeira vez; o jogo novo vira "Jogo 1" e sobrescreve a lista. Os dados antigos continuam no armazenamento, mas órfãos.
- **Gravidade:** alta.
- **Evidência:** `indice-corrompido-menu.png`; `Save.ts:72-77`.
- **Reproduzido?** sim.

Relacionado (média): jogo com JSON cortado ou `version` diferente de 2 abre em silêncio como **jogo novo** e cria um "Jogo 2" (`TitleScreen.ts:283-284`). O original fica intacto na lista, mas o jogador pode achar que perdeu o progresso. Reproduzido.

### 4. Jogo apagado volta, e duas abas se sobrescrevem
- **Passos:** abrir o mesmo jogo em duas abas. (a) Ganhar 50 de sucata na aba B e salvar; a aba A salva depois. (b) Apagar o jogo numa terceira aba; a aba A salva.
- **Obtido:** (a) o save fica com 1 de sucata em vez de 51, sem aviso; (b) o jogo apagado reaparece como "Jogo 2".
- **Gravidade:** média.
- **Evidência:** `Save.ts:175-182`.
- **Reproduzido?** sim.

### 5. Fechar sem `beforeunload` perde o que veio depois do último autosave
- **Passos:** ganhar itens e fechar a página sem `beforeunload` (como o sistema do celular matando a aba, ou queda do navegador).
- **Obtido:** os itens somem. Perda de até 30 s. Ao disparar `visibilitychange` (oculta) e `pagehide`, nada é salvo. Abrir o menu de pausa também não salva: depois de 31 s pausado, o save tinha 17 de sucata e a memória 20.
- **Esperado:** salvar ao esconder a aba e ao pausar.
- **Gravidade:** média (desktop fechando normalmente não perde nada).
- **Evidência:** `src/game/core/Game.ts:675-684`; não há ouvinte de `visibilitychange` ou `pagehide` no jogo.
- **Reproduzido?** sim na emulação. **Não testado em iOS ou Android reais.**

### 6. Armazenamento cheio ou bloqueado: aviso fraco
- **Obtido:** o save anterior fica íntegro e o jogo não quebra. Mas o aviso aparece uma única vez, por 3 s; o menu de pausa continua dizendo "Salva sozinho a cada 30 s"; o autosave com armazenamento bloqueado diz "está cheio, apague jogos antigos"; "Salvar e sair" com armazenamento cheio diz "o navegador bloqueou". Um jogo novo com disco cheio não é salvo e se perde ao sair.
- **Gravidade:** média.
- **Evidência:** `armazenamento-cheio-toast.png`, `armazenamento-cheio-sair.png`; `Game.ts:678-682`, `src/game/ui/PauseMenu.ts:95` e `:120`.
- Relacionado (baixa): com o armazenamento cheio, a migração da chave antiga falha em silêncio e o jogo antigo não aparece (a chave continua lá; `Save.ts:93`).
- **Reproduzido?** sim.

### 7. Bolsa térmica ativa se perde ao carregar
- **Passos:** usar a bolsa térmica, salvar, recarregar. **Obtido:** `survival.warmth` = 0; o item já foi gasto.
- **Gravidade:** baixa. **Evidência:** `Save.ts:70` (`warmth` fora de `SURVIVAL_KEYS`). **Reproduzido?** sim (estado posto pelo console).

### 8. Celular em retrato: botão "Começar" fica fora da tela
- **Passos:** `?toque` em 390×844, 360×740 ou 430×932; "Jogar assim mesmo"; "Novo jogo".
- **Obtido:** só o boneco 3D aparece. Opções e "Começar" ficam à direita da tela (x de 400 a 510), com `overflow: hidden`; arrastar o dedo não rola.
- **Esperado:** criador empilhado ou rolável.
- **Gravidade:** média (contorno: girar o aparelho).
- **Evidência:** `retrato-criador-390x844.png`; `src/game/ui/style.css:249-251`.
- **Reproduzido?** sim (emulação).

### 9. Celular em retrato: cosméticos
- Na lista de jogos salvos o nome do jogo some e o resto vira "me..." e "salv..." (`compat-chrome-cel-retrato-390x844-lista.png`).
- O botão "Lançar" cobre os espaços 9 e 0 da barra (`compat-chrome-cel-retrato-390x844-jogo.png`).
- **Gravidade:** baixa. **Reproduzido?** sim (emulação).

## Matriz navegador × resolução

Cada célula "ok": menu, criar personagem, jogar no espaço, inventário, pausa, salvar e sair, "Continuar" com o item de volta, e a cena `?teste=hydra`, sem `pageerror`.

| Resolução | Chrome | Edge | Firefox | WebKit |
|---|---|---|---|---|
| 1280×720 | ok | ok | ok (nota 1) | não testado |
| 1366×768 | ok | ok | ok | ok |
| 1920×1080 | ok | ok | ok | ok |
| 2560×1440 | ok | ok | ok | não testado |
| 3440×1440 | ok | ok | ok | não testado |
| 844×390 toque | ok | ok | inconclusivo (nota 2) | ok |
| 390×844 toque | achados 8 e 9 | achado 8 | não testado | achado 8 |
| 1180×820 toque | ok | ok | não testado | ok |
| 820×1180 toque | ok | ok | ok | ok |

Nota 1: um `pageerror: Closed before resume completed` no Firefox, ao sair da cena por navegação (provável `AudioContext` fechado com `resume()` pendente, `src/game/ui/Ambience.ts:96` e `:145`; causa só por análise de código). Gravidade baixa, sem efeito visível.

Nota 2: no Firefox em 844×390 o print mostra o inventário fora do centro, saindo da tela (`compat-firefox-cel-paisagem-844x390-inventario.png`), e o toque no botão Menu em seguida não foi aceito. Pode ser animação capturada no meio ou efeito da automação. **Suspeita não confirmada**, falta repetir.

A ida e volta completa do save foi repetida no Edge, com o mesmo resultado do Chrome.

Observações: modelos `/__l5e/...` não carregam localmente (ambiente). No WebKit headless a cena de Hydra demora bastante a sair da cortina preta e depois desenha normalmente. Em telas baixas, painéis abertos cobrem a barra e o botão Menu (esperado).

## Não testado

- Aparelhos reais (celular e tablet), iOS Safari de verdade, gestos, tela cheia, rotação física.
- Co-op (fora da rodada).
- WebKit em 1280×720, 2560×1440 e ultrawide; Firefox com toque em 390×844 e 1180×820; repetição da nota 2 (varredura encerrada a pedido do dono).
- Ida e volta completa em Firefox e WebKit (neles, só salvar e continuar com um item).
- Fechar exatamente durante a gravação: `setItem` é síncrono; só análise de código (entre gravar os dados e a lista, `Save.ts:175-189`, um jogo novo poderia ficar órfão).
- Queda real do processo do navegador; modo anônimo de cada navegador; limite de armazenamento do Safari.
- Áudio e desempenho.
