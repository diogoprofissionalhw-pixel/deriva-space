// Tarefas que a central dispara com `claude -p`: abrir, acompanhar, interromper e retomar.
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ORQUESTRADOR } from './estado.mjs';
import { FECHO } from './historico.mjs';
import { semChaves } from './gratis.mjs';
import { anotarFamilia, matarFamilia } from './processos.mjs';
import { UsoDoStream } from './limite.mjs';
import { REGRAS } from './regras.mjs';
import { curto, mascarar } from './resumo.mjs';

export const MAXIMO = 3;

const PEDIR = 'node predio/pedir-aprovacao.mjs';
const PEDIR_GRATIS = 'node predio/pedir-gratis.mjs';
const HOOKS_GIT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'hooks', 'git').replaceAll('\\', '/');
// quem está esperando você não pode morrer pelo limite de tempo do terminal
const ESPERA = String(32 * 60_000);

/**
 * O que cada área faz sem perguntar. Fica no código: a agenda não consegue ampliar.
 * Ler dentro do projeto já é livre no Claude Code; fora dele, pede aprovação.
 */
export function liberado(area) {
  if (area === 'marketing') return ['Edit(marketing/**)'];
  if (area === 'qa') return ['Edit(qa/**)'];
  return ['Edit(marketing/**)', 'Edit(qa/**)'];
}

/**
 * As tarefas não carregam as configurações pessoais, então as skills de motion ficariam
 * de fora. Entram só esses plugins, sem permissões, hooks ou conectores seus.
 */
export function pluginsDeMotion(base = path.join(homedir(), '.claude', 'plugins', 'synced')) {
  if (!existsSync(base)) return [];
  return readdirSync(base).flatMap((conta) => {
    try {
      return readdirSync(path.join(base, conta), { withFileTypes: true })
        .filter((e) => e.isDirectory() && /^motion-/.test(e.name))
        .map((e) => path.join(base, conta, e.name));
    } catch { return []; }
  });
}

export class Tarefas {
  constructor({ raiz, dados, agentes, urlCentral, aoEncerrar, restauracao, gratis, avisar = () => {}, aoUsar = () => {} }) {
    Object.assign(this, { raiz, dados, agentes, urlCentral, aoEncerrar, restauracao, gratis, avisar, aoUsar });
    this.gratuitas = new Map(); // id → AbortController das que estão num modelo gratuito
    this.arquivo = path.join(dados, 'tarefas.json');
    this.vivas = new Map();
    mkdirSync(dados, { recursive: true });
    try { this.lista = JSON.parse(readFileSync(this.arquivo, 'utf8')); } catch { this.lista = []; }
    // a central caiu no meio: o que sobrou vivo é encerrado e a tarefa pode ser retomada
    for (const t of this.lista) {
      if (t.status === 'fila') t.status = 'interrompida';
      if (t.status !== 'rodando') continue;
      matarFamilia(0, new Map(t.familia ?? []), false);
      t.status = 'interrompida';
      this.evento(t, 'TarefaInterrompida', { queda: true });
      this.fotoDepois(t);
    }
    this.salvar();
  }

  salvar() {
    // só as terminadas saem da lista por idade: nada parado se perde
    const paradas = (t) => t.status !== 'concluida' && t.status !== 'erro';
    let sobram = this.lista.length - 60;
    this.lista = this.lista.filter((t) => paradas(t) || sobram-- <= 0);
    writeFileSync(this.arquivo, JSON.stringify(this.lista, null, 1));
  }

  evento(t, ev, extra = {}) {
    appendFileSync(path.join(this.dados, 'eventos.jsonl'), JSON.stringify({
      t: Date.now(), ev, s: t.sessao, ag: t.agente || undefined, tarefa: t.id, orig: t.origem, ...extra,
    }) + '\n');
  }

  interrompidas() { return this.lista.filter((t) => t.status === 'interrompida'); }

  /** Interrompidas e na fila: o que dá para continuar ou excluir. */
  paradas() { return this.lista.filter((t) => t.status === 'interrompida' || t.status === 'fila'); }

  nova({ agente, pedido, origem, agenda, fluxo }) {
    const conhecido = !agente || this.agentes.some((a) => a.nome === agente);
    if (!conhecido) throw new Error(`Agente desconhecido: ${agente}`);
    if (!String(pedido ?? '').trim()) throw new Error('Escreva o que o agente deve fazer.');
    this.conferirVaga(agente, fluxo);
    const t = {
      id: randomUUID().slice(0, 8), agente: agente || null, pedido: String(pedido).slice(0, 4000),
      origem, agenda, fluxo, sessao: randomUUID(), status: 'rodando', criada: Date.now(),
    };
    // só texto: a central chama o modelo gratuito direto; se não der, a tarefa abre no Claude
    if (!fluxo && this.gratis?.aceita(t.agente)) t.via = 'gratis';
    this.fotoAntes(t);
    this.lista.push(t);
    this.abrir(t, false);
    return t;
  }

