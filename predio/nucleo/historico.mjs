// Histórico de tarefas: junta os eventos em registros (pedido, etapas, resultado) para o mural,
// os avisos de entrega e a lista de tarefas paradas. Fica em dados/historico.json.
import { readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ORQUESTRADOR } from './estado.mjs';
import { curto, mascarar } from './resumo.mjs';
import { nomeDe } from '../web/textos.js';

const LIMITE = 500;
const CANDIDATO_VENCE = 24 * 60 * 60_000;
const NOME_FLUXO = { marketing: 'Fluxo de marketing', qa: 'Fluxo de QA' };
const SITUACAO = [[/reprovad/i, 'reprovada'], [/aguard/i, 'aprovacao'], [/erro|falh/i, 'erro'], [/conclu/i, 'concluida']];

/** Pede às tarefas da central um fecho em linguagem simples, que o mural e a voz usam. */
export const FECHO = [
  'Ao terminar, encerre a resposta final com estas quatro linhas, em português simples, sem nomes de ferramentas, comandos ou caminhos:',
  'TÍTULO: <o que foi feito, até 6 palavras, ex.: vídeo dos planetas>',
  'RESUMO: <o resultado, em até 3 frases que qualquer pessoa entenda>',
  'PROBLEMAS: <o que deu errado ou ficou faltando, ou "nenhum">',
  'SITUAÇÃO: <concluída | aguardando sua aprovação | reprovada>',
].join('\n');

/** Separa o fecho (se houver) do resto do texto final. */
export function lerFecho(texto = '') {
  const linha = (rotulo) => {
    const m = new RegExp(`^[\\s*_#>-]*${rotulo}[*_]*\\s*:[*_]*[ \\t]*(.+)$`, 'mi').exec(texto);
    return m?.[1].replace(/[*_`]+/g, '').trim() || undefined;
  };
  const situacao = linha('SITUA[ÇC][ÃA]O');
  return {
    titulo: linha('T[ÍI]TULO'),
    resumo: linha('RESUMO'),
    problemas: linha('PROBLEMAS'),
    status: situacao && SITUACAO.find(([r]) => r.test(situacao))?.[1],
  };
}

/** Tira a marcação e o código de um texto e fica com as primeiras frases. */
export function simplificar(texto, n = 420) {
  if (!texto) return undefined;
  const limpo = mascarar(texto)
    .replace(/```[\s\S]*?```/g, ' ')
    .split('\n')
    .filter((l) => !/^\s*(\||#{1,6}\s|(T[ÍI]TULO|SITUA[ÇC][ÃA]O)\s*:)/i.test(l))
    .map((l) => l.replace(/^\s*(?:[-*]|\d+\.)\s+/, '').replace(/[*_`]+/g, '').trim())
    .filter(Boolean)
    .map((l) => (/[.!?:;…]$/.test(l) ? l : `${l}.`))
    .join(' ')
    .replace(/\s+/g, ' ');
  if (limpo.length <= n) return limpo || undefined;
  const corte = limpo.slice(0, n);
  const fim = Math.max(corte.lastIndexOf('. '), corte.lastIndexOf('! '), corte.lastIndexOf('? '));
  return fim > n / 3 ? corte.slice(0, fim + 1) : `${corte.slice(0, n - 1)}…`;
}

export function tituloDoPedido(pedido = '') {
  const depois = /^Pedido:\s*([\s\S]+)/m.exec(pedido)?.[1] ?? pedido;
  const linha = depois.split('\n').map((l) => l.trim()).find((l) => l && !/^(Fluxo|Etapa única|Fluxo completo)\b/.test(l));
  return curto(linha, 60);
}

export function fraseDe({ nome, titulo, status, etapa }) {
  const t = titulo.replace(/[.!?…]+$/, '');
  if (etapa) return `${nome}: terminei minha parte. ${t}.`;
  if (status === 'aprovacao') return `${nome}: ${t}, pronto para sua aprovação.`;
  if (status === 'reprovada') return `${nome}: ${t} foi reprovado.`;
  if (status === 'erro') return `${nome}: ${t} parou com erro.`;
  return `${nome}: ${t}, concluído.`;
}

const semContagem = () => ({ total: 0, automaticas: 0, aprovadas: 0, negadas: 0 });

