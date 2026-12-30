#!/usr/bin/env node
// ── FRED DATA SNAPSHOT BUILDER ───────────────────────────────────────────
// Runs in GitHub Actions (see .github/workflows/update-data.yml). Fetches
// every series the dashboard needs directly from FRED — no CORS proxies,
// no browser — and writes a single static JSON snapshot that index.html
// loads same-origin from GitHub Pages.
//
// The FRED API key comes from the FRED_API_KEY repo secret and never
// reaches the client.
//
// The groups below mirror loadData()/loadHistory() in index.html.
// Keep them in sync: same series ids, same limits, same key names.

import { mkdir, readFile, writeFile } from 'node:fs/promises';

const FRED_URL = 'https://api.stlouisfed.org/fred/series/observations';
const API_KEY = process.env.FRED_API_KEY;
const OUT_PATH = new URL('../data/fred-data.json', import.meta.url);

if (!API_KEY) {
  console.error('FRED_API_KEY is not set.');
  process.exit(1);
}

const GROUPS = {
  live: {
    NFCI: 104, DRTSCILM: 12, SAHMREALTIME: 24, CFNAIDIFF: 24,
    PERMIT: 28, UMCSENT: 144, CP: 12, INDPRO: 24, RECPROUSM156N: 24, USREC: 48,
    BAA10Y: 760, ICSA: 110, CCSA: 170,
  },
  hardshipLive: {
    W875RX1: 28, PSAVERT: 24, LNS12032194: 24, CE16OV: 24, DRCCLACBS: 12, RRSFS: 28,
    LNS12300060: 24, UMCSENT: 144, LES1252881600Q: 12,
  },
  hist: {
    NFCI: 2800, DRTSCILM: 200, SAHMREALTIME: 600, CFNAIDIFF: 600,
    PERMIT: 600, UMCSENT: 600, CP: 200, INDPRO: 600, RECPROUSM156N: 600, USREC: 600,
    BAA10YM: 600, ICSA: 3000, CCSA: 3000,
  },
  hardshipHist: {
    W875RX1: 600, PSAVERT: 600, LNS12032194: 600, CE16OV: 600, DRCCLACBS: 200, RRSFS: 600,
    LNS12300060: 600, UMCSENT: 600, LES1252881600Q: 200,
  },
  leadingLive: {
    T10Y3M: 760, PERMIT1: 40, NFCINONFINLEVERAGE: 110, ICSA: 170,
    GAFDFSA066MSFRBPHI: 40, AWHMAN: 40, EBP: 40,
  },
  leadingHist: {
    T10Y3MM: 600, PERMIT1: 600, NFCINONFINLEVERAGE: 2800, ICSA: 3000,
    GAFDFSA066MSFRBPHI: 600, AWHMAN: 600, EBP: 600,
  },
  // Context only. Never scored, so it needs no first prints.
  exposure: {
    NASDAQCOM: 760, WFRBLT01026: 200, WFRBLN09053: 200, WFRBLN40080: 200, WFRBLB50107: 200,
    LNS14027662: 40, LNS14027660: 40,
  },
  // Context under the leading indicators. Never scored either.
  context: { CPATAX: 60, GDP: 60 },
};

// The excess bond premium is Fed staff research, published as a CSV on
// federalreserve.gov rather than on FRED. Its whole history is re-estimated
// every month, so no first prints exist for it.
const EBP_URL = 'https://www.federalreserve.gov/econres/notes/feds-notes/ebp_csv.csv';

const sleep = ms => new Promise(r => setTimeout(r, ms));

// One network call per (series, limit) pair, cached so series that appear in
// more than one group (UMCSENT, ICSA, …) are only fetched once per limit.
const cache = new Map();