  /** Uma tarefa por agente; o orquestrador pode ter uma de cada fluxo ao mesmo tempo. */
  conferirVaga(agente, fluxo) {
    const rodando = this.lista.filter((t) => t.status === 'rodando');
    if (rodando.length >= MAXIMO) throw new Error(`Já há ${MAXIMO} tarefas rodando. Espere uma terminar.`);
    if (rodando.some((t) => (t.agente ?? '') === (agente ?? '') && (t.fluxo ?? '') === (fluxo ?? ''))) throw new Error('Esse agente já está com uma tarefa em andamento.');
  }

  /** Retoma já; sem vaga, entra na fila e começa quando der. */
  retomar(t) {
    try {
      this.conferirVaga(t.agente, t.fluxo);
    } catch {
      t.status = 'fila';
      this.salvar();
      return;
    }
    this.fotoAntes(t);
    t.status = 'rodando';
    this.abrir(t, true);
  }

  /** Sem ponto de restauração a tarefa não começa. */
  fotoAntes(t) {
    try {
      this.restauracao?.antes(t.id);
    } catch (e) {
      throw new Error(`Não consegui criar o ponto de restauração, a tarefa não começou: ${curto(e.stderr || e.message, 200)}`);
    }
  }

  fotoDepois(t) {
    try {
      this.restauracao?.depois(t.id);
    } catch (e) { this.avisar(`Não consegui fotografar o fim da tarefa: ${curto(e.stderr || e.message, 200)}`); }
  }

  puxarFila() {
    for (const t of this.lista.filter((x) => x.status === 'fila')) {
      try { this.retomar(t); } catch (e) { this.avisar(e.message); }
    }
  }

  /** Tira da lista e da fila. Os arquivos que a tarefa já produziu ficam como estão. */
  excluir(id) {
    const t = this.paradas().find((x) => x.id === id);
    if (!t) throw new Error('Essa tarefa não está parada.');
    this.lista.splice(this.lista.indexOf(t), 1);
    this.evento(t, 'TarefaExcluida');
    this.salvar();
  }

  abrirGratis(t) {
    const controle = new AbortController();
    this.gratuitas.set(t.id, controle);
    this.evento(t, 'UserPromptSubmit', { desc: curto(t.pedido, 160) });
    this.salvar();
    this.gratis.executar(t.agente, { raiz: this.raiz, pedido: t.pedido, sinal: controle.signal }).then(
      (r) => {
        if (this.gratuitas.get(t.id) !== controle) return;
        this.gratuitas.delete(t.id);
        for (const arq of r.arquivos) this.evento(t, 'PostToolUse', { f: 'Write', d: arq, arq });
        this.contarGratis(t, t.agente, r.modelos);
        Object.assign(t, { status: 'concluida', fim: Date.now(), resultado: curto(r.resumo, 400) });
        this.fotoDepois(t);
        const texto = `TÍTULO: ${r.titulo}\nRESUMO: ${r.resumo}\nPROBLEMAS: nenhum\nSITUAÇÃO: concluída`;
        this.evento(t, 'TarefaFim', { res: t.resultado, texto: mascarar(texto), modelos: r.modelos });
        this.salvar();
        this.aoEncerrar(t);
      },
      (e) => {
        if (this.gratuitas.get(t.id) !== controle) return; // interrompida
        this.gratuitas.delete(t.id);
        delete t.via;
        t.voltou = curto(e.message, 220);
        if (e.limite) t.limite = true;
        this.abrir(t, false);
      },
    );
  }

  /**
   * O orquestrador de uma tarefa pede que uma das tarefas de texto rode num modelo gratuito.
   * O material é o pedido da própria tarefa mais os .md indicados, e só de qa/ e marketing/.
   */
  async gratisPara(t, { agente, arquivos = [] }) {
    const viva = this.vivas.get(t.id);
    if (!viva || t.agente !== ORQUESTRADOR) return { feito: false, motivo: 'só o orquestrador de uma tarefa da central pede por aqui' };
    if (!this.gratis?.aceita(agente)) return { feito: false, motivo: 'esta tarefa não tem modelo gratuito configurado' };
    try {
      const material = this.materialDe(arquivos);
      const r = await this.gratis.executar(agente, { raiz: this.raiz, pedido: t.pedido + material, sinal: viva.controle.signal });
      for (const arq of r.arquivos) this.evento(t, 'PostToolUse', { f: 'Write', d: arq, arq });
      viva.gratis.push(...r.modelos);
      this.contarGratis(t, agente, r.modelos);
      return { feito: true, resumo: r.resumo, arquivos: r.arquivos, modelo: r.modelos[0].modelo };
    } catch (e) {
      const motivo = curto(e.message, 220);
      viva.voltas.push(motivo);
      if (e.limite) viva.limite = true;
      return { feito: false, motivo };
    }
  }

