#!/usr/bin/env node
// TEMPORARY diagnostic (not part of the dashboard build).
// Reports ALFRED vintage coverage per series so we can see how far back a
// revision-honest backtest can actually go. Prints no secrets.

const FRED_URL = 'https://api.stlouisfed.org/fred/series/observations';
const API_KEY = process.env.FRED_API_KEY;
if (!API_KEY) { console.error('FRED_API_KEY is not set.'); process.exit(1); }

const SERIES = [
  'GS10','TB3MS','NFCI','DRTSCILM','SAHMREALTIME','CFNAI','PERMIT','UMCSENT',
  'CP','INDPRO','RECPROUSM156N','BAMLH0A0HYM2','ICSA',
  'W875RX1','PSAVERT','LNS12032194','DRCCLACBS','RSXFS','CIVPART','LES1252881600Q',
];

const days = (a, b) => Math.round((new Date(a) - new Date(b)) / 86400000);
const median = a => { if (!a.length) return null; const s=[...a].sort((x,y)=>x-y); return s[Math.floor(s.length/2)]; };

for (const id of SERIES) {
  const url = `${FRED_URL}?series_id=${id}&api_key=${API_KEY}&file_type=json`
    + `&output_type=4&realtime_start=1776-07-04&realtime_end=9999-12-31&sort_order=asc`;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'recession-risk-monitor-probe' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json.error_message) throw new Error(json.error_message);
    const obs = (json.observations || []).filter(o => o.value !== '.' && o.value !== '');
    if (!obs.length) { console.log(`${id.padEnd(16)} NO OBSERVATIONS`); continue; }
    const keys = Object.keys(obs[0]).join(',');
    const withRt = obs.filter(o => o.realtime_start);
    const lags = withRt.map(o => days(o.realtime_start, o.date)).filter(n => Number.isFinite(n));
    const rts = withRt.map(o => o.realtime_start).sort();
    // How many distinct release dates? 1 distinct == no real vintage history.
    const distinct = new Set(rts).size;
    console.log(
      `${id.padEnd(16)} n=${String(obs.length).padEnd(6)} obs=${obs[0].date}..${obs[obs.length-1].date}` +
      `  rt=${rts[0]}..${rts[rts.length-1]}  distinctRt=${String(distinct).padEnd(6)}` +
      `  lagDays min=${Math.min(...lags)} med=${median(lags)} max=${Math.max(...lags)}  fields=[${keys}]`
    );
  } catch (e) {
    console.log(`${id.padEnd(16)} ERROR ${e.message}`);
  }
}
