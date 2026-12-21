#!/usr/bin/env node
// Builds assets/terminal.svg: an animated "hacker terminal" whoami card.
// A neofetch-style screen: rotating 4D tesseract hologram + profile info, commands typed live.
// Static by design (run once, commit). Plays once per page load; the finished
// screen is the non-animated fallback.

import { mkdir, writeFile } from 'node:fs/promises';

const FS = 14, CW = 8.45, LH = 21;           // font size, approx mono char width, line height
const W = 900, PADX = 28, TOP = 66;
const C = {
  bg: '#0A0E14', bar: '#11161F', border: '#1F2A37', text: '#C9D1D9', dim: '#5C6773',
  green: '#4ADE80', cyan: '#22D3EE', red: '#F87171', yellow: '#FACC15', magenta: '#C084FC', blue: '#60A5FA',
};
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

const INFO = [
  ['Role', 'Software Engineer · Full-stack developer'],
  ['Location', 'Sri Lanka · UTC+05:30'],
  ['Education', 'BSc (Hons) Software Engineering — Univ. of Plymouth'],
  ['Builds', 'ASP.NET Core APIs · React / Angular · real-time'],
  ['Cares', 'clear business rules · maintainable code · UX'],
  ['Exploring', 'automated testing · AI-assisted development'],
  ['Ask me', '.NET · Java · TypeScript · PostgreSQL'],
  ['Uptime', 'always shipping'],
];

let y = TOP, html = '', clips = '', n = 0;
const line = (content, delay, extra = '') => {
  html += `<g class="ln" style="animation-delay:${delay.toFixed(2)}s"${extra}>${content}</g>\n`;
};
const t = (x, yy, s, cls = '') => `<text x="${x.toFixed(1)}" y="${yy}"${cls ? ` class="${cls}"` : ''}>${s}</text>`;
const col = (c) => PADX + c * CW;

// Typed command: clip reveals it one char at a time (SMIL, discrete steps).
function typed(x, yy, cmd, start, perChar = 0.07) {
  const id = `c${n++}`, w = cmd.length * CW + 4, T = start + cmd.length * perChar + 0.05;
  const widths = ['0'], times = ['0'];
  for (let i = 0; i <= cmd.length; i++) {
    widths.push(((i / cmd.length) * w).toFixed(1));
    times.push(((start + i * perChar) / T).toFixed(4));
  }
  clips += `<clipPath id="${id}"><rect x="${x - 1}" y="${yy - FS}" width="${w}" height="${LH}">` +
    `<animate attributeName="width" values="${widths.join(';')}" keyTimes="${times.join(';')}" calcMode="discrete" dur="${T.toFixed(2)}s" begin="0s" fill="freeze"/></rect></clipPath>`;
  return { svg: `<text x="${x.toFixed(1)}" y="${yy}" class="cmd" clip-path="url(#${id})">${esc(cmd)}</text>`, end: T };
}

function prompt(dir, cmd, start) {
  line(t(col(0), y, `<tspan class="dim">┌─[</tspan><tspan class="g b">shehan</tspan><tspan class="dim">@</tspan><tspan class="c b">arch</tspan><tspan class="dim">]─[</tspan><tspan class="y">${dir}</tspan><tspan class="dim">]</tspan>`), start);
  y += LH;
  const p = t(col(0), y, `<tspan class="dim">└──╼ </tspan><tspan class="r b">$</tspan>`);
  if (!cmd) {
    line(p + `<rect class="cursor" x="${col(7).toFixed(1)}" y="${y - FS + 2}" width="${CW}" height="${FS + 2}"/>`, start);
    y += LH;
    return start;
  }
  const tp = typed(col(7), y, cmd, start + 0.25);
  line(p + tp.svg, start);
  y += LH;
  return tp.end;
}

// 1) neofetch
let tEnd = prompt('~', 'neofetch --whoami', 0.3);
y += 6;
const infoCol = 27;
const rows = INFO.length + 3;
const header = `<tspan class="g b">shehan</tspan><tspan class="dim">@</tspan><tspan class="c b">arch</tspan>`;

