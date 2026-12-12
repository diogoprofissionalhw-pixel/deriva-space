// Hook do Claude Code: grava um resumo de cada evento em predio/dados/eventos.jsonl.
// Só observa: não escreve na saída, não bloqueia nada e sai com 0 mesmo se falhar.
// Nunca grava conteúdo de arquivos.
import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resumirEvento } from '../nucleo/resumo.mjs';

try {
  const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const pasta = process.env.PREDIO_DADOS || path.join(raiz, 'predio', 'dados');
  const linha = resumirEvento(JSON.parse(readFileSync(0, 'utf8')), process.env, raiz);
  mkdirSync(pasta, { recursive: true });
  const arquivo = path.join(pasta, 'eventos.jsonl');
  try { if (statSync(arquivo).size > 5_000_000) renameSync(arquivo, path.join(pasta, 'eventos.anterior.jsonl')); } catch { /* ainda não existe */ }
  appendFileSync(arquivo, JSON.stringify(linha) + '\n');
} catch { /* o prédio nunca pode atrapalhar os agentes */ }
