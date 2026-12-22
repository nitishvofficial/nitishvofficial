// Telemetry card for the profile README, built only from public GitHub data.
// Runs daily in .github/workflows/telemetry.yml. No dependencies (Node 20+).
import fs from 'node:fs';

const USER = process.env.PROFILE_USER || 'nitishvofficial';
const TOKEN = process.env.GITHUB_TOKEN || '';
const OUT = process.env.OUT || 'assets/telemetry.svg';

const C = {
  bg: '#07090A', panel2: '#101713', line: '#1E2722', line2: '#2A352E',
  steel: '#D6D8D0', steel2: '#A9ADA4', muted: '#727A73',
  doom: '#1E7A36', doomHi: '#34B356', gold: '#F0B43C', goldHi: '#FFD86E',
};
const SANS = "'Segoe UI', 'Helvetica Neue', Helvetica, Arial, sans-serif";
const MONO = "'JetBrains Mono', 'Cascadia Code', 'SFMono-Regular', Consolas, Menlo, monospace";
const LEVEL = ['#131A16', '#1A4A28', '#24733A', '#B8892C', '#FFD86E'];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const headers = { 'User-Agent': 'profile-telemetry', Accept: 'application/vnd.github+json', ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}) };

async function contributions() {
  const html = await (await fetch(`https://github.com/users/${USER}/contributions`, { headers: { 'User-Agent': 'profile-telemetry' } })).text();
  const cells = {};
  for (const m of html.matchAll(/<td[^>]*>/g)) {
    const tag = m[0];
    const date = tag.match(/data-date="(\d{4}-\d{2}-\d{2})"/);
    const id = tag.match(/id="([^"]+)"/);
    const level = tag.match(/data-level="(\d)"/);
    if (date && id) cells[id[1]] = { date: date[1], level: level ? +level[1] : 0, count: 0 };
  }
  for (const m of html.matchAll(/<tool-tip[^>]*for="([^"]+)"[^>]*>([^<]+)<\/tool-tip>/g)) {
    if (!cells[m[1]]) continue;
    const c = m[2].trim().match(/^([\d,]+)\s+contribution/i);
    cells[m[1]].count = c ? +c[1].replace(/,/g, '') : 0;
  }
  return Object.values(cells).sort((a, b) => a.date.localeCompare(b.date));
}

async function repos() {
  const list = await (await fetch(`https://api.github.com/users/${USER}/repos?per_page=100&type=owner`, { headers })).json();
  const own = list.filter((r) => !r.fork && r.name.toLowerCase() !== USER.toLowerCase());
  const bytes = new Map();
  for (const r of own) {
    const langs = await (await fetch(r.languages_url, { headers })).json();
    for (const [k, v] of Object.entries(langs)) bytes.set(k, (bytes.get(k) || 0) + v);
  }
  return { count: own.length, bytes };
}

const days = await contributions();
const { count: repoCount, bytes } = await repos();
const total = days.reduce((s, d) => s + d.count, 0);
const active = days.filter((d) => d.count > 0).length;
let best = 0;
let run = 0;
for (const d of days) {
  run = d.count > 0 ? run + 1 : 0;
  best = Math.max(best, run);
}
const totalBytes = [...bytes.values()].reduce((a, b) => a + b, 0) || 1;
const langs = [...bytes.entries()].sort((a, b) => b[1] - a[1]);
const top = langs.slice(0, 4).map(([n, b]) => [n, b / totalBytes]);
const other = 1 - top.reduce((s, [, f]) => s + f, 0);
if (other > 0.005) top.push(['Other', other]);

// ---------- draw
const W = 1200;
const H = 330;
const CELL = 11;
const GAP = 3;
const GX = 56;
const GY = 118;
const first = days[0] ? new Date(days[0].date + 'T00:00:00Z').getUTCDay() : 0;
let grid = '';
let monthLabels = '';
let lastMonth = -1;
days.forEach((d, i) => {
  const idx = i + first;
  const col = Math.floor(idx / 7);
  const row = idx % 7;
  const x = GX + col * (CELL + GAP);
  const y = GY + row * (CELL + GAP);
  grid += `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="2.5" fill="${LEVEL[Math.min(4, d.level)]}"${d.level >= 3 ? ' class="hot"' : ''}><title>${d.date}: ${d.count}</title></rect>`;
  const month = new Date(d.date + 'T00:00:00Z').getUTCMonth();
  if (row === 0 && month !== lastMonth) {
    lastMonth = month;
    monthLabels += `<text x="${x}" y="${GY - 10}" font-family="${MONO}" font-size="10" fill="${C.muted}">${['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][month]}</text>`;
  }
});
const gridRight = GX + 54 * (CELL + GAP);

