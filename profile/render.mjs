// Draws the profile as sheet music: every card is an SVG (light + dark), then writes README.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import subsetFont from 'subset-font';
import * as si from 'simple-icons';

const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(dir, '..');
const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
// Without data the profile would show invented numbers, so stop instead.
const dataFile = path.join(dir, 'data', 'github.json');
if (!fs.existsSync(dataFile)) throw new Error('Missing profile/data/github.json. Run: GITHUB_TOKEN=... node profile/fetch.mjs');
const data = JSON.parse(fs.readFileSync(dataFile, 'utf8'));

const font = (pkg, file) => fs.readFileSync(path.join(root, `node_modules/@fontsource/${pkg}/files/${file}.woff`));
const FONTS = {
  D: font('libre-caslon-display', 'libre-caslon-display-latin-400-normal'),
  T: font('libre-caslon-text', 'libre-caslon-text-latin-400-normal'),
  I: font('libre-caslon-text', 'libre-caslon-text-latin-400-italic'),
  M: font('noto-music', 'noto-music-music-400-normal'),
};
// Transparent cards: the page itself is the paper.
const THEMES = {
  light: { ink: '#17171a', sub: '#55555c', accent: '#4a51d6', cal: ['#e9e9ee', '#c9ccf5', '#989ef0', '#6b72e4', '#3a41b8'] },
  dark: { ink: '#f3f1ec', sub: '#aaa8b0', accent: '#8f96ff', cal: ['#22252d', '#2f3470', '#4a51b0', '#7078ea', '#b3b8ff'] },
};
const W = 888;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (n) => Number(n).toLocaleString('en-US');
const fmtDate = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

const text = (x, y, size, s, { f = 'T', fill = '', anchor = 'start' } = {}) =>
  `<text class="${f}" x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}"${fill && ` fill="${fill}"`}>${esc(s)}</text>`;
const rule = (y, t, w = W) => `<path d="M0 ${y}H${w}" stroke="${t.ink}"/>`;

