// Progress chart designs (SVG, no libraries). Colours come from CSS variables.
import { addDays, daysBetween, keyToDate } from './logic.js';

const fmt = (n) => (Math.round(n * 10) / 10).toFixed(1);
const signed = (n) => {
  const r = Math.round(n * 10) / 10;
  return (r > 0 ? '+' : r < 0 ? '−' : '±') + fmt(Math.abs(r));
};
const short = (key) => keyToDate(key).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

export function sliceRange(series, range) {
  if (range === 'all' || !series.length) return series;
  const from = addDays(series[series.length - 1].date, -(Number(range) - 1));
  return series.filter((p) => p.date >= from);
}

/** Monday-start weeks: average of real weigh-ins, and change vs the previous week that had data. */
export function weeklyStats(series) {
  const weeks = new Map();
  for (const p of series) {
    if (p.weight === null) continue;
    const d = keyToDate(p.date);
    const monday = addDays(p.date, -((d.getDay() + 6) % 7));
    if (!weeks.has(monday)) weeks.set(monday, []);
    weeks.get(monday).push(p.weight);
  }
  const out = [];
  for (const [start, ws] of [...weeks.entries()].sort()) {
    const avg = ws.reduce((a, b) => a + b, 0) / ws.length;
    const prev = out[out.length - 1];
    out.push({ start, avg, count: ws.length, change: prev ? avg - prev.avg : null });
  }
  return out;
}

function niceDomain(vals, goal) {
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const showGoal = Number.isFinite(goal) && goal >= lo - 4 && goal <= hi + 4;
  if (showGoal) { lo = Math.min(lo, goal); hi = Math.max(hi, goal); }
  if (hi - lo < 2) { const m = (hi + lo) / 2; lo = m - 1; hi = m + 1; }
  return { lo: Math.floor(lo - 0.3), hi: Math.ceil(hi + 0.3), showGoal };
}

/**
 * "Glow" line: trend as a bold line with a soft gradient fill, faint daily dots,
 * labelled goal line, value pill at the end. Optional tap-to-inspect.
 */
