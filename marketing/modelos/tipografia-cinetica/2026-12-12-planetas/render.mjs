// Vídeo 2026-12-12 · planetas · "Três mundos, uma plataforma à deriva"
// Skill de motion: motion-tipografia-cinetica (versão contida: texto como acabamento sobre cenas reais).
// Uso:  node marketing/videos/2026-12-12-planetas/render.mjs [dados.json] [--previa 0.8,7,14.5,16.8]
// Lê o arquivo de dados (padrão: marketing/videos/2026-12-12-planetas.json). Cada cena vira um mp4
// (clipe com grade de cor + camada de texto desenhada quadro a quadro em Chrome, função do tempo t
// com easing explícito); junta com concat -c copy e põe o áudio sintetizado com -c:v copy.
// Temporários em marketing/trabalho/pl-render/. Sai com código != 0 se faltar cena ou se o texto
// sair da área segura.
import { chromium } from 'playwright';
import fs from 'fs'; import path from 'path'; import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { acharFfmpeg } from '../../scripts/ffmpeg.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '../../..');
const TMP = path.join(RAIZ, 'marketing/trabalho/pl-render');
const W = 1080, H = 1920, FPS = 30;

const args = process.argv.slice(2);
const previa = args.includes('--previa') ? args[args.indexOf('--previa') + 1].split(',').map(Number) : null;
const arqDados = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--previa')
  || path.join(RAIZ, 'marketing/videos/2026-12-12-planetas.json');
const D = JSON.parse(fs.readFileSync(arqDados, 'utf8'));
const CENAS = path.join(RAIZ, D.cenasDir);
const SAIDA = path.join(RAIZ, D.saida);
const TOTAL = D.cenas.reduce((s, c) => s + c.dur, 0);

// ---------- camada de texto (HTML, desenhada por t global) ----------
function pagina() {
  const fonte = fs.readFileSync(path.join(RAIZ, D.fonte.arquivo)).toString('base64');
  const C = D.cores;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:'BN';src:url(data:font/ttf;base64,${fonte}) format('truetype')}
html,body{margin:0;width:${W}px;height:${H}px;background:transparent;overflow:hidden}
#palco{position:absolute;inset:0;font-family:'BN';color:${C.texto}}
.l{position:absolute;left:0;width:100%;text-align:center;white-space:pre}
.m{display:inline-block;vertical-align:top;overflow:hidden;padding:0 40px}
.i{display:inline-block;letter-spacing:${D.fonte.tracking}em;padding-left:${D.fonte.tracking}em;
  text-shadow:0 2px 12px rgba(0,0,0,.6);transform-origin:50% 60%}
.d{color:${C.destaque}}
.cobre{position:absolute;left:0;width:100%}
</style></head><body><div id="palco"></div><script>
const D=${JSON.stringify(D)};
const LH=1.3;
const cl=(x)=>Math.max(0,Math.min(1,x));
const ease={
  outCubic:(x)=>1-Math.pow(1-x,3),
  inCubic:(x)=>x*x*x,
  outBack:(x,s=1.2)=>1+(s+1)*Math.pow(x-1,3)+s*Math.pow(x-1,2),
};
function rnd(s){const x=Math.sin(s*12.9898)*43758.5453;return x-Math.floor(x)}
const cv=document.createElement('canvas').getContext('2d');
function metr(tam){cv.font=tam+"px BN";cv.letterSpacing=(D.fonte.tracking*tam)+'px';return cv}
// topo da caixa de linha para que a linha de base caia em "base"
function topoDe(e){const m=metr(e.tam).measureText('H');const A=m.fontBoundingBoxAscent,De=m.fontBoundingBoxDescent;
  return e.base-((LH*e.tam-(A+De))/2+A)}
