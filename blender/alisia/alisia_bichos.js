// Fauna de Alísia: rebanhos que andam, comem e fogem; aves que dá para montar e voar.
// Uso: const fauna = criaBichos(THREE, { pastador, escalador, lago, ave }, { colisao, dados, clona: SkeletonUtils.clone });
//      scene.add(fauna.grupo); a cada quadro: fauna.update(dt, jogador, camera).
//      Montar: fauna.monta(jogador) (devolve true se havia ave perto); voando: fauna.pilota(dt, { frente, lado, sobe, desce, turbo, yaw, pitch }),
//      fauna.posicao() é onde o jogador está; fauna.desmonta() pousa e devolve a posição (ou null se ainda está descendo).
// Astronauta: passe `avatar: () => new Avatar(aparencia)` (src/game/player/Avatar.ts) nas opções; sem isso aparece um boneco simples.
// `colisao` é o objeto de alisia_colisao.js; `dados` é o alisia_mundo.json. Coordenadas do three.js (Y para cima).

const ESPECIES = {
  pastador: { anda: 0.95, corre: 5.2, raio: 0.55, susto: 6, clipe: 'comer' },
  escalador: { anda: 0.85, corre: 4.6, raio: 0.45, susto: 5, clipe: 'comer' },
  lago: { anda: 0.6, corre: 2.8, raio: 0.55, susto: 3.5, clipe: 'comer', molha: true },
  ave: { anda: 1.1, corre: 1.1, raio: 0.8, susto: 0, clipe: 'parado' },
};
// [espécie, quantos, x, z, raio do território]
const MANADAS = [['pastador', 6, 14, -34, 16], ['pastador', 5, -72, 40, 20], ['pastador', 4, 90, 60, 20], ['escalador', 4, -26, -46, 14], ['escalador', 4, 118, -200, 18], ['ave', 1, -9, -24, 4], ['ave', 1, -150, -90, 8]];
const RONDAS = [[0, -60, 85, 75, 1], [120, -150, 70, 60, -1]]; // aves soltas voando: x, z, altura, raio, sentido

