// Self-check for the home page logic that has no visible error when it breaks: node scripts/check-showcase.mjs
import assert from 'node:assert/strict';
import { settle, spring } from '../assets/js/showcase.js';
import { fold } from '../assets/js/search.js';
import { mergeSections, SITE_DEFAULTS, UI } from '../assets/js/content.js';

// Rests on each stop, never runs backwards.
assert.equal(settle(2), 2);
assert.ok(Math.abs(settle(2.1) - 2) < 0.02);
assert.ok(Math.abs(settle(2.9) - 3) < 0.02);
for (let x = 0; x < 3; x += 0.01) assert.ok(settle(x + 0.01) >= settle(x));

// The camera follows the same path at 30 and at 120 frames per second, and does not overshoot.
const run = (fps) => { const s = { x: 0, v: 0 }; for (let i = 0; i < fps / 2; i += 1) { spring(s, 1, 1 / fps); assert.ok(s.x <= 1); } return s.x; };
assert.ok(Math.abs(run(30) - run(120)) < 1e-9);
assert.ok(run(60) > 0.75);

assert.equal(fold('Đường hầm'), 'duong ham');

// A project saved in the database before the showcase existed still gets its mark and clip; saved text wins.
const merged = mergeSections({ projects: { data: { items: [{ name: 'Invera', role: 'Saved' }, { name: 'New' }] } } }).projects.items;
assert.equal(merged[0].shape, 'mic');
assert.equal(merged[0].role, 'Saved');
assert.equal(merged[0].facts[0].value, '400+');
// Numbers removed in the admin stay removed.
assert.deepEqual(mergeSections({ projects: { data: { items: [{ name: 'Invera', facts: [] }] } } }).projects.items[0].facts, []);
assert.deepEqual(merged[1], { name: 'New' });

// The numbers at the top of the home page stay true to the lists below it.
const stat = (label) => SITE_DEFAULTS.hero.stats.find((item) => item.label.en === label).value;
assert.equal(stat('accepted papers'), String(SITE_DEFAULTS.papers.items.length));
assert.equal(stat('featured products'), String(SITE_DEFAULTS.projects.items.length));
assert.deepEqual(Object.keys(UI.en).sort(), Object.keys(UI.vn).sort());
console.log('ok');
