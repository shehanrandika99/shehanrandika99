#!/usr/bin/env node
// Builds the animated 3D hero banner (assets/hero-dark.svg, assets/hero-light.svg).
// Concept: a block of isometric "contribution cubes" (like the GitHub graph)
// rising out of the ground, with a few cubes floating off — work in motion.
// Run once and commit the output; it does not need live data.

import { mkdir, writeFile } from 'node:fs/promises';

const W = 900, H = 300;
const C = Math.cos(Math.PI / 6), S = Math.sin(Math.PI / 6);
const U = 20; // cube edge in px
const ORIGIN = [688, 104];
const iso = (x, y, z) => [ORIGIN[0] + (x - y) * C * U, ORIGIN[1] + (x + y) * S * U - z * U];
const P = (l) => l.map(([x, y, z]) => iso(x, y, z).map((v) => v.toFixed(1)).join(',')).join(' ');

// Height map of a 5x5 block (0 = empty tile). Reads like a tiny skyline.
const MAP = [
  [1, 2, 1, 3, 1],
  [2, 4, 3, 2, 1],
  [1, 3, 5, 3, 2],
  [2, 2, 3, 4, 1],
  [1, 1, 2, 1, 1],
];

const THEMES = {
  dark: {
    text: '#E6EDF3', muted: '#8B949E', accent: '#4ADE80', bg: '#0D1117', border: '#26362D', tile: '#161B22',
    shades: [ // [top, left, right] by height 1..5
      ['#0E4429', '#0A321E', '#072517'],
      ['#006D32', '#00521F', '#003F18'],
      ['#26A641', '#1B7D30', '#155F24'],
      ['#39D353', '#25A33C', '#1C7F2E'],
      ['#86EFAC', '#3FCB6E', '#22A957'],
    ],
  },
  light: {
    text: '#1F2328', muted: '#57606A', accent: '#15803D', bg: '#FFFFFF', border: '#D0D7DE', tile: '#EBEDF0',
    shades: [
      ['#9BE9A8', '#7BCB89', '#63B172'],
      ['#40C463', '#2FA24F', '#258A42'],
      ['#30A14E', '#23803C', '#1B6A31'],
      ['#216E39', '#18552B', '#124523'],
      ['#14532D', '#0F3F22', '#0B301A'],
    ],
  },
};

function cube(x, y, z, [top, left, right], extra = '') {
  return `<g${extra} stroke="${top}" stroke-opacity=".35" stroke-width=".6" stroke-linejoin="round">
    <polygon points="${P([[x, y + 1, z], [x + 1, y + 1, z], [x + 1, y + 1, z + 1], [x, y + 1, z + 1]])}" fill="${left}"/>
    <polygon points="${P([[x + 1, y, z], [x + 1, y + 1, z], [x + 1, y + 1, z + 1], [x + 1, y, z + 1]])}" fill="${right}"/>
    <polygon points="${P([[x, y, z + 1], [x + 1, y, z + 1], [x + 1, y + 1, z + 1], [x, y + 1, z + 1]])}" fill="${top}"/>
  </g>`;
}

function render(t) {
  let tiles = '', cubes = '';
  const G = 1.32; // spacing between columns
  for (let s = 0; s <= 8; s++) {          // painter's order: back to front
    for (let x = 0; x < 5; x++) {
      const y = s - x;
      if (y < 0 || y > 4) continue;
      const h = MAP[y][x];
      tiles += `<polygon points="${P([[x * G, y * G, 0], [x * G + 1, y * G, 0], [x * G + 1, y * G + 1, 0], [x * G, y * G + 1, 0]])}" fill="${t.tile}"/>`;
      for (let z = 0; z < h; z++) {
        const delay = (0.1 + s * 0.08 + z * 0.12).toFixed(2);
        cubes += cube(x * G, y * G, z, t.shades[Math.min(4, z)], ` class="rise" style="animation-delay:${delay}s"`);
      }
    }
  }
  // Floating cubes drifting above the block.
  const floaters = [
    [5.4, -1.6, 4.4, 4, 0],
    [-1.9, 1.2, 3.2, 3, 1.1],
    [6.6, 1.6, 2.6, 2, 2.0],
  ].map(([x, y, z, lv, d]) => cube(x, y, z, t.shades[lv], ` class="bob" style="animation-delay:${d}s"`)).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="t d">
  <title id="t">Shehan Randika — Software Engineer</title>
  <desc id="d">Software Engineer and full-stack developer from Sri Lanka. An isometric block of green contribution cubes rises beside the name.</desc>
  <style>
    text { font-family: 'Segoe UI', Ubuntu, 'Helvetica Neue', Arial, sans-serif; }
    .eyebrow { font: 600 12px ui-monospace, 'Fira Code', Consolas, monospace; letter-spacing: 2.5px; fill: ${t.accent}; }
    .name { font-weight: 800; font-size: 50px; fill: ${t.text}; letter-spacing: -1px; }
    .tag { font-size: 17px; fill: ${t.muted}; }
    .mono { font: 13px ui-monospace, 'Fira Code', Consolas, monospace; fill: ${t.muted}; }
    .rise { animation: rise .7s cubic-bezier(.2,.9,.3,1.2) both; }
    .bob { animation: bob 4s ease-in-out infinite; }
    .in { animation: in .8s ease both; }
    .caret { animation: blink 1s steps(1) infinite; fill: ${t.accent}; }
    @keyframes rise { from { opacity: 0; transform: translateY(-40px); } to { opacity: 1; transform: none; } }
    @keyframes bob { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-10px); } }
    @keyframes in { from { opacity: 0; transform: translateX(-12px); } to { opacity: 1; transform: none; } }
    @keyframes blink { 50% { opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { .rise, .bob, .in, .caret { animation: none; } }
  </style>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="16" fill="${t.bg}" stroke="${t.border}"/>
  <g class="in"><text class="eyebrow" x="40" y="88">SOFTWARE ENGINEER · FULL-STACK · SRI LANKA</text></g>
  <g class="in" style="animation-delay:.15s"><text class="name" x="38" y="146">Shehan Randika</text></g>
  <g class="in" style="animation-delay:.3s"><text class="tag" x="40" y="182">Thoughtful interfaces. Reliable APIs.</text>
  <text class="tag" x="40" y="206">Software that solves real problems.</text></g>
  <g class="in" style="animation-delay:.45s"><text class="mono" x="40" y="250">~/ $ build --with .NET TypeScript PostgreSQL</text>
  <rect class="caret" x="370" y="239" width="8" height="14"/></g>
  ${tiles}
  ${cubes}
  ${floaters}
</svg>`;
}

await mkdir('assets', { recursive: true });
for (const [name, t] of Object.entries(THEMES)) await writeFile(`assets/hero-${name}.svg`, render(t));
console.log('hero written to assets/');
