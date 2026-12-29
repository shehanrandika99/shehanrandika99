#!/usr/bin/env node
// Builds the "contribution squares" cards (dark + light SVG) used by README.md.
// Every card builds itself out of squares, holds, clears and builds again.
//
// Usage: node scripts/cards.mjs --user <login> [--out dist]
// Live data: public contribution calendar + public REST API (GITHUB_TOKEN only
// raises the rate limit). No dependencies. Node 18+.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const USER = arg('user', process.env.GITHUB_REPOSITORY_OWNER);
const OUT = arg('out', 'dist');
if (!USER) throw new Error('Pass --user <login>');

// ------------------------------------------------------------- content ----
const ABOUT = [
  ['open to interesting problems', 'now'],
  ['exploring automated testing and AI-assisted development', 'learning'],
  ['wiring real-time workflows with SignalR, webhooks and Hangfire', 'building'],
  ['shipping ASP.NET Core APIs with React and Angular front ends', 'building'],
  ['BSc (Hons) Software Engineering, University of Plymouth', 'education'],
  ['init: joined GitHub from Sri Lanka', 'Oct 2022'],
];
const BUILD = [
  ['Backend systems', ['REST APIs, authentication, role-based', 'access and business logic.']],
  ['Web experiences', ['Responsive dashboards and practical UIs', 'with React, Angular and Next.js.']],
  ['Connected workflows', ['Webhooks, SignalR updates, background', 'jobs (Hangfire) and notifications.']],
  ['Data & delivery', ['PostgreSQL, Redis caching, reporting', 'and Azure deployments.']],
];
// Icon file (assets/icons) or a two-letter monogram, plus label.
const STACK = [
  ['cs', 'C#'], ['dotnet', '.NET'], ['java', 'Java'], ['spring', 'Spring'], ['ts', 'TypeScript'], ['js', 'JavaScript'], ['react', 'React'], ['angular', 'Angular'],
  ['nextjs', 'Next.js'], ['nodejs', 'Node.js'], ['tailwind', 'Tailwind'], ['html', 'HTML'], ['css', 'CSS'], ['postgres', 'PostgreSQL'], ['mysql', 'MySQL'], ['mongodb', 'MongoDB'],
  ['redis', 'Redis'], ['azure', 'Azure'], ['git', 'Git'], ['python', 'Python'], ['flutter', 'Flutter'], ['figma', 'Figma'], ['=SR', 'SignalR'], ['=HF', 'Hangfire'],
];
const PROJECTS = [
  ['OpticalPOS', ['Point of sale for optical stores: stock,', 'invoices, payments and income reports.'], 'TypeScript', ['Next.js', 'PostgreSQL', 'JWT']],
  ['SpringBootTaskManagementApp', ['Task manager with user assignment,', 'status tracking, search and Swagger docs.'], 'Java', ['Spring Boot', 'Swagger']],
];
const LINKS = [
  ['portfolio', 'Portfolio', 'M12 2a10 10 0 100 20 10 10 0 000-20zM2 12h20M12 2c3 3 4 6.5 4 10s-1 7-4 10c-3-3-4-6.5-4-10s1-7 4-10z'],
  ['linkedin', 'LinkedIn', 'M3 3h18v18H3zM8 11v6M8 7.500v.1M12 17v-6M12 14c0-4 5-4 5 0v3'],
  ['email', 'Email', 'M3 5h18v14H3zM3 6l9 7 9-7'],
  ['kaggle', 'Kaggle', 'M8 3v18M17 7l-9 8M11.5 12.500L17 21'],
  ['behance', 'Behance', 'M3 6h5a3 3 0 010 6H3zM3 12h6a3 3 0 010 6H3zM14 14h7c0-5-7-5-7 0s5 5 6.5 2.500M15 7h5'],
  ['instagram', 'Instagram', 'M7 3h10a4 4 0 014 4v10a4 4 0 01-4 4H7a4 4 0 01-4-4V7a4 4 0 014-4zM12 8a4 4 0 100 8 4 4 0 000-8zM17.3 6.6v.1'],
];

