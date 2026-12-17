// Draws every profile card (light + dark) as an animated SVG and writes README.md.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import * as si from 'simple-icons';

const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(dir, '..');
const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
const fontFile = (w) => fs.readFileSync(path.join(root, `node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-${w}-normal.woff`));
const FONTS = { 400: fontFile(400), 700: fontFile(700) };

// ---------- data (real if fetched, sample otherwise) ----------
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function sampleData() {
  const r = rng(7), days = [];
  const start = new Date(Date.now() - 364 * 864e5);
  start.setUTCDate(start.getUTCDate() - start.getUTCDay());
  for (let i = 0; i < 371; i++) {
    const d = new Date(start.getTime() + i * 864e5);
    days.push({ date: d.toISOString().slice(0, 10), weekday: d.getUTCDay(), contributionCount: r() < 0.4 ? 0 : Math.floor(r() * 9) });
  }
  return { total: days.reduce((a, d) => a + d.contributionCount, 0), days, commits: 420, prs: 12, issues: 5, stars: 9, repos: 14, langs: { PHP: 40, TypeScript: 30, Python: 20, JavaScript: 10 } };
}
let data, sample = false;
try { data = JSON.parse(fs.readFileSync(path.join(dir, 'data', 'github.json'), 'utf8')); } catch { data = sampleData(); sample = true; }

// ---------- themes ----------
const THEMES = {
  light: { bg: '#FBF3EC', border: '#EAD3CC', text: '#1E0B0C', sub: '#7A5E5A', sq: ['#F1E2DD', '#F7C6BF', '#F4A79F', '#F08A80', '#E1141A', '#B80F14', '#9A0B10'], lvl: [0, 1, 3, 4, 6], sweep: '#ffffff', mid: '#EAD3CC' },
  dark: { bg: '#140A0B', border: '#2E1A1C', text: '#FBF3EC', sub: '#A98F8B', sq: ['#24100F', '#3F0F13', '#5A0D12', '#9A1218', '#E1141A', '#FF4044', '#FF5A5E'], lvl: [0, 2, 3, 4, 6], sweep: '#ff8a8d', mid: '#2E1A1C' },
};
const ACCENT = '#E1141A';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (n) => Number(n).toLocaleString('en-US');
const fmtDate = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

// ---------- animation: classes that build, hold, clear and loop ----------
const K = 24, BUILD = 38; // 24 delay steps inside the first 38% of the loop
function motion(D) {
  const used = new Map();
  const cls = (kind, frac) => {
    const k = Math.max(0, Math.min(K, Math.round(frac * K)));
    used.set(`${kind}${k}`, [kind, k]);
    return `q ${kind}${k}`;
  };
  const css = () => {
    const from = { pop: 'opacity:0;transform:scale(.4)', flip: 'opacity:0;transform:scaleY(0)', drop: 'opacity:0;transform:translateY(-34px)', fade: 'opacity:0' };
    const to = { pop: 'opacity:1;transform:scale(1)', flip: 'opacity:1;transform:scaleY(1)', drop: 'opacity:1;transform:translateY(0)', fade: 'opacity:1' };
    let out = `.q{transform-box:fill-box;transform-origin:center;animation-duration:${D}s;animation-iteration-count:infinite;animation-timing-function:ease-out}`;
    for (const [name, [kind, k]] of used) {
      const p = (k / K) * BUILD, e = p + 2;
      out += `.${name}{animation-name:${name}}@keyframes ${name}{${p > 0 ? `0%,${p.toFixed(2)}%` : '0%'}{${from[kind]}}${e.toFixed(2)}%,88%{${to[kind]}}94%,100%{${from[kind]}}}`;
    }
    return out;
  };
  return { cls, css, D };
}

