// Renders the profile stats strip (light and dark SVG) from the GitHub API.
// Usage: GH_TOKEN=<token> node scripts/stats.mjs <login> [outDir]
import { mkdirSync, writeFileSync } from 'node:fs';

const login = process.argv[2];
const outDir = process.argv[3] ?? 'dist';
const token = process.env.GH_TOKEN;
if (!login || !token) {
  console.error('usage: GH_TOKEN=<token> node scripts/stats.mjs <login> [outDir]');
  process.exit(1);
}

const headers = { Authorization: 'Bearer ' + token, 'User-Agent': 'profile-stats', Accept: 'application/vnd.github+json' };

async function graphql(query) {
  const res = await fetch('https://api.github.com/graphql', { method: 'POST', headers, body: JSON.stringify({ query }) });
  const body = await res.json();
  if (!res.ok || body.errors) throw new Error('GraphQL failed: ' + JSON.stringify(body.errors ?? body));
  return body.data;
}

async function searchCount(q) {
  const res = await fetch('https://api.github.com/search/issues?per_page=1&q=' + encodeURIComponent(q), { headers });
  const body = await res.json();
  if (!res.ok) throw new Error('search failed (' + res.status + '): ' + body.message);
  return body.total_count;
}

function renderStats(d, dark) {
    const n = (x) => (x.toLocaleString("en-US"));
    const fg = dark ? "#f0f6fc" : "#1f2328", mu = dark ? "#9198a1" : "#59636e";
    const ramp = dark ? ["#21262d", "#0c2d48", "#11497a", "#2f81d4", "#79c0ff"] : ["#eef0f3", "#cfe8ff", "#9ccfff", "#5aaef7", "#1f78d1"];
    const W = 840, H = 196, font = "-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Helvetica,Arial,sans-serif";
    const cols = [
      [n(d.contributions), "contributions", "~" + Math.round(d.contributions / d.days) + " a day"],
      [n(d.merged), "pull requests merged", (d.opened ? Math.round(100 * d.merged / d.opened) + "% of " + n(d.opened) + " opened" : "none opened yet")],
      [n(d.reviewed), "pull requests reviewed", "written by other people"],
      [d.bestStreak + " days", "in a row with contributions", n(d.peak) + " on the busiest day"]
    ];
    const cw = W / cols.length;
    const stat = cols.map(([v, l, s], i) => ('<g transform="translate(' + i * cw + ',0)"><text y="62" font-size="32" font-weight="600" fill="' + fg + '">' + v + '</text><text y="86" font-size="13" fill="' + fg + '">' + l + '</text><text y="104" font-size="12" fill="' + mu + '">' + s + "</text></g>")).join("");
    const wk = d.weeks, max = Math.max(1, ...wk), bw = W / wk.length, top = 126, bh = 44;
    const nz = wk.filter((x) => (x > 0)).sort((a, b) => (a - b)), q = (p) => (nz.length ? nz[Math.floor(p * (nz.length - 1))] : 0);
    const lvl = (x) => (x === 0 ? 0 : x <= q(0.25) ? 1 : x <= q(0.5) ? 2 : x <= q(0.75) ? 3 : 4);
    const bars = wk.map((x, i) => {
      const h = x ? Math.max(3, bh * x / max) : 2;
      return '<rect x="' + (i * bw + 1).toFixed(1) + '" y="' + (top + bh - h).toFixed(1) + '" width="' + (bw - 2).toFixed(1) + '" height="' + h.toFixed(1) + '" rx="1.5" fill="' + ramp[lvl(x)] + '"/>';
    }).join("");
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '" font-family="' + font + '" role="img" aria-label="' + n(d.contributions) + " contributions, " + n(d.merged) + " pull requests merged, " + n(d.reviewed) + " reviewed, best streak " + d.bestStreak + ' days, in the last 12 months">' + '<text y="18" font-size="11" letter-spacing="1.2" fill="' + mu + '">LAST 12 MONTHS · PUBLIC AND PRIVATE WORK</text>' + stat + bars + '<text y="' + (H - 4) + '" font-size="11" fill="' + mu + '">Contributions per week, ' + d.from + " – " + d.to + "</text>" + '<text x="' + W + '" y="' + (H - 4) + '" font-size="11" fill="' + mu + '" text-anchor="end">Updated ' + d.updated + "</text></svg>";
  }

const data = await graphql('query{user(login:"' + login + '"){contributionsCollection{contributionCalendar{weeks{contributionDays{date contributionCount}}}}}}');
const days = data.user.contributionsCollection.contributionCalendar.weeks.flatMap(w => w.contributionDays);
const counts = days.map(d => d.contributionCount);
const since = days[0].date;

let run = 0, bestStreak = 0;
for (const c of counts) { run = c > 0 ? run + 1 : 0; bestStreak = Math.max(bestStreak, run); }

// Whole weeks counted back from today, so the last bar is always the latest 7 days.
const skip = counts.length % 7;
const tail = counts.slice(skip);
const weeks = Array.from({ length: tail.length / 7 }, (_, i) => tail.slice(i * 7, i * 7 + 7).reduce((a, b) => a + b, 0));

const [opened, merged, reviewed] = await Promise.all([
  searchCount('author:' + login + ' is:pr created:>=' + since),
  searchCount('author:' + login + ' is:pr is:merged merged:>=' + since),
  searchCount('reviewed-by:' + login + ' is:pr -author:' + login + ' created:>=' + since),
]);

const month = iso => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const stats = {
  contributions: counts.reduce((a, b) => a + b, 0),
  days: counts.length,
  merged, opened, reviewed, bestStreak,
  peak: Math.max(...counts),
  weeks,
  from: month(days[skip].date),
  to: month(days.at(-1).date),
  updated: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }),
};

mkdirSync(outDir, { recursive: true });
writeFileSync(outDir + '/stats-light.svg', renderStats(stats, false));
writeFileSync(outDir + '/stats-dark.svg', renderStats(stats, true));
console.log(JSON.stringify({ ...stats, weeks: weeks.length + ' weeks' }));