export class Historico {
  /**
   * `tarefa(id)` devolve a tarefa da central; `arquivosDe(agente)` lista os resultados recentes dele.
   */
  constructor({ dados, raiz, agentes, tarefa = () => undefined, arquivosDe = () => [] }) {
    Object.assign(this, { raiz, tarefa, arquivosDe });
    this.arquivo = path.join(dados, 'historico.json');
    this.areas = new Map(agentes.map((a) => [a.nome, a.area]));
    this.areas.set(ORQUESTRADOR, 'direcao');
    this.registros = [];
    this.ate = 0; // até onde os eventos já entraram, para não contar duas vezes ao reabrir
    this.sujo = false;
    try {
      const salvo = JSON.parse(readFileSync(this.arquivo, 'utf8'));
      this.registros = salvo.registros ?? [];
      this.ate = salvo.ate ?? 0;
    } catch (e) {
      // arquivo estragado: guarda uma cópia antes de começar outro por cima
      if (e.code !== 'ENOENT') { try { renameSync(this.arquivo, `${this.arquivo}.ruim`); } catch { /* segue sem a cópia */ } }
    }
  }

  salvar(agora = Date.now()) {
    if (!this.sujo) return;
    this.registros = this.registros.filter((r) => !r.aberto || r.tarefa || agora - r.visto < CANDIDATO_VENCE);
    if (this.registros.length > LIMITE) this.registros = this.registros.slice(-LIMITE);
    writeFileSync(`${this.arquivo}.novo`, JSON.stringify({ ate: this.ate, registros: this.registros }));
    renameSync(`${this.arquivo}.novo`, this.arquivo);
    this.sujo = false;
  }

  porTarefa(id) { return this.registros.findLast((r) => r.tarefa === id); }

  doTerminal(sessao) { return this.registros.findLast((r) => r.aberto && !r.tarefa && r.sessao === sessao); }

  criar(ev, extra) {
    const r = {
      id: `${ev.tarefa ?? ev.s.slice(0, 8)}-${ev.t.toString(36)}`, sessao: ev.s, tarefa: ev.tarefa, inicio: ev.t, visto: ev.t,
      aberto: true, ativo: 0, desde: ev.t, etapas: [], arquivos: [], problemas: [], automaticos: [], falhas: 0, aprovacoes: semContagem(), chamadas: {},
      ...extra,
    };
    this.registros.push(r);
    return r;
  }

