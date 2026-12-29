// Deck clip: the scene of docs/hero in the Your_own_stream_deck repo (MIT, same owner), re-framed to 2:1 with large words.
// It shows the real deck interface with made-up data. `deck/` is the web/ folder of that repo; see CLAUDE.md for the build.
import * as THREE from 'three';
import { CSS3DRenderer, CSS3DObject } from 'three/examples/jsm/renderers/CSS3DRenderer.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { interpolate, cubicBezier, spring } from 'motion';
import './deck.english.js';
import { renderGrid, paint, icon, live, mail, machines } from 'deck/deck.js';
import { tr } from 'deck/lang.js';
import pages from 'deck/default.json';

const W = 1200, H = 600, LENGTH = 13;
const smooth = cubicBezier(.65, 0, .25, 1);
// A value that rests at each [time, value] and eases between them.
const track = (...keys) => interpolate(keys.map(k => k[0]), keys.map(k => k[1]), { ease: smooth });
const pop = (t, at) => t <= at ? 0 : spring({ keyframes: [0, 1], stiffness: 320, damping: 26 }).next((t - at) * 1000).value;

// ---------- what the PC reports ----------
const MIC_OFF = 3.1, MIC_ON = 5.2, GAME = 7.7, HOME = 9.5, DOWN = 10.1, UP = 12.35;
const vol = track([0, 64], [5.7, 64], [6.8, 22], [12.2, 22], [13, 64]);
for (const p of Object.values(pages)) { p.name = tr(p.name); for (const it of p.items) it.label = tr(it.label); }
pages.home.items.find(i => i.id === 'mini').label = 'Mini PC';
pages.home.items.find(i => i.id === 'mini').machine = 'mini';
// A fuller game page than the default one, so the change of page is easy to see.
pages.game.items.push(...['media', 'mini', 'mail', 'desk', 'lock'].map(id => ({ ...pages.home.items.find(i => i.id === id), id: `g-${id}` })));
Object.assign(mail, { state: 'on', unread: 3, list: [
  { from: 'Bank', subject: 'Your December statement is ready' },
  { from: 'Alex', subject: 'Meeting moved to 3 pm' },
  { from: 'Shop', subject: 'Your order is on its way' }] });
live.playing = true;
function report(t) {
  const down = t >= DOWN && t < UP, wave = n => Math.sin(t / LENGTH * Math.PI * 2 * n);
  live.muted = t >= MIC_OFF && t < MIC_ON;
  live.vol = Math.round(vol(t));
  machines.list = [{ id: 'mini', name: 'Mini PC', state: 'on', cpu: 31 + 7 * wave(3), ram: 62 + 2 * wave(1), swap: 18, services: [{ name: 'Web', ok: !down }] }];
}

// ---------- the two screens ----------
function makeScreen(phone) {
  const el = document.createElement('div');
  el.className = `device screen${phone ? ' phone' : ''}`;
  el.innerHTML = `<div class="bar"><span class="chip sq go-back">${icon('back')}</span><h1></h1><time>21:02</time><span class="chip sq">${icon('sun')}</span><span class="chip">${phone ? 12 : 9} ms</span></div>
    <div class="pages"><div class="grid home"></div><div class="grid game"></div></div>
    <div class="banner pane" data-kind="down">${icon('alert')}<div><b>Web · Mini PC</b><span>${tr('Không trả lời')}</span></div></div><i class="finger"></i>`;
  document.body.append(el);
  const [home, game] = el.querySelectorAll('.grid');
  report(0);
  renderGrid(home, pages, 'home'); renderGrid(game, pages, 'game');
  const spot = id => {
    const a = el.getBoundingClientRect(), b = home.querySelector(`[data-id=${id}]`).getBoundingClientRect();
    return { x: b.x - a.x + b.width / 2, y: b.y - a.y + b.height / 2, h: b.height };
  };
  return { el, home, game, mic: spot('mic'), vol: spot('vol'), phone };
}
const pad = makeScreen(false), phone = makeScreen(true);

const banner = t => t < UP ? pop(t, DOWN) : 1 - smooth(Math.min(1, (t - UP) / .4));
// A press: down at once, released a moment later.
const press = (t, at) => t < at - .12 || t > at + .3 ? 0 : t < at ? (t - at + .12) / .12 : 1 - (t - at) / .3;

