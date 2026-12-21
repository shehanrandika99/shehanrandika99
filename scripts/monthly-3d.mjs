#!/usr/bin/env node
// Renders "contributions in the last 12 months" as an animated isometric 3D
// month-by-month bar chart (dark + light SVG) for a GitHub profile README.
//
// Usage:
//   node scripts/monthly-3d.mjs --user <login> [--out output]
//
// Data source:
//   - GITHUB_TOKEN / GH_TOKEN set  -> GraphQL contributionsCollection (preferred)
//   - no token                     -> public contributions calendar HTML
//
// No dependencies. Node 18+.

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// ---------------------------------------------------------------- args ----
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true]);
    return acc;
  }, [])
);
const USER = args.user || process.env.GITHUB_REPOSITORY_OWNER;
const OUT = args.out || 'output';
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
if (!USER) throw new Error('Pass --user <login>');

// ---------------------------------------------------------------- data ----
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

const now = new Date();
const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
// Window = first day of the month 11 months ago -> today (12 calendar months).
const from = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11, 1));

async function fromGraphQL() {
  const query = `query($login:String!,$from:DateTime!,$to:DateTime!){
    user(login:$login){ contributionsCollection(from:$from,to:$to){
      contributionCalendar{ totalContributions weeks{ contributionDays{ date contributionCount } } } } } }`;
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${TOKEN}`, 'Content-Type': 'application/json', 'User-Agent': 'monthly-3d' },
    body: JSON.stringify({ query, variables: { login: USER, from: from.toISOString(), to: new Date(today.getTime() + 86399999).toISOString() } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error('GraphQL: ' + JSON.stringify(json.errors || json));
  const days = json.data.user.contributionsCollection.contributionCalendar.weeks
    .flatMap((w) => w.contributionDays)
    .map((d) => ({ date: d.date, count: d.contributionCount }));
  return days;
}

async function fromPublicHTML() {
  const url = `https://github.com/users/${USER}/contributions?from=${ymd(from)}&to=${ymd(today)}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'monthly-3d' } });
  if (!res.ok) throw new Error(`Calendar HTTP ${res.status}`);
  const html = await res.text();
  const dateById = new Map();
  for (const m of html.matchAll(/<td[^>]*data-date="(\d{4}-\d{2}-\d{2})"[^>]*id="([^"]+)"/g)) dateById.set(m[2], m[1]);
  const days = [];
  for (const m of html.matchAll(/<tool-tip[^>]*for="([^"]+)"[^>]*>([^<]*)</g)) {
    const date = dateById.get(m[1]);
    if (!date) continue;
    const n = /^(\d+)/.exec(m[2].trim());
    days.push({ date, count: n ? Number(n[1]) : 0 });
  }
  if (!days.length) throw new Error('Could not parse contributions calendar');
  return days;
}

// Order of preference: PAT/GraphQL (if a token is given) -> public calendar HTML
// (matches the number on the profile, incl. private counts when enabled) -> fail.
let rawDays;
const sources = TOKEN ? [fromGraphQL, fromPublicHTML] : [fromPublicHTML];
for (const src of sources) {
  try { rawDays = await src(); break; } catch (e) { console.warn(`${src.name} failed: ${e.message}`); }
}
if (!rawDays) throw new Error('No contribution data source worked');
const days = rawDays
  .filter((d) => d.date >= ymd(from) && d.date <= ymd(today))
  .sort((a, b) => a.date.localeCompare(b.date));