// Hologram in the logo slot: a 4D tesseract rotating in the XW and YZ planes.
// The shape repeats every 90deg, so frames 0..F cover a quarter turn and loop seamlessly.
function tesseract(cx, cy, scale, start) {
  const V = [];
  for (let i = 0; i < 16; i++) V.push([0, 1, 2, 3].map((b) => ((i >> b) & 1 ? 1 : -1)));
  const E = [];
  for (let i = 0; i < 16; i++) for (let b = 0; b < 4; b++) if (!(i & (1 << b))) E.push([i, i | (1 << b)]);
  const F = 60, DUR = 5;
  const project = (th) => V.map(([x, y, z, w]) => {
    [x, w] = [x * Math.cos(th) - w * Math.sin(th), x * Math.sin(th) + w * Math.cos(th)];
    [y, z] = [y * Math.cos(th) - z * Math.sin(th), y * Math.sin(th) + z * Math.cos(th)];
    const k = 1 / (3 - w); x *= k; y *= k; z *= k;                          // 4D -> 3D
    [x, z] = [x * Math.cos(0.6) - z * Math.sin(0.6), x * Math.sin(0.6) + z * Math.cos(0.6)];
    [y, z] = [y * Math.cos(0.35) - z * Math.sin(0.35), y * Math.sin(0.35) + z * Math.cos(0.35)];
    const s = 1 / (5 - z);                                                 // 3D -> 2D
    return [x * s, y * s];
  });
  const raw = [];
  for (let f = 0; f < F; f++) raw.push(project((f / F) * (Math.PI / 2)));
  // Fit every frame into the logo box (scale fixed across frames so it doesn't pulse).
  const all = raw.flat(), ext = Math.max(...all.map(([x, y]) => Math.max(Math.abs(x), Math.abs(y))));
  const k = scale / 2 / ext;
  const d = (P) => E.map(([a, b]) => `M${(cx + P[a][0] * k).toFixed(1)} ${(cy + P[a][1] * k).toFixed(1)}L${(cx + P[b][0] * k).toFixed(1)} ${(cy + P[b][1] * k).toFixed(1)}`).join('');
  // CSS flip-book: each frame is visible for 1/F of the loop (no SMIL needed).
  const paths = raw.map((P, f) => `<path class="tf${f ? '' : ' f0'}" style="animation-delay:${(-(f / F) * DUR).toFixed(3)}s" d="${d(P)}"/>`).join('');
  return `<style>
    .tess path { fill: none; stroke: ${C.green}; stroke-width: 1.3; stroke-linecap: round; opacity: 0; animation: tf ${DUR}s steps(1, end) infinite; }
    .tess path.f0 { opacity: 1; }
    @keyframes tf { 0% { opacity: 1; } ${(100 / F).toFixed(3)}% { opacity: 0; } 100% { opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { .tess path { animation: none; } }
  </style>
  <g class="ln" style="animation-delay:${start.toFixed(2)}s"><g class="tess">${paths}</g></g>`;
}
const y0 = y;
html += tesseract(col(11.5), y0 + LH * 4 - 4, 178, tEnd + 0.15);
html += `<g class="ln" style="animation-delay:${(tEnd + 0.4).toFixed(2)}s">${t(col(3), y0 + LH * (rows - 1), '&gt; rendering 4D_', 'dim')}</g>\n`;

for (let i = 0; i < rows; i++) {
  const d = tEnd + 0.15 + i * 0.07;
  let s = '';
  const k = i;
  if (k === 0) s += t(col(infoCol), y, header);
  else if (k === 1) s += t(col(infoCol), y, '-'.repeat(11), 'dim');
  else if (k - 2 < INFO.length) {
    const [key, val] = INFO[k - 2];
    s += t(col(infoCol), y, `<tspan class="c b">${esc(key)}</tspan><tspan class="dim">${' '.repeat(11 - key.length).replace(/ /g, '&#160;')}</tspan>${esc(val)}`);
  } else if (k - 2 === INFO.length) {
    const sw = [C.dim, C.red, C.green, C.yellow, C.blue, C.magenta, C.cyan, C.text];
    s += sw.map((c, j) => `<rect x="${(col(infoCol) + j * 26).toFixed(1)}" y="${y - FS + 1}" width="24" height="15" rx="2" fill="${c}"/>`).join('');
  }
  if (s) line(s, d);
  y += LH;
}
tEnd = tEnd + 0.15 + rows * 0.07 + 0.3;
y += 8;

