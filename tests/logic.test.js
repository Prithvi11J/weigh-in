import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  dateKey, daysBetween, addDays, isValidKey, parseWeight, validateWeight,
  trendSeries, weeklyChange, goalForecast, streak, bmi, isSuspicious,
  toCSV, parseImport, round1,
} from '../logic.js';

// All weights below are synthetic test data.

test('dateKey uses the local date, not UTC (5 a.m. in India stays today)', () => {
  const early = new Date(2026, 10, 30, 5, 0, 0); // 30 Nov, 05:00 local
  assert.equal(dateKey(early), '2026-11-30');
});

test('date helpers', () => {
  assert.equal(daysBetween('2026-11-28', '2026-12-02'), 4);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2024-03-01', -1), '2024-02-29');
  assert.ok(isValidKey('2026-02-28'));
  assert.ok(!isValidKey('2026-02-30'));
  assert.ok(!isValidKey('30-11-2026'));
});

test('parseWeight accepts comma decimals and a kg suffix', () => {
  assert.equal(parseWeight('72,4'), 72.4);
  assert.equal(parseWeight(' 72.4 kg'), 72.4);
  assert.ok(Number.isNaN(parseWeight('abc')));
  assert.ok(Number.isNaN(parseWeight('')));
});

test('validateWeight rejects impossible values', () => {
  assert.equal(validateWeight(72.4), null);
  assert.match(validateWeight(7.5), /between/);
  assert.match(validateWeight(NaN), /number/);
});

test('trend starts at the first reading and moves 10% toward each new one', () => {
  const s = trendSeries({ '2026-11-01': 80, '2026-11-02': 70 });
  assert.equal(s[0].trend, 80);
  assert.equal(round1(s[1].trend), 79);
});

test('trend fills gap days by interpolation', () => {
  const s = trendSeries({ '2026-11-01': 80, '2026-11-04': 77 });
  assert.equal(s.length, 4);
  assert.equal(s[1].weight, null);
  // filled 79, 78, then real 77
  const t1 = 80 + 0.1 * (79 - 80);
  const t2 = t1 + 0.1 * (78 - t1);
  const t3 = t2 + 0.1 * (77 - t2);
  assert.ok(Math.abs(s[3].trend - t3) < 1e-9);
});

test('trend ignores day-to-day water swings', () => {
  const entries = {};
  for (let i = 0; i < 30; i++) entries[addDays('2026-11-01', i)] = i % 2 ? 76 : 74; // ±1 kg zig-zag
  const s = trendSeries(entries);
  assert.ok(Math.abs(s.at(-1).trend - 75) < 0.6);
});

test('weeklyChange needs 8 days and measures the trend over 7', () => {
  const entries = {};
  for (let i = 0; i < 7; i++) entries[addDays('2026-11-01', i)] = 80;
  assert.equal(weeklyChange(trendSeries(entries)), null);
  for (let i = 0; i < 60; i++) entries[addDays('2026-11-01', i)] = 80 - i * 0.1; // losing 0.7 kg/week
  const wk = weeklyChange(trendSeries(entries));
  assert.ok(wk < -0.6 && wk > -0.8, `got ${wk}`);
});

test('goalForecast', () => {
  const entries = {};
  for (let i = 0; i < 60; i++) entries[addDays('2026-10-01', i)] = 80 - i * 0.1;
  const s = trendSeries(entries);
  const wk = weeklyChange(s);
  const f = goalForecast(s, 70, wk);
  assert.equal(f.status, 'eta');
  assert.ok(f.days > 0);
  assert.equal(goalForecast(s, 85, wk).status, 'away');
  assert.equal(goalForecast(s, round1(s.at(-1).trend), wk).status, 'reached');
  assert.equal(goalForecast(s, 70, 0.01).status, 'flat');
  assert.equal(goalForecast(s, NaN, wk), null);
});

