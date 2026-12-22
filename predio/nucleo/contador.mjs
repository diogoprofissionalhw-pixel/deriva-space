// Contador diário de tokens do Claude, de todos os agentes do prédio juntos. Só mostra o gasto: não para nada.
// Conta em tempo real (cada mensagem do stream-json), zera à meia-noite de Brasília e guarda tudo em predio/dados/.
// Só lê arquivos do próprio prédio: nada de chaves, .env ou ~/.deriva.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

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

/** O gasto do dia, por agente. Tudo em disco (os nomes dos arquivos vêm do antigo limite, para não perder o histórico). */
export class Contador {
  constructor({ dados, agora = Date.now }) {
    this.agora = agora;
    this.arquivo = path.join(dados, 'limite-uso.json');
    this.registros = path.join(dados, 'limite-registros.jsonl');
    mkdirSync(dados, { recursive: true });
    let s = null;
    try { s = JSON.parse(readFileSync(this.arquivo, 'utf8')); } catch { /* primeiro uso */ }
    s = s && typeof s === 'object' ? s : {};
    // campos do antigo limite (degrau, pedido, parado, pausadas) ficam para trás
    this.s = { dia: s.dia ?? diaDe(this.agora()), total: s.total ?? 0, leitura: s.leitura ?? 0, gratis: s.gratis ?? 0, porAgente: s.porAgente ?? {} };
    this.virouDia();
    this.salvar();
  }

  salvar() { writeFileSync(this.arquivo, JSON.stringify(this.s, null, 1)); }

  /** Meia-noite de Brasília: zera o contador. Devolve true se zerou. */
  virouDia() {
    const hoje = diaDe(this.agora());
    if (this.s.dia === hoje) return false;
    Object.assign(this.s, { dia: hoje, total: 0, leitura: 0, gratis: 0, porAgente: {} });
    this.salvar();
    return true;
  }

  /** Soma o uso de uma mensagem (já sem repetição). O total é entrada + saída + criação de cache; a leitura de cache fica à parte. */
  registrar({ agente, tarefa, modelo, entrada = 0, saida = 0, criacao = 0, leitura = 0 }) {
    this.virouDia();
    const gasto = entrada + saida + criacao;
    if (!gasto && !leitura) return;
    const nome = agente || 'conversa livre';
    this.s.total += gasto;
    this.s.leitura += leitura;
    const a = (this.s.porAgente[nome] ??= zero());
    a.entrada += entrada; a.saida += saida; a.criacao += criacao; a.leitura += leitura;
    this.log({ t: this.agora(), dia: this.s.dia, agente: nome, tarefa, modelo: familiaDoModelo(modelo), modeloCompleto: modelo, entrada, saida, criacao, leitura });
    this.salvar();
  }

  /** Modelo gratuito: aparece à parte, fora do total do Claude. */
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

  /** O que a tela mostra. */
  resumo() {
    this.virouDia();
    return {
      dia: this.s.dia, total: this.s.total, leitura: this.s.leitura, gratis: this.s.gratis,
      agentes: Object.entries(this.s.porAgente)
        .map(([nome, u]) => ({ nome, tokens: u.entrada + u.saida + u.criacao, leitura: u.leitura }))
        .sort((x, y) => y.tokens - x.tokens),
    };
  }
}
