// Pedidos de aprovação das tarefas da central. Ficam só na memória: nada em disco decide.
import { randomUUID } from 'node:crypto';

export const PRAZO = 30 * 60_000;

export class Aprovacoes {
  constructor(aoDecidir) {
    this.pedidos = new Map();
    this.aoDecidir = aoDecidir;
  }

  criar(dados) {
    const pedido = { id: randomUUID(), criado: Date.now(), decisao: null, ...dados };
    this.pedidos.set(pedido.id, pedido);
    return pedido;
  }

  /** Só a primeira decisão vale. */
  decidir(id, permitir, motivo) {
    const p = this.pedidos.get(id);
    if (!p || p.decisao) return false;
    p.decisao = permitir ? 'allow' : 'deny';
    p.motivo = motivo;
    this.aoDecidir(p);
    return true;
  }

  abertos() {
    this.vencer();
    return [...this.pedidos.values()].filter((p) => !p.decisao);
  }

  vencer(agora = Date.now()) {
    for (const p of this.pedidos.values()) {
      if (!p.decisao && agora - p.criado > PRAZO) this.decidir(p.id, false, 'sem resposta em 30 minutos');
    }
  }

  cancelarDaTarefa(tarefa) {
    for (const p of this.pedidos.values()) if (p.tarefa === tarefa && !p.decisao) this.decidir(p.id, false, 'tarefa interrompida');
  }
}