async function wrap({ w = W, h, t, body, css = '', title }) {
  let faces = '';
  for (const [k, buf] of Object.entries(FONTS)) {
    const chars = [...body.matchAll(new RegExp(`<text class="${k}"[^>]*>([^<]*)<`, 'g'))].map((m) => m[1]).join('') + '<>&"';
    if (chars.length === 4) continue;
    const sub = await subsetFont(buf, chars, { targetFormat: 'woff2' });
    faces += `@font-face{font-family:${k};src:url(data:font/woff2;base64,${sub.toString('base64')}) format('woff2')}.${k}{font-family:${k},Georgia,serif}`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title><style>${faces}text{fill:${t.ink}}${css}@media (prefers-reduced-motion:reduce){*{animation:none!important}.ph{display:none}}</style>${body}</svg>`.replace('text[fill]{fill:attr(fill)}', '').replace(/(<text[^>]*?) fill="([^"]+)"/g, '$1 style="fill:$2"');
}

// ---------- 1. score: one note per week, higher = more contributions ----------
export function weekly(days) {
  const weeks = [];
  days.forEach((d, i) => { if (i === 0 || d.weekday === 0) weeks.push(0); weeks[weeks.length - 1] += d.contributionCount; });
  return weeks;
}
async function scoreCard(t) {
  const weeks = weekly(data.days), per = Math.ceil(weeks.length / 2), max = Math.max(1, ...weeks), top = weeks.indexOf(max);
  const LOOP = 24, x0 = 70, dx = (W - x0 - 20) / per, gap = 13;
  let body = text(W / 2, 78, 76, cfg.name, { f: 'D', anchor: 'middle' }) + text(W / 2, 116, 19, cfg.role, { anchor: 'middle' })
    + text(0, 166, 16, cfg.location, { f: 'I', fill: t.sub }) + text(W, 166, 16, `${fmt(data.total)} contributions in the last year`, { f: 'I', fill: t.sub, anchor: 'end' });
  for (const r of [0, 1]) {
    const y0 = 232 + r * 150, bottom = y0 + 4 * gap;
    for (let i = 0; i < 5; i++) body += `<path d="M0 ${y0 + i * gap}H${W}" stroke="${t.ink}"/>`;
    body += `<path d="M.5 ${y0}V${bottom}" stroke="${t.ink}"/>` + text(10, y0 + 3 * gap, 52, '\u{1D11E}', { f: 'M' });
    body += r ? `<path d="M${W - 9} ${y0}V${bottom}" stroke="${t.ink}"/><path d="M${W - 2.5} ${y0}V${bottom}" stroke="${t.ink}" stroke-width="5"/>` : `<path d="M${W - .5} ${y0}V${bottom}" stroke="${t.ink}"/>`;
    weeks.slice(r * per, (r + 1) * per).forEach((n, i) => {
      const x = +(x0 + i * dx).toFixed(1), k = r * per + i;
      const delay = `style="animation-delay:${((r + (x - x0 + 10) / (W - x0)) * LOOP / 2).toFixed(2)}s"`;
      if (!n) { body += `<rect x="${x - 6}" y="${y0 + gap}" width="12" height="6" fill="${t.sub}"/>`; return; }
      // log scale: a single huge week must not flatten the rest of the melody
      const step = Math.round((Math.log(n) / Math.log(Math.max(2, max))) * 11), y = bottom + gap / 2 - step * gap / 2, up = step < 5;
      for (let l = y0 - gap; l >= y - 1; l -= gap) body += `<path d="M${x - 11} ${l}h22" stroke="${t.ink}"/>`;
      const c = k === top ? t.accent : t.ink;
      body += `<g class="n" ${delay} fill="${c}"><ellipse cx="${x}" cy="${y}" rx="7.6" ry="5.3" transform="rotate(-20 ${x} ${y})"/><rect x="${up ? x + 5.6 : x - 7.1}" y="${up ? y - 40 : y}" width="1.5" height="40"/></g>`;
      if (k === top) body += text(x > W - 190 ? x - 14 : x + 14, y - 9, 14, `${fmt(n)} in one week`, { f: 'I', fill: t.accent, anchor: x > W - 190 ? 'end' : 'start' });
    });
    body += `<rect class="ph p${r}" x="${x0 - 12}" y="${y0 - 28}" width="2.5" height="${4 * gap + 56}" fill="${t.accent}" opacity="0"/>`;
  }
  const run = `transform:translateX(${W - x0}px)`;
  const css = `.n{animation:hit ${LOOP}s infinite}@keyframes hit{0%{fill:${t.accent}}5%,100%{}}.ph{animation:${LOOP}s linear infinite}.p0{animation-name:a}.p1{animation-name:b}`
    + `@keyframes a{0%{opacity:.8;transform:none}49.9%{opacity:.8;${run}}50%,100%{opacity:0;${run}}}@keyframes b{0%,50%{opacity:0;transform:none}50.1%{opacity:.8}99.9%{opacity:.8;${run}}100%{opacity:0;${run}}}`;
  return wrap({ h: 476, t, body, css, title: `${cfg.name}. ${cfg.role}. A year of contributions written as music, one note per week` });
}

// ---------- 2. projects: movements with a real screenshot ----------
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
async function projectCard(t, p, i) {
  const w = i ? 432 : W, ih = Math.round(w * 0.562), h = ih + 74;
  const img = fs.readFileSync(path.join(dir, 'shots', p.shot)).toString('base64');
  const body = `<clipPath id="c"><rect width="${w}" height="${ih}" rx="6"/></clipPath><image href="data:image/jpeg;base64,${img}" width="${w}" height="${ih}" preserveAspectRatio="xMidYMin slice" clip-path="url(#c)"/><rect x=".5" y=".5" width="${w - 1}" height="${ih - 1}" rx="6" fill="none" stroke="${t.ink}" stroke-opacity=".18"/>`
    + text(0, ih + 34, 18, ROMAN[i], { f: 'I', fill: t.accent }) + text(34, ih + 35, 27, p.name, { f: 'D' }) + text(34, ih + 59, i ? 15 : 16, p.desc, { fill: t.sub });
  // pairs sit side by side at 50% each, so the 24px gutter lives inside the card
  return wrap({ w: i ? W / 2 : W, h, t, body: i && i % 2 === 0 ? `<g transform="translate(12)">${body}</g>` : body, title: `${p.name}: ${p.desc}` });
}

// ---------- 3. stack ----------
async function stackCard(t) {
  const per = 8, cw = W / per, rh = 96, rows = Math.ceil(cfg.stack.length / per);
  let body = text(0, 32, 30, 'Instruments', { f: 'D' }) + rule(50.5, t);
  cfg.stack.forEach((name, i) => {
    const cx = (i % per) * cw + cw / 2, y = 74 + Math.floor(i / per) * rh;
    const s = name.toLowerCase().replace(/[^a-z0-9]/g, ''), ic = si['si' + s[0].toUpperCase() + s.slice(1)];
    if (!ic) throw new Error(`simple-icons has no icon for "${name}"`);
    body += `<svg x="${cx - 17}" y="${y}" width="34" height="34" viewBox="0 0 24 24"><path d="${ic.path}" fill="${t.ink}"/></svg>` + text(cx, y + 58, 14, name, { anchor: 'middle' });
  });
  return wrap({ h: 74 + rows * rh, t, body, title: `Tech stack: ${cfg.stack.join(', ')}` });
}

// ---------- 4. commit calendar ----------
export function streaks(days) {
  let best = { len: 0, start: 0, end: -1 }, run = 0;
  days.forEach((d, i) => {
    run = d.contributionCount > 0 ? run + 1 : 0;
    if (run > best.len) best = { len: run, start: i - run + 1, end: i };
  });
  let end = days.length - 1;
  if (end >= 0 && days[end].contributionCount === 0) end--; // today may still be empty
  let cur = 0;
  while (end - cur >= 0 && days[end - cur].contributionCount > 0) cur++;
  return { best, cur, curEnd: end };
}
async function calendarCard(t) {
  const days = data.days, { best, cur, curEnd } = streaks(days), max = Math.max(2, ...days.map((d) => d.contributionCount));
  const first = days[0].weekday, cols = Math.ceil((days.length + first) / 7), pitch = W / cols, s = pitch - 3, y0 = 92;
  let body = text(0, 32, 30, 'The year, day by day', { f: 'D' }) + rule(50.5, t), month = '';
  days.forEach((d, i) => {
    const k = i + first, col = Math.floor(k / 7), x = col * pitch, y = y0 + (k % 7) * pitch, n = d.contributionCount;
    const lv = n ? Math.max(1, Math.ceil((Math.log(n + 1) / Math.log(max + 1)) * 4)) : 0, inBest = i >= best.start && i <= best.end;
    const m = new Date(d.date + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
    if (k % 7 === 0 && m !== month) { if (col < cols - 2 && days[Math.min(i + 14, days.length - 1)].date.slice(0, 7) === d.date.slice(0, 7)) body += text(x.toFixed(1), y0 - 12, 13, m, { fill: t.sub }); month = m; }
    body += `<rect${inBest ? ` class="k" style="animation-delay:${((i - best.start) * 0.12).toFixed(2)}s"` : ''} x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${s.toFixed(1)}" height="${s.toFixed(1)}" rx="2.5" fill="${t.cal[lv]}"/>`;
  });
  const y = y0 + 7 * pitch + 46, range = (a, b) => (a > b ? 'no streak yet' : `${fmtDate(days[a].date)} to ${fmtDate(days[b].date)}`), un = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;
  [[fmt(data.total), 'Contributions this year', range(0, days.length - 1)], [un(cur), 'Current streak', range(curEnd - cur + 1, curEnd)], [un(best.len), 'Longest streak', range(best.start, best.end)]]
    .forEach(([v, l, r], i) => { const x = i * 306; body += text(x, y, 38, v, { f: 'D' }) + text(x, y + 25, 15, l) + text(x, y + 46, 14, r, { f: 'I', fill: t.sub }); });
  const css = `.k{transform-box:fill-box;transform-origin:center;animation:k 9s ease-out infinite}@keyframes k{0%{transform:scale(.3);fill:${t.accent}}5%{transform:scale(1.25);fill:${t.accent}}10%,100%{transform:scale(1)}}`;
  return wrap({ h: Math.ceil(y + 58), t, body, css, title: `${fmt(data.total)} contributions this year. Current streak ${un(cur)}, longest ${un(best.len)}` });
}

