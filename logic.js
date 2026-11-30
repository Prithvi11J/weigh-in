// Pure functions: all the numbers and rules of the app live here (no DOM, no storage).
// Tested with `node --test` in tests/logic.test.js.

export const ALPHA = 0.1;          // Hacker's Diet smoothing: trend moves 10% toward each new reading
export const MIN_KG = 20;
export const MAX_KG = 300;
export const SUSPICIOUS_JUMP_KG = 3; // ask "are you sure?" when a reading is this far from the trend
const DAY_MS = 86400000;

/** Local-date key "YYYY-MM-DD" (never toISOString, which is UTC and shifts India's early mornings). */
export function dateKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Parse a key back to a Date at local midnight. */
export function keyToDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Whole days between two keys (b - a). Uses UTC to dodge daylight-saving quirks. */
export function daysBetween(a, b) {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / DAY_MS);
}

export function addDays(key, n) {
  const d = keyToDate(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

export function isValidKey(key) {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  return dateKey(keyToDate(key)) === key;
}

/** "78,4" or " 78.4 kg" -> 78.4 ; returns NaN when not a number. */
export function parseWeight(text) {
  if (typeof text === 'number') return text;
  const cleaned = String(text ?? '').trim().replace(',', '.').replace(/\s*kg$/i, '');
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return NaN;
  return Number(cleaned);
}

/** Returns an error message, or null when the weight is acceptable. */
export function validateWeight(w) {
  if (!Number.isFinite(w)) return 'Please enter a number, like 72.4';
  if (w < MIN_KG || w > MAX_KG) return `Weight should be between ${MIN_KG} and ${MAX_KG} kg`;
  return null;
}

export function round1(n) {
  return Math.round(n * 10) / 10;
}

/** Scales often show 0.05 kg steps (e.g. 64.35), so readings keep 2 decimals. */
export function round2(n) {
  return Math.round(n * 100) / 100;
}

/** 64.35 -> "64.35", 70.1 -> "70.1", 70 -> "70.0" */
export function formatWeight(n) {
  const two = round2(n).toFixed(2);
  return two.endsWith('0') ? two.slice(0, -1) : two;
}

/** entries: { 'YYYY-MM-DD': kg } -> sorted array [{date, weight}] */
export function sortedEntries(entries) {
  return Object.keys(entries || {})
    .filter(isValidKey)
    .sort()
    .map((date) => ({ date, weight: Number(entries[date]) }))
    .filter((e) => Number.isFinite(e.weight));
}

/**
 * Daily trend series from the first to the last entry.
 * Missing days are filled by straight-line interpolation (as in The Hacker's Diet),
 * so a skipped day neither freezes nor jerks the trend.
 * Returns [{date, weight|null, trend}] — weight is null on filled days.
 */
export function trendSeries(entries, alpha = ALPHA) {
  const list = sortedEntries(entries);
  if (list.length === 0) return [];
  const out = [];
  let trend = list[0].weight;
  for (let i = 0; i < list.length; i++) {
    const cur = list[i];
    if (i > 0) {
      const prev = list[i - 1];
      const gap = daysBetween(prev.date, cur.date);
      for (let g = 1; g < gap; g++) {
        const filled = prev.weight + ((cur.weight - prev.weight) * g) / gap;
        trend += alpha * (filled - trend);
        out.push({ date: addDays(prev.date, g), weight: null, trend });
      }
      trend += alpha * (cur.weight - trend);
    }
    out.push({ date: cur.date, weight: cur.weight, trend });
  }
  return out;
}

/** Trend change over the last 7 days (kg per week). null until there are 8+ days of history. */
export function weeklyChange(series) {
  if (series.length < 8) return null;
  return series[series.length - 1].trend - series[series.length - 8].trend;
}

/**
 * Goal forecast.
 * Returns {status:'reached'} | {status:'away'} | {status:'flat'} | {status:'eta', days, date} | null
 */
export function goalForecast(series, goal, perWeek) {
  if (!Number.isFinite(goal) || series.length === 0) return null;
  const last = series[series.length - 1];
  const remaining = last.trend - goal;                 // + means need to lose
  if (Math.abs(remaining) < 0.1) return { status: 'reached' };
  if (perWeek === null) return null;
  const perDay = perWeek / 7;
  if (Math.abs(perWeek) < 0.05) return { status: 'flat' };
  if (Math.sign(perDay) === Math.sign(remaining)) return { status: 'away' };
  const days = Math.ceil(Math.abs(remaining / perDay));
  if (days > 3650) return { status: 'flat' };
  return { status: 'eta', days, date: addDays(last.date, days) };
}

/** Consecutive logged days ending today (or yesterday, so the streak isn't "lost" before you weigh in). */
export function streak(entries, today = dateKey()) {
  let day = entries[today] !== undefined ? today : addDays(today, -1);
  let n = 0;
  while (entries[day] !== undefined) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

export function bmi(weight, heightCm) {
  if (!Number.isFinite(weight) || !Number.isFinite(heightCm) || heightCm < 100 || heightCm > 250) return null;
  const m = heightCm / 100;
  return weight / (m * m);
}

/** Is this reading far from where the trend says it should be? (catches 7.5 typed for 75) */
export function isSuspicious(weight, series) {
  if (series.length === 0) return false;
  return Math.abs(weight - series[series.length - 1].trend) > SUSPICIOUS_JUMP_KG;
}

// ---------- Backup ----------

export function toCSV(entries) {
  const rows = sortedEntries(entries).map((e) => `${e.date},${e.weight}`);
  return ['date,weight_kg', ...rows].join('\n') + '\n';
}

export function toBackupJSON(data) {
  return JSON.stringify({ app: 'weight-tracker', version: 1, exportedAt: new Date().toISOString(), ...data }, null, 2);
}

/**
 * Parse a backup file (JSON from this app, or CSV with date,weight).
 * Returns {entries, settings?, skipped} or throws an Error with a friendly message.
 */
export function parseImport(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) throw new Error('The file is empty.');
  if (trimmed.startsWith('PK')) throw new Error('This is an Excel (.xlsx) file. Please pick the original .csv file instead.');
  let raw = {};
  let settings;
  if (trimmed.startsWith('{')) {
    let obj;
    try { obj = JSON.parse(trimmed); } catch { throw new Error('This is not a valid backup file.'); }
    if (!obj || typeof obj.entries !== 'object') throw new Error('This file has no weight entries.');
    raw = obj.entries;
    if (obj.settings && typeof obj.settings === 'object') settings = obj.settings;
  } else {
    for (const line of trimmed.split(/\r?\n/)) {
      const [d, w] = line.split(/[,;\t]/).map((s) => s && s.trim().replace(/^"|"$/g, ''));
      if (d) raw[d] = w;
    }
  }
  const entries = {};
  let skipped = 0;
  for (const [date, value] of Object.entries(raw)) {
    const w = parseWeight(value);
    if (isValidKey(date) && validateWeight(w) === null) entries[date] = round2(w);
    else if (date !== 'date') skipped++;
  }
  if (Object.keys(entries).length === 0) throw new Error('No valid weight entries found in this file.');
  return { entries, settings, skipped };
}

// ---------- Personal touches ----------

/** Same line all day, a different one each day, cycling through the whole list. */
export function quoteForDay(key, list) {
  if (!list || list.length === 0) return '';
  const days = daysBetween('2026-01-01', key);
  return list[((days % list.length) + list.length) % list.length];
}

export function greeting(hour, name) {
  const part = hour < 5 ? 'Up early' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const n = String(name || '').trim();
  return n ? `${part}, ${n}` : part;
}
