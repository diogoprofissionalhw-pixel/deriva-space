// Tarefas agendadas (predio/agenda.json). Horário perdido não é reposto.
import { readFileSync, writeFileSync } from 'node:fs';
import { diaDe } from './estado.mjs';

export const FLUXOS = new Set(['marketing', 'qa']);

/** O texto que o orquestrador recebe. Sem `agente` no item, é o fluxo inteiro. */
export const pedidoDoFluxo = ({ fluxo, agente, pedido }) => `Fluxo: ${fluxo}\n${agente ? `Etapa única: ${agente}` : 'Fluxo completo'}\nPedido: ${pedido}`;

/** Agentes que nunca rodam sozinhos. */
export const FORA_DA_AGENDA = new Set(['corretor-bugs']);

export class Agenda {
  constructor(arquivo) {
    this.arquivo = arquivo;
    this.rodou = new Map();
  }

  ler() {
    try {
      const itens = JSON.parse(readFileSync(this.arquivo, 'utf8'));
      return Array.isArray(itens) ? itens.filter((i) => i?.id && FLUXOS.has(i.fluxo) && i.pedido && !FORA_DA_AGENDA.has(i.agente)) : [];
    } catch { return []; }
  }

  ativar(id, ativa) {
    const itens = JSON.parse(readFileSync(this.arquivo, 'utf8'));
    const item = itens.find((i) => i.id === id);
    if (!item) throw new Error('Tarefa agendada não encontrada.');
    item.ativa = ativa === true;
    writeFileSync(this.arquivo, JSON.stringify(itens, null, 2) + '\n');
  }

  /** Itens que devem começar neste minuto (cada um no máximo uma vez por dia). */
  devidas(quando = new Date()) {
    const hora = `${String(quando.getHours()).padStart(2, '0')}:${String(quando.getMinutes()).padStart(2, '0')}`;
    const hoje = diaDe(quando.getTime());
    return this.ler().filter((i) => {
      if (i.ativa !== true || i.horario !== hora || this.rodou.get(i.id) === hoje) return false;
      if (Array.isArray(i.dias) && !i.dias.includes(quando.getDay())) return false;
      this.rodou.set(i.id, hoje);
      return true;
    });
  }
}