export function renderGlow(box, series, { range = '30', goal = null, inspect = false, uid = 'g' } = {}) {
  const W = Math.max(280, Math.round(box.clientWidth || 340));
  const H = 220;
  const pad = { l: 8, r: 52, t: 16, b: 26 };
  const data = sliceRange(series, range);
  if (data.length < 2) {
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}"><text class="empty" x="${W / 2}" y="${H / 2}" text-anchor="middle">Your chart appears after 2 weigh-ins</text></svg>`;
    return;
  }
  const vals = [];
  data.forEach((p) => { vals.push(p.trend); if (p.weight !== null) vals.push(p.weight); });
  const { lo, hi, showGoal } = niceDomain(vals, goal);
  const first = data[0].date;
  const span = Math.max(1, daysBetween(first, data[data.length - 1].date));
  const x = (d) => pad.l + (daysBetween(first, d) / span) * (W - pad.l - pad.r);
  const y = (v) => pad.t + ((hi - v) / (hi - lo)) * (H - pad.t - pad.b);

  const step = hi - lo <= 4 ? 1 : hi - lo <= 10 ? 2 : 5;
  let grid = '';
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
    grid += `<line class="grid soft" x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}"/>
      <text class="axis" x="${W - pad.r + 8}" y="${y(v) + 4}">${v}</text>`;
  }
  const pts = data.map((p) => [x(p.date), y(p.trend)]);
  const line = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join('');
  const area = `${line}L${pts[pts.length - 1][0].toFixed(1)},${H - pad.b}L${pts[0][0].toFixed(1)},${H - pad.b}Z`;
  const r = data.length > 120 ? 1.6 : data.length > 45 ? 2.2 : 3;
  const dots = data.filter((p) => p.weight !== null)
    .map((p) => `<circle class="dot faint" cx="${x(p.date).toFixed(1)}" cy="${y(p.weight).toFixed(1)}" r="${r}"/>`).join('');
  const goalLine = showGoal
    ? `<line class="goal" x1="${pad.l}" x2="${W - pad.r}" y1="${y(goal)}" y2="${y(goal)}"/>
       <text class="goal-label" x="${pad.l + 4}" y="${y(goal) - 6}">Goal ${fmt(goal)}</text>`
    : '';
  const last = data[data.length - 1];
  const lx = x(last.date), ly = y(last.trend);
  const pill = `<g class="pill"><rect x="${W - pad.r + 2}" y="${ly - 11}" width="${pad.r - 4}" height="22" rx="11"/>
    <text x="${W - pad.r / 2}" y="${ly + 4}" text-anchor="middle">${fmt(last.trend)}</text></g>`;
  const mid = data[Math.floor(data.length / 2)].date;
  const xl = `<text class="axis" x="${pad.l}" y="${H - 6}">${short(first)}</text>
    <text class="axis" x="${x(mid)}" y="${H - 6}" text-anchor="middle">${short(mid)}</text>
    <text class="axis" x="${W - pad.r}" y="${H - 6}" text-anchor="end">${short(last.date)}</text>`;

  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Trend from ${fmt(data[0].trend)} to ${fmt(last.trend)} kg">
    <defs><linearGradient id="fill-${uid}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="var(--accent)" stop-opacity=".35"/>
      <stop offset="100%" stop-color="var(--accent)" stop-opacity="0"/>
    </linearGradient></defs>
    ${grid}<path d="${area}" fill="url(#fill-${uid})"/>${goalLine}${dots}
    <path class="trend glow" d="${line}"/>
    <circle cx="${lx}" cy="${ly}" r="9" class="halo"/><circle cx="${lx}" cy="${ly}" r="4.5" class="end"/>
    ${pill}${xl}
    <g class="cursor" visibility="hidden"><line class="cross" y1="${pad.t}" y2="${H - pad.b}"/><circle r="5" class="end"/></g>
  </svg>${inspect ? '<div class="tip" hidden></div>' : ''}`;

  if (!inspect) return;
  const svg = box.querySelector('svg');
  const cur = svg.querySelector('.cursor');
  const tip = box.querySelector('.tip');
  const show = (clientX) => {
    const rect = svg.getBoundingClientRect();
    const sx = ((clientX - rect.left) / rect.width) * W;
    let best = data[0], bd = Infinity;
    for (const p of data) { const dd = Math.abs(x(p.date) - sx); if (dd < bd) { bd = dd; best = p; } }
    const px = x(best.date), py = y(best.trend);
    cur.setAttribute('visibility', 'visible');
    cur.querySelector('line').setAttribute('x1', px); cur.querySelector('line').setAttribute('x2', px);
    cur.querySelector('circle').setAttribute('cx', px); cur.querySelector('circle').setAttribute('cy', py);
    const day = keyToDate(best.date).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
    tip.innerHTML = `<b>${day}</b><span>${best.weight !== null ? `Scale ${best.weight.toFixed(2).replace(/0$/, '')} kg · ` : 'No weigh-in · '}Trend ${fmt(best.trend)} kg</span>`;
    tip.hidden = false;
    const half = tip.offsetWidth / 2 + 2;
    const left = Math.min(Math.max((px / W) * rect.width, half), rect.width - half);
    tip.style.left = `${left}px`;
  };
  svg.addEventListener('pointerdown', (e) => { show(e.clientX); svg.setPointerCapture(e.pointerId); });
  svg.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'mouse') show(e.clientX); });
  svg.addEventListener('pointerleave', () => { cur.setAttribute('visibility', 'hidden'); tip.hidden = true; });
  box._inspect = show; // used by the samples page to stage a screenshot
}

/** Weekly bars: average weight per week, with the change vs the previous week on top. */
export function renderWeekly(box, series, { weeks = 8 } = {}) {
  const W = Math.max(280, Math.round(box.clientWidth || 340));
  const H = 220;
  const pad = { l: 4, r: 4, t: 26, b: 26 };
  const all = weeklyStats(series);
  const data = all.slice(-weeks);
  if (data.length < 2) {
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}"><text class="empty" x="${W / 2}" y="${H / 2}" text-anchor="middle">Weekly bars appear after 2 weeks</text></svg>`;
    return;
  }
  const avgs = data.map((w) => w.avg);
  const lo = Math.floor(Math.min(...avgs) - 0.6), hi = Math.ceil(Math.max(...avgs) + 0.2);
  const slot = (W - pad.l - pad.r) / data.length;
  const bw = Math.min(30, slot * 0.6);
  const y = (v) => pad.t + ((hi - v) / (hi - lo)) * (H - pad.t - pad.b);
  const bars = data.map((w, i) => {
    const cx = pad.l + slot * i + slot / 2;
    const top = y(w.avg);
    const c = w.change;
    const cls = c === null ? '' : c < -0.05 ? 'down' : c > 0.05 ? 'up' : '';
    const isLast = i === data.length - 1;
    return `<rect class="bar ${isLast ? 'bar-now' : ''}" x="${(cx - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${(H - pad.b - top).toFixed(1)}" rx="7"/>
      <text class="bar-val" x="${cx}" y="${top + 16}" text-anchor="middle">${fmt(w.avg)}</text>
      ${c === null ? '' : `<text class="bar-chg ${cls}" x="${cx}" y="${top - 8}" text-anchor="middle">${signed(c)}</text>`}
      <text class="axis wk" x="${cx}" y="${H - 8}" text-anchor="middle">${short(w.start)}</text>`;
  }).join('');
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Weekly average weight">${bars}</svg>`;
}