// ---------- card wrapper ----------
async function wrap({ w, h, t, body, m, extraCss = '', text, title }) {
  const chars = [...new Set(body.replace(/<[^>]*>/g, '') + title + '<>&" 0123456789')].join('');
  let font = '';
  for (const wt of [400, 700]) {
    const buf = await subsetFont(FONTS[wt], chars, { targetFormat: 'woff2' });
    font += `@font-face{font-family:JB;font-weight:${wt};src:url(data:font/woff2;base64,${buf.toString('base64')}) format('woff2')}`;
  }
  const css = `${font}text{font-family:JB,monospace;fill:${t.text}}.s{fill:${t.sub}}.b{font-weight:700}${m.css()}${extraCss}@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title><style>${css}</style><rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="14" fill="${t.bg}" stroke="${t.border}"/>${body}</svg>`;
}
const head = (t, name, cmd, w) => `<rect x="40" y="36" width="12" height="12" rx="2" fill="${ACCENT}"/><text x="62" y="47" class="b" font-size="16">${esc(name)}</text><text x="${62 + name.length * 9.8 + 14}" y="47" class="s" font-size="13">${esc(cmd)}</text>`
  + (sample ? `<text x="${w - 40}" y="47" class="s" font-size="12" text-anchor="end">Sample data</text>` : '');

// ---------- 1. header ----------
const FONT57 = {
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  N: ['10001', '11001', '10101', '10101', '10011', '10001', '10001'],
};
async function faceGrid() {
  const c = cfg.avatarCrop;
  const { data: px } = await sharp(path.join(dir, 'avatar.jpg')).extract({ left: c.left, top: c.top, width: c.size, height: c.size })
    .resize(40, 40, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const cells = [], lums = [];
  for (let i = 0; i < 1600; i++) {
    const [r, g, b] = [px[i * 3], px[i * 3 + 1], px[i * 3 + 2]];
    const bg = r > 242 && g > 242 && b > 242;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    cells.push({ bg, lum });
    if (!bg) lums.push(lum);
  }
  lums.sort((a, b) => a - b);
  const lo = lums[Math.floor(lums.length * 0.03)], hi = lums[Math.floor(lums.length * 0.97)];
  return cells.map((c) => ({ bg: c.bg, v: Math.max(0, Math.min(1, (c.lum - lo) / (hi - lo || 1))) }));
}
async function headerCard(t, mode, face) {
  const m = motion(12), W = 1280, H = 420;
  let body = '';
  // face: 40x40 squares, shades flip between modes so it always reads as a face
  const pitch = 8.5, x0 = 60, y0 = 40;
  face.forEach((c, i) => {
    const idx = c.bg ? 0 : 1 + Math.round((mode === 'light' ? 1 - c.v : c.v) * 5);
    body += `<rect x="${(x0 + (i % 40) * pitch).toFixed(1)}" y="${(y0 + Math.floor(i / 40) * pitch).toFixed(1)}" width="7.2" height="7.2" rx="1.6" fill="${t.sq[idx]}"/>`;
  });
  // name grid
  const name = cfg.name.toUpperCase();
  for (const ch of name) if (!FONT57[ch]) throw new Error(`Pixel font has no letter "${ch}". Add it to FONT57 in render.mjs or use another name.`);
  const nameCols = name.length * 6 - 1, cols = nameCols + 4, rows = 9, cp = 20, gx = 470, gy = 70;
  const r = rng(11);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const v = r(), lv = v < 0.65 ? 0 : v < 0.96 ? 1 : 2; // dim only, so the name stands out
    body += `<rect x="${gx + x * cp}" y="${gy + y * cp}" width="16" height="16" rx="3" fill="${t.sq[t.lvl[lv]]}"/>`;
  }
  [...name].forEach((ch, li) => FONT57[ch].forEach((row, y) => [...row].forEach((bit, x) => {
    if (bit !== '1') return;
    const col = 2 + li * 6 + x;
    body += `<rect class="${m.cls('pop', col / cols)}" x="${gx + col * cp}" y="${gy + (y + 1) * cp}" width="16" height="16" rx="3" fill="${ACCENT}"/>`;
  })));
  const gw = cols * cp - 4, gh = rows * cp - 4;
  body += `<defs><linearGradient id="sw"><stop offset="0" stop-color="${t.sweep}" stop-opacity="0"/><stop offset=".5" stop-color="${t.sweep}" stop-opacity=".6"/><stop offset="1" stop-color="${t.sweep}" stop-opacity="0"/></linearGradient><clipPath id="gc"><rect x="${gx}" y="${gy}" width="${gw}" height="${gh}"/></clipPath></defs>`
    + `<g clip-path="url(#gc)"><rect class="sweep" x="${gx - 220}" y="${gy}" width="220" height="${gh}" fill="url(#sw)"/></g>`;
  body += `<text x="${gx}" y="316" class="b" font-size="20">${esc(cfg.role)}</text><rect x="${gx}" y="337" width="11" height="11" rx="2" fill="${ACCENT}"/><text x="${gx + 22}" y="347" class="s" font-size="16">${esc(cfg.location)}</text>`;
  const extraCss = `.sweep{animation:sw 12s infinite ease-in-out}@keyframes sw{0%,40%{transform:translateX(0)}62%,100%{transform:translateX(${gw + 220}px)}}`;
  return wrap({ w: W, h: H, t, body, m, extraCss, text: cfg.role + cfg.location, title: `${cfg.name} — ${cfg.role}` });
}

