// Compara dois PNGs no próprio navegador, reduzidos, para ignorar partículas e ruído.
// Devolve a fração de blocos diferentes (0 = igual).
import { readFileSync } from 'node:fs';

export async function compararImagens(page, referencia, atual, { largura = 96, altura = 54, tolerancia = 24 } = {}) {
  const [a, b] = [referencia, atual].map((f) => `data:image/png;base64,${readFileSync(f).toString('base64')}`);
  return page.evaluate(async ({ a, b, largura, altura, tolerancia }) => {
    const pixels = async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = new OffscreenCanvas(largura, altura);
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, largura, altura);
      return g.getImageData(0, 0, largura, altura).data;
    };
    const [x, y] = [await pixels(a), await pixels(b)];
    let diferentes = 0;
    for (let i = 0; i < x.length; i += 4) {
      if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > tolerancia * 3) diferentes++;
    }
    return diferentes / (largura * altura);
  }, { a, b, largura, altura, tolerancia });
}
