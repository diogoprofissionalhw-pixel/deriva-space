// Vídeo 2026-12-13 · atmosfera · "O céu da Hydra não dorme"
// Skill de motion: motion-tipografia-cinetica (texto cinético sobre cenas reais da Hydra).
// Uso: node marketing/videos/2026-12-13-atmosfera/render.mjs [--previa 2.2,7.4,15.2,19.2]
// Cada cena vira um mp4 (fundo + camada de texto quadro a quadro, em Chrome); junta com concat -c copy
// e põe trilha muda com -c:v copy. Temporários em marketing/trabalho/atm-render/.
import { chromium } from 'playwright';
import fs from 'fs'; import path from 'path'; import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { acharFfmpeg } from '../../cenas/scripts/ffmpeg.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const MKT = path.resolve(AQUI, '../..');
const CENAS = path.join(MKT, 'cenas/2026-12-13-atmosfera');
const TMP = path.join(MKT, 'trabalho/atm-render');
const SAIDA = path.join(MKT, 'videos/2026-12-13-atmosfera.mp4');
const W = 1080, H = 1920, FPS = 30;
const VERDE = '#5CFFB0', FUNDO = '#0B0F14';

// y = topo da linha (px); área segura 250–1670. Texto no céu escuro, acima da neve.
const cenas = [
  { id: 's1', dur: 3.0, clipe: 'aurora.mp4', inicio: 0.3, textos: [
    { t: 0.10, txt: 'O CÉU', anim: 'pop', y: 330, tam: 150 },
    { t: 0.75, txt: 'NÃO DORME.', anim: 'queda', y: 490, tam: 170, cor: VERDE, shake: true },
  ] },
  { id: 's2', dur: 3.4, clipe: 'sol.mp4', inicio: 0.0, wipeSai: true, textos: [
    { t: 0.10, txt: 'SOL BAIXO.', anim: 'digita', y: 330, tam: 130 },
    { t: 1.15, txt: 'FRIO', anim: 'giro', y: 480, tam: 200, cor: VERDE, shake: true },
    { t: 1.75, txt: 'SEM FIM.', anim: 'sobe', y: 700, tam: 130 },
  ] },
  { id: 's3', dur: 3.0, cor: FUNDO, wipeEntra: true, textos: [
    { t: 0.25, txt: 'AURORA', anim: 'pop', y: 640, tam: 230, cor: VERDE, shake: true },
    { t: 1.00, txt: 'VERDE', anim: 'sobe', y: 920, tam: 110 },
    { t: 1.40, txt: 'TURQUESA', anim: 'sobe', y: 1040, tam: 110, cor: '#4FD8D0' },
    { t: 1.80, txt: 'VIOLETA', anim: 'sobe', y: 1160, tam: 110, cor: '#B78CFF' },
  ] },
  { id: 's4', dur: 3.6, clipe: 'naves.mp4', inicio: 1.0, textos: [
    { t: 0.10, txt: 'NAVES', anim: 'sobe', y: 300, tam: 150 },
    { t: 0.55, txt: 'CAÍDAS', anim: 'queda', y: 450, tam: 190, cor: VERDE, shake: true },
    { t: 1.40, txt: 'NO GELO.', anim: 'pop', y: 1450, tam: 130, fundo: true },
  ] },
  { id: 's5', dur: 3.2, clipe: 'cinturao.mp4', inicio: 0.8, textos: [
    { t: 0.10, txt: 'SOB UM', anim: 'digita', y: 1130, tam: 120, fundo: true },
    { t: 0.70, txt: 'CINTURÃO', anim: 'giro', y: 1270, tam: 170, cor: VERDE, shake: true, fundo: true },
    { t: 1.35, txt: 'DE ASTEROIDES', anim: 'sobe', y: 1460, tam: 110, fundo: true },
  ] },
  { id: 's6', dur: 4.6, clipe: 'subida.mp4', inicio: 1.4, escurece: 0.45, semSaida: true, textos: [
    { t: 0.15, txt: 'DERIVA', anim: 'pop', y: 560, tam: 240, shake: true, barra: true },
    { t: 1.10, txt: 'CO-OP ATÉ', anim: 'digita', y: 900, tam: 100 },
    { t: 1.55, txt: '4 JOGADORES', anim: 'digita', y: 1010, tam: 100 },
    { t: 2.40, txt: 'SIGA O PERFIL', anim: 'sobe', y: 1300, tam: 110, bloco: true },
  ] },
];

