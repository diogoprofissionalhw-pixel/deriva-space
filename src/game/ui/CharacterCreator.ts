import * as THREE from 'three';
import { Avatar, baseAppearance, defaultAppearance, HAIR_COLORS, HAIR_STYLES, SKIN_TONES, SUIT_COLORS, saveAppearance, type Appearance } from '../player/Avatar';

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

/** Tela de criação de personagem com prévia 3D girando. */
export function createCharacter(subtitle = ''): Promise<Appearance> {
  return new Promise((resolve) => {
    let look = defaultAppearance();
    const el = document.createElement('div');
    el.className = 'overlay';
    el.innerHTML = `<div class="creator panel">
      <div class="preview"><canvas width="340" height="440"></canvas></div>
      <div class="opts">
        <h2>Seu personagem</h2>${subtitle ? `<div class="muted">${subtitle}</div>` : ''}
        <div class="label">Nome</div><input class="name" maxlength="20">
        <div class="label">Gênero</div><div class="row g"></div>
        <div class="label">Cor do traje</div><div class="row suit"></div>
        <div class="label">Tom de pele</div><div class="row skin"></div>
        <div class="label">Cabelo</div><div class="row hair"></div><div class="row style"></div>
        <button class="go">Começar</button>
      </div></div>`;
    document.body.appendChild(el);

    const canvas = el.querySelector('canvas') as HTMLCanvasElement;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x302838, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 2.6);
    key.position.set(2, 3, 3);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x6fe3ff, 2);
    rim.position.set(-3, 2, -3);
    scene.add(rim);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.75, 0.08, 40), new THREE.MeshStandardMaterial({ color: 0x1d2632, metalness: 0.6, roughness: 0.4, emissive: 0x0a3040, emissiveIntensity: 0.6 }));
    pad.position.y = -0.04;
    scene.add(pad);
    const cam = new THREE.PerspectiveCamera(30, 340 / 440, 0.1, 20);
    cam.position.set(0, 1.25, 4.4);
    cam.lookAt(0, 0.95, 0);
    let avatar = new Avatar(look);
    scene.add(avatar.group);
    let raf = 0;
    const t0 = performance.now();
    const loop = () => {
      const t = (performance.now() - t0) / 1000;
      avatar.group.rotation.y = Math.sin(t * 0.6) * 0.8;
      avatar.animate(0.016, 0, true, Math.sin(t * 0.8) * 0.2);
      renderer.render(scene, cam);
      raf = requestAnimationFrame(loop);
    };
    loop();

    const rebuild = () => {
      scene.remove(avatar.group);
      avatar = new Avatar(look);
      scene.add(avatar.group);
      render();
    };
    const swatches = (sel: string, list: number[], key: 'suit' | 'skin' | 'hair') => {
      const row = el.querySelector(sel)!;
      row.innerHTML = list.map((c) => `<button class="sw ${look[key] === c ? 'on' : ''}" style="background:${hex(c)}" data-c="${c}"></button>`).join('');
      row.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { look = { ...look, [key]: Number((b as HTMLElement).dataset.c) }; rebuild(); }));
    };
    const render = () => {
      const g = el.querySelector('.row.g')!;
      g.innerHTML = `<button class="opt ${look.gender === 'm' ? 'on' : ''}" data-g="m">Masculino</button><button class="opt ${look.gender === 'f' ? 'on' : ''}" data-g="f">Feminino</button>`;
      g.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
        const gender = (b as HTMLElement).dataset.g as 'm' | 'f';
        if (gender === look.gender) return;
        const base = baseAppearance(gender);
        const nameIsDefault = look.name === baseAppearance(look.gender).name;
        look = { ...look, gender, hairStyle: base.hairStyle, name: nameIsDefault ? base.name : look.name };
        (el.querySelector('.name') as HTMLInputElement).value = look.name;
        rebuild();
      }));
      swatches('.row.suit', SUIT_COLORS, 'suit');
      swatches('.row.skin', SKIN_TONES, 'skin');
      swatches('.row.hair', HAIR_COLORS, 'hair');
      const st = el.querySelector('.row.style')!;
      st.innerHTML = HAIR_STYLES.map((s, i) => `<button class="opt sm ${look.hairStyle === i ? 'on' : ''}" data-s="${i}">${s}</button>`).join('');
      st.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { look = { ...look, hairStyle: Number((b as HTMLElement).dataset.s) }; rebuild(); }));
    };
    const nameInput = el.querySelector('.name') as HTMLInputElement;
    nameInput.value = look.name;
    nameInput.addEventListener('input', () => { look = { ...look, name: nameInput.value.trim() || baseAppearance(look.gender).name }; });
    render();
    el.querySelector('.go')!.addEventListener('click', () => {
      cancelAnimationFrame(raf);
      renderer.dispose();
      el.remove();
      saveAppearance(look);
      resolve(look);
    });
  });
}
