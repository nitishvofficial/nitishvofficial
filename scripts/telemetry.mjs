// Compact dual-theme GitHub telemetry strip built solely from public GitHub data.
// Runs daily in .github/workflows/telemetry.yml. Zero external dependencies (Node 20+).
import fs from 'node:fs';
import path from 'node:path';

const USER = process.env.PROFILE_USER || 'nitishvofficial';
const TOKEN = process.env.GITHUB_TOKEN || '';
const OUT_DIR = process.env.OUT_DIR || 'assets';

const SANS = "'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Helvetica, Arial, sans-serif";
const MONO = "'Cascadia Mono', 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const THEMES = {
  dark: {
    fg: '#E6EDF3',
    sub: '#9AA3AB',
    muted: '#6E7681',
    rule: '#21262D',
    gold: '#E6BF5C',
    goldHi: '#F4D57D',
    doom: '#1E7A36',
    doomHi: '#34B356',
    other: '#484F58',
    levels: ['#161B22', '#173A22', '#1F6A34', '#A37A20', '#E6BF5C'],
  },
  light: {
    fg: '#1F2328',
    sub: '#57606A',
    muted: '#6E7781',
    rule: '#D8DEE4',
    gold: '#9A6700',
    goldHi: '#BF8700',
    doom: '#1A7F37',
    doomHi: '#2DA44E',
    other: '#8C959F',
    levels: ['#EBEDF0', '#ACEEBB', '#4AC26B', '#D4A72C', '#9A6700'],
  },
};

const headers = {
  'User-Agent': 'profile-telemetry',
  Accept: 'application/vnd.github+json',
  ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
};