  /** Tokens de modelo gratuito: contados à parte, nunca no limite. */
  contarGratis(t, agente, modelos) {
    for (const m of modelos ?? []) this.aoUsar({ gratis: true, agente, tarefa: t.id, modelo: m.modelo, tokens: m.tokens });
  }

  materialDe(arquivos) {
    if (!Array.isArray(arquivos) || arquivos.length > 10) throw new Error('indique até 10 arquivos');
    const raiz = realpathSync(this.raiz);
    return arquivos.map((a) => {
      const completo = realpathSync(path.resolve(raiz, String(a)));
      const rel = path.relative(raiz, completo).split(path.sep).join('/');
      if (!/^(qa|marketing)\/.+\.md$/.test(rel) || rel.split('/').some((p) => p.startsWith('.'))) throw new Error('só entram arquivos .md de qa/ ou marketing/');
      if (statSync(completo).size > 100_000) throw new Error(`${rel} é grande demais para o modelo gratuito`);
      return `\n\nArquivo ${rel}:\n${readFileSync(completo, 'utf8')}`;
    }).join('');
  }

  abrir(t, retomando) {
    if (t.via === 'gratis') return this.abrirGratis(t);
    const segredo = randomBytes(18).toString('hex');
    // no orquestrador, quem limita o que é liberado é o fluxo pedido
    const area = t.fluxo ?? this.agentes.find((a) => a.nome === t.agente)?.area;
    const falso = process.env.PREDIO_CLAUDE;
    const args = [
      ...(falso ? [falso] : []),
      '-p',
      ...(t.agente ? ['--agent', t.agente] : []),
      ...(retomando ? ['--resume', t.sessao] : ['--session-id', t.sessao]),
      '--output-format', 'stream-json', '--verbose',
      // com isto cada mensagem traz a saída final: o limite é conferido durante a tarefa, não só no fim
      '--include-partial-messages',
      '--permission-mode', 'default',
      // só as regras do projeto: um "permitir sempre" pessoal não pode pular a mesa; sem conectores
      '--setting-sources', 'project',
      '--strict-mcp-config',
      '--settings', path.join(this.raiz, 'predio', 'hooks', 'autonomo.json'),
      '--append-system-prompt', `${REGRAS}\n\nRepasse essas regras a qualquer subagente que você chamar.\n\n${FECHO}`,
      ...(area === 'qa' ? [] : pluginsDeMotion().flatMap((p) => ['--plugin-dir', p])),
      // pedir a sua aprovação nunca pede aprovação
      '--allowedTools', `Bash(${PEDIR}:*)`, `PowerShell(${PEDIR}:*)`,
      ...(t.agente === ORQUESTRADOR ? [`Bash(${PEDIR_GRATIS}:*)`] : []),
      ...liberado(area),
    ];
    const env = {
      ...semChaves(process.env), PREDIO_TAREFA: t.id, PREDIO_ORIGEM: t.origem, PREDIO_CENTRAL: this.urlCentral, PREDIO_SEGREDO: segredo,
      BASH_DEFAULT_TIMEOUT_MS: ESPERA, BASH_MAX_TIMEOUT_MS: ESPERA,
      // a trava do push na main: um hook do git que só existe dentro das tarefas
      GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.hooksPath', GIT_CONFIG_VALUE_0: HOOKS_GIT,
    };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_PROJECT_DIR']) delete env[k];

    const filho = spawn(falso ? process.execPath : 'claude', args, {
      cwd: this.raiz, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, detached: process.platform !== 'win32',
    });
    const viva = { filho, segredo, familia: new Map(), resto: '', erros: '', retomando, controle: new AbortController(), gratis: [], voltas: [], uso: new UsoDoStream(t.agente ?? 'conversa livre') };
    this.vivas.set(t.id, viva);
    t.pid = filho.pid;

    // o pedido vai pela entrada padrão: nada de aspas na linha de comando
    filho.stdin.on('error', () => {});
    filho.stdin.end(retomando ? 'A tarefa foi interrompida. Continue de onde parou e conclua.' : t.pedido);
    filho.stdout.setEncoding('utf8');
    filho.stdout.on('data', (parte) => {
      const linhas = (viva.resto + parte).split('\n');
      viva.resto = linhas.pop();
      for (const l of linhas) {
        try {
          const m = JSON.parse(l);
          for (const u of viva.uso.alimentar(m)) this.aoUsar({ ...u, tarefa: t.id });
          if (m.type === 'result') {
            viva.resultado = m.result ?? m.subtype;
            viva.falhou = m.is_error === true;
            viva.modelos = Object.keys(m.modelUsage ?? {}).map((modelo) => ({ modelo, provedor: 'Claude Code' }));
          }
        } catch { /* linha que não é JSON */ }
      }
    });
    filho.stderr.on('data', (d) => { viva.erros = (viva.erros + d).slice(-2000); });
    filho.on('error', (e) => { viva.erros += e.message; this.terminou(t, viva, 1); });
    filho.on('close', (codigo) => this.terminou(t, viva, codigo));
    this.evento(t, 'UserPromptSubmit', { desc: curto(t.pedido, 160) });
    this.salvar();
  }