// 2) hire-me
tEnd = prompt('~/projects', './hire-me.sh', tEnd);
const out = [
  `<tspan class="dim">[</tspan><tspan class="g">✓</tspan><tspan class="dim">]</tspan> status    <tspan class="g">open to interesting problems</tspan>`,
  `<tspan class="dim">[</tspan><tspan class="g">✓</tspan><tspan class="dim">]</tspan> contact   <tspan class="c">agsrandika@gmail.com</tspan>`,
  `<tspan class="dim">[</tspan><tspan class="g">✓</tspan><tspan class="dim">]</tspan> portfolio <tspan class="c">shehanrandika.onrender.com</tspan>`,
];
out.forEach((s, i) => { line(t(col(0), y, s.replace(/ {2,}/g, (m) => '&#160;'.repeat(m.length))), tEnd + 0.2 + i * 0.18); y += LH; });
tEnd += 0.2 + out.length * 0.18 + 0.3;
y += 8;

// 3) idle prompt with blinking cursor
prompt('~', '', tEnd);
const H = y + 14;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="tt td">
  <title id="tt">shehan@arch — neofetch --whoami</title>
  <desc id="td">Terminal screen. Role: ${INFO.map(([k, v]) => `${k}: ${v}`).join('. ')}. Status: open to interesting problems. Contact: agsrandika@gmail.com.</desc>
  <defs>
    ${clips}
    <pattern id="scan" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="2" fill="#000" fill-opacity=".22"/></pattern>
    <radialGradient id="vig" cx="50%" cy="45%" r="75%"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></radialGradient>
    <filter id="glow" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="1.1" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <style>
    text { font: ${FS}px ui-monospace, 'Cascadia Code', 'JetBrains Mono', 'Fira Code', Consolas, 'DejaVu Sans Mono', Menlo, monospace; fill: ${C.text}; white-space: pre; }
    .dim { fill: ${C.dim}; } .g { fill: ${C.green}; } .c { fill: ${C.cyan}; } .y { fill: ${C.yellow}; } .r { fill: ${C.red}; } .b { font-weight: 700; }
    .cube { fill: ${C.green}; }
    .cmd { fill: #E6EDF3; }
    .title { font-size: 12px; fill: ${C.dim}; }
    .ln { animation: show .01s linear both; }
    .cursor { fill: ${C.green}; animation: blink 1s steps(1) infinite; }
    .screen { animation: flicker 6s linear infinite; }
    @keyframes show { from { opacity: 0; } to { opacity: 1; } }
    @keyframes blink { 50% { opacity: 0; } }
    @keyframes flicker { 0%, 96%, 100% { opacity: 1; } 97% { opacity: .92; } 98% { opacity: 1; } 99% { opacity: .95; } }
    @media (prefers-reduced-motion: reduce) { .ln, .cursor, .screen { animation: none; } }
  </style>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="12" fill="${C.bg}" stroke="${C.border}"/>
  <path d="M12.5 0.5 H${W - 12.5} A12 12 0 0 1 ${W - 0.5} 12.5 V36 H0.5 V12.5 A12 12 0 0 1 12.5 0.5 Z" fill="${C.bar}"/>
  <line x1="0.5" y1="36" x2="${W - 0.5}" y2="36" stroke="${C.border}"/>
  <circle cx="22" cy="18" r="6" fill="#FF5F57"/><circle cx="42" cy="18" r="6" fill="#FEBC2E"/><circle cx="62" cy="18" r="6" fill="#28C840"/>
  <text class="title" x="${W / 2}" y="22" text-anchor="middle">shehan@arch: ~ — zsh — 120×32</text>
  <g class="screen" filter="url(#glow)">
${html}  </g>
  <rect x="1" y="37" width="${W - 2}" height="${H - 38}" fill="url(#scan)" pointer-events="none"/>
  <rect x="1" y="37" width="${W - 2}" height="${H - 38}" rx="11" fill="url(#vig)" pointer-events="none"/>
</svg>`;

await mkdir('assets', { recursive: true });
await writeFile('assets/terminal.svg', svg);
console.log(`assets/terminal.svg (${W}x${H})`);
