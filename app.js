import {
  dateKey, keyToDate, addDays, daysBetween, parseWeight, validateWeight, round1, round2, formatWeight,
  trendSeries, weeklyChange, goalForecast, streak, bmi, isSuspicious,
  toCSV, toBackupJSON, parseImport, quoteForDay, greeting,
} from './logic.js';
import { QUOTES } from './quotes.js';

// ---------- Storage (on this phone only) ----------
const KEY = 'weighin.v1';
const blank = () => ({ entries: {}, settings: { goal: null, height: null, name: '', accent: 'blue', lastBackup: null } });

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return blank();
    const d = JSON.parse(raw);
    return { entries: d.entries || {}, settings: { ...blank().settings, ...(d.settings || {}) } };
  } catch (err) {
    console.error('Could not read saved data', err);
    return blank();
  }
}
function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch (err) {
    console.error('Could not save', err);
    toast('Could not save on this phone. Is private browsing on?');
    return false;
  }
}

let state = load();
let range = '30';
let showAll = false;

// Ask the browser not to clear our data when space is low.
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// ---------- Helpers ----------
const $ = (sel) => document.querySelector(sel);
const fmt = (n) => (Math.round(n * 10) / 10).toFixed(1);
const signed = (n) => {
  const r = Math.round(n * 10) / 10;
  return (r > 0 ? '+' : r < 0 ? '−' : '±') + fmt(Math.abs(r));
};
const today = () => dateKey();
const prettyDate = (key, opts = { day: 'numeric', month: 'short' }) =>
  keyToDate(key).toLocaleDateString('en-IN', opts);

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}
function msg(el, text, isError = false) {
  el.textContent = text;
  el.classList.toggle('error', isError);
}

// ---------- Log form ----------
const dateInput = $('#date');
const weightInput = $('#weight');

function lastWeight() {
  const keys = Object.keys(state.entries).sort();
  return keys.length ? state.entries[keys[keys.length - 1]] : null;
}

function fillForm(date = today()) {
  dateInput.max = today();
  dateInput.value = date;
  const existing = state.entries[date];
  const isToday = date === today();
  $('#logTitle').textContent = isToday ? "Today's weight" : prettyDate(date, { weekday: 'short', day: 'numeric', month: 'short' });
  if (existing !== undefined) {
    weightInput.value = formatWeight(existing);
    $('#saveBtn').textContent = 'Update';
  } else {
    const last = lastWeight();
    weightInput.value = last !== null ? formatWeight(last) : '';
    $('#saveBtn').textContent = 'Save';
  }
  msg($('#formMsg'), existing !== undefined ? 'Already logged. Change it and tap Update.' : '');
}

dateInput.addEventListener('change', () => {
  if (!dateInput.value || dateInput.value > today()) dateInput.value = today();
  fillForm(dateInput.value);
});

document.querySelectorAll('[data-step]').forEach((btn) =>
  btn.addEventListener('click', () => {
    const cur = parseWeight(weightInput.value);
    const base = Number.isFinite(cur) ? cur : lastWeight() ?? 70;
    weightInput.value = formatWeight(Math.max(0, base + Number(btn.dataset.step)));
  }),
);

$('#logForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const w = parseWeight(weightInput.value);
  const err = validateWeight(w);
  if (err) { msg($('#formMsg'), err, true); return; }
  const date = dateInput.value || today();

  // Typo guard: compare with the trend *without* this day's own reading.
  const others = { ...state.entries };
  delete others[date];
  if (isSuspicious(w, trendSeries(others))) {
    const t = trendSeries(others).at(-1).trend;
    if (!confirm(`${formatWeight(w)} kg is far from your trend of ${fmt(t)} kg. Save it anyway?`)) return;
  }

  const wasThere = state.entries[date] !== undefined;
  state.entries[date] = round2(w);
  if (!persist()) return;
  weightInput.blur();
  render();
  fillForm(today());
  toast(wasThere ? 'Updated' : `Saved ${formatWeight(w)} kg`);
});