// ---------------------------------------------------------------- stats ---
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const months = [];
for (let i = 0; i < 12; i++) {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + i, 1));
  months.push({ key: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`, label: MONTHS[d.getUTCMonth()], year: d.getUTCFullYear(), count: 0, active: 0 });
}
const byKey = new Map(months.map((m) => [m.key, m]));
for (const d of days) {
  const m = byKey.get(d.date.slice(0, 7));
  if (!m) continue;
  m.count += d.count;
  if (d.count > 0) m.active++;
}

const total = months.reduce((s, m) => s + m.count, 0);
const activeDays = days.filter((d) => d.count > 0).length;
let longest = 0, run = 0;
for (const d of days) { run = d.count > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
// Current streak: today may still be empty, so allow starting from yesterday.
let current = 0;
for (let i = days.length - 1; i >= 0; i--) {
  if (days[i].count > 0) current++;
  else if (i === days.length - 1) continue;
  else break;
}
const peak = months.reduce((a, b) => (b.count > a.count ? b : a), months[0]);
const avg = Math.round(total / 12);

// ---------------------------------------------------------------- render --
const THEMES = {
  dark: {
    bg: '#0D1117', border: '#26362D', text: '#E6EDF3', muted: '#8B949E', accent: '#4ADE80',
    chip: '#111A15', chipBorder: '#1F3A2A',
    slabTop: '#131C17', slabLeft: '#0B120E', slabRight: '#08100B', grid: '#1C2B22',
    // [top, left, right] per intensity level 0..4
    levels: [
      ['#1B2620', '#121A15', '#0E1511'],
      ['#0E4429', '#0A321E', '#072517'],
      ['#006D32', '#00521F', '#003F18'],
      ['#26A641', '#1B7D30', '#155F24'],
      ['#4ADE80', '#22A957', '#178A44'],
    ],
    peakTop: '#86EFAC', glow: '#22C55E',
  },
  light: {
    bg: '#FFFFFF', border: '#D0D7DE', text: '#1F2328', muted: '#57606A', accent: '#15803D',
    chip: '#F6F8FA', chipBorder: '#D8E6DC',
    slabTop: '#F3F6F4', slabLeft: '#E2E8E4', slabRight: '#D3DBD6', grid: '#E1E8E3',
    levels: [
      ['#EBEDF0', '#D7DADF', '#C8CCD2'],
      ['#9BE9A8', '#7BCB89', '#63B172'],
      ['#40C463', '#2FA24F', '#258A42'],
      ['#30A14E', '#23803C', '#1B6A31'],
      ['#216E39', '#18552B', '#124523'],
    ],
    peakTop: '#0F5132', glow: '#16A34A',
  },
};

const W = 900, H = 480;
// Oblique isometric axes: x runs right/slightly down, y runs toward the viewer (left/down).
const EX = [Math.cos((9 * Math.PI) / 180), Math.sin((9 * Math.PI) / 180)];
const EY = [-Math.cos((42 * Math.PI) / 180) * 0.9, Math.sin((42 * Math.PI) / 180) * 0.9];
const ORIGIN = [96, 288];
const iso = (x, y, z) => [ORIGIN[0] + x * EX[0] + y * EY[0], ORIGIN[1] + x * EX[1] + y * EY[1] - z];
const pts = (list) => list.map(([x, y, z]) => iso(x, y, z).map((v) => v.toFixed(1)).join(',')).join(' ');

const PITCH = 56, BW = 34, BD = 40, MAXH = 140, PADX = 22, PADY = 22, SLAB = 14;
const maxCount = Math.max(1, ...months.map((m) => m.count));
const level = (c) => (c === 0 ? 0 : Math.min(4, 1 + Math.floor((c / maxCount) * 3.999)));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function prism(x, y, w, d, h) {
  return {
    top: [[x, y, h], [x + w, y, h], [x + w, y + d, h], [x, y + d, h]],
    left: [[x, y + d, 0], [x + w, y + d, 0], [x + w, y + d, h], [x, y + d, h]],
    right: [[x + w, y, 0], [x + w, y + d, 0], [x + w, y + d, h], [x + w, y, h]],
  };
}

function render(t) {
  const span = 12 * PITCH - (PITCH - BW);
  const slab = (() => {
    const x0 = -PADX, y0 = -PADY, w = span + PADX * 2, d = BD + PADY * 2;
    const top = [[x0, y0, 0], [x0 + w, y0, 0], [x0 + w, y0 + d, 0], [x0, y0 + d, 0]];
    const left = [[x0, y0 + d, -SLAB], [x0 + w, y0 + d, -SLAB], [x0 + w, y0 + d, 0], [x0, y0 + d, 0]];
    const right = [[x0 + w, y0, -SLAB], [x0 + w, y0 + d, -SLAB], [x0 + w, y0 + d, 0], [x0 + w, y0, 0]];
    let grid = '';
    for (let i = 0; i <= 12; i++) {
      const gx = i * PITCH - (PITCH - BW) / 2;
      grid += `<polyline points="${pts([[gx, y0, 0], [gx, y0 + d, 0]])}"/>`;
    }
    grid += `<polyline points="${pts([[x0, BD / 2, 0], [x0 + w, BD / 2, 0]])}"/>`;
    return `<g class="slab">
      <polygon points="${pts(left)}" fill="${t.slabLeft}"/>
      <polygon points="${pts(right)}" fill="${t.slabRight}"/>
      <polygon points="${pts(top)}" fill="${t.slabTop}"/>
      <g stroke="${t.grid}" stroke-width="1" fill="none" stroke-dasharray="2 4">${grid}</g>
    </g>`;
  })();

  const bars = months.map((m, i) => {
    const x = i * PITCH, y = 0;
    const h = m.count === 0 ? 2 : Math.max(8, (m.count / maxCount) * MAXH);
    const lv = level(m.count);
    const [cTop, cLeft, cRight] = t.levels[lv];
    const isPeak = m === peak && m.count > 0;
    const full = prism(x, y, BW, BD, h), flat = prism(x, y, BW, BD, 0.01);
    const delay = (0.15 + i * 0.09).toFixed(2);
    // One shared 0s timeline; the delay lives in keyTimes, so the static (non-animated)
    // render is always the finished chart.
    const T = 2.4, k1 = (+delay / T).toFixed(3), k2 = Math.min(1, (+delay + 0.9) / T).toFixed(3);
    const face = (name, fill) =>
      `<polygon points="${pts(full[name])}" fill="${fill}">` +
      `<animate attributeName="points" values="${pts(flat[name])};${pts(flat[name])};${pts(full[name])};${pts(full[name])}" keyTimes="0;${k1};${k2};1" calcMode="spline" keySplines="0 0 1 1;0.2 0.9 0.3 1;0 0 1 1" dur="${T}s" begin="0s" fill="freeze"/>` +
      `</polygon>`;
    const [lx, ly] = iso(x + BW / 2, BD + PADY, -SLAB);
    const [vx, vy] = iso(x + BW / 2, BD / 2, h);
    return `<g class="bar${isPeak ? ' peak' : ''}">
      ${face('left', cLeft)}
      ${face('right', cRight)}
      ${face('top', isPeak ? t.peakTop : cTop)}
      <text class="val" x="${vx.toFixed(1)}" y="${(vy - 12).toFixed(1)}" style="animation-delay:${(+delay + 0.7).toFixed(2)}s">${m.count}</text>
      <text class="mon" x="${(lx - 4).toFixed(1)}" y="${(ly + 18).toFixed(1)}">${m.label}</text>
    </g>`;
  }).join('\n');

  // Peak marker: a small floating diamond above the tallest bar.
  const ph = Math.max(8, (peak.count / maxCount) * MAXH);
  const [px, py] = iso(months.indexOf(peak) * PITCH + BW / 2, BD / 2, ph);
  const peakMarker = peak.count > 0
    ? `<g class="crown" style="animation-delay:${(0.15 + months.indexOf(peak) * 0.09 + 1).toFixed(2)}s">
        <g class="float"><path d="M${px.toFixed(1)} ${(py - 46).toFixed(1)} l7 -8 l7 8 l-7 8 z" transform="translate(-7 0)" fill="${t.accent}"/>
        <text class="peaklbl" x="${px.toFixed(1)}" y="${(py - 60).toFixed(1)}">PEAK</text></g>
      </g>` : '';

  const range = `${months[0].label} ${months[0].year} — ${months[11].label} ${months[11].year}`;
  const chips = [
    ['Best month', `${peak.label} · ${peak.count}`],
    ['Monthly avg', `${avg}`],
    ['Active days', `${activeDays}`],
    ['Longest streak', `${longest} day${longest === 1 ? '' : 's'}`],
  ];
  const chipW = 150, chipH = 48, chipGap = 10, chipX0 = W - 32 - chipW * 2 - chipGap;
  const chipSvg = chips.map(([k, v], i) => {
    const cx = chipX0 + (i % 2) * (chipW + chipGap), cy = 30 + Math.floor(i / 2) * (chipH + chipGap);
    return `<g class="chip" style="animation-delay:${(0.2 + i * 0.12).toFixed(2)}s">
      <rect x="${cx}" y="${cy}" width="${chipW}" height="${chipH}" rx="10" fill="${t.chip}" stroke="${t.chipBorder}"/>
      <text class="ck" x="${cx + 14}" y="${cy + 19}">${esc(k)}</text>
      <text class="cv" x="${cx + 14}" y="${cy + 38}">${esc(v)}</text>
    </g>`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="title desc">
  <title id="title">${total} contributions in the last 12 months</title>
  <desc id="desc">Month by month: ${months.map((m) => `${m.label} ${m.year}: ${m.count}`).join(', ')}.</desc>
  <defs>
    <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <radialGradient id="halo" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${t.glow}" stop-opacity=".22"/><stop offset="1" stop-color="${t.glow}" stop-opacity="0"/></radialGradient>
  </defs>
  <style>
    text { font-family: 'Segoe UI', Ubuntu, 'Helvetica Neue', Arial, sans-serif; }
    .big { font: 700 44px 'Segoe UI', Ubuntu, Arial, sans-serif; fill: ${t.text}; }
    .sub { font-size: 15px; fill: ${t.muted}; }
    .eyebrow { font: 600 11px ui-monospace, 'Fira Code', Consolas, monospace; letter-spacing: 2px; fill: ${t.accent}; }
    .ck { font-size: 11px; fill: ${t.muted}; }
    .cv { font-size: 15px; font-weight: 700; fill: ${t.text}; }
    .mon { font-size: 12px; fill: ${t.muted}; text-anchor: middle; }
    .val { font-size: 12px; font-weight: 700; fill: ${t.text}; text-anchor: middle; animation: fade .5s ease both; }
    .peak .val { fill: ${t.accent}; font-size: 14px; }
    .peaklbl { font: 700 10px ui-monospace, Consolas, monospace; letter-spacing: 2px; fill: ${t.accent}; text-anchor: middle; }
    .chip { animation: fade .6s ease both; }
    .crown { animation: fade .6s ease both; }
    .float { animation: float 3s ease-in-out infinite; }
    .peak polygon:last-of-type { filter: url(#glow); }
    @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
    @keyframes float { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-5px); } }
    @media (prefers-reduced-motion: reduce) { .val, .chip, .crown, .float { animation: none; } }
  </style>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="14" fill="${t.bg}" stroke="${t.border}"/>
  <ellipse cx="${(ORIGIN[0] + 330).toFixed(0)}" cy="${(ORIGIN[1] + 110).toFixed(0)}" rx="420" ry="120" fill="url(#halo)"/>
  <text class="eyebrow" x="32" y="40">CONTRIBUTIONS · MONTH BY MONTH</text>
  <text class="big" x="32" y="90">${total.toLocaleString('en-US')}</text>
  <text class="sub" x="32" y="114">contributions in the last 12 months · ${esc(range)}</text>
  ${chipSvg}
  ${slab}
  ${bars}
  ${peakMarker}
</svg>`;
}

await mkdir(OUT, { recursive: true });
for (const [name, theme] of Object.entries(THEMES)) {
  await writeFile(join(OUT, `monthly-3d-${name}.svg`), render(theme));
}
console.log(`${USER}: ${total} contributions (${months.map((m) => `${m.label}=${m.count}`).join(' ')}) -> ${OUT}/`);
