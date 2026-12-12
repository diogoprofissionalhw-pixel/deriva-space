// Os modelos 3D e o vídeo ficam hospedados no Lovable (/__l5e/...) e dão 404 no servidor local.
// Este helper busca só esses arquivos no site publicado; o resto continua vindo do código local.
export const SITE = 'https://deriva-space.lovable.app';

/** Chame antes de `page.goto`: `await usarAssetsPublicados(context)` (ou `page`). */
export async function usarAssetsPublicados(alvo) {
  await alvo.route('**/__l5e/**', async (route) => {
    const { pathname, search } = new URL(route.request().url());
    const range = route.request().headers().range;
    try {
      const resposta = await fetch(SITE + pathname + search, { headers: range ? { range } : {} });
      await route.fulfill({
        status: resposta.status,
        contentType: resposta.headers.get('content-type') ?? undefined,
        headers: Object.fromEntries(['content-range', 'accept-ranges']
          .filter((h) => resposta.headers.has(h)).map((h) => [h, resposta.headers.get(h)])),
        body: Buffer.from(await resposta.arrayBuffer()),
      });
    } catch (e) {
      console.warn(`asset publicado indisponível: ${pathname} (${e.message})`);
      await route.abort().catch(() => {}); // a página pode já ter fechado
    }
  });
}
