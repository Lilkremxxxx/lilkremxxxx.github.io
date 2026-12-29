// Home scene: a soft vortex of points to fly through, with one ring and one point-cloud mark per showcase stop.
// Drawn by the renderer of scene.js (one WebGL context, one loop): startScene's controller calls frame().
import { SHAPES, mulberry32, gaussian } from './scene.js';

const GAP = 15; // world units between two stops
const LENGTH = 46; // the tube is this long and wraps around the camera, so its cost does not grow with the stops
const BLUE = '#3992ff';
const LIME = '#bdff00';
const SCALE = { market: 0.98, mic: 1.42, voice: 0.95, deck: 1.05, rewrite: 0.92, review: 1.2, process: 1.15 };
const bend = (z) => [Math.sin(z * 0.085) * 2.3, Math.cos(z * 0.07) * 1.3];
const clamp = (x) => Math.min(Math.max(x, 0), 1);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// A crisp bright pixel with a wide faint halo; the glow lives in the point, so there is no bloom pass.
const FRAGMENT = /* glsl */ `
  varying vec4 vColor;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = smoothstep(0.42, 0.12, d) + pow(max(1.0 - d, 0.0), 2.4) * 0.34;
    gl_FragColor = vec4(mix(vColor.rgb, vec3(1.0), smoothstep(0.26, 0.0, d) * 0.4), min(a, 1.0) * vColor.a);
  }`;

// position = (angle, place along the tube 0..1, extra radius)
const TUBE = /* glsl */ `
  attribute float aSeed, aLime;
  uniform float uTime, uPx, uCam, uSplit;
  uniform vec3 uBlue, uLime;
  varying vec4 vColor;
  void main() {
    float near = uCam + 2.0;
    float along = mod(-position.y * ${LENGTH}.0 - near, ${LENGTH}.0);
    float z = near - ${LENGTH}.0 + along;
    float a = position.x + z * 0.095 + uTime * 0.05;
    float r = 4.45 + position.z + sin(z * 0.32 + a * 2.0 + uTime * 0.22) * 0.34 + sin(z * 0.75 - a * 3.0) * 0.12;
    vec3 p = vec3(sin(z * 0.085) * 2.3 + cos(a) * r, cos(z * 0.07) * 1.3 + sin(a) * r, z);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    // Slow light travelling towards the viewer, softened on both sides.
    float wave = 0.5 + 0.5 * sin(z * 0.42 - uTime * 0.9 + a * 2.0);
    float glow = wave * wave * wave;
    float twinkle = 0.75 + 0.25 * sin(uTime * 1.4 + aSeed * 60.0);
    float fade = smoothstep(0.0, 13.0, along) * (1.0 - smoothstep(${LENGTH - 6}.0, ${LENGTH - 2}.5, along));
    vec3 tint = mix(uBlue, uLime * 0.78, smoothstep(uSplit + 6.0, uSplit - 6.0, z));
    tint = mix(tint, uLime, aLime);
    vColor = vec4(mix(tint, vec3(1.0), glow * 0.22), fade * twinkle * (0.5 + glow * 0.5 + aLime * 0.2));
    float big = pow(aSeed, 9.0);
    gl_PointSize = min(uPx * (0.85 + aSeed * 0.55 + big * 1.8 + glow * 0.45) * (92.0 / -mv.z), 26.0 * uPx);
  }`;

// Points rest on the soft ring (aFrom) and gather into the mark (position) as the stop gets close.
const MARK = /* glsl */ `
  attribute vec3 aFrom;
  attribute float aSeed, aLime, aOrder;
  uniform float uTime, uPx, uMix, uAlpha;
  uniform vec3 uBlue, uLime;
  varying vec4 vColor;
  void main() {
    float k = clamp(uMix * 1.5 - aSeed * 0.5, 0.0, 1.0);
    k = k * k * k * (k * (k * 6.0 - 15.0) + 10.0);
    float turn = (1.0 - k) * 1.6;
    vec3 from = vec3(mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * aFrom.xy, aFrom.z);
    vec3 p = mix(from, position, k);
    float t = uTime * 0.6 + aSeed * 6.28;
    p += vec3(sin(t + p.y), cos(t * 0.9 + p.x), sin(t * 1.1 + p.z)) * 0.014;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float pulse = smoothstep(0.93, 1.0, fract(aOrder * 5.0 - uTime * 0.08)) * k;
    vec3 tint = mix(uBlue, uLime, clamp(aLime * k + pulse * 0.7, 0.0, 1.0));
    vColor = vec4(mix(tint, vec3(1.0), pulse * 0.3), uAlpha * (0.45 + 0.5 * k));
    gl_PointSize = uPx * (0.72 + aSeed * 0.6) * (1.0 + aLime * 0.35 + pulse * 0.7) * (52.0 / -mv.z);
  }`;

// Loose spiral arms with a soft edge: r and angle drift together, so the ring reads as a swirl and not as a line.
function ring(rand) {
  const arm = Math.floor(rand() * 6);
  const t = rand();
  const angle = (arm / 6 + t * 0.34) * Math.PI * 2;
  const r = 3.2 + t * 0.85 + gaussian(rand) * (0.05 + t * 0.12);
  return [Math.cos(angle) * r, Math.sin(angle) * r, (0.5 - t) * 0.9 + gaussian(rand) * 0.12];
}

