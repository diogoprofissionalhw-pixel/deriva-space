// Limite diário de tokens do Claude para todos os agentes do prédio juntos.
// Conta em tempo real (cada mensagem do stream-json), zera à meia-noite de Brasília e guarda tudo em predio/dados/.
// Só lê arquivos do próprio prédio: nada de chaves, .env ou ~/.deriva.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const PRAZO_PEDIDO = 30 * 60_000;
export const PADRAO = { limite_base_tokens: 300_000, percentual_base: 15, degrau: 15 };

/** Brasília é UTC-3 o ano todo (sem horário de verão desde 2019). */
const BRASILIA = 3 * 3_600_000;

/** 'AAAA-MM-DD' do dia em Brasília. */
export function diaDe(ms) {
  return new Date(ms - BRASILIA).toISOString().slice(0, 10);
}

/** haiku / sonnet / opus / outro: o log guarda a família para ponderar depois. */
export function familiaDoModelo(nome) {
  const m = /haiku|sonnet|opus|fable/i.exec(String(nome ?? ''));
  return m ? m[0].toLowerCase() : 'outro';
}

const inteiro = (x) => (Number.isFinite(x) && x > 0 ? Math.round(x) : 0);

/** Lê predio/limite.json; campo ausente ou inválido volta ao padrão. */
export function lerConfig(arquivo) {
  let c = {};
  try { c = JSON.parse(readFileSync(arquivo, 'utf8')); } catch { /* usa o padrão */ }
  const bom = (k) => (Number.isFinite(c[k]) && c[k] > 0 ? c[k] : PADRAO[k]);
  return { limite_base_tokens: bom('limite_base_tokens'), percentual_base: bom('percentual_base'), degrau: bom('degrau') };
}

/**
 * Interpreta o stream-json de UM processo `claude -p` e devolve só o que é novo.
 * - Cada mensagem do modelo aparece várias vezes (um bloco por linha) com o mesmo id: conta uma vez só,
 *   guardando o maior valor visto e devolvendo apenas a diferença.
 * - Com --include-partial-messages, `message_delta` traz a saída final da mensagem; a linha `assistant`
 *   do subagente traz entrada e criação de cache exatas e a saída que o modelo tinha naquele instante.
 * - A linha `result` é cumulativa (por processo) e tem o total certo por modelo, subagentes incluídos:
 *   só serve para conferir e cobrir o que o stream não mostrou. Nunca soma por cima do que já foi contado.
 */
export class UsoDoStream {
  constructor(agentePadrao) {
    this.agentePadrao = agentePadrao;
    this.vistas = new Map(); // id da mensagem → { modelo, agente, entrada, saida, criacao, leitura }
    this.subagentes = new Map(); // tool_use_id → nome do subagente
    this.contado = new Map(); // família do modelo (nome completo) → totais já entregues
    this.atual = null; // mensagem aberta por message_start (message_delta não traz o id)
  }

  /** Devolve uma lista de { agente, modelo, entrada, saida, criacao, leitura } com as diferenças. */
  alimentar(m) {
    if (!m || typeof m !== 'object') return [];
    if (m.type === 'system' && m.subtype === 'task_started' && m.tool_use_id) {
      this.subagentes.set(m.tool_use_id, m.subagent_type || this.agentePadrao);
      return [];
    }
    if (m.type === 'stream_event' && !m.parent_tool_use_id) {
      const e = m.event ?? {};
      if (e.type === 'message_start' && e.message?.id) {
        this.atual = e.message.id;
        return this.mensagem(e.message.id, e.message.model, e.message.usage, null);
      }
      if (e.type === 'message_delta' && this.atual) return this.mensagem(this.atual, undefined, e.usage, null);
      return [];
    }
    if (m.type === 'assistant' && m.message?.id) {
      const agente = m.parent_tool_use_id ? (this.subagentes.get(m.parent_tool_use_id) ?? this.agentePadrao) : null;
      return this.mensagem(m.message.id, m.message.model, m.message.usage, agente);
    }
    if (m.type === 'result' && m.modelUsage) return this.conferir(m.modelUsage);
    return [];
  }