  /** Aplica um evento e devolve os avisos de entrega que ele gerou. */
  aplicar(ev, { antigo = false } = {}) {
    if (!ev?.ev || !ev.s || ev.f === 'SubagentHandback') return [];
    if (antigo && ev.t <= this.ate) return [];
    this.ate = Math.max(this.ate, ev.t);
    this.sujo = true;
    const avisos = [];
    const agente = ev.ag && this.areas.has(ev.ag) ? ev.ag : undefined;

    if (ev.ev === 'UserPromptSubmit') {
      this.abrir(ev, agente);
      return avisos;
    }
    const r = ev.tarefa ? this.porTarefa(ev.tarefa) : this.doTerminal(ev.s);
    if (!r) return avisos;
    if (ev.ev === 'TarefaExcluida') {
      this.registros.splice(this.registros.indexOf(r), 1);
      return avisos;
    }
    if (ev.ev === 'TarefaFim' || (ev.ev === 'StopFailure' && ev.tarefa && !ev.aid)) {
      this.fechar(r, ev, avisos);
      return avisos;
    }
    if (ev.ev === 'TarefaInterrompida' || ev.ev === 'TarefaPausada') {
      // a central caiu: conta só até o último sinal
      this.pausar(r, ev.queda ? r.visto : ev.t);
      return avisos;
    }
    if (!r.aberto) return avisos;
    r.visto = ev.t;
    const etapa = ev.aid
      ? r.etapas.findLast((e) => e.aid === ev.aid)
      : r.etapas.find((e) => e.principal && (!ev.ag || e.ag === ev.ag));

    switch (ev.ev) {
      case 'SubagentStart':
        if (agente) r.etapas.push({ ag: agente, aid: ev.aid, desc: r.chamadas[agente]?.shift(), inicio: ev.t });
        break;
      case 'PreToolUse':
        if (ev.alvo) (r.chamadas[ev.alvo] ??= []).push(ev.desc);
        if (etapa) etapa.acao = curto(`${ev.f} ${ev.d ?? ''}`, 120);
        break;
      case 'PostToolUse':
        if (ev.arq) this.arquivoDe(r, ev.arq, ev.t, etapa?.ag ?? agente);
        break;
      case 'PostToolUseFailure':
        r.falhas++;
        break;
      case 'PermissionRequest':
        // nas tarefas da central a contagem vem da decisão
        if (!r.tarefa) r.aprovacoes.total++;
        break;
      case 'Decisao':
        r.aprovacoes.total++;
        if (ev.auto) {
          r.aprovacoes.automaticas++;
          (r.automaticos ??= []).push({ t: ev.t, ag: ev.ag, ferramenta: ev.ferr, comando: ev.cmd ?? ev.d });
          if (r.automaticos.length > 200) r.automaticos.shift();
        } else if (ev.ok) r.aprovacoes.aprovadas++;
        else {
          r.aprovacoes.negadas++;
          r.problemas.push(curto(`Uma aprovação foi negada: ${ev.d ?? ''}`, 180));
        }
        break;
      case 'SubagentStop':
        if (!etapa) break;
        etapa.fim = ev.t;
        etapa.parou = false;
        etapa.texto = ev.texto ?? ev.res;
        if (!/Etapa única:/.test(r.pedido ?? '')) {
          const titulo = curto(etapa.desc, 60) ?? r.tituloPedido ?? 'uma tarefa';
          avisos.push({ quem: etapa.ag, titulo, etapa: true, status: 'concluida', texto: fraseDe({ nome: nomeDe(etapa.ag), titulo, etapa: true }) });
        }
        break;
      case 'Stop':
        // no terminal, o pedido só acaba quando ninguém chamado por ele ainda trabalha
        if (!r.tarefa && !ev.aid && !r.etapas.some((e) => !e.principal && !e.fim)) this.fechar(r, ev, avisos);
        break;
      case 'StopFailure':
        if (etapa && ev.aid) { etapa.falhou = true; etapa.fim = ev.t; etapa.texto = ev.erro; r.problemas.push(curto(`${nomeDe(etapa.ag)} parou com erro: ${ev.erro ?? ''}`, 180)); }
        else if (!r.tarefa) this.fechar(r, ev, avisos);
        break;
      case 'SessionEnd':
        if (!r.tarefa) this.fechar(r, ev, avisos);
        break;
    }
    return avisos;
  }

  abrir(ev, agente) {
    if (ev.tarefa) {
      // o hook também avisa o pedido das tarefas da central, sem o texto: quem vale é o da central
      if (!ev.desc) return;
      let r = this.porTarefa(ev.tarefa);
      if (r) {
        Object.assign(r, { aberto: true, desde: ev.t, visto: ev.t, fim: undefined, sessao: ev.s });
        return;
      }
      const t = this.tarefa(ev.tarefa);
      const dono = t ? t.agente ?? undefined : agente;
      const pedido = mascarar(t?.pedido ?? ev.desc);
      r = this.criar(ev, { dono, fluxo: t?.fluxo, origem: t?.origem ?? ev.orig, pedido, tituloPedido: tituloDoPedido(pedido) });
      if (dono && dono !== ORQUESTRADOR) r.etapas.push({ ag: dono, principal: true, inicio: ev.t });
      return;
    }
    const aberto = this.doTerminal(ev.s);
    // aviso de um agente em segundo plano no meio do trabalho: é o mesmo pedido
    if (aberto?.etapas.some((e) => !e.principal && !e.fim)) { aberto.visto = ev.t; return; }
    if (aberto) this.registros.splice(this.registros.indexOf(aberto), 1);
    const pedido = mascarar(ev.pedido ?? ev.desc ?? '');
    const r = this.criar(ev, { dono: agente, origem: 'terminal', pedido, tituloPedido: tituloDoPedido(pedido) });
    if (agente && agente !== ORQUESTRADOR) r.etapas.push({ ag: agente, principal: true, inicio: ev.t });
  }