// ---------- 2. about (git log) ----------
async function aboutCard(t) {
  const m = motion(13), W = 1280, n = cfg.about.length, rowH = 46, y0 = 104, H = y0 + n * rowH - 10;
  let body = head(t, 'about', 'git log --graph', W);
  const ys = cfg.about.map((_, i) => y0 + i * rowH), L = ys[n - 1] - ys[0];
  body += `<line class="ln" x1="64" y1="${ys[0]}" x2="64" y2="${ys[n - 1]}" stroke="${ACCENT}" stroke-width="3" stroke-dasharray="${L}"/>`;
  let txt = 'about git log --graph (HEAD -> main) ';
  cfg.about.forEach((a, i) => {
    const y = ys[i], hash = crypto.createHash('sha1').update(a.msg).digest('hex').slice(0, 7);
    const msg = a.msg.length > 88 ? a.msg.slice(0, 87) + '…' : a.msg;
    txt += msg + a.date + hash;
    const f = i / n;
    body += `<g class="${m.cls('fade', f)}">`
      + (i === 0 ? `<circle cx="64" cy="${y}" r="7" fill="${t.bg}" stroke="${ACCENT}" stroke-width="3"/>` : `<circle cx="64" cy="${y}" r="7" fill="${ACCENT}"/>`)
      + `<text x="96" y="${y + 5}" class="s" font-size="15">${hash}</text>`
      + `<text x="180" y="${y + 6}" font-size="17">${i === 0 ? `<tspan fill="${ACCENT}" class="b">(HEAD -&gt; main) </tspan>` : ''}${esc(msg)}</text>`
      + `<text x="${W - 40}" y="${y + 5}" class="s" font-size="14" text-anchor="end">${esc(a.date)}</text></g>`;
  });
  const extraCss = `.ln{animation:ln 13s infinite linear}@keyframes ln{0%{stroke-dashoffset:${L}}38%,88%{stroke-dashoffset:0;opacity:1}94%,100%{stroke-dashoffset:0;opacity:0}}`;
  return wrap({ w: W, h: H, t, body, m, extraCss, text: txt, title: 'About me as a git log' });
}

