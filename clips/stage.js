// The 3D stage of the demo clips: devices with live HTML screens, a camera that rests on each beat, large words on the left.
// Taken from the Deck clip. Bundled by stage.build.sh into build/stage.js as the global `stage`.
import * as THREE from 'three';
import { CSS3DRenderer, CSS3DObject } from 'three/examples/jsm/renderers/CSS3DRenderer.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const { gsap } = window, W = 1200, H = 600;
const clamp = (v) => Math.max(0, Math.min(1, v));
const ease = gsap.parseEase('power3.inOut');

// Every picture is a function of the time alone, so frames can be drawn in any order.
export const seg = (t, a, b, curve = ease) => curve(clamp((t - a) / (b - a)));
export const pop = (t, at) => { const s = Math.max(0, t - at) * 13; return s > 7 ? 1 : 1 - Math.exp(-s) * (Math.cos(s * 0.95) + 1.05 * Math.sin(s * 0.95)); };
const press = (t, at) => (t < at - 0.12 || t > at + 0.3 ? 0 : t < at ? (t - at + 0.12) / 0.12 : 1 - (t - at) / 0.3);
export const show = (el, k, y = 24) => { el.style.opacity = clamp(k); el.style.transform = `translateY(${y * (1 - k)}px)`; };

const PATHS = {
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/>', check: '<path d="M4 13l5 5L20 6"/>', cross: '<path d="M6 6l12 12M18 6L6 18"/>',
  up: '<path d="M12 5l8 14H4z" fill="currentColor"/>', home: '<path d="M3 11l9-8 9 8v10h-6v-6H9v6H3z"/>', plus: '<path d="M12 5v14M5 12h14"/>', list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  chat: '<path d="M4 4h16v12H9l-5 4z"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', file: '<path d="M6 2h8l5 5v15H6zM14 2v6h5"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>', spark: '<path d="M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z"/>', down: '<path d="M6 9l6 6 6-6"/>', shield: '<path d="M12 2l8 3v7c0 5-3.500 8-8 10-4.500-2-8-5-8-10V5z"/>', play: '<path d="M7 4l13 8-13 8z" fill="currentColor"/>',
};
export const icon = (name) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${PATHS[name]}</svg>`;

// Puts the page of the moment on a screen. `plan` is [[time, page], ...]; the last entry returns to the first page.
export function pages(screen, plan, t) {
  const now = plan.findLastIndex(([at]) => at <= t), since = t - plan[now][0];
  screen.querySelectorAll('[data-page]').forEach((el) => {
    const current = el.dataset.page === plan[now][1], before = now > 0 && el.dataset.page === plan[now - 1][1];
    const k = current ? (now ? seg(since, 0.14, 0.5, gsap.parseEase('power2.out')) : 1) : before ? 1 - seg(since, 0, 0.2, gsap.parseEase('power1.in')) : 0;
    el.style.opacity = k; el.style.visibility = k ? '' : 'hidden'; el.style.transform = current ? `translateY(${26 * (1 - k)}px)` : '';
  });
}

function rounded(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
  s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}

// 100 CSS px of a screen are one unit. `rim` is the dark glass around the picture; a sheet or a card has none.
const KINDS = {
  tablet: { rim: 0.42, r: 0.56, sr: 0.1, depth: 0.36, metal: '#c9ced1' },
  phone: { rim: 0.17, r: 0.66, sr: 0.47, depth: 0.4, metal: '#39474d', notch: true },
  sheet: { rim: 0, r: 0.34, sr: 0.3, depth: 0.16, metal: '#aeb9c4' },
  card: { rim: 0, r: 0.4, sr: 0.36, depth: 0.2, metal: '#aeb9c4' },
};
// The page lies under the canvas, so the canvas is cut open where each screen is.
const hole = new THREE.ShaderMaterial({ vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'void main(){gl_FragColor=vec4(0.);}', blending: THREE.NoBlending });
const glare = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { shift: { value: 0 }, size: { value: new THREE.Vector2() } },
  vertexShader: 'varying vec2 p;uniform vec2 size;void main(){p=position.xy/size;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: 'varying vec2 p;uniform float shift;void main(){float d=p.x+p.y*.55-shift;gl_FragColor=vec4(1.,1.,1.,.09*smoothstep(-.02,.02,d)*smoothstep(.75,.0,d));}',
});
function device(el) {
  const { rim, r, sr, depth, metal, notch } = KINDS[el.dataset.kind], sw = el.offsetWidth / 100, sh = el.offsetHeight / 100, bevel = 0.035, edge = 0.05;
  const w = sw + (rim + edge) * 2, h = sh + (rim + edge) * 2, g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(rounded(w - bevel * 2, h - bevel * 2, r - bevel), { depth: depth - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 6, curveSegments: 32 }),
    new THREE.MeshStandardMaterial({ color: metal, metalness: 1, roughness: 0.28 }));
  body.position.z = -depth + bevel; g.add(body);
  if (rim) { const glass = new THREE.Mesh(new THREE.ShapeGeometry(rounded(w - edge * 2, h - edge * 2, r - edge), 32), new THREE.MeshPhysicalMaterial({ color: '#050708', roughness: 0.16, clearcoat: 1 })); glass.position.z = 0.004; g.add(glass); }
  const shape = new THREE.ShapeGeometry(rounded(sw, sh, sr), 32), cut = new THREE.Mesh(shape, hole); cut.position.z = 0.012;
  g.shine = glare.clone(); g.shine.uniforms.size.value.set(sw, sh);
  const shine = new THREE.Mesh(shape, g.shine); shine.position.z = 0.016;
  const page = new CSS3DObject(el); page.scale.setScalar(0.01); page.position.z = 0.012;
  g.add(cut, shine, page);
  if (notch) { const n = new THREE.Mesh(new THREE.ShapeGeometry(rounded(1.32, 0.42, 0.14), 16), new THREE.MeshBasicMaterial({ color: '#050708' })); n.position.set(0, sh / 2 - 0.12, 0.02); g.add(n); }
  g.position.set(...el.dataset.at.split(',').map(Number));
  return g;
}

// beats: [{ from, to, cam: [x, y, z], aim: [x, y], turn, title, aside }]; the camera rests from..to and travels in between, then returns to the first.
// `aside` moves the second screen to the right, out of the way of the first.
// taps: [{ on: selector, at }]: a finger presses that element.
export async function play({ id, length, beats, taps = [], draw }) {
  await Promise.all([document.fonts.load('800 60px Nunito'), document.fonts.load('700 40px Nunito', 'a đ ư ế')]);
  const root = document.getElementById('root');
  root.insertAdjacentHTML('afterbegin', `<div id="screens"></div><canvas id="gl" width="${W}" height="${H}"></canvas><div id="words"></div>`);
  const screens = [...document.querySelectorAll('.screen')];
  // Measured while the screens still lie flat on the page.
  const spots = taps.map(({ on, at }) => {
    const target = document.querySelector(on), screen = target.closest('.screen'), a = screen.getBoundingClientRect(), b = target.getBoundingClientRect();
    return { target, screen, at, x: b.x - a.x + b.width / 2, y: b.y - a.y + b.height / 2 };
  });
  screens.forEach((el) => el.insertAdjacentHTML('beforeend', '<i class="finger"></i>'));

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, W / H, 0.1, 200);
  const gl = new THREE.WebGLRenderer({ canvas: document.getElementById('gl'), alpha: true, antialias: true, preserveDrawingBuffer: true });
  gl.setPixelRatio(1.6); gl.setSize(W, H, false); gl.toneMapping = THREE.ACESFilmicToneMapping;
  const css = new CSS3DRenderer({ element: document.getElementById('screens') }); css.setSize(W, H);
  scene.environment = new THREE.PMREMGenerator(gl).fromScene(new RoomEnvironment(), 0.03).texture; scene.environmentIntensity = 0.55;
  const light = (color, power, ...at) => { const l = new THREE.DirectionalLight(color, power); l.position.set(...at); scene.add(l); };
  light('#ffe6d2', 2.4, 9, 9, 8); light('#8fd8ff', 1.8, -9, -3, 4);
  const devices = screens.map(device); scene.add(...devices); const home = devices[1]?.position.x;

  const stops = [...beats.flatMap((b) => [[b.from, b], [b.to, b]]), [length, beats[0]]];
  const at = (t, read) => { const i = Math.max(0, stops.findLastIndex(([s]) => s <= t)), [a, from] = stops[i], [b, to] = stops[i + 1] || stops[i]; return b > a ? read(from) + (read(to) - read(from)) * seg(t, a, b) : read(from); };
  const words = beats.map(({ from, to, title }, i) => {
    const el = document.createElement('div'); el.innerHTML = `<h1>${title}</h1>`; document.getElementById('words').append(el);
    return (t) => {
      const back = !i && t > length / 2, start = back ? length - 0.6 : i ? from - 0.3 : -1, k = pop(t, start), out = back ? 0 : seg(t, to + 0.3, to + 0.52);
      el.style.opacity = clamp(k) * (1 - out); el.style.transform = `translateY(${28 * (1 - k) - 16 * out}px)`; el.style.visibility = t > start && out < 1 ? '' : 'hidden';
    };
  });

  const render = (time) => {
    const t = Math.min(time, length);
    draw(t);
    screens.forEach((screen) => {
      const mine = spots.filter((s) => s.screen === screen), near = mine.find((s) => t < s.at + 0.55) || mine.at(-1), finger = screen.querySelector('.finger');
      const k = near ? Math.min(seg(t, near.at - 0.5, near.at - 0.15), 1 - seg(t, near.at + 0.2, near.at + 0.5)) : 0;
      finger.style.opacity = k;
      if (near) finger.style.transform = `translate(${near.x}px, ${near.y}px) scale(${1.25 - 0.25 * k - 0.16 * press(t, near.at)})`;
    });
    spots.forEach((s) => { s.target.style.scale = 1 - 0.05 * Math.max(...spots.filter((o) => o.target === s.target).map((o) => press(t, o.at))); });
    words.forEach((w) => w(t));
    const turn = at(t, (b) => b.turn);
    if (devices[1]) devices[1].position.x = home + at(t, (b) => b.aside || 0);
    devices.forEach((d, i) => { d.rotation.set(-0.03, turn * (i ? 1.25 : 1), 0); d.shine.uniforms.shift.value = 0.1 - 0.05 * i - turn; });
    camera.position.set(at(t, (b) => b.cam[0]), at(t, (b) => b.cam[1]), at(t, (b) => b.cam[2])); camera.lookAt(at(t, (b) => b.aim[0]), at(t, (b) => b.aim[1]), 0);
    // Keep the left third free for the words.
    camera.setViewOffset(W, H, -215, 0, W, H);
    scene.updateMatrixWorld(); gl.render(scene, camera); css.render(scene, camera);
  };
  const clock = { t: 0 }, tl = gsap.timeline({ paused: true });
  tl.to(clock, { t: length, duration: length, ease: 'none', onUpdate: () => render(clock.t) });
  render(0);
  (window.__timelines ||= {})[id] = tl;
}