  arquivoDe(r, arquivo, t, ag) {
    const ja = r.arquivos.find((a) => a.arquivo === arquivo);
    if (ja) ja.t = t;
    else if (r.arquivos.length < 60) r.arquivos.push({ arquivo, t, ag });
  }

  pausar(r, t) {
    if (!r.aberto) return;
    r.ativo += Math.max(0, t - r.desde);
    r.aberto = false;
    r.parado = t;
    for (const e of r.etapas) if (!e.fim) e.parou = true;
  }

  fechar(r, ev, avisos) {
    const jaFechado = !r.aberto && r.fim !== undefined;
    // conversa comum, sem nenhum agente do projeto: não é uma tarefa do prédio
    if (!r.tarefa && !r.dono && !r.etapas.length) {
      this.registros.splice(this.registros.indexOf(r), 1);
      return;
    }
    if (r.aberto) r.ativo += Math.max(0, ev.t - r.desde);
    r.aberto = false;
    r.parado = undefined;
    r.fim = ev.t;
    if (ev.modelos) r.modelos = ev.modelos;
    if (ev.voltou) r.voltou = ev.voltou;
    if (ev.limite) r.limite = true;
    const falhou = ev.ev === 'StopFailure';
    const texto = falhou ? ev.erro : ev.texto ?? ev.res ?? r.etapas.findLast((e) => e.texto)?.texto;
    for (const e of r.etapas) {
      e.parou = false;
      e.fim ??= ev.t;
      if (e.principal) Object.assign(e, { texto, falhou: falhou || undefined });
    }
    // o que foi gerado por script não passa pelos eventos: olha a pasta de quem trabalhou
    for (const ag of new Set([r.dono, ...r.etapas.map((e) => e.ag)])) {
      for (const f of ag ? this.arquivosDe(ag) : []) {
        if (f.t >= r.inicio - 1000 && f.t <= ev.t + 5000) this.arquivoDe(r, f.arquivo, f.t, ag);
      }
    }
    const fecho = lerFecho(texto);
    r.titulo = curto(fecho.titulo, 60) ?? r.tituloPedido ?? curto(r.etapas[0]?.desc, 60) ?? 'Tarefa sem título';
    r.resumo = fecho.resumo ? curto(fecho.resumo, 600) : simplificar(texto);
    if (fecho.problemas && !/^(nenhum|nada|não houve|sem problemas)/i.test(fecho.problemas)) r.problemas.push(curto(fecho.problemas, 300));
    if (falhou) r.problemas.push(curto(`Parou com erro: ${ev.erro ?? ''}`, 300));

    const revisao = r.etapas.findLast((e) => e.ag === 'revisor-conteudo')?.texto ?? '';
    const veredito = [...revisao.matchAll(/\b(REPROVAD|APROVAD)[OA]\b/g)].at(-1)?.[1];
    r.status = falhou ? 'erro'
      : fecho.status
        ?? (veredito === 'REPROVAD' ? 'reprovada'
          : /aguardando (a )?(sua )?aprovação/i.test(texto ?? '') || this.postsDe(r) === 'aprovacao' ? 'aprovacao' : 'concluida');
    if (r.status === 'reprovada' && veredito === 'REPROVAD') r.problemas.push('A revisão reprovou o material.');
    r.problemas = [...new Set(r.problemas)].slice(-12);
    r.chamadas = {};
    if (jaFechado) return;
    const unico = new Set(r.etapas.map((e) => e.ag));
    const quem = /Etapa única:/.test(r.pedido ?? '') && unico.size === 1 ? [...unico][0] : r.dono ?? (unico.size === 1 && !r.tarefa ? [...unico][0] : ORQUESTRADOR);
    r.quem = quem;
    avisos.push({ quem, titulo: r.titulo, status: r.status, texto: fraseDe({ nome: this.nomeDoCartao(r), titulo: r.titulo, status: r.status }) });
  }

  /** O que os posts desta tarefa dizem hoje: aprovar o post muda o cartão sozinho. */
  postsDe(r) {
    const textos = r.arquivos.filter((a) => /^marketing\/posts\/.+\.md$/.test(a.arquivo)).map((a) => {
      try { return readFileSync(path.join(this.raiz, a.arquivo), 'utf8'); } catch { return ''; }
    });
    if (!textos.some(Boolean)) return undefined;
    if (textos.some((t) => /AGUARDANDO APROVA/i.test(t))) return 'aprovacao';
    return textos.some((t) => /\bREPROVAD[OA]\b/.test(t)) ? 'reprovada' : 'concluida';
  }