  terminou(t, viva, codigo) {
    if (this.vivas.get(t.id) !== viva) return; // já tratada (interrompida ou reaberta)
    this.vivas.delete(t.id);
    viva.controle.abort();
    // servidores e navegadores que ficaram para trás
    matarFamilia(t.pid, viva.familia, false);
    // interrompida cedo demais não tem conversa para retomar: começa de novo
    if (viva.retomando && codigo !== 0 && /no conversation found/i.test(viva.erros)) {
      t.sessao = randomUUID();
      this.abrir(t, false);
      return;
    }
    const falhou = codigo !== 0 || viva.falhou;
    t.status = falhou ? 'erro' : 'concluida';
    t.fim = Date.now();
    t.resultado = curto(viva.resultado ?? viva.erros ?? '', 400);
    delete t.familia;
    this.fotoDepois(t);
    const modelos = [...viva.gratis, ...(viva.modelos ?? [])];
    const voltou = [t.voltou, ...viva.voltas].filter(Boolean).join(' · ') || undefined;
    const quem = { modelos: modelos.length ? modelos : undefined, voltou, limite: t.limite || viva.limite || undefined };
    if (falhou) this.evento(t, 'StopFailure', { erro: curto(viva.resultado || viva.erros || `saiu com código ${codigo}`, 200), ...quem });
    else this.evento(t, 'TarefaFim', { res: t.resultado, texto: mascarar(viva.resultado ?? '').slice(-4000), ...quem });
    this.salvar();
    this.aoEncerrar(t);
  }

  /** Atualiza a lista de processos filhos de cada tarefa viva. */
  async vigiar() {
    for (const [id, viva] of this.vivas) {
      await anotarFamilia(viva.filho.pid, viva.familia);
      const t = this.lista.find((x) => x.id === id);
      if (t && this.vivas.get(id) === viva) { t.familia = [...viva.familia]; this.salvar(); }
    }
  }

  /** Para tudo e devolve os ids. A reunião usa o evento 'TarefaPausada'. */
  interromperTudo(evento = 'TarefaInterrompida') {
    const paradas = [];
    // a fila sai antes, para nada começar no lugar do que está parando
    for (const t of this.lista.filter((x) => x.status === 'fila')) {
      t.status = 'interrompida';
      paradas.push(t.id);
    }
    for (const [id, controle] of [...this.gratuitas]) {
      const t = this.lista.find((x) => x.id === id);
      this.gratuitas.delete(id);
      controle.abort();
      Object.assign(t, { status: 'interrompida', parou: Date.now() });
      this.evento(t, evento);
      this.fotoDepois(t);
      this.aoEncerrar(t);
      paradas.push(id);
    }
    for (const [id, viva] of [...this.vivas]) {
      const t = this.lista.find((x) => x.id === id);
      this.vivas.delete(id);
      viva.controle.abort();
      matarFamilia(viva.filho.pid, viva.familia, viva.filho.exitCode === null);
      t.status = 'interrompida';
      t.parou = Date.now();
      delete t.familia;
      this.evento(t, evento);
      this.fotoDepois(t);
      this.aoEncerrar(t);
      paradas.push(id);
    }
    this.salvar();
    return paradas;
  }

  daSegredo(segredo) {
    for (const [id, viva] of this.vivas) if (viva.segredo === segredo) return this.lista.find((t) => t.id === id);
    return null;
  }

  resumo() {
    return this.lista.slice(-12).map((t) => ({
      id: t.id, agente: t.agente, pedido: mascarar(t.pedido).slice(0, 160), origem: t.origem,
      status: t.status, criada: t.criada, resultado: t.resultado,
    }));
  }
}