// --------------------------------------------------------------- theme ----
const THEMES = {
  dark: {
    bg: '#0C0708', border: '#2E1518', tile: '#160B0D', text: '#F5ECEA', muted: '#A89694', accent: '#FF4B42',
    levels: ['#1F1012', '#5E1015', '#9E161A', '#E5231F', '#FF7A70'],
    langs: ['#E5231F', '#F2E9E6', '#FF8A80', '#8F1418', '#6B6063'],
  },
  light: {
    bg: '#FFFDFC', border: '#EBD9D6', tile: '#FBF3F1', text: '#241A1A', muted: '#6F5F5D', accent: '#C81E18',
    levels: ['#F3E7E5', '#FFBDB6', '#F8776D', '#DC2A22', '#98120F'],
    langs: ['#D3221C', '#3B2A2A', '#F28B82', '#7F1013', '#A89C9A'],
  },
};

// ---------------------------------------------------------------- data ----
const ymd = (d) => d.toISOString().slice(0, 10);
const DAY = 86400000;
const get = async (url, headers = {}) => {
  const res = await fetch(url, { headers: { 'User-Agent': 'profile-cards', ...headers } });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res;
};
const token = process.env.GITHUB_TOKEN;
const api = async (path) => (await get(`https://api.github.com${path}`, token ? { Authorization: `Bearer ${token}` } : {})).json();

async function calendar() {
  const html = await (await get(`https://github.com/users/${USER}/contributions`)).text();
  const cells = new Map();
  for (const [tag] of html.matchAll(/<td[^>]*data-date="[^>]*>/g)) {
    const at = (n) => new RegExp(`${n}="([^"]*)"`).exec(tag)?.[1];
    cells.set(at('id'), { date: at('data-date'), level: Number(at('data-level')), count: 0 });
  }
  for (const m of html.matchAll(/<tool-tip[^>]*for="([^"]+)"[^>]*>([^<]*)</g)) {
    const n = /^([\d,]+)/.exec(m[2].trim());
    if (cells.has(m[1]) && n) cells.get(m[1]).count = Number(n[1].replace(/,/g, ''));
  }
  const days = [...cells.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (days.length < 300) throw new Error('Could not parse the contribution calendar');
  return days;
}

// Average language share per public repo, so one repo with vendored files
// (e.g. a committed virtualenv) cannot drown out everything else.
async function languages(repos) {
  const own = repos.filter((r) => !r.fork);
  const all = await Promise.all(own.map((r) => api(`/repos/${USER}/${r.name}/languages`)));
  const share = {};
  let n = 0;
  for (const l of all) {
    const sum = Object.values(l).reduce((a, b) => a + b, 0);
    if (!sum) continue;
    n++;
    for (const [k, v] of Object.entries(l)) {
      const key = k === 'Jupyter Notebook' ? 'Python' : k;
      share[key] = (share[key] || 0) + v / sum;
    }
  }
  const sorted = Object.entries(share).map(([k, v]) => [k, (v / n) * 100]).sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, 4), rest = sorted.slice(4).reduce((s, [, v]) => s + v, 0);
  return rest > 0 ? [...top, ['Other', rest]] : top;
}

const [days, repos, prs] = await Promise.all([
  calendar(),
  api(`/users/${USER}/repos?per_page=100&type=owner`),
  api(`/search/issues?q=author:${USER}+type:pr&per_page=1`).then((r) => r.total_count),
]);
const langs = await languages(repos);
const total = days.reduce((s, d) => s + d.count, 0);
const active = days.filter((d) => d.count).length;
const best = Math.max(...days.map((d) => d.count));
let longest = { n: 0 }, run = { n: 0 };
days.forEach((d, i) => {
  run = d.count ? { n: run.n + 1, from: run.n ? run.from : i, to: i } : { n: 0 };
  if (run.n > longest.n) longest = run;
});
// Today may still be empty, so a streak that ended yesterday is still alive.
let end = days.length - 1;
if (!days[end].count) end--;
let start = end;
while (start >= 0 && days[start].count) start--;
const current = { n: end - start, from: start + 1, to: end };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = (i) => { const [, m, d] = days[i].date.split('-'); return `${MON[m - 1]} ${Number(d)}`; };
const range = (r) => (r.n ? `${short(r.from)} - ${short(r.to)}` : 'none right now');
const fmt = (n) => n.toLocaleString('en-US');

