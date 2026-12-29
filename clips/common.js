// Timeline of the Deck clip. Everything goes on one paused GSAP timeline that HyperFrames seeks frame by frame.
const tl = gsap.timeline({ paused: true, defaults: { ease: 'power3.out' } });

const done = (id) => { window.__timelines = window.__timelines || {}; window.__timelines[id] = tl; };
