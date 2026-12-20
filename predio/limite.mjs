// Limite diário de tokens: ver o contador e calibrar o limite.
//   node predio/limite.mjs mostrar
//   node predio/limite.mjs marcar                    anota o instante "antes" da rodada de calibração
//   node predio/limite.mjs calibrar <antes> <depois>  % do plano antes e depois (veja predio/LEIAME.md)
// Só lê e escreve em predio/: nunca toca em chaves, .env ou ~/.deriva.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { Limite, lerConfig, regraDeTres, somarLog } from './nucleo/limite.mjs';

const PREDIO = path.dirname(fileURLToPath(import.meta.url));
const DADOS = path.resolve(process.env.PREDIO_DADOS || path.join(PREDIO, 'dados'));
const CONFIG = path.resolve(process.env.PREDIO_LIMITE || path.join(PREDIO, 'limite.json'));
const numero = new Intl.NumberFormat('pt-BR');
const n = (x) => numero.format(x);

function mostrar() {
  const l = new Limite({ dados: DADOS, configuracao: () => lerConfig(CONFIG) });
  const r = l.resumo();
  console.log(`Hoje (${r.dia}): ${n(r.total)} de ${n(r.limite)} tokens (${r.percentual}%) · degrau ${r.degrau}%`);
  console.log(`leitura de cache (fora do limite): ${n(r.leitura)} tokens`);
  console.log(`gratuito: ${n(r.gratis)} tokens`);
  if (r.parado) console.log('Parado até amanhã (ou até você continuar na mesa).');
  for (const a of r.agentes) console.log(`  ${a.nome}: ${n(a.tokens)}`);
}

function marcar() {
  writeFileSync(path.join(DADOS, 'limite-marcador.json'), JSON.stringify({ t: Date.now() }));
  console.log('Marcado. Anote a % do plano AGORA, rode só agentes do prédio e depois use "calibrar".');
}

async function calibrar(antes, depois) {
  const a = Number(String(antes).replace(',', '.'));
  const d = Number(String(depois).replace(',', '.'));
  if (!Number.isFinite(a) || !Number.isFinite(d)) throw new Error('Uso: node predio/limite.mjs calibrar <percentual_antes> <percentual_depois>');
  const config = lerConfig(CONFIG);
  let de;
  let origem;
  try { de = JSON.parse(readFileSync(path.join(DADOS, 'limite-marcador.json'), 'utf8')).t; origem = 'desde o último "marcar"'; } catch { /* sem marcador */ }
  if (!de) {
    // sem marcador: o dia de hoje em Brasília
    de = Date.now() - ((Date.now() - 3 * 3_600_000) % 86_400_000);
    origem = 'desde a meia-noite de Brasília (não há "marcar"; só vale se hoje só rodou a rodada de calibração)';
  }
  const tokens = somarLog(path.join(DADOS, 'limite-registros.jsonl'), de);
  const { por1, base } = regraDeTres(tokens, a, d, config.percentual_base);
  console.log(`Tokens contados ${origem}: ${n(tokens)}`);
  console.log(`Plano: ${a}% → ${d}% (${+(d - a).toFixed(2)} pontos)`);
  console.log(`tokens_por_1_porcento = ${n(Math.round(por1))}`);
  console.log(`limite_base_tokens = ${n(Math.round(por1))} × ${config.percentual_base} = ${n(base)}  (hoje: ${n(config.limite_base_tokens)})`);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const resposta = (await rl.question(`Gravar ${n(base)} em ${path.relative(process.cwd(), CONFIG) || CONFIG}? (s/N) `)).trim().toLowerCase();
  rl.close();
  if (!['s', 'sim'].includes(resposta)) { console.log('Nada foi gravado.'); return; }
  const atual = existsSync(CONFIG) ? JSON.parse(readFileSync(CONFIG, 'utf8')) : {};
  writeFileSync(CONFIG, JSON.stringify({ ...atual, ...config, limite_base_tokens: base }, null, 2) + '\n');
  console.log('Gravado.');
}

const [cmd, ...resto] = process.argv.slice(2);
try {
  if (cmd === 'mostrar') mostrar();
  else if (cmd === 'marcar') marcar();
  else if (cmd === 'calibrar') await calibrar(resto[0], resto[1]);
  else console.log('Uso:\n  node predio/limite.mjs mostrar\n  node predio/limite.mjs marcar\n  node predio/limite.mjs calibrar <percentual_antes> <percentual_depois>');
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