// ------------------------------------------------------------- drawing ----
const W = 900, CYCLE = 26;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const at = (d) => `style="animation-delay:${d.toFixed(2)}s"`;
const sq = (x, y, s, fill, d, cls = 'pop', extra = '') =>
  `<rect class="${cls}" ${at(d)} x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${s}" height="${s}" rx="${(s * 0.18).toFixed(1)}" fill="${fill}"${extra}/>`;
const txt = (x, y, s, cls = '', extra = '') => `<text x="${x}" y="${y}" class="${cls}"${extra}>${s}</text>`;
const show = (d, inner) => `<g class="show" ${at(d)}>${inner}</g>`;
const head = (t, x, y, title, cmd = '') =>
  `<rect x="${x}" y="${y - 11}" width="12" height="12" rx="2" fill="${t.levels[3]}"/><text x="${x + 22}" y="${y}"><tspan class="h">${esc(title)}</tspan><tspan class="m" dx="12">${esc(cmd)}</tspan></text>`;

function card(t, w, h, title, desc, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="t d">
<title id="t">${esc(title)}</title><desc id="d">${esc(desc)}</desc>
<style>
text { font: 15px ui-monospace, 'JetBrains Mono', 'Cascadia Code', 'Fira Code', Menlo, Consolas, 'DejaVu Sans Mono', monospace; fill: ${t.text}; }
.h { font-size: 18px; font-weight: 700; } .m { fill: ${t.muted}; } .s { font-size: 12px; fill: ${t.muted}; } .a { fill: ${t.accent}; } .b { font-weight: 700; }
.n { font-size: 20px; font-weight: 700; } .mid { text-anchor: middle; } .end { text-anchor: end; }
.pop, .drop, .show { animation: ${CYCLE}s cubic-bezier(.2,.9,.3,1) infinite backwards; transform-box: fill-box; transform-origin: center; }
.pop { animation-name: pop; } .drop { animation-name: drop; } .show { animation-name: show; }
.pulse { animation: pulse 2s ease-in-out infinite; }
@keyframes pop { 0% { opacity: 0; transform: scale(.1); } 1.6%, 95% { opacity: 1; transform: none; } 96.5%, 100% { opacity: 0; transform: scale(.1); } }
@keyframes drop { 0% { opacity: 0; transform: translateY(-70px); } 2%, 95% { opacity: 1; transform: none; } 96.5%, 100% { opacity: 0; transform: translateY(-20px); } }
@keyframes show { 0% { opacity: 0; } 1.5%, 95% { opacity: 1; } 96.5%, 100% { opacity: 0; } }
@keyframes pulse { 50% { opacity: .35; } }
@media (prefers-reduced-motion: reduce) { .pop, .drop, .show, .pulse { animation: none; } }
</style>
<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="10" fill="${t.bg}" stroke="${t.border}"/>
${body}
</svg>`;
}

function about(t) {
  const y0 = 82, step = 36, x = 40;
  let s = head(t, 28, 40, 'about', 'git log --graph');
  ABOUT.forEach(([msg, when], i) => {
    const y = y0 + i * step, d = 0.2 + i * 0.28;
    if (i < ABOUT.length - 1) s += show(d + 0.15, `<rect x="${x - 1.5}" y="${y + 8}" width="3" height="${step - 16}" fill="${t.levels[3]}"/>`);
    s += i ? sq(x - 8, y - 8, 16, t.levels[3], d)
      : `<g class="pop" ${at(d)}><rect class="pulse" x="${x - 6.5}" y="-6.5" transform="translate(0 ${y})" width="13" height="13" rx="3" fill="none" stroke="${t.accent}" stroke-width="3"/></g>`;
    const hash = createHash('sha1').update(msg).digest('hex').slice(0, 7);
    s += show(d + 0.1, `<text x="68" y="${y + 5}"><tspan class="m">${hash}</tspan>${i ? '' : '<tspan class="a b" dx="9">(HEAD → main)</tspan>'}<tspan class="b" dx="9">${esc(msg)}</tspan></text>` + txt(W - 28, y + 5, esc(when), 's end'));
  });
  return card(t, W, y0 + ABOUT.length * step - 4, 'About', ABOUT.map((a) => a[0]).join('. '), s);
}

function build(t) {
  let s = head(t, 28, 40, 'what I build', 'cat ~/focus.md');
  const cw = 412, ch = 112;
  BUILD.forEach(([name, lines], i) => {
    const x = 28 + (i % 2) * (cw + 20), y = 62 + Math.floor(i / 2) * (ch + 16), d = 0.2 + i * 0.3;
    s += `<rect x="${x}" y="${y}" width="${cw}" height="${ch}" rx="8" fill="${t.tile}" stroke="${t.border}"/>`;
    s += show(d, txt(x + 20, y + 34, esc(name), 'a b') + lines.map((l, k) => txt(x + 20, y + 64 + k * 22, esc(l))).join(''));
    for (let k = 0; k < 4; k++) s += sq(x + cw - 76 + k * 15, y + 23, 11, t.levels[k + 1], d + 0.15 + k * 0.1);
  });
  return card(t, W, 62 + 2 * ch + 16 + 28, 'What I build', BUILD.map(([n, l]) => `${n}: ${l.join(' ')}`).join(' '), s);
}

const icons = {};
for (const [id] of STACK) if (id[0] !== '=') {
  const raw = await readFile(new URL(`../assets/icons/${id}.svg`, import.meta.url), 'utf8');
  icons[id] = raw.trim()
    .replace(/\bid="([^"]+)"/g, `id="${id}-$1"`).replace(/url\(#([^)]+)\)/g, `url(#${id}-$1)`)
    .replace(/href="#([^"]+)"/g, `href="#${id}-$1"`)
    .replace(/^<svg width="48" height="48"/, '<svg x="@X" y="@Y" width="44" height="44"');
}
function stack(t) {
  const cols = 8, gap = 10, tw = (W - 56 - gap * (cols - 1)) / cols, th = 96;
  let s = head(t, 28, 40, 'stack', `ls ~/stack | wc -l  ${STACK.length}`);
  STACK.forEach(([id, label], i) => {
    const c = i % cols, r = Math.floor(i / cols), x = 28 + c * (tw + gap), y = 62 + r * (th + gap), d = 0.15 + i * 0.09;
    const ix = x + tw / 2 - 22, iy = y + 14;
    s += `<rect x="${x.toFixed(1)}" y="${y}" width="${tw.toFixed(1)}" height="${th}" rx="8" fill="${t.tile}"/>`;
    const icon = id[0] === '='
      ? `<rect x="${ix}" y="${iy}" width="44" height="44" rx="10" fill="${THEMES.dark.levels[2]}"/><text x="${ix + 22}" y="${iy + 28}" class="mid b" style="fill:#fff">${id.slice(1)}</text>`
      : icons[id].replace('@X', ix.toFixed(1)).replace('@Y', iy);
    s += `<g class="pop" ${at(d)}>${icon}<text x="${(x + tw / 2).toFixed(1)}" y="${y + 80}" class="mid b" style="font-size:13px">${esc(label)}</text></g>`;
  });
  return card(t, W, 62 + 3 * (th + gap) + 14, 'Stack', STACK.map((x) => x[1]).join(', '), s);
}