// stops: [{ shape, skill }]; read() gives { x, v }: position between stops (0 = opening) and its speed.
export function createTunnel({ THREE, renderer }, stops, read) {
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 80);
  const color = (hex) => new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace);
  const shared = { uTime: { value: 0 }, uPx: { value: 1 }, uBlue: { value: color(BLUE) }, uLime: { value: color(LIME) } };
  const owned = [];
  const points = (attributes, vertexShader, uniforms) => {
    const geometry = new THREE.BufferGeometry();
    Object.entries(attributes).forEach(([name, [array, size]]) => geometry.setAttribute(name, new THREE.BufferAttribute(array, size)));
    const material = new THREE.ShaderMaterial({
      uniforms: { ...shared, ...uniforms }, vertexShader, fragmentShader: FRAGMENT,
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending
    });
    const object = new THREE.Points(geometry, material);
    object.frustumCulled = false;
    owned.push(geometry, material);
    return object;
  };

  const products = stops.filter((stop) => !stop.skill && !stop.end).length;
  const tubeUniforms = { uCam: { value: 0 }, uSplit: { value: -(products + 0.5) * GAP } };
  {
    const count = touch ? 3500 : 15000;
    const rand = mulberry32(99);
    const place = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    const lime = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      const loose = rand() < 0.36;
      place[i * 3] = (loose ? rand() : (i % 30) / 30) * Math.PI * 2 + (loose ? 0 : gaussian(rand) * 0.028);
      place[i * 3 + 1] = rand();
      place[i * 3 + 2] = loose ? rand() ** 2 * 2.2 - 0.25 : gaussian(rand) * 0.07;
      seed[i] = rand();
      lime[i] = rand() < 0.07 ? 1 : 0;
    }
    scene.add(points({ position: [place, 3], aSeed: [seed, 1], aLime: [lime, 1] }, TUBE, tubeUniforms));
  }

  const marks = stops.map((stop, index) => {
    const count = touch ? 1500 : 4200;
    const rand = mulberry32(index * 97 + 5);
    const place = new Float32Array(count * 3);
    const from = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    const lime = new Float32Array(count);
    const order = new Float32Array(count);
    const build = SHAPES[stop.shape] ? stop.shape : 'network';
    for (let i = 0; i < count; i += 1) {
      seed[i] = rand();
      lime[i] = rand() < 0.13 ? 1 : 0;
      order[i] = i / count;
    }
    if (!stop.end) SHAPES[build](place, count, mulberry32(index * 31 + 17), lime);
    const scale = SCALE[build] || 1;
    for (let i = 0; i < count; i += 1) {
      const loose = stop.end || rand() < 0.2; // these stay on the ring for good; the last stop is only a ring, a gate
      from.set(ring(rand), i * 3);
      for (let k = i * 3; k < i * 3 + 3; k += 1) place[k] = loose ? from[k] : place[k] * scale;
    }
    const uniforms = { uMix: { value: 0 }, uAlpha: { value: 0 } };
    const object = points({ position: [place, 3], aFrom: [from, 3], aSeed: [seed, 1], aLime: [lime, 1], aOrder: [order, 1] }, MARK, uniforms);
    const z = -(index + 1) * GAP;
    object.position.set(...bend(z), z);
    scene.add(object);
    return { object, uniforms, end: stop.end };
  });

  let width = 0;
  let height = 0;
  let small = false;
  let centre = 0;
  return {
    dive: 0, // in stops, driven by leaveTunnel in site.js: the flight through the last ring
    frame(clock, { tilt, drag }) {
      const canvas = renderer.domElement;
      const { x, v } = read();
      const middle = smooth(marks.length - 0.9, marks.length - 0.1, x);
      if (canvas.clientWidth !== width || canvas.clientHeight !== height || middle !== centre || shared.uPx.value !== renderer.getPixelRatio() * height / 900) {
        centre = middle;
        width = canvas.clientWidth;
        height = canvas.clientHeight;
        small = width <= 900;
        camera.aspect = width / height;
        // The vortex sits right of the text; on small screens it sits above it. At the last stop it surrounds the links.
        camera.setViewOffset(width, height, small ? 0 : -width * 0.22 * (1 - centre), small ? height * 0.28 * (1 - centre) : 0, width, height);
        shared.uPx.value = renderer.getPixelRatio() * height / 900;
      }
      const z = 7.4 - x * GAP - this.dive * GAP;
      const [cx, cy] = bend(z - 2);
      const [lx, ly] = bend(z - 9);
      shared.uTime.value = clock;
      tubeUniforms.uCam.value = z;
      camera.position.set(cx + tilt.y * 1.6, cy - tilt.x * 1.6, z);
      camera.lookAt(lx + tilt.y * 2.4, ly, z - 9);
      camera.rotation.z += Math.sin(x * 1.1) * 0.035;
      camera.fov = (small ? 74 : 58) + Math.min(Math.abs(v) * 4, 8) + Math.min(this.dive, 1) * 24;
      camera.updateProjectionMatrix();
      marks.forEach(({ object, uniforms, end }, index) => {
        const d = x - index - 1;
        object.visible = d > -2.4 && d < 0.62;
        if (!object.visible) return;
        const near = 1 - smooth(0.1, 0.62, Math.abs(d));
        if (end) object.scale.set(Math.min(Math.max(camera.aspect * 0.95, 0.62), 1.7), 1.08, 1);
        else object.scale.setScalar(width < 600 ? 0.54 : 1);
        uniforms.uMix.value = near;
        uniforms.uAlpha.value = smooth(-2.4, -1.2, d) * (0.6 + near * 0.35);
        object.rotation.set(tilt.x * 0.8 + drag.x, Math.sin(clock * 0.4 + index) * 0.2 * near + tilt.y * 0.9 + drag.y, (1 - near) * d * 1.4);
      });
      renderer.render(scene, camera);
    },
    dispose() {
      owned.forEach((item) => item.dispose());
    }
  };
}
