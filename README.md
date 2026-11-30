# Weigh-in

A simple daily weight tracker for your phone. Step on the scale each morning, type the number, tap **Save**. That's it.

**Live:** https://prithvi11j.github.io/weigh-in/

## Why the "trend weight"?
Your weight jumps 1–2 kg from day to day because of water, salt and food. That noise hides real progress.
Weigh-in shows a **trend weight**, an exponentially smoothed average from John Walker's *The Hacker's Diet*.
Each day the trend moves 10% of the way toward the new reading, so one salty dinner barely moves it, while real fat loss shows up clearly within a week or two.

## Features
- One-tap logging, pre-filled with yesterday's weight, with −/+ 0.05 kg buttons (2-decimal readings like 70.15 are kept)
- Trend weight, weekly change, change since start, BMI (if you add your height)
- Goal weight with a projected date at your current pace
- Chart (30 days / 90 days / all): glowing trend line, faint daily dots, labelled goal line; touch and slide to see any day's scale weight and trend
- History with edit and delete; back-fill a missed day using the date picker
- Typo guard (e.g. 7.5 instead of 75) and a check for readings far from your trend
- Black theme (electric blue or Ferrari red accent), a daily motivation line and a greeting (add your name in settings)
- Streak counter
- Works offline and installs to your home screen (PWA)
- Backup and restore (JSON), export to Excel (CSV), weekly backup reminder

## Privacy
There is no server and no account. Your data is stored only in your phone's browser storage and never leaves the device unless you save a backup.

## Install on your phone
- **iPhone (Safari):** open the link, tap **Share → Add to Home Screen**.
- **Android (Chrome):** open the link, tap **⋮ → Add to Home screen / Install app**.

Always open it from the home-screen icon. On iPhone, data saved from inside a Safari tab can be cleared if you don't visit the site for a while.

## Development
Plain HTML, CSS and JavaScript, with no build step and no dependencies.

```
npm test                    # unit tests for the maths (logic.js)
python -m http.server 8765  # then open http://localhost:8765
```

- `logic.js`: all the numbers and rules (trend, forecast, validation, import/export), pure and unit-tested
- `app.js`: the screen
- `sw.js`: offline cache. Bump `VERSION` when files change.

Every push to `main` runs the tests in GitHub Actions and, if they pass, deploys to GitHub Pages.

## Production checklist (scaled to a single-user, no-server app)
| # | Point | How it's handled |
|---|---|---|
| 1 | APIs & backend logic | No backend needed; all rules live in tested code (`logic.js`) |
| 2 | Database & storage | Browser localStorage on the phone, with persistent storage requested |
| 3 | Frontend | Mobile-first PWA, light and dark mode, works offline |
| 4 | Auth & permissions | Not needed: single user, data never leaves the device |
| 5 | Hosting & deployment | GitHub Pages, auto-deployed by Actions |
| 6 | Cloud & compute | Static files only, so the cost is ₹0 |
| 7 | CI/CD & version control | Git plus GitHub Actions; tests gate every deploy |
| 8 | Security | No secrets, no third-party scripts, no network calls; HTTPS by Pages; input validation |
| 9 | Rate limiting | Not applicable: no API and no LLM |
| 10 | Caching & CDN | Pages CDN plus a service-worker cache |
| 11 | Scaling | Static site; each user's phone does the work |
| 12 | Error tracking & logs | Console errors only. There is no server to report to, by design (privacy). |
| 13 | Recovery & fallback | JSON backup and restore, CSV export, weekly backup reminder |