export function criaBichos(THREE, gltfs, { colisao, dados, clona, avatar }) {
  const grupo = new THREE.Group(); grupo.name = 'fauna';
  let semente = 77; const acaso = () => ((semente = (semente * 16807) % 2147483647) / 2147483647);
  const lista = [], lagos = dados.lagos ?? []; // [x, y do Blender, raio, altura da água]
  const naAgua = (x, z) => lagos.some((l) => Math.hypot(x - l[0], -z - l[1]) < l[2] * 0.96);
  const chao = (x, z, y) => colisao.chao(x, z, y);

  function cria(especie, x, z, casa, voadora) {
    const g = gltfs[especie], corpo = clona(g.scene), no = new THREE.Group(); no.add(corpo); grupo.add(no);
    const mix = new THREE.AnimationMixer(corpo), acoes = {}, mechas = [];
    for (const a of g.animations) acoes[a.name.slice(a.name.indexOf('_') + 1)] = mix.clipAction(a);
    corpo.traverse((o) => { if (!o.isMesh) return; o.frustumCulled = especie !== 'ave'; if (o.material.name === 'M_bicho_mecha') mechas.push(o); });
    const b = { especie, E: ESPECIES[especie], no, mix, acoes, mechas, casa, x, z, y: chao(x, z, 60) ?? 20, rumo: acaso() * 6.28, alvo: null, estado: 'parado', t: acaso() * 4, clipe: null, voadora, vel: 0, vy: 0, inclina: 0, noAr: !!voadora };
    toca(b, 'parado', 0); mix.update(acaso() * 7); lista.push(b); return b;
  }
  function toca(b, nome, mistura = 0.3) {
    if (b.clipe === nome) return; const nova = b.acoes[nome], velha = b.acoes[b.clipe]; b.clipe = nome; if (!nova) return;
    nova.reset().setEffectiveWeight(1).play(); if (velha) { if (mistura) velha.crossFadeTo(nova, mistura, false); else velha.stop(); }
  }
  for (const [e, n, x, z, R] of MANADAS) for (let i = 0; i < n; i++) {
    let px = x, pz = z, h = null;
    for (let k = 0; k < 40 && h === null; k++) { px = x + (acaso() - 0.5) * R * 1.4; pz = z + (acaso() - 0.5) * R * 1.4; const a = chao(px, pz, 60); if (a !== null && a < 32 && !naAgua(px, pz)) h = a; }
    if (h !== null) cria(e, px, pz, { x, z, R });
  }
  // bichos do lago: na beira dos dois primeiros lagos
  for (const l of lagos.slice(0, 3)) for (let i = 0; i < 3; i++) {
    for (let k = 0; k < 30; k++) { const a = acaso() * 6.28, r = l[2] * (1.02 + acaso() * 0.25), px = l[0] + Math.cos(a) * r, pz = -(l[1] + Math.sin(a) * r), h = chao(px, pz, l[3] + 4); if (h !== null && Math.abs(h - l[3]) < 2) { cria('lago', px, pz, { x: l[0], z: -l[1], R: l[2] + 9 }); break; } }
  }
  for (const [x, z, alt, raio, sentido] of RONDAS) for (let i = 0; i < 2; i++) cria('ave', x, z, null, { x, z, alt: alt + i * 6, raio: raio + i * 9, sentido, a: i * 2.4 });

  const vira = (atual, quer, passo) => { let d = Math.atan2(Math.sin(quer - atual), Math.cos(quer - atual)); return atual + Math.max(-passo, Math.min(passo, d)); };
  function pensa(b, dt, jogador) {
    const E = b.E; b.t -= dt;
    const dj = Math.hypot(b.x - jogador.x, b.z - jogador.z);
    if (E.susto && dj < E.susto && Math.abs(jogador.y - b.y) < 3 && b.estado !== 'foge') { b.estado = 'foge'; b.t = 2.5 + acaso() * 2; b.alvo = null; }
    if (b.t <= 0) {
      const s = acaso(); b.estado = b.estado === 'foge' ? 'parado' : s < 0.3 ? 'parado' : s < 0.62 && b.especie !== 'ave' ? 'come' : 'anda';
      b.t = b.estado === 'anda' ? 5 + acaso() * 7 : b.estado === 'come' ? 6 + acaso() * 8 : 3 + acaso() * 4;
      if (b.estado === 'anda') { const a = acaso() * 6.28, r = acaso() * b.casa.R; b.alvo = { x: b.casa.x + Math.cos(a) * r, z: b.casa.z + Math.sin(a) * r }; }
    }
    let v = 0;
    if (b.estado === 'foge') { b.rumo = vira(b.rumo, Math.atan2(b.x - jogador.x, b.z - jogador.z), 5 * dt); v = E.corre; }
    else if (b.estado === 'anda') { const dx = b.alvo.x - b.x, dz = b.alvo.z - b.z; if (Math.hypot(dx, dz) < 1) b.t = 0; else { b.rumo = vira(b.rumo, Math.atan2(dx, dz), 1.6 * dt); v = E.anda; } }
    if (v) {
      const nx = b.x + Math.sin(b.rumo) * v * dt, nz = b.z + Math.cos(b.rumo) * v * dt, fx = nx + Math.sin(b.rumo) * 0.8, fz = nz + Math.cos(b.rumo) * 0.8;
      const h = chao(nx, nz, b.y + 0.9), hf = chao(fx, fz, b.y + 1.4);
      if (h === null || hf === null || Math.abs(h - b.y) > 0.6 || Math.abs(hf - b.y) > 1.1 || (!E.molha && naAgua(fx, fz))) { b.rumo += (b.estado === 'foge' ? 4 : 2.5) * dt; if (b.estado === 'anda' && b.t > 1) b.t = 1; v = 0; }
      else { b.x = nx; b.z = nz; b.y += (h - b.y) * Math.min(1, dt * 12); }
    }
    b.vel = v;
    toca(b, v > 2 ? (b.acoes.correr ? 'correr' : 'andar') : v ? 'andar' : b.estado === 'come' ? E.clipe : 'parado');
  }
  function ronda(b, dt) {
    const o = b.voadora; o.a += (o.sentido * 11 * dt) / o.raio; b.x = o.x + Math.cos(o.a) * o.raio; b.z = o.z + Math.sin(o.a) * o.raio; b.y = o.alt + Math.sin(o.a * 2) * 3;
    b.rumo = Math.atan2(-Math.sin(o.a) * o.sentido, Math.cos(o.a) * o.sentido); b.inclina = -0.22 * o.sentido; toca(b, Math.sin(o.a * 3) > 0.45 ? 'bater' : 'planar', 0.6);
  }

  // ---- montaria
  let montada = null, pousando = false;
  // sela em cada ave mansa (mostra quais dá para montar); o piloto é um só e muda de ave
  const couro = new THREE.MeshStandardMaterial({ color: 0x5a3018, roughness: 0.75 }), pano = new THREE.MeshStandardMaterial({ color: 0x8a2f22, roughness: 0.95 }), metal = new THREE.MeshStandardMaterial({ color: 0xb8a56a, roughness: 0.35, metalness: 0.8 });
  const peca = (g, geo, m, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => { const p = new THREE.Mesh(geo, m); p.position.set(x, y, z); p.rotation.set(rx, ry, rz); p.scale.set(sx, sy, sz); g.add(p); return p; };
  function sela() {
    const g = new THREE.Group(), manta = new THREE.CylinderGeometry(0.47, 0.45, 0.62, 24, 1, true, Math.PI / 2 - 0.5 + Math.PI / 2, 2.3);
    peca(g, manta, new THREE.MeshStandardMaterial({ color: 0x8a2f22, roughness: 0.95, side: THREE.DoubleSide }), 0, 1.07, -0.02, Math.PI / 2, 0, 0).rotation.set(-Math.PI / 2, Math.PI - 1.15, 0, 'XYZ');
    peca(g, new THREE.SphereGeometry(0.2, 20, 12), couro, 0, 1.52, -0.04, 0, 0, 0, 1.05, 0.34, 1.45); // assento
    peca(g, new THREE.TorusGeometry(0.17, 0.045, 8, 20, Math.PI), couro, 0, 1.53, -0.3, -0.25); // encosto
    peca(g, new THREE.CylinderGeometry(0.03, 0.045, 0.16, 10), couro, 0, 1.6, 0.22, 0.35); peca(g, new THREE.SphereGeometry(0.04, 10, 8), metal, 0, 1.68, 0.25);
    peca(g, new THREE.TorusGeometry(0.455, 0.022, 6, 40), couro, 0, 1.08, 0.06, 0, 0, 0, 0.99, 1, 1); // barrigueira
    for (const s of [-1, 1]) { peca(g, new THREE.BoxGeometry(0.03, 0.55, 0.05), couro, s * 0.47, 1.14, 0.12, 0, 0, s * 0.1); peca(g, new THREE.TorusGeometry(0.075, 0.014, 6, 14), metal, s * 0.5, 0.84, 0.13, 0, Math.PI / 2, 0); }
    return g;
  }
  for (const b of lista) if (b.especie === 'ave' && !b.voadora) { b.sela = sela(); b.no.add(b.sela); b.corpoOsso = b.no.getObjectByName('corpo'); b.repouso = b.corpoOsso?.position.y ?? 0; b.cabecaOsso = b.no.getObjectByName('cabeca'); }
  const real = avatar?.(), piloto = real ?? boneco();
  function boneco() {
    const g = new THREE.Group(), traje = new THREE.MeshStandardMaterial({ color: 0xd9dde2, roughness: 0.7 }), legs = [], arms = [], head = new THREE.Group();
    peca(g, new THREE.CapsuleGeometry(0.2, 0.34, 4, 10), traje, 0, 1.28, 0); head.position.y = 1.7; peca(head, new THREE.SphereGeometry(0.19, 20, 14), traje, 0, 0, 0); g.add(head);
    for (const s of [-1, 1]) { for (const [L, x, y, c] of [[legs, 0.12, 0.92, 0.7], [arms, 0.28, 1.5, 0.45]]) { const m = new THREE.Group(); m.position.set(s * x, y, 0); peca(m, new THREE.CapsuleGeometry(0.075, c, 3, 8), traje, 0, -c / 2 - 0.05, 0); g.add(m); L.push(m); } }
    return { group: g, legs, arms, head };
  }
  // pose de montaria: pernas abertas em volta da ave, braços segurando as rédeas
  piloto.legs.forEach((l, i) => l.rotation.set(-1.05, 0, (i ? 1 : -1) * 0.62, 'ZXY'));
  piloto.arms.forEach((a, i) => a.rotation.set(-0.85, 0, (i ? -1 : 1) * 0.12));
  piloto.group.position.set(0, 0.66, -0.06);
  const assento = new THREE.Group(); assento.add(piloto.group); piloto.group.rotation.x = 0.08;
  const redeas = [-1, 1].map((s) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), couro); m.frustumCulled = false; m.userData.s = s; assento.add(m); return m; });
  const vb = new THREE.Vector3();
  function arruma(b) { // sela e piloto acompanham o bater das asas; rédeas vão da mão ao bico
    const sobe = (b.corpoOsso?.position.y ?? 0) - b.repouso; b.sela.position.y = sobe; if (b !== montada) return; assento.position.y = sobe;
    if (!b.cabecaOsso) return; b.no.updateMatrixWorld(true); b.cabecaOsso.getWorldPosition(vb); b.no.worldToLocal(vb); vb.y -= sobe;
    for (const m of redeas) { const s = m.userData.s, mao = new THREE.Vector3(s * 0.2, 1.74, 0.38), bico = new THREE.Vector3(vb.x + s * 0.09, vb.y - 0.01, vb.z + 0.14), meio = mao.clone().lerp(bico, 0.5); meio.x += s * 0.16; meio.y -= 0.16; m.geometry.dispose(); m.geometry = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(mao, meio, bico), 14, 0.012, 5); }
  }
  const perto = (p, raio = 3.6) => lista.find((b) => b.especie === 'ave' && !b.voadora && b !== montada && Math.hypot(b.x - p.x, b.z - p.z) < raio && Math.abs(b.y - p.y) < 3) ?? null;
  function monta(p) { const b = perto(p); if (!b) return false; montada = b; pousando = false; b.vel = 0; b.vy = 0; b.noAr = false; b.estado = 'parado'; b.no.add(assento); return true; }
  const altura = (b) => { const h = chao(b.x, b.z, b.y + 0.3); return h === null ? Infinity : b.y - h; };
  function desmonta() {
    const b = montada; if (!b) return null;
    if (b.noAr && altura(b) > 0.6) { pousando = true; return null; }
    montada = null; pousando = false; b.noAr = false; b.vel = 0; b.inclina = 0; b.no.remove(assento); b.casa = { x: b.x, z: b.z, R: 4 }; b.t = 3;
    for (const d of [1.7, -1.7]) { const x = b.x + Math.cos(b.rumo) * d, z = b.z - Math.sin(b.rumo) * d, h = chao(x, z, b.y + 2); if (h !== null && Math.abs(h - b.y) < 1.5) return { x, y: h + 0.1, z }; }
    return { x: b.x, y: b.y + 0.1, z: b.z };
  }
  function pilota(dt, e) {
    const b = montada; if (!b) return;
    const rumo = e.yaw + Math.PI, frente = pousando ? 0.35 : e.frente, sobe = pousando ? 0 : e.sobe, desce = pousando ? 1 : e.desce;
    const antes = b.rumo; b.rumo = vira(b.rumo, rumo, (b.noAr ? 2.2 : 3) * dt);
    if (!b.noAr) {
      b.vel = frente > 0 ? (e.turbo ? 4.5 : 2.2) * frente : 0; b.inclina *= 0.8;
      const nx = b.x + Math.sin(b.rumo) * b.vel * dt, nz = b.z + Math.cos(b.rumo) * b.vel * dt, h = chao(nx, nz, b.y + 0.9);
      if (h === null || b.y - h > 1.2) { b.x = nx; b.z = nz; b.noAr = true; } // andou para fora da borda: abre as asas
      else if (h - b.y < 0.7) { b.x = nx; b.z = nz; b.y += (h - b.y) * Math.min(1, dt * 12); }
      if (sobe) { b.noAr = true; b.vy = 4; b.y += 0.2; }
      toca(b, b.noAr ? 'bater' : b.vel ? 'andar' : 'parado');
    } else {
      const quer = frente > 0 ? (e.turbo ? 26 : 15) : frente < 0 ? 3 : 8; b.vel += (quer - b.vel) * Math.min(1, dt * 0.9);
      const vyQuer = (sobe ? 7 : 0) - (desce ? (pousando ? 6 : 9) : 0) + (frente > 0 && !pousando ? Math.sin(e.pitch) * b.vel : 0); b.vy += (vyQuer - b.vy) * Math.min(1, dt * 2.5);
      const q = { x: b.x + Math.sin(b.rumo) * b.vel * dt, y: b.y + 1.2 + b.vy * dt, z: b.z + Math.cos(b.rumo) * b.vel * dt }, zero = { x: 0, y: 0, z: 0 };
      const ny = colisao.resolveSphere(q, 1.1, zero); if (ny > -1 && ny < 0.6) b.vel *= 1 - Math.min(1, dt * 3);
      const h = chao(q.x, q.z, b.y + 0.6); b.x = q.x; b.z = q.z; b.y = q.y - 1.2;
      if (h !== null && b.y <= h + 0.15 && b.vy <= 0.5) { b.y = h; b.noAr = false; b.vy = 0; b.vel = 0; }
      if (b.y < -40) { b.y = 40; b.vy = 4; }
      const curva = Math.atan2(Math.sin(b.rumo - antes), Math.cos(b.rumo - antes)) / Math.max(dt, 1e-3); b.inclina += (Math.max(-0.5, Math.min(0.5, -curva * 0.28)) - b.inclina) * Math.min(1, dt * 3);
      toca(b, sobe || b.vy > 1.5 || b.vel < 7 ? 'bater' : 'planar', 0.5);
    }
  }

  return {
    grupo, lista, perto, monta, desmonta, pilota,
    get montado() { return !!montada; },
    get pousando() { return pousando; },
    posicao: () => (montada ? { x: montada.x, y: montada.y, z: montada.z } : null),
    /** Câmera de quem está montado: olhos do astronauta ou vista de trás. */
    camera(cam, yaw, pitch, deTras) {
      const b = montada; if (!b) return false; for (const o of piloto.group.children) o.visible = deTras || piloto.arms.includes(o) || piloto.legs.includes(o); // na primeira pessoa só braços e pernas: tronco e gola tapariam a vista
      if (deTras) cam.position.set(b.x + Math.sin(yaw) * 6 * Math.cos(pitch), b.y + 2.7 - Math.sin(pitch) * 6, b.z + Math.cos(yaw) * 6 * Math.cos(pitch));
      else cam.position.set(b.x - Math.sin(b.rumo) * 0.02, b.y + 2.4 + assento.position.y, b.z - Math.cos(b.rumo) * 0.02);
      return true;
    },
    /** Empurra uma esfera (o jogador) para fora dos bichos. */
    resolveSphere(q, r) {
      for (const b of lista) { if (b === montada || b.voadora) continue; const dx = q.x - b.x, dz = q.z - b.z, d = Math.hypot(dx, dz), m = r + b.E.raio; if (d < m && d > 1e-4 && q.y - b.y > -0.5 && q.y - b.y < 1.4) { q.x = b.x + (dx / d) * m; q.z = b.z + (dz / d) * m; } }
    },
    update(dt, jogador, cam) {
      for (const b of lista) {
        const d = Math.hypot(b.x - cam.position.x, b.z - cam.position.z); b.no.visible = d < 260;
        if (b !== montada) { if (b.voadora) ronda(b, dt); else if (d < 260) pensa(b, dt, jogador); }
        b.no.position.set(b.x, b.y, b.z); b.no.rotation.set(0, b.rumo, b.inclina, 'YXZ');
        if (b.no.visible) { b.mix.update(dt); const fino = d < 38; for (const m of b.mechas) m.visible = fino || b.especie === 'ave'; if (b.sela) arruma(b); }
      }
    },
  };
}