function stats(t) {
  const bars = [['contributions', total], ['active days', active], ['public PRs', prs], ['best day', best], ['public repos', repos.length]];
  const base = 252, maxH = 15, max = Math.max(...bars.map((b) => b[1]), 1), bw = 62, pitch = 104;
  let s = head(t, 28, 40, 'stats', 'gh api user');
  bars.forEach(([label, v], i) => {
    const x = 42 + i * pitch, blocks = v ? Math.max(1, Math.round(Math.sqrt(v / max) * maxH)) : 0;
    for (let k = 0; k < blocks; k++) {
      const fill = k === blocks - 1 ? t.levels[4] : k < blocks / 3 ? t.levels[2] : t.levels[3];
      s += `<rect class="drop" ${at(0.2 + i * 0.2 + k * 0.07)} x="${x}" y="${base - (k + 1) * 11}" width="${bw}" height="9.5" rx="2" fill="${fill}"/>`;
    }
    s += show(0.5 + i * 0.2 + blocks * 0.07, txt(x + bw / 2, base - blocks * 11 - 9, fmt(v), 'n mid'));
    s += txt(x + bw / 2, base + 22, label, 's mid');
  });
  s += txt(28, base + 48, 'contributions and days: last 12 months · square-root scale', 's');
  // Languages waffle: 100 squares, largest-remainder rounding so they sum to 100.
  const cnt = langs.map(([, p]) => Math.floor(p));
  langs.map(([, p], i) => [p % 1, i]).sort((a, b) => b[0] - a[0]).slice(0, 100 - cnt.reduce((a, b) => a + b, 0)).forEach(([, i]) => cnt[i]++);
  const lx = 580, ly = 66, order = cnt.flatMap((n, i) => Array(n).fill(i));
  s += head(t, lx, 40, 'languages');
  order.forEach((li, i) => { s += sq(lx + (i % 10) * 15, ly + Math.floor(i / 10) * 15, 13, t.langs[li], 0.4 + i * 0.018); });
  langs.forEach(([name], i) => {
    const y = ly + 11 + i * 28;
    s += show(0.6 + i * 0.3, `<rect x="${lx + 166}" y="${y - 10}" width="11" height="11" rx="2" fill="${t.langs[i]}"/>` + txt(lx + 184, y, esc(name), '', ' style="font-size:12.5px"') + txt(W - 24, y, `${cnt[i]}%`, 's end'));
  });
  s += txt(lx, ly + 172, 'average share per public repo', 's');
  return card(t, W, base + 68, 'Stats', `${bars.map(([l, v]) => `${l}: ${v}`).join(', ')}. Languages: ${langs.map(([l], i) => `${l} ${cnt[i]}%`).join(', ')}.`, s);
}