function drawScreen(s, t) {
  const { el, home, game } = s, inGame = t >= GAME && t < HOME;
  // The .enter animation of style.css, by time.
  const since = inGame ? t - GAME : t >= HOME ? t - HOME : 1, enter = cubicBezier(.2, .8, .2, 1)(Math.min(1, since / .24));
  for (const [grid, on] of [[home, !inGame], [game, inGame]]) { grid.style.opacity = on ? enter : 0; grid.style.transform = `scale(${.94 + .06 * enter})`; }
  el.querySelector('h1').textContent = pages[inGame ? 'game' : 'home'].name;
  el.querySelector('.go-back').hidden = !inGame;
  paint(home); paint(game);
  const b = banner(t), bannerEl = el.querySelector('.banner');
  bannerEl.style.transform = `translate(-50%, ${-170 + 170 * b}%)`; bannerEl.style.opacity = Math.min(1, b * 4);

  // One finger mutes on the phone and slides the volume on the tablet.
  const finger = el.querySelector('.finger'), taps = s.phone ? [MIC_OFF, MIC_ON] : [];
  let show = 0, x = s.mic.x, y = s.mic.y, p = 0;
  for (const at of taps) { show = Math.max(show, interpolate([at - .45, at - .15, at + .2, at + .5], [0, 1, 1, 0])(t)); p = Math.max(p, press(t, at)); }
  if (!s.phone) { show = interpolate([5.35, 5.65, 6.85, 7.15], [0, 1, 1, 0])(t); x = s.vol.x; y = s.vol.y + s.vol.h * (.5 - vol(t) / 100); }
  finger.style.opacity = show;
  finger.style.transform = `translate(${x}px, ${y}px) scale(${1.25 - .25 * show - .16 * p})`;
  home.querySelector('.t-mic').style.transform = `scale(${1 - .05 * p})`;
}

// ---------- the devices ----------
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, W / H, .1, 200);
const gl = new THREE.WebGLRenderer({ canvas: document.getElementById('gl'), alpha: true, antialias: true, preserveDrawingBuffer: true });
gl.setPixelRatio(1.6); gl.setSize(W, H, false);
gl.toneMapping = THREE.ACESFilmicToneMapping;
const css = new CSS3DRenderer({ element: document.getElementById('screens') });
css.setSize(W, H);
const pmrem = new THREE.PMREMGenerator(gl);
scene.environment = pmrem.fromScene(new RoomEnvironment(), .03).texture;
scene.environmentIntensity = .55;
const key = new THREE.DirectionalLight('#ffd9c2', 2.4); key.position.set(9, 9, 8); scene.add(key);
const rim = new THREE.DirectionalLight('#7fe0d6', 1.8); rim.position.set(-9, -3, 4); scene.add(rim);

function rounded(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
  s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}
// The page lies under the canvas, so the canvas is cut open where each screen is.
const hole = new THREE.ShaderMaterial({ vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'void main(){gl_FragColor=vec4(0.);}', blending: THREE.NoBlending });
const glare = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { shift: { value: 0 }, size: { value: new THREE.Vector2() } },
  vertexShader: 'varying vec2 p;uniform vec2 size;void main(){p=position.xy/size;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: 'varying vec2 p;uniform float shift;void main(){float d=p.x+p.y*.55-shift;gl_FragColor=vec4(1.,1.,1.,.09*smoothstep(-.02,.02,d)*smoothstep(.75,.0,d));}',
});
function device(s, { w, h, r, sw, sh, sr, depth, metal, extra }) {
  const g = new THREE.Group(), bevel = .035;
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(rounded(w - bevel * 2, h - bevel * 2, r - bevel), { depth: depth - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 6, curveSegments: 32 }),
    new THREE.MeshStandardMaterial({ color: metal, metalness: 1, roughness: .28 }));
  body.position.z = -depth + bevel;
  const glass = new THREE.Mesh(new THREE.ShapeGeometry(rounded(w - .1, h - .1, r - .05), 32), new THREE.MeshPhysicalMaterial({ color: '#050708', roughness: .16, clearcoat: 1 }));
  glass.position.z = .004;
  const shape = new THREE.ShapeGeometry(rounded(sw, sh, sr), 32);
  const cut = new THREE.Mesh(shape, hole); cut.position.z = .012;
  const shineMat = glare.clone(); shineMat.uniforms.size.value.set(sw, sh);
  const shine = new THREE.Mesh(shape, shineMat); shine.position.z = .016;
  const page = new CSS3DObject(s.el); page.scale.setScalar(sw / s.el.offsetWidth); page.position.z = .012;
  g.add(body, glass, cut, shine, page, ...extra);
  g.shine = shineMat; scene.add(g);
  return g;
}
const black = new THREE.MeshBasicMaterial({ color: '#050708' });
const homeButton = new THREE.Mesh(new THREE.RingGeometry(.27, .3, 48), new THREE.MeshStandardMaterial({ color: '#59646a', metalness: 1, roughness: .35 }));
homeButton.position.set(5.68, 0, .01);
const lens = new THREE.Mesh(new THREE.CircleGeometry(.05, 24), new THREE.MeshStandardMaterial({ color: '#1b2a3a', roughness: .1 })); lens.position.set(-5.68, 0, .01);
const notch = new THREE.Mesh(new THREE.ShapeGeometry(rounded(1.32, .42, .14), 16), black); notch.position.set(0, 3.9, .02);
const ipad = device(pad, { w: 12.47, h: 8.81, r: .56, sw: 10.24, sh: 7.68, sr: .02, depth: .36, metal: '#c9ced1', extra: [homeButton, lens] });
const iphone = device(phone, { w: 4.05, h: 8.36, r: .66, sw: 3.715, sh: 8.038, sr: .47, depth: .4, metal: '#39474d', extra: [notch] });
ipad.position.set(3.4, .35, 0); iphone.position.set(8.9, -1.1, 2.6);