// ---------- Stats ----------
function renderStats(series) {
  const n = series.length;
  const s = state.settings;
  const set = (id, text, cls) => { const el = $(id); el.textContent = text; el.className = 'tile-value' + (cls ? ' ' + cls : ''); };

  if (n === 0) {
    set('#trendVal', '–'); set('#weekVal', '–'); set('#startVal', '–');
    $('#trendSub').textContent = 'Log your first weight above';
    $('#weekSub').textContent = 'Needs 8 days of data';
    $('#startSub').textContent = '';
  } else {
    const last = series[n - 1];
    set('#trendVal', `${fmt(last.trend)} kg`);
    const b = bmi(last.trend, s.height);
    $('#trendSub').textContent = b ? `BMI ${b.toFixed(1)} · smoothed, ignores water swings` : 'Smoothed, ignores daily water swings';

    const wk = weeklyChange(series);
    if (wk === null) {
      set('#weekVal', '–');
      const left = 8 - n;
      $('#weekSub').textContent = `${left} more day${left === 1 ? '' : 's'} to unlock`;
    } else {
      set('#weekVal', `${signed(wk)} kg`, wk < -0.05 ? 'down' : wk > 0.05 ? 'up' : '');
      $('#weekSub').textContent = 'trend, last 7 days';
    }

    const first = series[0];
    const total = last.trend - first.trend;
    set('#startVal', `${signed(total)} kg`, total < -0.05 ? 'down' : total > 0.05 ? 'up' : '');
    $('#startSub').textContent = `since ${prettyDate(first.date)}`;
  }

  // Goal
  const goalSub = $('#goalSub');
  if (!Number.isFinite(s.goal)) {
    set('#goalVal', '–');
    goalSub.innerHTML = '<button type="button" class="link" data-action="open-settings">Set a goal</button>';
    return;
  }
  set('#goalVal', `${fmt(s.goal)} kg`);
  if (n === 0) { goalSub.textContent = ''; return; }
  const left = series[n - 1].trend - s.goal;
  const f = goalForecast(series, s.goal, weeklyChange(series));
  if (!f) goalSub.textContent = `${fmt(Math.abs(left))} kg to go`;
  else if (f.status === 'reached') { goalSub.textContent = 'Reached! 🎉'; $('#goalVal').classList.add('down'); }
  else if (f.status === 'eta') goalSub.textContent = `${fmt(Math.abs(left))} kg to go · ~${prettyDate(f.date, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  else if (f.status === 'away') goalSub.textContent = `${fmt(Math.abs(left))} kg to go · trend heading the other way`;
  else goalSub.textContent = `${fmt(Math.abs(left))} kg to go · trend is flat`;
}

// ---------- Chart (hand-drawn SVG, no libraries) ----------
function renderChart(series) {
  const box = $('#chart');
  const W = Math.max(280, Math.round(box.clientWidth || 340));
  const H = 210;
  const pad = { l: 36, r: 8, t: 10, b: 24 };
  const goal = state.settings.goal;

  let data = series;
  if (range !== 'all' && series.length) {
    const from = addDays(series[series.length - 1].date, -(Number(range) - 1));
    data = series.filter((p) => p.date >= from);
  }

  if (data.length < 2) {
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Chart">
      <text class="empty" x="${W / 2}" y="${H / 2}" text-anchor="middle">Your chart appears after 2 weigh-ins</text></svg>`;
    $('#goalKey').hidden = $('#goalKeyText').hidden = true;
    return;
  }

  const vals = [];
  data.forEach((p) => { vals.push(p.trend); if (p.weight !== null) vals.push(p.weight); });
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const showGoal = Number.isFinite(goal) && goal >= lo - 4 && goal <= hi + 4;
  if (showGoal) { lo = Math.min(lo, goal); hi = Math.max(hi, goal); }
  if (hi - lo < 2) { const mid = (hi + lo) / 2; lo = mid - 1; hi = mid + 1; }
  lo = Math.floor(lo - 0.3); hi = Math.ceil(hi + 0.3);

  const first = data[0].date;
  const spanDays = Math.max(1, daysBetween(first, data[data.length - 1].date));
  const x = (d) => pad.l + (daysBetween(first, d) / spanDays) * (W - pad.l - pad.r);
  const y = (v) => pad.t + ((hi - v) / (hi - lo)) * (H - pad.t - pad.b);

  // grid lines with "nice" steps
  const span = hi - lo;
  const step = span <= 4 ? 1 : span <= 10 ? 2 : span <= 25 ? 5 : 10;
  let grid = '';
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
    grid += `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}"/>
      <text class="axis" x="${pad.l - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  }
  // x labels: start, middle, end
  const lbl = (d, anchor) => `<text class="axis" x="${x(d)}" y="${H - 6}" text-anchor="${anchor}">${prettyDate(d)}</text>`;
  const mid = data[Math.floor(data.length / 2)].date;
  const xl = lbl(first, 'start') + (data.length > 6 ? lbl(mid, 'middle') : '') + lbl(data[data.length - 1].date, 'end');

  const r = data.length > 120 ? 1.8 : data.length > 45 ? 2.5 : 3.5;
  const dots = data.filter((p) => p.weight !== null)
    .map((p) => `<circle class="dot" cx="${x(p.date).toFixed(1)}" cy="${y(p.weight).toFixed(1)}" r="${r}"/>`).join('');
  const path = data.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.trend).toFixed(1)}`).join('');
  const goalLine = showGoal ? `<line class="goal" x1="${pad.l}" x2="${W - pad.r}" y1="${y(goal)}" y2="${y(goal)}"/>` : '';

  const last = data[data.length - 1];
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img"
      aria-label="Weight chart: trend ${fmt(data[0].trend)} to ${fmt(last.trend)} kg">
    ${grid}${goalLine}${dots}<path class="trend" d="${path}"/>${xl}
    <circle cx="${x(last.date)}" cy="${y(last.trend)}" r="4.5" fill="var(--accent)" stroke="var(--card)" stroke-width="2"/>
  </svg>`;
  $('#goalKey').hidden = $('#goalKeyText').hidden = !showGoal;
}

document.querySelectorAll('[data-range]').forEach((b) =>
  b.addEventListener('click', () => {
    range = b.dataset.range;
    document.querySelectorAll('[data-range]').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
    renderChart(trendSeries(state.entries));
  }),
);
let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => renderChart(trendSeries(state.entries)), 150);
});

// ---------- History ----------
function renderHistory(series) {
  const list = $('#history');
  const real = series.filter((p) => p.weight !== null).reverse();
  $('#histCount').textContent = real.length ? `· ${real.length} ${real.length === 1 ? 'entry' : 'entries'}` : '';
  if (real.length === 0) {
    list.innerHTML = '<li class="empty-row">No entries yet.</li>';
    $('#moreBtn').hidden = true;
    return;
  }
  const shown = showAll ? real : real.slice(0, 14);
  list.innerHTML = shown.map((p) => {
    const d = p.weight - p.trend;
    const cls = d < -0.05 ? 'down' : d > 0.05 ? 'up' : 'muted';
    return `<li>
      <button type="button" class="row" data-edit="${p.date}">
        <span>${prettyDate(p.date, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
        <span class="w">${formatWeight(p.weight)} kg</span>
        <span class="diff ${cls}" title="vs trend">${signed(d)}</span>
      </button>
      <button type="button" class="del" data-del="${p.date}" aria-label="Delete ${p.date}">×</button>
    </li>`;
  }).join('');
  $('#moreBtn').hidden = real.length <= 14;
  $('#moreBtn').textContent = showAll ? 'Show less' : `Show all ${real.length}`;
}

$('#history').addEventListener('click', (e) => {
  const edit = e.target.closest('[data-edit]');
  const del = e.target.closest('[data-del]');
  if (edit) {
    fillForm(edit.dataset.edit);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    weightInput.focus({ preventScroll: true });
  } else if (del) {
    const d = del.dataset.del;
    if (!confirm(`Delete ${formatWeight(state.entries[d])} kg on ${prettyDate(d)}?`)) return;
    delete state.entries[d];
    persist();
    render();
    fillForm(dateInput.value || today());
    toast('Deleted');
  }
});
$('#moreBtn').addEventListener('click', () => { showAll = !showAll; renderHistory(trendSeries(state.entries)); });

// ---------- Settings ----------
function fillSettings() {
  $('#goal').value = Number.isFinite(state.settings.goal) ? state.settings.goal : '';
  $('#height').value = Number.isFinite(state.settings.height) ? state.settings.height : '';
  $('#name').value = state.settings.name || '';
}
$('#settingsForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const gText = $('#goal').value.trim();
  const hText = $('#height').value.trim();
  const g = gText ? parseWeight(gText) : null;
  const h = hText ? parseWeight(hText) : null;
  if (g !== null && validateWeight(g)) { msg($('#settingsMsg'), 'Goal: ' + validateWeight(g), true); return; }
  if (h !== null && !(h >= 100 && h <= 250)) { msg($('#settingsMsg'), 'Height should be in cm, between 100 and 250', true); return; }
  state.settings.goal = g === null ? null : round2(g);
  state.settings.height = h === null ? null : Math.round(h);
  state.settings.name = $('#name').value.trim().slice(0, 24);
  if (!persist()) return;
  msg($('#settingsMsg'), 'Saved');
  render();
});
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-action="open-settings"]')) {
    const s = $('#settings');
    s.open = true;
    s.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => $('#goal').focus(), 300);
  }
});

// ---------- Backup ----------
async function shareOrDownload(text, filename, type) {
  const blob = new Blob([text], { type });
  const file = new File([blob], filename, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return true;
    } catch (err) {
      if (err && err.name === 'AbortError') return false;
      // fall through to a normal download
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return true;
}

document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action="backup"], [data-action="csv"]');
  if (!btn) return;
  if (Object.keys(state.entries).length === 0) { toast('Nothing to back up yet'); return; }
  const stamp = today();
  if (btn.dataset.action === 'csv') {
    await shareOrDownload(toCSV(state.entries), `weigh-in-${stamp}.csv`, 'text/csv');
    return;
  }
  const ok = await shareOrDownload(
    toBackupJSON({ entries: state.entries, settings: { goal: state.settings.goal, height: state.settings.height, name: state.settings.name, accent: state.settings.accent } }),
    `weigh-in-backup-${stamp}.json`, 'application/json',
  );
  if (ok) {
    state.settings.lastBackup = stamp;
    persist();
    renderBackup();
    toast('Backup saved');
  }
});

$('#importFile').addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const { entries, settings, skipped } = parseImport(await file.text());
    const count = Object.keys(entries).length;
    const existing = Object.keys(state.entries).length;
    const question = existing
      ? `Restore ${count} entries from this file? Days in the file will replace the same days on this phone; your other ${existing} entries stay.`
      : `Restore ${count} entries from this file?`;
    if (!confirm(question)) return;
    state.entries = { ...state.entries, ...entries };
    if (settings) {
      if (Number.isFinite(settings.goal)) state.settings.goal = settings.goal;
      if (Number.isFinite(settings.height)) state.settings.height = settings.height;
      if (typeof settings.name === 'string') state.settings.name = settings.name.slice(0, 24);
      if (settings.accent === 'red' || settings.accent === 'blue') state.settings.accent = settings.accent;
    }
    if (!persist()) return;
    fillSettings();
    render();
    fillForm(today());
    msg($('#backupMsg'), `Restored ${count} ${count === 1 ? 'entry' : 'entries'}${skipped ? ` (${skipped} unreadable rows skipped)` : ''}.`);
  } catch (err) {
    msg($('#backupMsg'), err.message || 'Could not read that file.', true);
  }
});

function renderBackup() {
  const lb = state.settings.lastBackup;
  const n = Object.keys(state.entries).length;
  $('#lastBackup').textContent = lb ? `Last backup: ${prettyDate(lb, { day: 'numeric', month: 'short', year: 'numeric' })}` : 'No backup yet.';
  const stale = !lb || daysBetween(lb, today()) >= 7;
  $('#backupNudge').hidden = !(n >= 5 && stale);
}

// ---------- Render all ----------
function applyAccent() {
  const red = state.settings.accent === 'red';
  if (red) document.documentElement.dataset.accent = 'red';
  else delete document.documentElement.dataset.accent;
  document.querySelectorAll('.swatch').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.accent === (red ? 'red' : 'blue'))));
}
document.querySelectorAll('.swatch').forEach((b) =>
  b.addEventListener('click', () => {
    state.settings.accent = b.dataset.accent;
    persist();
    render();
  }),
);

function renderPersonal() {
  applyAccent();
  $('#hello').textContent = greeting(new Date().getHours(), state.settings.name);
  $('#quote').textContent = quoteForDay(today(), QUOTES);
}

function render() {
  renderPersonal();
  const series = trendSeries(state.entries);
  const st = streak(state.entries, today());
  const chip = $('#streak');
  chip.hidden = st < 2;
  chip.textContent = `🔥 ${st}-day streak`;
  renderStats(series);
  renderChart(series);
  renderHistory(series);
  renderBackup();
}

// Keep "today" correct if the app stays open overnight.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    state = load();
    render();
    if (document.activeElement !== weightInput) fillForm(today());
  }
});

window.addEventListener('error', (e) => console.error('App error:', e.message));

fillSettings();
fillForm(today());
render();

// Offline support
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('Offline mode unavailable', err));
}