// ---------- build ----------
const out = path.join(dir, 'cards');
fs.rmSync(out, { recursive: true, force: true }); // generated folder: drop cards that no longer exist
fs.mkdirSync(out, { recursive: true });
async function emit(name, fn) {
  for (const [mode, t] of Object.entries(THEMES)) {
    const svg = await fn(t);
    if (/NaN|undefined/.test(svg.replace(/base64,[^"')]*/g, ''))) throw new Error(`Bad SVG: ${name}-${mode}`);
    fs.writeFileSync(path.join(out, `${name}-${mode}.svg`), svg);
  }
}
await emit('score', scoreCard);
for (const [i, p] of cfg.projects.entries()) await emit(`project-${i}`, (t) => projectCard(t, p, i));
await emit('stack', stackCard);
await emit('calendar', calendarCard);

// ---------- README ----------
const pic = (name, alt, w) => `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><img src="profile/cards/${name}-light.svg" alt="${esc(alt)}" width="${w}"></picture>`;
const proj = cfg.projects.map((p, i) => `<a href="${p.url}">${pic(`project-${i}`, `${p.name}: ${p.desc}`, i ? '50%' : '100%')}</a>`);
const rows = [proj[0]];
for (let i = 1; i < proj.length; i += 2) rows.push(proj.slice(i, i + 2).join(''));
const list = (a) => a.map((l) => `<a href="${l.url}">${esc(l.label)}</a>`).join(' · ');
const readme = `<!-- Generated by profile/render.mjs. Edit profile/config.json, not this file. -->
<p align="center">${pic('score', `${cfg.name}. ${cfg.role}`, '100%')}</p>
<p align="center">${esc(cfg.about)}<br><b>${list(cfg.links)}</b> · <a href="README.es.md">Español</a></p>
${rows.map((r) => `<p align="center">${r}</p>`).join('\n')}
<p align="center">More: ${list(cfg.more)}</p>
<p align="center">${pic('stack', `Tech stack: ${cfg.stack.join(', ')}`, '100%')}</p>
<p align="center">${pic('calendar', 'Contribution calendar and streaks', '100%')}</p>
`;
fs.writeFileSync(path.join(root, 'README.md'), readme);

// ---------- local preview (GitHub's README width, light and dark) ----------
const strip = (s, mode) => s.replace(/<source[^>]*>/g, '').replace(/src="profile\/(.*?)-light\.svg"/g, `src="$1-${mode}.svg"`);
const prev = (mode, bg, fg) => `<div style="background:${bg};color:${fg};padding:24px 16px"><div style="max-width:888px;margin:auto">${strip(readme, mode)}</div></div>`;
fs.writeFileSync(path.join(dir, 'preview.html'), `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Preview</title><style>a{color:#4a7be0}p{margin:0 0 16px}img{vertical-align:middle}</style><body style="margin:0;font:16px/1.5 -apple-system,Segoe UI,sans-serif">${prev('light', '#fff', '#1f2328')}${prev('dark', '#0d1117', '#e6edf3')}</body>`);
console.log(`Rendered ${fs.readdirSync(out).length} SVG files and README.md.`);