// "À [DERIVA.]" -> [{s:'À ',d:false},{s:'DERIVA.',d:true}]
function partes(txt){const r=[];txt.replace(/\\[([^\\]]*)\\]|([^\\[]+)/g,(_,a,b)=>{r.push(a!==undefined?{s:a,d:true}:{s:b,d:false})});return r}
const plano=(txt)=>partes(txt).map(p=>p.s).join('');
// confere área segura e largura no estado final de cada texto
window.medir=()=>D.textos.map(e=>{const s=plano(e.txt);const m=metr(e.tam).measureText(s);
  return {txt:s,topo:Math.round(e.base-m.actualBoundingBoxAscent),base:Math.round(e.base+m.actualBoundingBoxDescent),
    largura:Math.round(m.width-D.fonte.tracking*e.tam)}});

function faixa(palco,f,t){
  const a=cl((t-f.de)/0.2)*cl((f.ate-t)/0.2); if(a<=0)return;
  const d=document.createElement('div');d.className='cobre';
  d.style.top=(f.centro-f.altura/2)+'px';d.style.height=f.altura+'px';
  const c=D.cores.faixa, o=Math.round(f.opac*a*255).toString(16).padStart(2,'0');
  d.style.background='linear-gradient(to bottom,'+c+'00 0%,'+c+o+' 30%,'+c+o+' 70%,'+c+'00 100%)';
  palco.appendChild(d);
}
function linha(palco,e,k,t){
  const u=t-e.de; if(u<0)return; if(e.sai!==undefined&&t>=e.sai+5/30)return;
  const l=document.createElement('div');l.className='l';
  l.style.top=topoDe(e)+'px';l.style.fontSize=e.tam+'px';l.style.lineHeight=(LH*e.tam)+'px';
  const m=document.createElement('span');m.className='m';m.style.height=(LH*e.tam)+'px';
  const i=document.createElement('span');i.className='i';
  // texto (com digitação: 2 quadros por letra, o resto fica invisível para manter a centragem)
  let vis=Infinity;
  if(e.anim==='digita'){vis=Math.floor(Math.max(0,u)*30/2)+1-(e.digitaDepois||0); if(vis<=0)return}
  let n=0;
  for(const p of partes(e.txt)){for(const ch of p.s){const s=document.createElement('span');s.textContent=ch;
    if(p.d)s.className='d'; if(n>=vis)s.style.visibility='hidden'; i.appendChild(s); n++}}
  let tf='',op=1;
  if(e.anim==='sobe'){const p=ease.outCubic(cl(u/0.4));tf='translateY('+(105*(1-p))+'%)'}
  if(e.anim==='pop'){const p=cl(u/0.4);tf='scale('+(0.92+0.08*ease.outBack(p,1.2))+')';op=cl(u/0.15)}
  if(e.anim==='popGrande'){const p=ease.outCubic(cl(u/0.35));tf='scale('+(1.3-0.3*p)+')';op=cl(u/0.1);m.style.overflow='visible'}
  if(e.anim==='desliza'){const p=ease.outCubic(cl(u/0.5));tf='translateY('+(20*(1-p))+'px)';op=p}
  if(e.shake&&u<6/30){const f=Math.floor(u*30);tf+=' translate('+((rnd(f*7.1+k)-.5)*4)+'px,'+((rnd(f*3.7+k)-.5)*4)+'px)'}
  if(e.sai!==undefined&&t>=e.sai){const p=ease.inCubic(cl((t-e.sai)/(5/30)));op*=1-p;tf+=' translateY('+(-12*p)+'px)'}
  i.style.transform=tf;l.style.opacity=op;
  m.appendChild(i);l.appendChild(m);palco.appendChild(l);
}
window.desenhar=(t)=>{
  const palco=document.getElementById('palco');palco.innerHTML='';
  let ac=0,cena=D.cenas[0];for(const c of D.cenas){if(t<ac+c.dur){cena=c;break}ac+=c.dur}
  if(cena.escurece){const v=document.createElement('div');v.style.cssText='position:absolute;inset:0;background:rgba(0,0,0,'+cena.escurece+')';palco.appendChild(v)}
  for(const f of D.faixas)faixa(palco,f,t);
  D.textos.forEach((e,k)=>linha(palco,e,k,t));
  // corte seco com mergulho curto (~0,15 s) no escuro
  const K=D.cortes;let dip=0;
  for(const c of K.tempos){if(t>=c-K.antes&&t<c)dip=Math.max(dip,(t-(c-K.antes))/K.antes);
    if(t>=c&&t<c+K.depois)dip=Math.max(dip,1-(t-c)/K.depois)}
  if(dip>0){const v=document.createElement('div');v.style.cssText='position:absolute;inset:0;background:rgba(0,0,0,'+(dip*K.opacidade)+')';palco.appendChild(v)}
};
</script></body></html>`;
}

// ---------- áudio: ambiente espacial grave sintetizado ----------
function filtroAudio() {
  // expressões vão entre aspas simples no filtergraph, então as vírgulas não precisam de escape
  const env = (a, b) => `clip((t-${a})/0.4,0,1)*clip((${b}-t)/0.4,0,1)`;
  const pulsos = D.audio.pulsos.map((p) => `${p.amp}*gte(t,${p.t})*sin(2*PI*${p.freq}*(t-${p.t}))*exp(-${p.queda}*(t-${p.t}))`).join('+');
  const canal = (k) => [
    `(0.10*sin(2*PI*${55 * k}*t)+0.06*sin(2*PI*${82.41 * k}*t)+0.03*sin(2*PI*${110.3 * k}*t))*(0.75+0.25*sin(2*PI*0.11*t))`,
    `${env(6, 10)}*0.012*sin(2*PI*${329.6 * k}*t)*(0.5+0.5*sin(2*PI*0.5*t))`,
    `${env(10, 14)}*0.018*sin(2*PI*${164.8 * k}*t)*(0.6+0.4*sin(2*PI*3*t))`,
    `clip((t-14)/2\\,0\\,1)*0.05*sin(2*PI*${110 * k}*t)`,
    pulsos,
  ].join('+');
  const f = D.audio.fadeSaida;
  return [
    `aevalsrc=exprs='${canal(1)}|${canal(1.004)}':s=48000:d=${TOTAL}[dr]`,
    `anoisesrc=color=brown:amplitude=0.6:r=48000:d=${TOTAL},lowpass=f=350,volume='0.30+0.12*sin(2*PI*0.17*t)':eval=frame,aformat=channel_layouts=stereo[ve]`,
    `anoisesrc=color=pink:amplitude=0.3:r=48000:d=${TOTAL}:seed=7,bandpass=f=900:w=600,volume='0.25*${env(6, 10)}':eval=frame,aformat=channel_layouts=stereo[gl]`,
    `[dr][ve][gl]amix=inputs=3:normalize=0,afade=t=in:d=0.25,afade=t=out:st=${f.de}:d=${f.dur},alimiter=limit=0.8[a]`,
  ].join(';');
}

function rodar(ff, a) {
  const r = spawnSync(ff, ['-y', '-v', 'error', ...a], { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`ffmpeg falhou: ${(r.stderr || String(r.error)).slice(-1200)}`);
}

async function principal() {
  // 1) conferência das cenas antes de qualquer ffmpeg
  const faltam = D.cenas.map((c) => path.join(CENAS, c.clipe)).filter((f) => !fs.existsSync(f) || fs.statSync(f).size === 0);
  if (faltam.length) { console.error(`FALTAM CENAS (capture antes de montar):\n  ${faltam.join('\n  ')}`); process.exit(2); }
  const ff = acharFfmpeg();
  fs.mkdirSync(TMP, { recursive: true });

  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    await page.setContent(pagina());
    await page.evaluate(async () => { await document.fonts.load('100px BN'); await document.fonts.ready; });
    if (!(await page.evaluate(() => document.fonts.check('100px BN')))) throw new Error('fonte Bebas Neue não carregou');

    // 2) área segura e largura (estado final de cada texto)
    const A = D.areaSegura; const erros = [];
    for (const m of await page.evaluate(() => window.medir())) {
      console.log(`  ${m.txt.padEnd(24)} y ${m.topo}–${m.base}  largura ${m.largura}`);
      if (m.topo < A.topo || m.base > A.base) erros.push(`${m.txt}: fora da faixa ${A.topo}–${A.base}`);
      if (m.largura > A.largura) erros.push(`${m.txt}: largura ${m.largura} > ${A.largura}`);
    }
    if (erros.length) { console.error(`ÁREA SEGURA:\n  ${erros.join('\n  ')}`); process.exit(3); }

    const cenaEm = (T) => { let ac = 0; for (const c of D.cenas) { if (T < ac + c.dur) return [c, T - ac]; ac += c.dur; } const u = D.cenas.at(-1); return [u, u.dur - 1 / FPS]; };
    const fundo = (c, t) => ['-ss', String(c.inicio + t), '-i', path.join(CENAS, c.clipe)];
    const grade = (c) => `[0:v]fps=${FPS},scale=${W}:${H},${c.grade},format=yuv420p[f]`;

    if (previa) { // quadros soltos em tamanho real
      for (const T of previa) {
        const [c, t] = cenaEm(T), png = path.join(TMP, `txt-${T}.png`);
        await page.evaluate((tt) => window.desenhar(tt), T);
        await page.screenshot({ path: png, omitBackground: true });
        const out = path.join(TMP, `previa-${T}.png`);
        rodar(ff, [...fundo(c, t), '-i', png, '-filter_complex', `${grade(c)};[f][1:v]overlay`, '-frames:v', '1', out]);
        console.log('prévia:', out);
      }
      return;
    }

    // 3) uma parte por cena (transições dentro dela), junção com concat -c copy
    const partesMp4 = []; let ini = 0;
    for (const c of D.cenas) {
      const dir = path.join(TMP, c.id); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
      const n = Math.round(c.dur * FPS);
      for (let q = 0; q < n; q++) {
        await page.evaluate((tt) => window.desenhar(tt), ini + q / FPS);
        await page.screenshot({ path: path.join(dir, `${String(q).padStart(4, '0')}.png`), omitBackground: true });
      }
      const mp4 = path.join(TMP, `${c.id}.mp4`);
      rodar(ff, [...fundo(c, 0), '-framerate', String(FPS), '-i', path.join(dir, '%04d.png'),
        '-filter_complex', `${grade(c)};[f][1:v]overlay=shortest=1,format=yuv420p[v]`, '-map', '[v]', '-frames:v', String(n),
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(FPS), mp4]);
      partesMp4.push(mp4); ini += c.dur; console.log(`cena ${c.id}: ${n} quadros`);
    }
    const lista = path.join(TMP, 'lista.txt');
    fs.writeFileSync(lista, partesMp4.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'));
    const mudo = path.join(TMP, 'video.mp4');
    rodar(ff, ['-f', 'concat', '-safe', '0', '-i', lista, '-c', 'copy', mudo]);

    // 4) áudio (AAC) com -c:v copy
    const wav = path.join(TMP, 'ambiente.wav');
    rodar(ff, ['-filter_complex', filtroAudio(), '-map', '[a]', '-ar', '48000', wav]);
    rodar(ff, ['-i', mudo, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k',
      '-t', TOTAL.toFixed(3), '-movflags', '+faststart', SAIDA]);
    if (!fs.existsSync(SAIDA) || fs.statSync(SAIDA).size === 0) throw new Error('vídeo final não gerado');
    console.log(`OK: ${SAIDA} (${TOTAL.toFixed(1)} s)`);
  } finally { await browser.close(); }
}

principal().catch((e) => { console.error(`FALHOU: ${e.message}`); process.exit(1); });