const stats = [
  [total.toLocaleString('en-US'), 'CONTRIBUTIONS', 'last 12 months'],
  [String(active), 'ACTIVE DAYS', 'last 12 months'],
  [String(best), 'LONGEST STREAK', best === 1 ? 'day' : 'days'],
  [String(repoCount), 'PUBLIC REPOS', 'owned, non-fork'],
];
let statSvg = '';
stats.forEach(([v, k, sub], i) => {
  const x = 56 + i * 150;
  statSvg += `<text x="${x}" y="${GY + 152}" font-family="${SANS}" font-size="34" font-weight="800" fill="${i === 0 ? C.goldHi : C.steel}">${esc(v)}</text>
  <text x="${x}" y="${GY + 174}" font-family="${MONO}" font-size="10.5" letter-spacing="1.5" fill="${C.steel2}">${k}</text>
  <text x="${x}" y="${GY + 190}" font-family="${MONO}" font-size="10" fill="${C.muted}">${sub}</text>`;
});

const BX = 860;
const BW = 284;
const palette = [C.goldHi, C.gold, C.doomHi, C.doom, '#4A524C'];
let bar = '';
let legend = '';
let bx = BX;
top.forEach(([n, f], i) => {
  const w = Math.max(2, f * BW);
  bar += `<rect x="${bx}" y="${GY + 14}" width="${w}" height="10" fill="${palette[i]}"/>`;
  bx += w;
  const ly = GY + 54 + i * 28;
  legend += `<rect x="${BX}" y="${ly - 9}" width="10" height="10" rx="2" fill="${palette[i]}"/>
  <text x="${BX + 20}" y="${ly}" font-family="${SANS}" font-size="14" fill="${C.steel}">${esc(n)}</text>
  <text x="${BX + BW}" y="${ly}" text-anchor="end" font-family="${MONO}" font-size="12" fill="${C.steel2}">${(f * 100).toFixed(1)}%</text>`;
});
const updated = new Date().toISOString().slice(0, 10);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(`GitHub telemetry for ${USER}: ${total} contributions and ${active} active days in the last 12 months, longest streak ${best} ${best === 1 ? 'day' : 'days'}, ${repoCount} public repositories. Languages by bytes: ${top.map(([n, f]) => `${n} ${(f * 100).toFixed(1)}%`).join(', ')}.`)}">
<defs>
  <radialGradient id="g" cx="0%" cy="100%" r="70%"><stop offset="0%" stop-color="${C.doom}" stop-opacity="0.25"/><stop offset="100%" stop-color="${C.bg}" stop-opacity="0"/></radialGradient>
  <clipPath id="bar"><rect x="${BX}" y="${GY + 14}" width="${BW}" height="10" rx="5"/></clipPath>
  <style>.hot { animation: hot 3.6s ease-in-out infinite; } @keyframes hot { 0%,100% { opacity: 0.75; } 50% { opacity: 1; } } @media (prefers-reduced-motion: reduce) { * { animation: none !important; } }</style>
</defs>
<rect width="${W}" height="${H}" rx="18" fill="${C.bg}"/>
<rect width="${W}" height="${H}" rx="18" fill="url(#g)"/>
<rect x="12" y="12" width="${W - 24}" height="${H - 24}" rx="12" fill="none" stroke="${C.line2}"/>
<text x="56" y="66" font-family="${SANS}" font-size="28" font-weight="800" letter-spacing="1" fill="${C.steel}">Telemetry</text>
<text x="${W - 56}" y="64" text-anchor="end" font-family="${MONO}" font-size="11" letter-spacing="1.5" fill="${C.muted}">PUBLIC GITHUB DATA · UPDATED ${updated}</text>
${monthLabels}
${grid}
${statSvg}
<line x1="${gridRight + 22}" y1="${GY - 6}" x2="${gridRight + 22}" y2="${GY + 192}" stroke="${C.line}"/>
<text x="${BX}" y="${GY + 2}" font-family="${MONO}" font-size="11" letter-spacing="2" fill="${C.muted}">LANGUAGES · BY BYTES</text>
<g clip-path="url(#bar)">${bar}</g>
${legend}
</svg>`;

fs.mkdirSync(OUT.split('/').slice(0, -1).join('/') || '.', { recursive: true });
fs.writeFileSync(OUT, svg);
console.log(`telemetry: ${total} contributions, ${active} active days, streak ${best}, ${repoCount} repos, langs ${top.map(([n, f]) => n + ' ' + (f * 100).toFixed(1) + '%').join(', ')}`);
