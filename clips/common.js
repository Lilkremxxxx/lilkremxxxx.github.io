// Shared moves for the demo clips. Everything goes on one paused GSAP timeline that HyperFrames seeks frame by frame.
const tl = gsap.timeline({ paused: true, defaults: { ease: 'power3.out' } });

// Shows step `n` (its caption and its picture) from `start` to `end`.
function step(n, start, end) {
  tl.fromTo(`#step${n}`, { opacity: 0, y: 26 }, { opacity: 1, y: 0, duration: 0.5 }, start);
  tl.fromTo(`#view${n}`, { opacity: 0, x: 70 }, { opacity: 1, x: 0, duration: 0.7 }, start);
  tl.to(`#step${n}`, { opacity: 0, y: -26, duration: 0.35, ease: 'power2.in' }, end - 0.35);
  tl.to(`#view${n}`, { opacity: 0, x: -70, duration: 0.45, ease: 'power2.in' }, end - 0.4);
}

const done = (id) => { window.__timelines = window.__timelines || {}; window.__timelines[id] = tl; };