const pagina = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;width:${W}px;height:${H}px;background:transparent;overflow:hidden}
#palco{position:absolute;inset:0;font-family:Impact,'Arial Black',sans-serif;color:#fff}
.l{position:absolute;left:0;width:100%;text-align:center;white-space:pre;line-height:1;letter-spacing:2px;
  text-shadow:0 6px 28px rgba(0,0,0,.75),0 2px 6px rgba(0,0,0,.6)}
.m{display:inline-block;overflow:hidden;padding:0 24px 14px}
.i{display:inline-block;transform-origin:50% 60%}
.bloco .i{background:${VERDE};color:${FUNDO};padding:14px 34px 10px;text-shadow:none}
.fundo .i{background:rgba(5,9,14,.55);padding:10px 26px 6px}
.barra{position:absolute;height:14px;background:${VERDE};left:50%}
.wipe{position:absolute;top:0;bottom:0;background:${VERDE}}
</style></head><body><div id="palco"></div><script>
const ease={
  back:(x)=>{const c=1.9;return 1+(c+1)*Math.pow(x-1,3)+c*Math.pow(x-1,2)},
  cubic:(x)=>1-Math.pow(1-x,3),
  bounce:(x)=>{const n=7.5625,d=2.75;if(x<1/d)return n*x*x;if(x<2/d)return n*(x-=1.5/d)*x+.75;if(x<2.5/d)return n*(x-=2.25/d)*x+.9375;return n*(x-=2.625/d)*x+.984375},
};
const cl=(x)=>Math.max(0,Math.min(1,x));
function rnd(s){const x=Math.sin(s*12.9898)*43758.5453;return x-Math.floor(x)}
window.desenhar=(cena,t)=>{
  const palco=document.getElementById('palco');palco.innerHTML='';
  if(cena.escurece){const v=document.createElement('div');v.style.cssText='position:absolute;inset:0;background:rgba(0,0,0,'+(cena.escurece*Math.min(1,t/0.4))+')';palco.appendChild(v)}
  const saida=cena.semSaida?0:cl((t-(cena.dur-0.17))/0.17); // sai em 5 quadros
  for(const [k,e] of cena.textos.entries()){
    const u=t-e.t; if(u<0)continue;
    const l=document.createElement('div');l.className='l'+(e.bloco?' bloco':'')+(e.fundo?' fundo':'');
    l.style.top=e.y+'px';l.style.fontSize=e.tam+'px';if(e.cor&&!e.bloco)l.style.color=e.cor;
    const m=document.createElement('span');m.className='m';const i=document.createElement('span');i.className='i';
    let txt=e.txt,tf='',op=1;
    if(e.anim==='pop'){const p=cl(u/0.38);tf='scale('+(0.2+0.8*ease.back(p))+')';op=cl(u/0.12)}
    if(e.anim==='sobe'){const p=ease.cubic(cl(u/0.4));tf='translateY('+(110*(1-p))+'%)'}
    if(e.anim==='queda'){const p=ease.bounce(cl(u/0.62));tf='translateY('+(-420*(1-p))+'px)';m.style.overflow='visible';op=cl(u/0.08)}
    if(e.anim==='giro'){const p=ease.back(cl(u/0.45));tf='perspective(900px) rotateX('+(90*(1-p))+'deg)';op=cl(u/0.1)}
    if(e.anim==='digita'){const n=Math.min(txt.length,Math.floor(u/0.045)+1);i.textContent=txt.slice(0,n);i.style.visibility='visible';
      txt=null; if(n<e.txt.length){const g=document.createElement('span');g.textContent=e.txt.slice(n);g.style.visibility='hidden';i.appendChild(g)}}
    if(txt!==null)i.textContent=txt;
    if(e.shake&&u<0.32){const a=(1-u/0.32)*4;tf+=' translate('+((rnd(t*97+k)-.5)*2*a)+'px,'+((rnd(t*61+k)-.5)*2*a)+'px)'}
    if(saida>0){tf+=' scale('+(1+0.08*saida)+')';op*=1-saida}
    i.style.transform=tf;l.style.opacity=op;
    m.appendChild(i);l.appendChild(m);palco.appendChild(l);
    if(e.barra){const p=ease.cubic(cl((u-0.3)/0.45));const b=document.createElement('div');b.className='barra';
      const w=620*p;b.style.width=w+'px';b.style.marginLeft=(-w/2)+'px';b.style.top=(e.y+e.tam+30)+'px';palco.appendChild(b)}
  }
  // wipe de cor sólida: cobre da esquerda no fim de uma cena, descobre para a direita no começo da outra
  if(cena.wipeSai&&t>cena.dur-0.2){const p=ease.cubic(cl((t-(cena.dur-0.2))/0.2));const w=document.createElement('div');w.className='wipe';
    w.style.left='0';w.style.width=(p*100)+'%';palco.appendChild(w)}
  if(cena.wipeEntra&&t<0.2){const p=ease.cubic(cl(t/0.2));const w=document.createElement('div');w.className='wipe';
    w.style.right='0';w.style.width=((1-p)*100)+'%';palco.appendChild(w)}
};
</script></body></html>`;

function rodar(ff, args) {
  const r = spawnSync(ff, ['-y', '-v', 'error', ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg falhou: ${(r.stderr || String(r.error)).slice(-800)}`);
}

