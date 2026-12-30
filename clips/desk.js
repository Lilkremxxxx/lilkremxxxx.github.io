// A desk seen from above: devices with live HTML screens, paper, a pencil and a microphone. The desk is the plane z = 0, y points
// away from the viewer, 100 CSS px are one unit. Bundled by stage.build.sh into build/desk.js as the global `desk`.
import * as T from 'three';
import { CSS3DRenderer, CSS3DObject } from 'three/examples/jsm/renderers/CSS3DRenderer.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { seg } from './stage.js';
export { seg, pop, show, icon, pages } from './stage.js';

const { gsap } = window, W = 1200, H = 600, sine = gsap.parseEase('sine.inOut');
// Smooth way through stops [[time, ...numbers], ...]; a rest is two stops of about the same numbers.
export const path = (stops) => (t) => { const i = Math.max(0, stops.findLastIndex(([at], n) => at <= t && n < stops.length - 1)), [a, ...p] = stops[i], [b, ...q] = stops[i + 1], k = seg(t, a, b, sine); return p.map((v, n) => v + (q[n] - v) * k); };
const noise = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

function rounded(w, h, r) {
  const s = new T.Shape(), x = -w / 2, y = -h / 2, q = Math.PI / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -q, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, q);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, q, 2 * q); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, 2 * q, 3 * q); return s;
}
const slab = (w, h, r, d, b = .035) => new T.ExtrudeGeometry(rounded(w - b * 2, h - b * 2, r - b), { depth: d - b * 2, bevelSize: b, bevelThickness: b, bevelSegments: 5, curveSegments: 24 }).translate(0, 0, b);
const paint = (color, roughness = .5, metalness = 0) => new T.MeshStandardMaterial({ color, roughness, metalness });
const solid = (geometry, material, x = 0, y = 0, z = 0) => { const o = new T.Mesh(geometry, material); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; };
// The page lies under the canvas, so the canvas is cut open where each screen or sheet is.
const hole = new T.ShaderMaterial({ vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'void main(){gl_FragColor=vec4(0.);}', blending: T.NoBlending });
const face = (el, w, h, r, z) => { const g = new T.Group(), cut = new T.Mesh(new T.ShapeGeometry(rounded(w, h, r), 24), hole), page = new CSS3DObject(el); cut.position.z = page.position.z = z; page.scale.setScalar(.01); g.add(cut, page); return g; };
// Lets shadows fall on a cut-out as well.
const veil = (w, h, z, opacity) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.ShadowMaterial({ opacity })); m.position.z = z; m.receiveShadow = true; return m; };

function wood() {
  const c = document.createElement('canvas'), x = c.getContext('2d'), rows = 8; c.width = 2048; c.height = 1024;
  for (let r = 0; r < rows; r++) {
    const y = r * 128; x.fillStyle = `hsl(${27 + noise(r) * 4} ${46 + noise(r + 9) * 6}% ${57 + noise(r + 20) * 6}%)`; x.fillRect(0, y, 2048, 128);
    for (let i = 0; i < 46; i++) { const n = r * 50 + i, at = y + noise(n) * 126, long = 300 + noise(n + .3) * 1500, from = noise(n + .6) * 2048; x.fillStyle = `rgba(92,52,20,${.03 + noise(n + .9) * .07})`; for (const s of [0, -2048]) x.fillRect(from + s, at, long, 1 + noise(n + .5) * 3); }
    x.fillStyle = 'rgba(70,38,14,.5)'; x.fillRect(0, y, 2048, 2.5);
  }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(3, 4); t.anisotropy = 8; return t;
}

export function pencil() { // the tip is the origin, the body points along +y
  const g = new T.Group(), rod = (top, low, h, m, y, n = 6) => g.add(solid(new T.CylinderGeometry(top, low, h, n), m, 0, y + h / 2));
  rod(.05, 0, .16, paint('#2a2a2c'), 0, 16); rod(.17, .05, .42, paint('#ecc99a', .8), .16, 24); rod(.17, .17, 5.6, paint('#1f6f8b', .4), .58); rod(.175, .175, .34, paint('#d8dcde', .3, .8), 6.18, 24); rod(.17, .17, .34, paint('#e0705f', .8), 6.52, 24);
  return g;
}
export function microphone() {
  const g = new T.Group(), metal = paint('#3a4247', .35, .8), up = (geometry, m, z) => { const o = solid(geometry, m, 0, 0, z); o.rotation.x = Math.PI / 2; g.add(o); return o; };
  up(new T.CylinderGeometry(1.05, 1.15, .22, 48), metal, .11); up(new T.CylinderGeometry(.12, .12, 1.7, 24), metal, 1);
  up(new T.CapsuleGeometry(.62, 1.35, 12, 40), paint('#b9c2c6', .42, .85), 3); up(new T.CylinderGeometry(.66, .66, .16, 48), metal, 2.75);
  return g;
}