async function fetchEbp(limit) {
  const res = await fetch(EBP_URL, { headers: { 'User-Agent': 'recession-risk-monitor' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const [header, ...lines] = (await res.text()).trim().split(/\r?\n/);
  const columns = header.split(',').map(c => c.trim());
  const dateCol = columns.indexOf('date'), ebpCol = columns.indexOf('ebp');
  if (dateCol < 0 || ebpCol < 0) throw new Error(`unexpected columns: ${header}`);
  const rows = lines
    .map(line => line.split(','))
    .map(cells => ({ date: cells[dateCol], value: parseFloat(cells[ebpCol]) }))
    .filter(row => /^\d{4}-\d{2}-\d{2}$/.test(row.date) && Number.isFinite(row.value));
  if (!rows.length) throw new Error('no usable rows');
  return rows.sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
}

async function fetchSeries(seriesId, limit, attempt = 1) {
  const key = `${seriesId}:${limit}`;
  if (cache.has(key)) return cache.get(key);
  const url = `${FRED_URL}?series_id=${seriesId}&api_key=${API_KEY}&file_type=json&sort_order=desc&limit=${limit}`;
  try {
    if (seriesId === 'EBP') {
      const rows = await fetchEbp(limit);
      cache.set(key, rows);
      return rows;
    }
    const res = await fetch(url, { headers: { 'User-Agent': 'recession-risk-monitor' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json.error_message) throw new Error(`FRED: ${json.error_message}`);
    const rows = (json.observations || [])
      .filter(o => o.value !== '.' && o.value !== '')
      .map(o => ({ date: o.date, value: parseFloat(o.value) }));
    cache.set(key, rows);
    return rows;
  } catch (e) {
    if (attempt < 3) {
      await sleep(attempt * 2000);
      return fetchSeries(seriesId, limit, attempt + 1);
    }
    throw new Error(`${seriesId} (limit ${limit}): ${e.message}`);
  }
}

// ── VINTAGE (FIRST-RELEASE) DATA ─────────────────────────────────────────
// The historical chart reconstructs past composite scores. Scoring a past
// month with today's numbers is look-ahead bias twice over:
//
//   1. Revision bias — today's value for Aug 2026 is not what was printed
//      in Aug 2026. INDPRO's whole history shifted ~1 index point in the
//      2026 annual benchmark revision; the smoothed recession probability for
//      Aug 2026 went 0.62% -> 0.20%.
//   2. Publication-lag bias — Aug's industrial production is not published
//      until mid-September, so an observer in August did not have it at all.
//
// FRED's output_type=4 ("Observations, Initial Release Only") fixes both in
// one call: it returns each period's FIRST published value, and that
// observation's realtime_start is the date it was first published. We store
// the value plus the lag in days, and the chart only uses an observation
// once its release date has passed.
//
// Series that are never revised don't need a vintage fetch — only a
// publication lag. Market rates are effectively same-day; SAHMREALTIME is
// revision-proof by construction (that is the point of the real-time
// variant), it just lands with the monthly jobs report.
const NO_REVISION_LAG_DAYS = { BAA10Y: 1, BAA10YM: 5, T10Y3M: 1, T10Y3MM: 5, SAHMREALTIME: 34 };

// Series that ARE revised and are scored in a composite, so the backtest
// needs their first prints. Keyed by the limit used for the hist groups.
// Each entry is a ladder of attempts, cheapest-correct first. Only the
// weekly-revised NFCI needs a narrowed window; everything else answers fine
// over full history. Keep ladders short — each failed step costs a 60s
// timeout on the daily job.
// NFCI is deliberately absent. FRED cannot serve output_type=4 for it:
// measured 504s at limits 900, 500 and 300 over full history, and again
// with the real-time window narrowed to 2015. Every attempt costs a 60s
// gateway timeout on a job that otherwise takes 30s, so we stop asking.
// NFCI falls back to current-vintage values with a 3-day publication lag,
// and the chart names it as being on the latest vintage throughout.
// Its revisions are small in any case (-0.494 -> -0.492 over seven weeks,
// against a -2.0..0.5 scoring range). NFCINONFINLEVERAGE comes from the same
// weekly release and is left out for the same reason.
const FULL = l => [{ limit: l }];
const VINTAGE_SERIES = {
  DRTSCILM: FULL(200), CFNAIDIFF: FULL(600), PERMIT: FULL(600), UMCSENT: FULL(600),
  CP: FULL(200), INDPRO: FULL(600), RECPROUSM156N: FULL(600), ICSA: FULL(3000),
  CCSA: FULL(3000),
  W875RX1: FULL(600), PSAVERT: FULL(600), LNS12032194: FULL(600),
  CE16OV: FULL(600), DRCCLACBS: FULL(200), RRSFS: FULL(600), LNS12300060: FULL(600),
  LES1252881600Q: FULL(200), PERMIT1: FULL(600), AWHMAN: FULL(600),
  GAFDFSA066MSFRBPHI: FULL(600),
};

const dayDiff = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000);

// Rows are [observationDate, firstPublishedValue, lagDaysToFirstRelease].
// Tuples rather than objects: this is the bulk of the snapshot now.
// Vintage queries are far more expensive server-side than plain observation
// fetches: FRED walks every vintage of the series. NFCI is weekly AND
// revised weekly, so ALFRED holds ~800 vintages of it and the query times
// out (HTTP 504) after 60s.
//
// `limit` does NOT help. It caps the rows returned, not the vintages walked:
// NFCI 504s identically at 900, 500 and 300. What actually reduces the work
// is narrowing the REAL-TIME window, which is what each step below does.
//
// Caveat: with a narrowed window, output_type=4 reports the first release
// *within that window*, so a period published before realtime_start would
// come back with its value as of realtime_start, not its true first print.
// We therefore drop any period whose release predates the window rather
// than pass off a revised value as a first print.
async function fetchVintage(seriesId, steps, attempt = 1) {
  const step = steps[Math.min(attempt - 1, steps.length - 1)];
  const rtStart = step.from || '1776-07-04';
  const url = `${FRED_URL}?series_id=${seriesId}&api_key=${API_KEY}&file_type=json`
    + `&output_type=4&realtime_start=${rtStart}&realtime_end=9999-12-31`
    + `&sort_order=desc&limit=${step.limit}`;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'recession-risk-monitor' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json.error_message) throw new Error(`FRED: ${json.error_message}`);
    const obs = (json.observations || []).filter(o => o.value !== '.' && o.value !== '');
    if (!obs.length) throw new Error('no observations');

    // Guard the assumption this whole feature rests on. With output_type=4
    // each observation should carry its own initial-release date, so a
    // single distinct realtime_start across hundreds of periods means we
    // got a flat current-vintage response, not vintages. Better to fail and
    // fall back than to publish a chart that claims to be revision-honest
    // and is not.
    const distinct = new Set(obs.map(o => o.realtime_start)).size;
    if (distinct < 2) throw new Error(`realtime_start not vintage-bearing (${distinct} distinct)`);

    const rows = obs
      .filter(o => o.realtime_start && o.realtime_start !== '9999-12-31')
      // Only keep periods first released inside the window we asked for.
      .filter(o => !step.from || o.realtime_start > step.from)
      .map(o => [o.date, parseFloat(o.value), dayDiff(o.realtime_start, o.date)])
      // A negative lag would mean published before the period it describes.
      .filter(r => Number.isFinite(r[1]) && Number.isFinite(r[2]) && r[2] >= 0);
    if (!rows.length) throw new Error('no usable vintage rows');
    return rows;
  } catch (e) {
    if (attempt < steps.length) {
      const next = steps[attempt];
      console.warn(`vintage/${seriesId}: ${e.message} (window from ${rtStart}) — retrying from ${next.from || 'start'}`);
      await sleep(1000);
      return fetchVintage(seriesId, steps, attempt + 1);
    }
    throw new Error(`${seriesId} vintage: ${e.message}`);
  }
}

// Previous snapshot, used to fill in any series FRED does not return this
// run. A series that fails keeps yesterday's observations instead of
// disappearing from the dashboard, and is reported as stale.
let previous = null;
try {
  previous = JSON.parse(await readFile(OUT_PATH, 'utf8'));
} catch (e) {
  console.log('No previous snapshot to fall back on — this is a first run.');
}

const snapshot = {
  generatedAt: new Date().toISOString(), failed: [], stale: [],
  // First-release values for the backtest, plus per-series coverage so the
  // chart can show where revision-honest history actually begins.
  vintage: {}, vintageMeta: {}, vintageFailed: [], noRevisionLag: NO_REVISION_LAG_DAYS,
};

// Preserve the date a series first went stale, so "stale since" reflects the
// last time the value actually changed rather than the last run.
function staleSince(group, seriesId) {
  const prior = previous?.stale?.find(x => x.group === group && x.series === seriesId);
  return prior?.since || previous?.generatedAt || null;
}

for (const [group, limits] of Object.entries(GROUPS)) {
  snapshot[group] = {};
  for (const [seriesId, limit] of Object.entries(limits)) {
    try {
      const rows = await fetchSeries(seriesId, limit);
      snapshot[group][seriesId] = rows;
      console.log(`${group}/${seriesId}: ${rows.length} observations`);
    } catch (e) {
      const carried = previous?.[group]?.[seriesId];
      if (carried && carried.length) {
        snapshot[group][seriesId] = carried;
        snapshot.stale.push({ group, series: seriesId, since: staleSince(group, seriesId) });
        console.warn(`STALE ${group}/${seriesId}: ${e.message} — kept ${carried.length} previous observations`);
      } else {
        snapshot.failed.push(`${group}/${seriesId}`);
        console.warn(`FAILED ${group}/${seriesId}: ${e.message} — no previous data to fall back on`);
      }
    }
  }
}

// Fetch first prints for every revised series the composites score. A
// failure here is not fatal: the chart falls back to current-vintage
// scoring for that series and says so, which is the behaviour we had
// before. Carrying the previous snapshot's vintage rows is safe because
// first releases, unlike current values, never change once published.
for (const [seriesId, steps] of Object.entries(VINTAGE_SERIES)) {
  try {
    const rows = await fetchVintage(seriesId, steps);
    snapshot.vintage[seriesId] = rows;
    // rows are sort_order=desc, so the oldest period is last.
    const oldest = rows[rows.length - 1], newest = rows[0];
    const lags = rows.map(r => r[2]).sort((a, b) => a - b);
    snapshot.vintageMeta[seriesId] = {
      n: rows.length,
      firstPeriod: oldest[0],
      lastPeriod: newest[0],
      medianLagDays: lags[Math.floor(lags.length / 2)],
      maxLagDays: lags[lags.length - 1],
    };
    console.log(`vintage/${seriesId}: ${rows.length} first prints, ${oldest[0]}..${newest[0]}, median lag ${lags[Math.floor(lags.length / 2)]}d`);
  } catch (e) {
    const carried = previous?.vintage?.[seriesId];
    if (carried && carried.length) {
      snapshot.vintage[seriesId] = carried;
      snapshot.vintageMeta[seriesId] = previous?.vintageMeta?.[seriesId] || null;
      console.warn(`VINTAGE STALE ${seriesId}: ${e.message} — kept ${carried.length} previous first prints`);
    } else {
      snapshot.vintageFailed.push(seriesId);
      console.warn(`VINTAGE FAILED ${seriesId}: ${e.message} — chart will score this series on current vintage`);
    }
  }
}

// With the fallback in place this only trips on a first run, or if the
// previous snapshot was itself broken. Better to keep the old file than to
// publish a gutted dashboard.
const present = Object.keys(GROUPS).reduce((n, g) => n + Object.keys(snapshot[g]).length, 0);
const expected = Object.values(GROUPS).reduce((n, l) => n + Object.keys(l).length, 0);
if (present < expected * 0.8) {
  console.error(`Only ${present}/${expected} series available — refusing to write snapshot.`);
  process.exit(1);
}

await mkdir(new URL('../data/', import.meta.url), { recursive: true });
await writeFile(OUT_PATH, JSON.stringify(snapshot) + '\n');
console.log(`Wrote ${present}/${expected} series (${snapshot.stale.length} stale, ${snapshot.failed.length} missing) to data/fred-data.json`);
console.log(`Vintage: ${Object.keys(snapshot.vintage).length}/${Object.keys(VINTAGE_SERIES).length} series carry first prints${snapshot.vintageFailed.length ? ` (no vintage: ${snapshot.vintageFailed.join(', ')})` : ''}.`);