// ---------- camera ----------
// It stands still between the moves: that keeps the file small enough for a sharp picture.
//                 wide           phone: mic      tablet: volume  tablet: game    alert           wide
const beat = (...v) => track([0, v[0]], [2.0, v[0]], [2.8, v[1]], [4.9, v[1]], [5.6, v[2]], [7.1, v[2]], [7.8, v[3]], [9.6, v[3]], [10.2, v[4]], [12.0, v[4]], [LENGTH, v[0]]);
const cam = { x: beat(1, 5, -1, 2, 2), y: beat(2.2, 1.4, 2.2, 1.4, 1.6), z: beat(27.5, 24, 21, 26, 20.5) };
const aim = { x: beat(4.2, 4.5, 2.6, 4.2, 2.7), y: beat(0, .1, .9, .1, 1) };
const turn = beat(-.22, -.16, .12, -.14, -.1);

// ---------- words ----------
const WORDS = [
  [0, 2.3, 'Old screen,<br>new controls'],
  [2.5, 5.1, 'Mute with<br>one tap'],
  [5.3, 7.3, 'Slide to set<br>the volume'],
  [7.5, 9.7, 'Open a<br>game, get<br>its page'],
  [9.9, 12.4, 'Know when<br>a service<br>stops'],
].map(([from, to, title], i) => {
  const el = document.createElement('div');
  el.innerHTML = `<h1>${title}</h1>`;
  document.getElementById('words').append(el);
  const last = i === 0; // the first line is back at the end, so the loop has no seam
  return t => {
    if (last && t > 6) { from = LENGTH - .4; to = LENGTH + 1; } else if (last) { from = -1; to = 2.3; }
    const a = pop(t, from), out = smooth(Math.max(0, Math.min(1, (t - to) / .22)));
    [...el.children].forEach((c, n) => { const b = pop(t, from + n * .09); c.style.opacity = Math.min(1, b) * (1 - out); c.style.transform = `translateY(${28 * (1 - b) - 16 * out}px)`; });
    el.style.visibility = a && out < 1 ? '' : 'hidden';
  };
});

function draw(t) {
  t = Math.min(t, LENGTH);
  report(t);
  drawScreen(pad, t); drawScreen(phone, t);
  WORDS.forEach(w => w(t));
  ipad.rotation.set(-.03, turn(t), 0); iphone.rotation.set(-.03, turn(t) * 1.25, 0);
  ipad.shine.uniforms.shift.value = .1 - turn(t); iphone.shine.uniforms.shift.value = .05 - turn(t);
  camera.position.set(cam.x(t), cam.y(t), cam.z(t)); camera.lookAt(aim.x(t), aim.y(t), 0);
  // Keep the left third free for the words.
  camera.setViewOffset(W, H, -215, 0, W, H);
  scene.updateMatrixWorld(); gl.render(scene, camera); css.render(scene, camera);
}
// One paused timeline that HyperFrames seeks, like the other clips.
document.fonts.load('800 60px Nunito').then(() => {
  const clock = { t: 0 };
  tl.to(clock, { t: LENGTH, duration: LENGTH, ease: 'none', onUpdate: () => draw(clock.t) });
  draw(0);
  done('deck');
});