  statusDe(r) {
    return r.status === 'aprovacao' ? this.postsDe(r) ?? 'aprovacao' : r.status;
  }

  areaDe(r) {
    if (r.fluxo) return r.fluxo;
    const areas = new Set(r.etapas.map((e) => this.areas.get(e.ag)));
    if (areas.size === 1) return [...areas][0];
    return this.areas.get(r.dono) ?? 'direcao';
  }

  /** Em que ponto uma tarefa parada estava. */
  etapaDe(id) {
    const r = this.porTarefa(id);
    if (!r) return undefined;
    const feitas = r.etapas.filter((e) => !e.principal && e.fim && !e.parou);
    const atual = r.etapas.findLast((e) => e.parou);
    const partes = [];
    if (atual) {
      const posicao = atual.principal ? '' : `etapa ${r.etapas.indexOf(atual) + 1}, `;
      partes.push(`${posicao}${nomeDe(atual.ag)}${atual.desc ? ` (${atual.desc})` : ''}`);
      if (atual.acao) partes.push(`fazendo: ${atual.acao}`);
    } else if (feitas.length) partes.push(`entre etapas, depois de ${nomeDe(feitas.at(-1).ag)}`);
    if (feitas.length) partes.push(`já prontas: ${feitas.map((e) => nomeDe(e.ag)).join(', ')}`);
    return partes.join(' · ') || 'começando';
  }

  vistoEm(id) {
    const r = this.porTarefa(id);
    return r?.parado ?? r?.visto;
  }

  nomeDoCartao(r) {
    return (r.quem === ORQUESTRADOR && NOME_FLUXO[r.fluxo]) || nomeDe(r.quem);
  }

  /** Da mais recente para a mais antiga. */
  terminadas() {
    return this.registros.filter((r) => !r.aberto && r.fim !== undefined).sort((a, b) => b.fim - a.fim);
  }

  /** As tarefas terminadas, prontas para o mural. */
  mural() {
    return this.terminadas().map((r) => {
      return {
        id: r.id,
        titulo: r.titulo,
        quem: r.quem,
        nome: this.nomeDoCartao(r),
        area: this.areaDe(r),
        status: this.statusDe(r),
        inicio: r.inicio,
        fim: r.fim,
        duracao: r.ativo,
        origem: r.origem,
        pedido: r.pedido,
        resumo: r.resumo,
        problemas: r.falhas ? [...r.problemas, `${r.falhas} comando(s) falharam durante o trabalho.`] : r.problemas,
        etapas: r.etapas.map((e) => ({
          ag: e.ag, nome: nomeDe(e.ag), desc: e.desc, resumo: simplificar(lerFecho(e.texto).resumo ?? e.texto, 260),
          falhou: e.falhou, duracao: Math.max(0, (e.fim ?? r.fim) - e.inicio),
        })),
        arquivos: r.arquivos.map((a) => a.arquivo),
        aprovacoes: r.aprovacoes,
        tarefa: r.tarefa,
        modelos: r.modelos ?? [],
        voltou: r.voltou,
        limite: r.limite,
        automaticos: (r.automaticos ?? []).map((a) => ({ ...a, nome: nomeDe(a.ag ?? ORQUESTRADOR) })),
      };
    });
  }

  /** Caminho de um arquivo produzido, só se ele estiver no registro e dentro do projeto. */
  caminhoDe(id, n) {
    const rel = this.registros.find((r) => r.id === id)?.arquivos[n]?.arquivo;
    if (!rel) return null;
    try {
      const completo = realpathSync(path.resolve(this.raiz, rel));
      const dentro = path.relative(realpathSync(this.raiz), completo);
      if (!dentro || dentro.startsWith('..') || path.isAbsolute(dentro)) return null;
      // nada de configuração, chaves ou pastas escondidas
      if (dentro.split(path.sep).some((p) => p.startsWith('.'))) return null;
      return completo;
    } catch { return null; }
  }
}
