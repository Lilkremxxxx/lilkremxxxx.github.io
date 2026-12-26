// Home page: a tall track with one sticky screen. Scroll position becomes a stop number (0 = opening), a spring
// softens it, and both the text panels here and the camera in tunnel.js follow that one softened value.
const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
// Rest around every whole number, so each stop has time to be read. A tenth of the raw scroll stays in, so the
// tunnel always answers the wheel and never feels stuck.
export const settle = (x, hold = 0.14) => 0.9 * (Math.floor(x) + smooth(hold, 1 - hold, x - Math.floor(x))) + 0.1 * x;

// Critically damped spring: starts and stops without a jerk and gives the same path at any frame rate.
export function spring(state, target, dt, omega = 6) {
  const gap = state.x - target;
  const step = (state.v + omega * gap) * dt;
  const decay = Math.exp(-omega * dt);
  state.v = (state.v - omega * step) * decay;
  state.x = target + (gap + step) * decay;
}

export function createShowcase(section, { onStop }) {
  const state = { x: 0, v: 0 };
  let panels = [];
  let parts = [];
  let top = 0;
  let range = 1;
  let active = -1;
  let playing = -1;

  const measure = () => {
    top = section.offsetTop;
    range = Math.max(section.offsetHeight - section.firstElementChild.offsetHeight, 1);
  };
  const target = () => settle(clamp((window.scrollY - top) / range) * (panels.length - 1));

  function paint() {
    panels.forEach((panel, index) => {
      // settle() keeps a trace of the raw scroll; near a stop the text ignores it, or it would rest tilted and blurred.
      const off = state.x - index;
      const d = Math.sign(off) * Math.max(Math.abs(off) - 0.016, 0);
      const shown = Math.abs(d) < 0.46;
      panel.style.visibility = shown ? 'visible' : 'hidden';
      if (!shown) return;
      // Arrives from the depth of the tunnel, leaves past the viewer.
      panel.style.opacity = (1 - smooth(0.1, 0.44, Math.abs(d))).toFixed(3);
      panel.style.transform = `translate3d(0, ${(-d * 46).toFixed(2)}px, 0) scale(${(1 + d * 0.22).toFixed(4)})`;
      // The pieces of a panel travel one after another: the top one leads on the way in and on the way out.
      parts[index].forEach((part, i, all) => {
        const y = -d * 34 * (d < 0 ? i : all.length - 1 - i);
        const tilt = part.classList.contains('stop__demo') ? ` perspective(1100px) rotateY(${(d * 30).toFixed(2)}deg)` : '';
        part.style.transform = d === 0 ? '' : `translate3d(0, ${y.toFixed(2)}px, 0)${tilt}`;
      });
    });
    const next = Math.round(state.x);
    // Starting a clip costs a few frames, so it waits until the movement is over.
    const rested = Math.abs(state.x - next) < 0.06 && Math.abs(state.v) < 0.3 ? next : -1;
    if (rested !== playing) {
      playing = rested;
      panels.forEach((panel, index) => {
        const video = panel.querySelector('video');
        if (index === playing) video?.play().catch(() => {});
        else video?.pause();
      });
    }
    if (next === active) return;
    active = next;
    panels.forEach((panel, index) => {
      panel.inert = index !== active;
    });
    onStop(active);
  }

  return {
    state,
    // Call after the markup changed or the view was shown again; jumps to the scroll position without easing.
    refresh() {
      panels = [...section.querySelectorAll('.stop')];
      // The opening is left alone: its pieces belong to playHeroIntro in site.js.
      parts = panels.map((panel, index) => (index ? [...panel.children] : []));
      active = -1;
      playing = -1;
      measure();
      Object.assign(state, { x: target(), v: 0 });
      paint();
    },
    measure,
    tick(dt) {
      const goal = target();
      if (active >= 0 && Math.abs(goal - state.x) < 1e-4 && Math.abs(state.v) < 1e-4) return;
      spring(state, goal, dt);
      paint();
    },
    pause() {
      panels.forEach((panel) => panel.querySelector('video')?.pause());
    }
  };
}
