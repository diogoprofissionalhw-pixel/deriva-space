// Ponto de restauração de cada tarefa: uma foto do projeto antes e outra depois, guardadas no git em
// refs/predio/ (local: não é branch, não vai em nenhum push). Usa um índice próprio, então não mexe
// no seu stage, nos seus commits nem nos arquivos.
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const BASE = 'refs/predio/restauracao';
const GUARDAR = 30;
// pastas das áreas entram inteiras, mesmo o que o git ignora (vídeos e imagens); menos o temporário
const INTEIRAS = ['marketing', 'qa'];
const TEMPORARIAS = ['marketing/trabalho/**', 'qa/prints/**', 'qa/*/prints/**', 'qa/*/tmp/**', '**/node_modules/**'];

export class Restauracao {
  constructor({ projeto, dados }) {
    this.projeto = projeto;
    this.indice = path.join(path.resolve(dados), 'restauracao.index');
    mkdirSync(path.resolve(dados), { recursive: true });
    this.refs = new Map(); // "<tarefa>/<momento>" → commit
    try {
      for (const l of this.git(['for-each-ref', '--format=%(refname) %(objectname)', BASE]).split('\n').filter(Boolean)) {
        const [ref, sha] = l.split(' ');
        this.refs.set(ref.slice(BASE.length + 1), sha);
      }
    } catch { /* sem repositório: as tarefas não começam e o motivo aparece */ }
  }

  git(args, { binario } = {}) {
    return execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', '-c', 'core.longpaths=true', ...args], {
      cwd: this.projeto, encoding: binario ? 'buffer' : 'utf8', maxBuffer: 1e9, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GIT_INDEX_FILE: this.indice, GIT_AUTHOR_NAME: 'predio', GIT_AUTHOR_EMAIL: 'predio@local', GIT_COMMITTER_NAME: 'predio', GIT_COMMITTER_EMAIL: 'predio@local' },
    });
  }

  /** Um commit com o projeto como está agora. */
  fotografar(rotulo) {
    // uma central que caiu no meio de uma foto deixa a trava do índice para trás
    rmSync(`${this.indice}.lock`, { force: true });
    const areas = INTEIRAS.filter((a) => existsSync(path.join(this.projeto, a)));
    if (areas.length) this.git(['add', '-A', '-f', '--', ...areas, ...TEMPORARIAS.map((p) => `:(exclude,glob)${p}`)]);
    this.git(['add', '-A', '--', '.']);
    const arvore = this.git(['write-tree']).trim();
    let pai = [];
    try { pai = ['-p', this.git(['rev-parse', '--verify', '-q', 'HEAD']).trim()]; } catch { /* repositório sem commit */ }
    return this.git(['commit-tree', arvore, ...pai, '-m', rotulo]).trim();
  }

  marcar(chave, sha) {
    this.git(['update-ref', `${BASE}/${chave}`, sha]);
    this.refs.set(chave, sha);
  }

  tem(tarefa) { return this.refs.has(`${tarefa}/antes`); }
  desfeita(tarefa) { return this.refs.has(`${tarefa}/desfeita`); }

  /** Vale a primeira: uma tarefa retomada volta para antes do começo dela. */
  antes(tarefa) {
    if (this.tem(tarefa)) return;
    this.marcar(`${tarefa}/antes`, this.fotografar(`antes da tarefa ${tarefa}`));
    this.limpar();
  }

  /** Vale a última. */
  depois(tarefa) {
    if (this.tem(tarefa)) this.marcar(`${tarefa}/depois`, this.fotografar(`depois da tarefa ${tarefa}`));
  }

  /** Guarda só as últimas tarefas. */
  limpar() {
    const tarefas = [...this.refs.keys()].filter((k) => k.endsWith('/antes')).map((k) => k.slice(0, -'/antes'.length));
    if (tarefas.length <= GUARDAR) return;
    const data = (t) => Number(this.git(['log', '-1', '--format=%ct', this.refs.get(`${t}/antes`)]));
    const velhas = tarefas.map((t) => [data(t), t]).sort((a, b) => a[0] - b[0]).slice(0, tarefas.length - GUARDAR);
    for (const [, t] of velhas) {
      for (const chave of [...this.refs.keys()].filter((k) => k.startsWith(`${t}/`))) {
        this.git(['update-ref', '-d', `${BASE}/${chave}`]);
        this.refs.delete(chave);
      }
    }
  }

  /** O conteúdo de um arquivo do disco, como o git o guardaria; null se não existe. */
  atual(arquivo) {
    try { if (!lstatSync(path.join(this.projeto, arquivo)).isFile()) return 'outro'; } catch { return null; }
    return this.git(['hash-object', '--no-filters', '--', arquivo]).trim();
  }

  /** O que desfazer mudaria. O que foi alterado depois da tarefa é deixado como está. */
  mudancas(tarefa) {
    if (!this.tem(tarefa)) throw new Error('Essa tarefa não tem ponto de restauração.');
    const antes = this.refs.get(`${tarefa}/antes`);
    const depois = this.refs.get(`${tarefa}/depois`) ?? this.fotografar(`agora, para desfazer ${tarefa}`);
    const campos = this.git(['diff-tree', '-r', '-z', '--no-renames', '--no-commit-id', antes, depois]).split('\0').filter(Boolean);
    const lista = [];
    const existia = (sha) => (/^0+$/.test(sha) ? null : sha);
    for (let i = 0; i + 1 < campos.length; i += 2) {
      const [modoAntes, modoDepois, shaAntes, shaDepois] = campos[i].slice(1).split(' ');
      const arquivo = campos[i + 1];
      // atalhos e repositórios dentro do projeto ficam de fora
      if (![modoAntes, modoDepois].every((m) => m === '000000' || m.startsWith('100'))) continue;
      const era = existia(shaAntes);
      const ficou = existia(shaDepois);
      const agora = this.atual(arquivo);
      if (agora === era) continue; // já está como antes
      const acao = !era ? 'apagar' : !ficou ? 'recriar' : 'voltar';
      lista.push({ arquivo, acao, era, pulado: agora !== ficou || undefined });
    }
    const pai = (s) => { try { return this.git(['rev-parse', '--verify', '-q', `${s}^`]).trim(); } catch { return ''; } };
    return { arquivos: lista, commits: pai(antes) !== pai(depois) };
  }

  desfazer(tarefa) {
    const { arquivos } = this.mudancas(tarefa);
    const aplicar = arquivos.filter((a) => !a.pulado);
    // o desfazer também pode ser desfeito à mão: git checkout <esta foto> -- <arquivo>
    this.marcar(`${tarefa}/desfeita`, this.fotografar(`antes de desfazer ${tarefa}`));
    for (const a of aplicar) {
      const completo = path.join(this.projeto, a.arquivo);
      if (a.acao === 'apagar') { rmSync(completo, { force: true }); continue; }
      mkdirSync(path.dirname(completo), { recursive: true });
      writeFileSync(completo, this.git(['cat-file', 'blob', a.era], { binario: true }));
    }
    return { feitos: aplicar.length, pulados: arquivos.length - aplicar.length };
  }
}