test('streak counts back from today, or from yesterday before today is logged', () => {
  const e = { '2026-11-28': 80, '2026-11-29': 80, '2026-11-30': 80, '2026-11-26': 80 };
  assert.equal(streak(e, '2026-11-30'), 3);
  assert.equal(streak(e, '2026-12-01'), 3);
  assert.equal(streak(e, '2026-12-02'), 0);
});

test('bmi', () => {
  assert.equal(round1(bmi(70, 175)), 22.9);
  assert.equal(bmi(70, 0), null);
});

test('isSuspicious catches typos like 7.5 for 75', () => {
  const s = trendSeries({ '2026-11-01': 75 });
  assert.ok(isSuspicious(71, s));
  assert.ok(!isSuspicious(74.2, s));
  assert.ok(!isSuspicious(50, []));
});

test('CSV export and import round-trip', () => {
  const entries = { '2026-11-02': 79.5, '2026-11-01': 80 };
  const csv = toCSV(entries);
  assert.equal(csv, 'date,weight_kg\n2026-11-01,80\n2026-11-02,79.5\n');
  assert.deepEqual(parseImport(csv).entries, { '2026-11-01': 80, '2026-11-02': 79.5 });
});

test('JSON import keeps settings and skips bad rows', () => {
  const json = JSON.stringify({ entries: { '2026-11-01': 80, 'bad': 70, '2026-11-02': 5 }, settings: { goal: 72 } });
  const r = parseImport(json);
  assert.deepEqual(r.entries, { '2026-11-01': 80 });
  assert.equal(r.skipped, 2);
  assert.equal(r.settings.goal, 72);
});

test('import gives friendly errors', () => {
  assert.throws(() => parseImport(''), /empty/);
  assert.throws(() => parseImport('{oops'), /not a valid/);
  assert.throws(() => parseImport('hello,world'), /No valid/);
  assert.throws(() => parseImport('PKxlsx'), /Excel/);
});

test('2-decimal scale readings are kept and shown', async () => {
  const { formatWeight } = await import('../logic.js');
  assert.deepEqual(parseImport('2026-08-10,70.15\n2026-08-11,70.10').entries, { '2026-08-10': 70.15, '2026-08-11': 70.1 });
  assert.equal(formatWeight(70.15), '70.15');
  assert.equal(formatWeight(70.1), '70.1');
  assert.equal(formatWeight(70), '70.0');
});

test('daily quote is the same all day and changes the next day', async () => {
  const { quoteForDay } = await import('../logic.js');
  const { QUOTES } = await import('../quotes.js');
  assert.ok(QUOTES.length >= 30);
  assert.equal(quoteForDay('2026-12-01', QUOTES), quoteForDay('2026-12-01', QUOTES));
  assert.notEqual(quoteForDay('2026-12-01', QUOTES), quoteForDay('2026-12-02', QUOTES));
  assert.equal(quoteForDay('2025-06-01', ['a', 'b', 'c']).length, 1); // dates before the anchor still work
  assert.equal(quoteForDay('2026-12-01', []), '');
});

test('greeting by time of day, with optional name', async () => {
  const { greeting } = await import('../logic.js');
  assert.equal(greeting(7, 'Sam'), 'Good morning, Sam');
  assert.equal(greeting(14, ''), 'Good afternoon');
  assert.equal(greeting(20, '  '), 'Good evening');
  assert.equal(greeting(4, 'Sam'), 'Up early, Sam');
});

test('weeklyStats groups by Monday-start week', async () => {
  const { weeklyStats } = await import('../charts.js');
  const s = trendSeries({ '2026-11-23': 70, '2026-11-29': 72, '2026-11-30': 71 }); // Mon, Sun, Mon
  const w = weeklyStats(s);
  assert.equal(w.length, 2);
  assert.equal(w[0].start, '2026-11-23');
  assert.equal(w[0].avg, 71);
  assert.equal(w[1].change, 0);
});