  mensagem(id, modelo, uso, agente) {
    if (!uso) return [];
    const antes = this.vistas.get(id) ?? { modelo: modelo ?? 'desconhecido', agente: agente ?? this.agentePadrao, entrada: 0, saida: 0, criacao: 0, leitura: 0 };
    if (modelo) antes.modelo = modelo;
    if (agente) antes.agente = agente;
    const novo = {
      entrada: Math.max(antes.entrada, inteiro(uso.input_tokens)),
      saida: Math.max(antes.saida, inteiro(uso.output_tokens)),
      criacao: Math.max(antes.criacao, inteiro(uso.cache_creation_input_tokens)),
      leitura: Math.max(antes.leitura, inteiro(uso.cache_read_input_tokens)),
    };
    const dif = { agente: antes.agente, modelo: antes.modelo };
    let algo = false;
    for (const k of ['entrada', 'saida', 'criacao', 'leitura']) {
      dif[k] = novo[k] - antes[k];
      if (dif[k]) algo = true;
    }
    this.vistas.set(id, { ...antes, ...novo });
    if (!algo) return [];
    this.somar(antes.modelo, dif);
    return [dif];
  }

  somar(modelo, dif) {
    const t = this.contado.get(modelo) ?? { entrada: 0, saida: 0, criacao: 0, leitura: 0 };
    for (const k of ['entrada', 'saida', 'criacao', 'leitura']) t[k] += dif[k];
    this.contado.set(modelo, t);
  }

  /** O que o `result` diz que gastou e o stream ainda não tinha mostrado (nunca negativo). */
  conferir(modelUsage) {
    const saida = [];
    for (const [modelo, u] of Object.entries(modelUsage)) {
      const ja = this.contado.get(modelo) ?? { entrada: 0, saida: 0, criacao: 0, leitura: 0 };
      const real = { entrada: inteiro(u.inputTokens), saida: inteiro(u.outputTokens), criacao: inteiro(u.cacheCreationInputTokens), leitura: inteiro(u.cacheReadInputTokens) };
      const dif = { agente: this.agentePadrao, modelo };
      let algo = false;
      for (const k of ['entrada', 'saida', 'criacao', 'leitura']) {
        dif[k] = Math.max(0, real[k] - ja[k]);
        if (dif[k]) algo = true;
      }
      if (!algo) continue;
      this.somar(modelo, dif);
      saida.push(dif);
    }
    return saida;
  }
}

const zero = () => ({ entrada: 0, saida: 0, criacao: 0, leitura: 0 });

/** O contador do dia, o degrau, as tarefas pausadas e o pedido aberto. Tudo em disco. */
export class Limite {
  constructor({ dados, configuracao, agora = Date.now }) {
    this.agora = agora;
    this.configuracao = configuracao;
    this.arquivo = path.join(dados, 'limite-uso.json');
    this.registros = path.join(dados, 'limite-registros.jsonl');
    this.marcador = path.join(dados, 'limite-marcador.json');
    mkdirSync(dados, { recursive: true });
    let s = null;
    try { s = JSON.parse(readFileSync(this.arquivo, 'utf8')); } catch { /* primeiro uso */ }
    this.s = s && typeof s === 'object' ? s : {};
    this.s.porAgente ??= {};
    this.s.gratis ??= 0;
    this.s.leitura ??= 0;
    this.s.total ??= 0;
    this.s.degrau ??= 1;
    this.s.pausadas ??= [];
    this.s.pedido ??= null;
    this.s.parado ??= false;
    this.s.dia ??= diaDe(this.agora());
    this.virouDia();
    this.salvar();
  }

  get config() { return typeof this.configuracao === 'function' ? this.configuracao() : this.configuracao; }

  salvar() { writeFileSync(this.arquivo, JSON.stringify(this.s, null, 1)); }

  /** Meia-noite de Brasília: zera tudo e volta ao primeiro degrau. Devolve true se zerou. */
  virouDia() {
    const hoje = diaDe(this.agora());
    if (this.s.dia === hoje) return false;
    Object.assign(this.s, { dia: hoje, total: 0, leitura: 0, gratis: 0, porAgente: {}, degrau: 1, pausadas: [], pedido: null, parado: false });
    this.salvar();
    return true;
  }

  percentual(degrau = this.s.degrau) {
    const c = this.config;
    return c.percentual_base + (degrau - 1) * c.degrau;
  }

  /** Tokens permitidos hoje no degrau atual: cada degrau vale limite_base_tokens. */
  get limite() { return this.config.limite_base_tokens * this.s.degrau; }

