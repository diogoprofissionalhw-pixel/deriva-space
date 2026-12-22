// Quanto o Claude gastou hoje, sem abrir o prédio:  node predio/tokens.mjs
// Só lê predio/dados/.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Contador } from './nucleo/contador.mjs';

const PREDIO = path.dirname(fileURLToPath(import.meta.url));
const DADOS = path.resolve(process.env.PREDIO_DADOS || path.join(PREDIO, 'dados'));
const n = (x) => new Intl.NumberFormat('pt-BR').format(x);

const r = new Contador({ dados: DADOS }).resumo();
console.log(`Hoje (${r.dia}): ${n(r.total)} tokens`);
console.log(`leitura de cache (à parte): ${n(r.leitura)} tokens`);
console.log(`gratuito: ${n(r.gratis)} tokens`);
for (const a of r.agentes) console.log(`  ${a.nome}: ${n(a.tokens)}`);