function streak(t) {
  const S = 9.6, P = 12.2, x0 = 66, y0 = 80;
  const first = Date.parse(days[0].date), lead = new Date(first).getUTCDay();
  let s = head(t, 28, 40, 'streak', 'git log --since="1 year ago"'), lastM = -1, lastX = -99;
  const weeks = Math.ceil((lead + days.length) / 7);
  days.forEach((d, i) => {
    const k = lead + Math.round((Date.parse(d.date) - first) / DAY), c = Math.floor(k / 7), r = k % 7, x = x0 + c * P, y = y0 + r * P;
    const m = Number(d.date.slice(5, 7)) - 1;
    if (m !== lastM && r === 0) { if (x - lastX > 28 && c < weeks - 1 && Number(d.date.slice(8)) <= 7) { s += txt(x.toFixed(1), y0 - 9, MON[m], 's'); lastX = x; } lastM = m; }
    s += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${S}" height="${S}" rx="2" fill="${t.levels[0]}"/>`;
    const hot = longest.n > 1 && i >= longest.from && i <= longest.to;
    if (d.level) s += sq(x, y, S, t.levels[d.level], 0.2 + c * 0.045 + r * 0.02);
    if (hot) s += show(2.9 + (i - longest.from) * 0.05, `<rect class="pulse" x="${(x - 0.6).toFixed(1)}" y="${(y - 0.6).toFixed(1)}" width="${S + 1.2}" height="${S + 1.2}" rx="2.4" fill="none" stroke="${t.text}" stroke-width="1.4"/>`);
  });
  ['Mon', 'Wed', 'Fri'].forEach((l, i) => { s += txt(28, (y0 + (1 + i * 2) * P + 9).toFixed(1), l, 's'); });
  const rx = x0 + weeks * P + 24;
  [[fmt(total), 'contributions', 'a'], [`${current.n} day${current.n === 1 ? '' : 's'}`, `current · ${range(current)}`, ''], [`${longest.n} day${longest.n === 1 ? '' : 's'}`, `longest · ${range(longest)}`, '']]
    .forEach(([v, l, cls], i) => { s += show(1.5 + i * 0.4, txt(rx, 72 + i * 44, v, `n ${cls}`) + txt(rx, 88 + i * 44, l, 's', ' style="font-size:10px"')); });
  s += `<rect x="${x0}" y="${y0 + 7 * P + 13}" width="10" height="10" rx="2" fill="none" stroke="${t.text}" stroke-width="1.4"/>` + txt(x0 + 18, y0 + 7 * P + 22, 'longest streak', 's');
  return card(t, W, 204, 'Contribution streak', `${total} contributions in the last year. Current streak ${current.n} days. Longest streak ${longest.n} days.`, s);
}