  /**
   * Conta o uso de uma mensagem (já sem repetição). Entrada, saída e criação de cache entram no limite;
   * a leitura de cache só é mostrada. Devolve true quando este registro fez o contador bater no limite.
   */
  registrar({ agente, tarefa, modelo, entrada = 0, saida = 0, criacao = 0, leitura = 0 }) {
    this.virouDia();
    const gasto = entrada + saida + criacao;
    if (!gasto && !leitura) return false;
    const nome = agente || 'conversa livre';
    this.s.total += gasto;
    this.s.leitura += leitura;
    const a = (this.s.porAgente[nome] ??= zero());
    a.entrada += entrada; a.saida += saida; a.criacao += criacao; a.leitura += leitura;
    this.log({ t: this.agora(), dia: this.s.dia, agente: nome, tarefa, modelo: familiaDoModelo(modelo), modeloCompleto: modelo, entrada, saida, criacao, leitura });
    const estourou = !this.s.parado && !this.s.pedido && this.s.total >= this.limite;
    this.salvar();
    return estourou;
  }

  /** Modelo gratuito: aparece à parte e nunca entra no limite. */
  registrarGratis({ agente, tarefa, tokens = 0, modelo }) {
    this.virouDia();
    const n = inteiro(tokens);
    if (!n) return;
    this.s.gratis += n;
    this.log({ t: this.agora(), dia: this.s.dia, agente: agente || 'gratuito', tarefa, modelo: 'gratuito', modeloCompleto: modelo, gratis: n });
    this.salvar();
  }

  log(linha) {
    try { appendFileSync(this.registros, JSON.stringify(linha) + '\n'); } catch { /* o contador em memória segue valendo */ }
  }

  /** Para tudo ao estourar: guarda as pausadas e abre o pedido de 30 minutos. */
  estourar(pausadas) {
    this.s.pausadas = [...new Set([...this.s.pausadas, ...pausadas])];
    this.s.pedido = { criado: this.agora(), de: this.s.degrau };
    this.s.parado = true;
    this.salvar();
  }

  get bloqueado() { this.virouDia(); return this.s.parado; }

  /** "Continuar até 30%": sobe um degrau. Devolve as tarefas pausadas para retomar. */
  continuar() {
    if (!this.s.pedido) throw new Error('Não há pedido de limite aberto.');
    this.s.degrau += 1;
    const voltar = this.s.pausadas;
    Object.assign(this.s, { pausadas: [], pedido: null, parado: false });
    this.salvar();
    return voltar;
  }

  /** "Parar até amanhã": segue tudo pausado até o contador zerar. */
  pararAteAmanha() {
    if (!this.s.pedido) throw new Error('Não há pedido de limite aberto.');
    this.s.pedido = null;
    this.s.parado = true;
    this.salvar();
  }

  /** Sem resposta em 30 minutos vale "Parar até amanhã". Devolve true se venceu agora. */
  vencer() {
    if (this.virouDia() || !this.s.pedido) return false;
    if (this.agora() - this.s.pedido.criado < PRAZO_PEDIDO) return false;
    this.pararAteAmanha();
    return true;
  }

  /** O que a tela mostra. */
  resumo() {
    this.virouDia();
    const limite = this.limite;
    const p = this.s.pedido;
    return {
      dia: this.s.dia, total: this.s.total, limite, percentual: limite ? Math.round((this.s.total / limite) * 100) : 0,
      degrau: this.percentual(), proximoDegrau: this.percentual(this.s.degrau + 1),
      leitura: this.s.leitura, gratis: this.s.gratis, parado: this.s.parado,
      pedido: p ? { criado: p.criado, expira: p.criado + PRAZO_PEDIDO } : null,
      agentes: Object.entries(this.s.porAgente)
        .map(([nome, u]) => ({ nome, tokens: u.entrada + u.saida + u.criacao, leitura: u.leitura }))
        .sort((x, y) => y.tokens - x.tokens),
    };
  }
}

/** Tokens do log entre dois instantes (só os que contam no limite). */
export function somarLog(arquivo, de, ate = Date.now()) {
  let total = 0;
  let texto = '';
  try { texto = readFileSync(arquivo, 'utf8'); } catch { /* sem registros */ }
  for (const l of texto.split('\n')) {
    if (!l) continue;
    try {
      const r = JSON.parse(l);
      if (r.t >= de && r.t <= ate && !r.gratis) total += (r.entrada ?? 0) + (r.saida ?? 0) + (r.criacao ?? 0);
    } catch { /* linha cortada */ }
  }
  return total;
}

/** A regra de 3: a % da tela do plano subiu de `antes` para `depois` com `tokens` gastos. */
export function regraDeTres(tokens, antes, depois, percentualBase = PADRAO.percentual_base) {
  const pontos = depois - antes;
  if (!(pontos > 0)) throw new Error('A porcentagem depois precisa ser maior que a de antes.');
  if (!(tokens > 0)) throw new Error('O contador não registrou tokens nesse intervalo.');
  const por1 = tokens / pontos;
  return { por1, base: Math.round(por1 * percentualBase) };
}