async function principal() {
  const a = process.argv.slice(2);
  const previa = a.includes('--previa') ? a[a.indexOf('--previa') + 1].split(',').map(Number) : null;
  const ff = acharFfmpeg();
  const faltam = cenas.filter((c) => c.clipe).map((c) => path.join(CENAS, c.clipe))
    .filter((f) => !fs.existsSync(f) || fs.statSync(f).size === 0);
  if (faltam.length) throw new Error(`cenas faltando:\n  ${faltam.join('\n  ')}`);
  fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP, { recursive: true });

  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    await page.setContent(pagina); await page.evaluate(() => document.fonts.ready);
    const fundoDe = (c, t) => c.clipe
      ? ['-ss', String(c.inicio + t), '-i', path.join(CENAS, c.clipe)]
      : ['-f', 'lavfi', '-i', `color=c=${c.cor.replace('#', '0x')}:s=${W}x${H}:r=${FPS}`];
    // escurecer é feito na camada de texto (este ffmpeg não tem o filtro eq)
    const filtroFundo = () => `[0:v]fps=${FPS},scale=${W}:${H},format=yuv420p[f]`;

    if (previa) { // quadros soltos em tamanho real, nos momentos mais cheios
      let ini = 0;
      for (const T of previa) {
        let c = cenas[0], ac = 0; for (const x of cenas) { if (T < ac + x.dur) { c = x; break; } ac += x.dur; }
        const t = T - ac, png = path.join(TMP, `txt-${T}.png`);
        await page.evaluate(([cn, tt]) => window.desenhar(cn, tt), [c, t]);
        await page.screenshot({ path: png, omitBackground: true });
        const out = path.join(MKT, 'trabalho', `previa-${T}.png`);
        rodar(ff, [...fundoDe(c, t), '-i', png, '-filter_complex', `${filtroFundo(c)};[f][1:v]overlay`, '-frames:v', '1', out]);
        console.log('prévia:', out); ini++;
      }
      return;
    }

    const partes = [];
    for (const c of cenas) {
      const dir = path.join(TMP, c.id); fs.mkdirSync(dir);
      const n = Math.round(c.dur * FPS);
      for (let q = 0; q < n; q++) {
        await page.evaluate(([cn, tt]) => window.desenhar(cn, tt), [c, q / FPS]);
        await page.screenshot({ path: path.join(dir, `${String(q).padStart(4, '0')}.png`), omitBackground: true });
      }
      const mp4 = path.join(TMP, `${c.id}.mp4`);
      rodar(ff, [...fundoDe(c, 0), '-framerate', String(FPS), '-i', path.join(dir, '%04d.png'),
        '-filter_complex', `${filtroFundo(c)};[f][1:v]overlay=shortest=1,format=yuv420p`, '-frames:v', String(n),
        '-c:v', 'h264_mf', '-b:v', '16M', '-r', String(FPS), mp4]);
      partes.push(mp4); console.log(`cena ${c.id}: ${n} quadros`);
    }
    const lista = path.join(TMP, 'lista.txt');
    fs.writeFileSync(lista, partes.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'));
    const mudo = path.join(TMP, 'video.mp4');
    rodar(ff, ['-f', 'concat', '-safe', '0', '-i', lista, '-c', 'copy', mudo]);
    const total = cenas.reduce((s, c) => s + c.dur, 0);
    rodar(ff, ['-i', mudo, '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-map', '0:v', '-map', '1:a',
      '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-t', total.toFixed(2), '-movflags', '+faststart', SAIDA]);
    if (!fs.existsSync(SAIDA) || fs.statSync(SAIDA).size === 0) throw new Error('vídeo final não gerado');
    console.log(`OK: ${SAIDA} (${total.toFixed(1)} s)`);
  } finally { await browser.close(); }
}

principal().catch((e) => { console.error(`FALHOU: ${e.message}`); process.exit(1); });