function projectsHead(t) {
  return card(t, W, 60, 'Projects', 'Selected public repositories', head(t, 28, 37, 'projects', 'gh repo list --public'));
}
function project(t, [name, lines, lang, tags]) {
  const w = 444, h = 156;
  let s = show(0.2, `<path d="M24 24h15v18H27a3 3 0 010-6h12M24 39V24" fill="none" stroke="${t.muted}" stroke-width="1.8"/>` + txt(50, 39, esc(name), 'a b') + lines.map((l, i) => txt(24, 72 + i * 22, esc(l), '', ' style="font-size:14px"')).join(''));
  for (let k = 0; k < 4; k++) s += sq(w - 80 + k * 15, 27, 11, t.levels[k + 1], 0.4 + k * 0.12);
  s += sq(24, 119, 12, t.levels[3], 0.5) + show(0.6, txt(44, 130, lang, 'b', ' style="font-size:13px"'));
  let x = 44 + lang.length * 8 + 20;
  tags.forEach((g, i) => {
    const tw = g.length * 7.4 + 18;
    s += show(0.8 + i * 0.15, `<rect x="${x.toFixed(1)}" y="114" width="${tw.toFixed(1)}" height="23" rx="5" fill="${t.tile}" stroke="${t.border}"/>` + txt((x + tw / 2).toFixed(1), 130, g, 's mid'));
    x += tw + 8;
  });
  return card(t, w, h, name, `${lines.join(' ')} ${lang}, ${tags.join(', ')}.`, s);
}
function link(t, [, label, d]) {
  const w = 290, h = 66, x = (w - 34 - label.length * 10) / 2;
  let s = `<g transform="translate(${x} 18)" fill="none" stroke="${t.accent}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></g>` + txt(x + 36, 36, label, 'b', ' style="font-size:16px"');
  const n = Math.round((label.length * 9.4) / 8);
  for (let k = 0; k < n; k++) s += sq(x + 36 + k * 8, 45, 5, t.levels[1 + Math.min(3, Math.floor((k / n) * 4))], 0.3 + k * 0.08);
  return card(t, w, h, label, `Open ${label}`, s);
}
function push(t) {
  const n = 52;
  let s = `<text x="28" y="38"><tspan class="a b">$</tspan><tspan class="b" dx="10">git push origin main</tspan></text>`;
  s += show(0.4, txt(28, 64, `Writing objects: 100% (${fmt(total)}/${fmt(total)}), done.`, 'm'));
  for (let k = 0; k < n; k++) s += sq(28 + k * 13.2, 80, 11, k > n - 9 ? t.levels[4] : t.levels[3], 0.5 + k * 0.05);
  s += show(3.3, txt(28 + n * 13.2 + 8, 90, 'Everything up-to-date', 's'));
  return card(t, W, 112, 'git push origin main', `${total} contributions pushed. Everything up-to-date.`, s);
}

// --------------------------------------------------------------- write ----
await mkdir(OUT, { recursive: true });
const jobs = { about, build, stack, stats, streak, 'projects': projectsHead, push };
for (const p of PROJECTS) jobs[`project-${p[0].toLowerCase()}`] = (t) => project(t, p);
for (const l of LINKS) jobs[`link-${l[0]}`] = (t) => link(t, l);
await Promise.all(Object.entries(jobs).flatMap(([name, fn]) =>
  Object.entries(THEMES).map(([mode, t]) => writeFile(join(OUT, `${name}-${mode}.svg`), fn(t)))));
console.log(`${USER}: ${total} contributions, streak ${current.n}/${longest.n}, ${prs} PRs, ${repos.length} repos, ${langs.map(([l, p]) => `${l} ${p.toFixed(1)}%`).join(', ')} -> ${OUT}/`);