// ---------- 3. stack ----------
function icon(name, t, x, y, size, direct) {
  const key = direct ?? 'si' + name.replace(/[^A-Za-z0-9]/g, '').replace(/^./, (c) => c.toUpperCase());
  const ic = si[key];
  if (ic) return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24"><path d="${ic.path}" fill="${t.text}"/></svg>`;
  // fallback: rounded box with initials
  return `<rect x="${x + 2}" y="${y + 2}" width="${size - 4}" height="${size - 4}" rx="6" fill="none" stroke="${t.text}" stroke-width="2"/><text x="${x + size / 2}" y="${y + size / 2 + 6}" text-anchor="middle" class="b" font-size="${size * 0.42}">${esc(name.slice(0, 2))}</text>`;
}
async function stackCard(t) {
  const m = motion(14), W = 1280, per = 8, gap = 20, tw = (W - 80 - gap * (per - 1)) / per, th = 112;
  const rows = Math.ceil(cfg.stack.length / per), H = 76 + rows * (th + gap);
  let body = head(t, 'stack', `ls ~/stack | wc -l  ${cfg.stack.length}`, W), txt = 'stack';
  cfg.stack.forEach((name, i) => {
    const x = 40 + (i % per) * (tw + gap), y = 76 + Math.floor(i / per) * (th + gap);
    txt += name;
    body += `<g class="${m.cls('flip', i / cfg.stack.length)}"><rect x="${x}" y="${y}" width="${tw}" height="${th}" rx="10" fill="${t.sq[0]}" stroke="${t.border}"/>${icon(name.toLowerCase().replace(/\.js$/, 'js'), t, x + tw / 2 - 20, y + 20, 40)}<text x="${x + tw / 2}" y="${y + 92}" text-anchor="middle" font-size="13">${esc(name)}</text></g>`;
  });
  return wrap({ w: W, h: H, t, body, m, text: txt, title: 'Tech stack' });
}

// ---------- 4. stats (towers, log scale) ----------
async function statsCard(t) {
  const m = motion(11), W = 630, H = 360;
  const items = [['commits', data.commits], ['PRs', data.prs], ['issues', data.issues], ['stars', data.stars], ['repos', data.repos]];
  let body = head(t, 'stats', 'last 12 months', W), txt = 'stats last 12 months Sample data';
  const colW = (W - 80) / 5, base = 296;
  items.forEach(([label, v], c) => {
    const n = v <= 0 ? 0 : Math.min(10, Math.ceil(Math.log2(v + 1)));
    const cx = 40 + colW * c + colW / 2;
    txt += label + fmt(v);
    for (let b = 0; b < n; b++) {
      const top = b === n - 1;
      body += `<rect class="${m.cls('drop', c * 0.1 + b * 0.05)}" x="${cx - 20}" y="${base - (b + 1) * 20}" width="40" height="16" rx="3" fill="${top ? t.sq[5] : t.sq[4]}"/>`;
    }
    body += `<text x="${cx}" y="${base - n * 20 - 10}" text-anchor="middle" class="b" font-size="20">${fmt(v)}</text><text x="${cx}" y="${base + 26}" text-anchor="middle" class="s" font-size="14">${label}</text>`;
  });
  return wrap({ w: W, h: H, t, body, m, text: txt, title: 'GitHub stats' });
}

// ---------- 5. languages (10x10, 1% each) ----------
async function langsCard(t) {
  const m = motion(12), W = 630, H = 360;
  const entries = Object.entries(data.langs).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((a, [, s]) => a + s, 0) || 1;
  const top = entries.slice(0, 5);
  const shade = [4, 6, 3, 2, 1];
  const counts = top.map(([, s]) => Math.floor((s / total) * 100));
  const rest = 100 - counts.reduce((a, b) => a + b, 0);
  const cells = [];
  top.forEach((e, i) => { for (let k = 0; k < counts[i]; k++) cells.push(shade[i]); });
  while (cells.length < 100) cells.push(-1);
  let body = head(t, 'languages', 'by size of code', W), txt = 'languages by size of code Other Sample data';
  cells.forEach((s, i) => {
    const x = 40 + (i % 10) * 24, y = 76 + Math.floor(i / 10) * 24;
    body += `<rect class="${m.cls('pop', i / 100)}" x="${x}" y="${y}" width="20" height="20" rx="3" fill="${s < 0 ? t.sq[0] : t.sq[s]}"${s < 0 ? ` stroke="${t.border}"` : ''}/>`;
  });
  top.forEach(([name], i) => {
    const y = 100 + i * 34;
    txt += name + counts[i];
    body += `<rect x="330" y="${y - 12}" width="16" height="16" rx="3" fill="${t.sq[shade[i]]}"/><text x="358" y="${y + 1}" font-size="16">${esc(name)}</text><text x="${W - 40}" y="${y + 1}" class="s" font-size="16" text-anchor="end">${counts[i]}%</text>`;
  });
  body += `<rect x="330" y="${100 + top.length * 34 - 12}" width="16" height="16" rx="3" fill="${t.sq[0]}" stroke="${t.border}"/><text x="358" y="${100 + top.length * 34 + 1}" class="s" font-size="16">other</text><text x="${W - 40}" y="${100 + top.length * 34 + 1}" class="s" font-size="16" text-anchor="end">${rest}%</text>`;
  return wrap({ w: W, h: H, t, body, m, text: txt, title: 'Languages by share of code' });
}