export function world() {
  const root = document.getElementById('root'), under = document.createElement('div'), canvas = document.createElement('canvas');
  under.id = 'screens'; canvas.id = 'gl'; root.append(under, canvas);
  const gl = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  gl.setPixelRatio(1.6); gl.setSize(W, H, false); gl.toneMapping = T.NeutralToneMapping; gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFSoftShadowMap;
  const css = new CSS3DRenderer({ element: under }); css.setSize(W, H);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(24, W / H, .1, 200), sun = new T.DirectionalLight('#fff4e4', 2.3);
  scene.environment = new T.PMREMGenerator(gl).fromScene(new RoomEnvironment(), .03).texture; scene.environmentIntensity = .55;
  sun.position.set(-9, -5, 20); sun.target.position.set(2, 0, 0); sun.castShadow = true; sun.shadow.mapSize.set(3072, 2048); sun.shadow.radius = 5; sun.shadow.bias = -.0005; sun.shadow.normalBias = .03;
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 15, bottom: -15, near: 1, far: 60 });
  const top = solid(new T.PlaneGeometry(120, 80), new T.MeshStandardMaterial({ map: wood(), roughness: .75, envMapIntensity: .6 })); top.castShadow = false; scene.add(sun, sun.target, top);
  return { add: (...o) => scene.add(...o),
    tablet(el) {
      const g = face(el, 10.24, 7.68, .1, .372); g.add(solid(slab(11.18, 8.62, .56, .36), paint('#d5d9dc', .3, .9)), veil(10.24, 7.68, .376, .2));
      const glass = solid(new T.ShapeGeometry(rounded(11.08, 8.52, .51), 24), paint('#07090a', .3), 0, 0, .364); glass.castShadow = false; g.add(glass); return g;
    },
    laptop(el) { // the hinge is the origin
      const w = el.offsetWidth / 100, h = el.offsetHeight / 100, g = new T.Group(), lid = face(el, w, h, .1, .012), alu = paint('#cfd4d8', .36, .85), keys = new T.InstancedMesh(slab(.76, .7, .1, .07, .02), paint('#23282c', .7), 70), m = new T.Matrix4();
      g.add(solid(slab(w + .9, 9.3, .5, .34), alu, 0, -4.75), solid(slab(12, 4.3, .16, .03, .01), paint('#171b1e', .8), 0, -2.85, .322), solid(slab(4.6, 2.7, .16, .02, .008), paint('#bcc3c8', .4, .7), 0, -7.1, .33));
      for (let i = 0; i < 70; i++) keys.setMatrixAt(i, m.makeTranslation((i % 14 - 6.5) * .845, -1.2 - Math.floor(i / 14) * .82, .345)); keys.castShadow = keys.receiveShadow = true; g.add(keys);
      const glass = solid(new T.ShapeGeometry(rounded(w + .7, h + .98, .4), 24), paint('#07090a', .3), 0, .08, .004); glass.castShadow = false;
      const eye = (r, color, x, z) => { const o = new T.Mesh(new T.CircleGeometry(r, 32), new T.MeshBasicMaterial({ color, transparent: true })); o.position.set(x, h / 2 + .27, z); return o; };
      g.light = eye(.07, '#3ddc84', .42, .014); lid.add(solid(slab(w + .9, h + 1.18, .5, .24), alu, 0, .08, -.24), glass, eye(.17, '#2b3338', 0, .01), eye(.1, '#0a1a2c', 0, .012), eye(.035, '#7fa9d6', -.03, .014), g.light);
      const hinge = new T.Group(); lid.position.y = h / 2 + .56; hinge.add(lid); hinge.position.set(0, 0, .3); hinge.rotation.x = Math.PI / 2 - .4; g.add(hinge); return g;
    },
    sheet(el) { const w = el.offsetWidth / 100, h = el.offsetHeight / 100, g = face(el, w, h, .02, .034); g.add(solid(slab(w, h, .02, .03, .008), paint('#f3efe0', .9)), veil(w, h, .037, .2)); return g; },
    // Looks at [x, y, z] from `far` units away, `high` radians above the desk.
    look(x, y, z, far, high, side = 0) { camera.position.set(x + side, y - far * Math.cos(high), z + far * Math.sin(high)); camera.lookAt(x, y, z); },
    draw() { scene.updateMatrixWorld(); gl.render(scene, camera); css.render(scene, camera); } };
}
// Moves a pencil between lying on the desk and writing at a point.
const lying = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(1, .05, 0).normalize()), writing = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(.62, -.42, .66).normalize());
export const hold = (g, k, rest, tip) => { g.quaternion.slerpQuaternions(lying, writing, k); g.position.set(rest[0] + (tip.x - rest[0]) * k, rest[1] + (tip.y - rest[1]) * k, .17 + (tip.z - .17) * k + Math.sin(Math.PI * k) * .8); };
export const point = (g, x, y) => g.localToWorld(new T.Vector3(x, y, .04));