async function fetchContributions() {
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

async function fetchRepos() {
  const list = await (await fetch(`https://api.github.com/users/${USER}/repos?per_page=100&type=owner`, { headers })).json();
  if (!Array.isArray(list)) throw new Error('Unexpected GitHub API response');
  const own = list.filter((r) => !r.fork && r.name.toLowerCase() !== USER.toLowerCase());
  const bytes = new Map();
  for (const r of own) {
    const langs = await (await fetch(r.languages_url, { headers })).json();
    for (const [k, v] of Object.entries(langs)) bytes.set(k, (bytes.get(k) || 0) + v);
  }
  return { count: own.length, bytes };
}

function render(themeName, data) {
  const t = THEMES[themeName];
  const { days, total, active, best, repoCount, top, updated } = data;
  const W = 1200;
  const H = 178;

  // Compact 53-week grid on the left (transparent background so it sits seamlessly on GitHub)
  const CELL = 10.5;
  const GAP = 3;
  const GX = 0;
  const GY = 42;
  const first = days[0] ? new Date(days[0].date + 'T00:00:00Z').getUTCDay() : 0;

  let grid = '';
  let monthLabels = '';
  let lastMonth = -1;
  let lastLabelX = -999;
  days.forEach((d, i) => {
    const idx = i + first;
    const col = Math.floor(idx / 7);
    const row = idx % 7;
    const x = GX + col * (CELL + GAP);
    const y = GY + row * (CELL + GAP);
    grid += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${CELL}" height="${CELL}" rx="2" fill="${t.levels[Math.min(4, d.level)]}"><title>${d.date}: ${d.count}</title></rect>`;
    const m = new Date(d.date + 'T00:00:00Z').getUTCMonth();
    if (row === 0 && m !== lastMonth && col < 51 && x - lastLabelX >= 30) {
      lastMonth = m;
      lastLabelX = x;
      monthLabels += `<text x="${x.toFixed(1)}" y="${GY - 9}" font-family="${MONO}" font-size="9.5" fill="${t.muted}">${MONTHS[m]}</text>`;
    }
  });

  // Calm single-line stats directly beneath heatmap (no giant glowing box)
  const summaryY = GY + 7 * (CELL + GAP) + 22;
  const statLine = [
    [String(total.toLocaleString('en-US')), 'contributions (12m)'],
    [String(active), 'active days'],
    [`${best}d`, 'longest streak'],
    [String(repoCount), 'public repos'],
  ];
  let sx = 0;
  let statsSvg = '';
  for (const [val, label] of statLine) {
    statsSvg += `<text x="${sx}" y="${summaryY}" font-family="${MONO}" font-size="11.5" fill="${t.sub}"><tspan font-weight="600" fill="${t.fg}">${esc(val)}</tspan> ${esc(label)}</text>`;
    sx += val.length * 7.2 + label.length * 6.9 + 26;
  }

  // Right column: Language breakdown bar + clean compact 2-column legend
  const DX = 758;
  const LX = 788;
  const LW = W - LX;
  const palette = [t.gold, t.doomHi, t.goldHi, t.doom, t.other];

  let bx = LX;
  let barSvg = '';
  let legendSvg = '';
  top.forEach(([name, frac], i) => {
    const segW = Math.max(3, frac * LW);
    barSvg += `<rect x="${bx.toFixed(1)}" y="${GY + 10}" width="${segW.toFixed(1)}" height="9" fill="${palette[i] || t.other}"/>`;
    bx += segW;

    const col = i % 2;
    const row = Math.floor(i / 2);
    const colW = (LW - 28) / 2;
    const lx = LX + col * (colW + 28);
    const ly = GY + 46 + row * 24;
    legendSvg += `<circle cx="${lx + 4}" cy="${ly - 4}" r="3.5" fill="${palette[i] || t.other}"/>` +
      `<text x="${lx + 14}" y="${ly}" font-family="${SANS}" font-size="12.5" fill="${t.fg}">${esc(name)}</text>` +
      `<text x="${lx + colW}" y="${ly}" text-anchor="end" font-family="${MONO}" font-size="11" fill="${t.muted}">${(frac * 100).toFixed(1)}%</text>`;
  });

  const alt = `Public GitHub activity for ${USER}: ${total} contributions, ${active} active days, ${best}-day longest streak, ${repoCount} owned public repositories. Top languages by bytes: ${top.map(([n, f]) => `${n} ${(f * 100).toFixed(1)}%`).join(', ')}.`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(alt)}">
  <defs>
    <clipPath id="langbar-${themeName}">
      <rect x="${LX}" y="${GY + 10}" width="${LW}" height="9" rx="4.5"/>
    </clipPath>
  </defs>

  <text x="0" y="16" font-family="${MONO}" font-size="10.5" letter-spacing="1.8" fill="${t.muted}">CONTRIBUTION ACTIVITY</text>
  <text x="${DX - 26}" y="16" text-anchor="end" font-family="${MONO}" font-size="9.5" letter-spacing="1" fill="${t.muted}">UPDATED ${updated}</text>

  ${monthLabels}
  ${grid}
  ${statsSvg}

  <line x1="${DX}" y1="12" x2="${DX}" y2="${H - 18}" stroke="${t.rule}" stroke-width="1"/>

  <text x="${LX}" y="16" font-family="${MONO}" font-size="10.5" letter-spacing="1.8" fill="${t.muted}">LANGUAGES · BY BYTES</text>
  <g clip-path="url(#langbar-${themeName})">
    ${barSvg}
  </g>
  ${legendSvg}
  <text x="${LX}" y="${summaryY}" font-family="${MONO}" font-size="10" fill="${t.muted}">Public non-fork repositories · refreshed daily</text>
</svg>`;
}

const days = await fetchContributions();
const { count: repoCount, bytes } = await fetchRepos();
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

const data = { days, total, active, best, repoCount, top, updated: new Date().toISOString().slice(0, 10) };

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, 'telemetry-dark.svg'), render('dark', data), 'utf8');
fs.writeFileSync(path.join(OUT_DIR, 'telemetry-light.svg'), render('light', data), 'utf8');
console.log(`telemetry updated: ${total} contribs, ${active} active, ${best}d streak, ${repoCount} repos | ${top.map(([n, f]) => `${n} ${(f * 100).toFixed(1)}%`).join(', ')}`);