// ---------- 6. streak ----------
function streaks(days) {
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
async function streakCard(t) {
  const m = motion(14), W = 1280, H = 300;
  const days = data.days, max = Math.max(1, ...days.map((d) => d.contributionCount));
  const { best, cur, curEnd } = streaks(days);
  let body = head(t, 'streak', 'last 12 months', W), txt = 'streak last 12 months Total contributions Current streak Longest streak days Sample data' + days.length;
  const gx = 40, gy = 84, pitch = 17;
  const first = days[0].weekday;
  const pos = (i) => { const k = i + first; return [gx + Math.floor(k / 7) * pitch, gy + (k % 7) * pitch]; };
  days.forEach((d, i) => {
    const [x, y] = pos(i);
    const lv = d.contributionCount === 0 ? 0 : Math.max(1, Math.ceil((d.contributionCount / max) * 4));
    body += `<rect x="${x}" y="${y}" width="14" height="14" rx="2.5" fill="${t.sq[t.lvl[lv]]}"/>`;
  });
  for (let i = best.start; i <= best.end; i++) {
    const [x, y] = pos(i);
    body += `<rect class="${m.cls('pop', (i - best.start) / Math.max(1, best.len))}" x="${x - 1}" y="${y - 1}" width="16" height="16" rx="3" fill="${t.sq[6]}" stroke="${ACCENT}" stroke-width="1.5"/>`;
  }
  const px = 990, range = (a, b) => (a > b ? 'no streak yet' : `${fmtDate(days[a].date)} – ${fmtDate(days[b].date)}`);
  const block = (y, label, val, sub) => { txt += label + val + sub; return `<text x="${px}" y="${y}" class="s" font-size="13">${label}</text><text x="${px}" y="${y + 34}" class="b" font-size="30">${val}</text><text x="${px}" y="${y + 56}" class="s" font-size="12">${sub}</text>`; };
  body += block(90, 'Total contributions', fmt(data.total), `${fmtDate(days[0].date)} – ${fmtDate(days.at(-1).date)}`);
  body += block(176, 'Current streak', `${cur} ${cur === 1 ? 'day' : 'days'}`, range(curEnd - cur + 1, curEnd));
  body += block(262, 'Longest streak', `${best.len} days`, range(best.start, best.end));
  return wrap({ w: W, h: H + 50, t, body, m, text: txt, title: `Contribution streak: longest ${best.len} days` });
}

// ---------- 7. projects ----------
function wrapText(s, max) {
  const out = []; let line = '';
  for (const w of s.split(' ')) {
    if ((line + ' ' + w).trim().length > max) { out.push(line); line = w; } else line = (line + ' ' + w).trim();
  }
  if (line) out.push(line);
  return out.slice(0, 3);
}
const LANG_COLORS = { PHP: '#777BB4', TypeScript: '#3178C6', Python: '#3776AB', JavaScript: '#F1E05A' };
async function projectsHeadCard(t) {
  const m = motion(12), W = 1280, H = 84;
  return wrap({ w: W, h: H, t, body: head(t, 'projects', `ls -t ~/projects | head -${cfg.projects.length}`, W), m, text: `projects ls -t ~/projects | head -${cfg.projects.length}`, title: 'Projects' });
}
async function projectCard(t, p, idx) {
  const m = motion(12 + (idx % 2)), W = 630, H = 190;
  const lines = wrapText(p.desc, 56);
  let body = `<rect class="${m.cls('pop', 0)}" x="40" y="34" width="14" height="14" rx="3" fill="${ACCENT}"/><text x="66" y="47" class="b" font-size="22">${esc(p.name)}</text>`;
  lines.forEach((l, i) => { body += `<text x="40" y="${82 + i * 22}" class="s" font-size="15">${esc(l)}</text>`; });
  const by = 150, color = LANG_COLORS[p.lang] ?? t.sub;
  body += `<circle cx="47" cy="${by - 5}" r="6" fill="${color}"/><text x="62" y="${by}" font-size="14">${esc(p.lang)}</text>`;
  let x = 62 + p.lang.length * 8.4 + 22, txt = p.name + p.desc + p.lang;
  p.tags.forEach((tag, i) => {
    const w = tag.length * 8.4 + 22; txt += tag;
    body += `<g class="${m.cls('pop', 0.2 + i * 0.2)}"><rect x="${x}" y="${by - 19}" width="${w}" height="26" rx="13" fill="none" stroke="${t.border}"/><text x="${x + w / 2}" y="${by - 1}" text-anchor="middle" class="s" font-size="13">${esc(tag)}</text></g>`;
    x += w + 8;
  });
  return wrap({ w: W, h: H, t, body, m, text: txt, title: `Project: ${p.name}` });
}

// ---------- 8. links ----------
async function linkCard(t, l, idx) {
  const m = motion(12), W = 300, H = 90;
  const ic = l.icon.startsWith('si') && si[l.icon] ? icon(l.label, { text: t.text }, 36, 27, 36, l.icon) : `<rect x="36" y="27" width="36" height="36" rx="8" fill="none" stroke="${t.text}" stroke-width="2.5"/><text x="54" y="53" text-anchor="middle" class="b" font-size="18">${esc(l.icon)}</text>`;
  const body = `<g class="${m.cls('pop', idx / 5)}">${ic}<text x="92" y="52" class="b" font-size="20">${esc(l.label)}</text></g>`;
  return wrap({ w: W, h: H, t, body, m, text: l.label + l.icon, title: l.label });
}

// ---------- 9. footer ----------
async function footerCard(t) {
  const m = motion(12), W = 1280, H = 130, n = 40, pitch = 30;
  let body = `<text x="40" y="46" class="b" font-size="18" fill="${t.text}"><tspan fill="${ACCENT}">$</tspan> git push origin main</text>`;
  for (let i = 0; i < n; i++) body += `<rect x="${40 + i * pitch}" y="64" width="22" height="22" rx="4" fill="${t.sq[0]}" stroke="${t.border}"/><rect class="${m.cls('pop', i / n)}" x="${40 + i * pitch}" y="64" width="22" height="22" rx="4" fill="${ACCENT}"/>`;
  body += `<g class="${m.cls('fade', 1)}"><rect x="40" y="102" width="11" height="11" rx="2" fill="${ACCENT}"/><text x="60" y="112" class="s" font-size="15">Everything up-to-date</text></g>`;
  return wrap({ w: W, h: H, t, body, m, text: '$ git push origin main Everything up-to-date', title: 'Everything up-to-date' });
}

// ---------- build ----------
const out = path.join(dir, 'cards');
fs.mkdirSync(out, { recursive: true });
const face = await faceGrid();
const files = [];
async function emit(name, fn) {
  for (const mode of ['light', 'dark']) {
    const svg = await fn(THEMES[mode], mode);
    if (/<script/i.test(svg) || (svg.match(/<svg /g) ?? []).length !== (svg.match(/<\/svg>/g) ?? []).length) throw new Error(`Bad SVG: ${name}-${mode}`);
    fs.writeFileSync(path.join(out, `${name}-${mode}.svg`), svg);
  }
  files.push(name);
}
await emit('header', (t, mode) => headerCard(t, mode, face));
await emit('about', aboutCard);
await emit('stack', stackCard);
await emit('stats', statsCard);
await emit('langs', langsCard);
await emit('streak', streakCard);
await emit('projects-head', projectsHeadCard);
for (const [i, p] of cfg.projects.entries()) await emit(`project-${i}`, (t) => projectCard(t, p, i));
for (const [i, l] of cfg.links.entries()) await emit(`link-${i}`, (t) => linkCard(t, l, i));
await emit('footer', footerCard);

// ---------- README ----------
const pic = (name, alt, w) => `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><img src="profile/cards/${name}-light.svg" alt="${esc(alt)}" width="${w}"></picture>`;
const projTitle = cfg.projects.map((p, i) => `<a href="${p.url}">${pic(`project-${i}`, `${p.name}: ${p.desc}`, '49%')}</a>`);
const pairs = [];
for (let i = 0; i < projTitle.length; i += 2) pairs.push(`<p align="center">${projTitle.slice(i, i + 2).join('\n')}</p>`);
const readme = `<!-- Generated by profile/render.mjs. Edit profile/config.json, not this file. -->
<p align="center">${pic('header', `${cfg.name}: ${cfg.role}`, '100%')}</p>
<p align="center">${pic('about', 'About me as a git log', '100%')}</p>
<p align="center">${pic('stack', 'Tech stack', '100%')}</p>
<p align="center">${pic('stats', 'GitHub stats', '49%')}
${pic('langs', 'Languages by share of code', '49%')}</p>
<p align="center">${pic('streak', 'Contribution streak', '100%')}</p>
<p align="center">${pic('projects-head', 'Projects', '100%')}</p>
${pairs.join('\n')}
<table align="center"><tr><th>Project</th><th>Links</th></tr>
${cfg.projects.map((p) => `<tr><td><b>${esc(p.name)}</b></td><td>${p.links.map((l) => `<a href="${l.url}">${esc(l.label)}</a>`).join(' · ')}</td></tr>`).join('\n')}
</table>
<p align="center">${cfg.links.map((l, i) => `<a href="${l.url}">${pic(`link-${i}`, l.label, '18%')}</a>`).join('\n')}</p>
<p align="center">📫 ${cfg.links.map((l) => `<a href="${l.url}">${esc(l.label)}</a>`).join(' · ')}</p>
<p align="center">${pic('footer', 'Everything up-to-date', '100%')}</p>
<p align="center">🇬🇧 English · 🇪🇸 <a href="README.es.md">Español</a></p>
`;
fs.writeFileSync(path.join(root, 'README.md'), readme);

// ---------- local preview (GitHub's README width, light and dark) ----------
const strip = (s) => s.replace(/<picture>.*?<img src="(.*?)-light\.svg"(.*?)><\/picture>/gs, (_, p, r) => `<img src="${p}-%MODE%.svg"${r}>`).replace(/src="profile\//g, 'src="');
const prev = (mode, bg, fg) => `<div style="background:${bg};color:${fg};padding:24px 0"><div style="width:888px;margin:auto">${strip(readme).replace(/%MODE%/g, mode)}</div></div>`;
fs.writeFileSync(path.join(dir, 'preview.html'), `<!doctype html><meta charset="utf-8"><title>Preview</title><body style="margin:0;font-family:sans-serif">${prev('light', '#fff', '#1f2328')}${prev('dark', '#0d1117', '#e6edf3')}</body>`);
console.log(`Rendered ${files.length} cards x2 and README.md${sample ? ' (sample data)' : ''}.`);
