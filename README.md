# Recession Risk Monitor

A single-file, browser-based dashboard that combines three related but distinct
views of the US economy:

- a **12-indicator Recession Risk composite** (conditions now)
- a **7-indicator Leading composite** (6–12 months ahead)
- an **8-indicator Economic Hardship composite**

It also has a **Top 10% Exposure** panel, which gives context and is not scored.

The app runs directly from `index.html` with no backend, no build step, and no
server. It fetches live data from the Federal Reserve Bank of St. Louis FRED
API and reconstructs historical composite scores in the browser.

**One view per question · History since 1990 · FRED live data · No build step**

---

## Quick Start

1. Open `index.html` in any modern browser
2. Enter your free FRED API key when prompted
3. Click **Load Live Data**

Your key is stored in browser `localStorage`, so you typically only need to
enter it once per browser.

If the file is opened in a sandboxed preview environment that blocks external
fetches, the dashboard automatically falls back to demo data.

---

## Getting a FRED API Key

The dashboard uses the St. Louis Fed's FRED API.

1. Go to [fred.stlouisfed.org/docs/api/api_key.html](https://fred.stlouisfed.org/docs/api/api_key.html)
2. Request or view your API key
3. Copy the key and paste it into the app banner

---

## What the Dashboard Shows

Four tabs across the top show every score at once. Selecting one switches the
whole page to that view:

- **Recession risk now**
- **Next 6 to 12 months** (the Leading composite)
- **Household strain** (the Economic Hardship composite)
- **Top 10% exposure** (not scored)

Each view has the same parts, in this order:

1. **Verdict.** The answer in words, such as "Recession risk is low, but only
   just." It comes from the score alone and mentions a boundary (50 or 70) when
   the score is within about three points of it.
2. **History.** That view's score over time, with NBER recessions shaded. The 5,
   10 and 20 year buttons show the most recent years. Hover or touch for values.
3. **What is pulling the score down.** The points each indicator takes off a
   perfect 100. These add up to 100 minus the score, before rounding.
4. **Indicators.** Grouped into those that need attention and those that are
   healthy. Select one for its thresholds, weight, data date and FRED link.
5. **How this score is built.** Weights and thresholds for every indicator, plus
   how far back the history is free of later revisions.

The Top 10% view has no points section, because it is not scored.

---

## Recession Composite

The recession model scores **12 indicators** from 0 to 100 and combines them
using fixed weights that sum to 1.00. It measures conditions now, not the
outlook: in the four recessions since 1990 it fell below 50 one to three months
after the recession began. The yield curve is not part of it, because it
signals the year ahead; it sits in the leading composite instead.

Regimes:

| Score Range | Regime |
|---|---|
| **> 70** | Low recession risk |
| **50–70** | Elevated risk |
| **< 50** | High recession risk |

Instead of a fitted probability, the page counts how many past months with a
score in the same range (above 70, 50–70, below 50) were recession months.

An indicator with no data is left out and the others are re-weighted. If less
than 75% of the weight is reporting, no score is shown. The hardship composite
follows the same rule.

### Recession Indicators

| Indicator | Series / Logic | Weight |
|---|---|---|
| Financial Conditions | `NFCI` | 15% |
| Credit Conditions | `DRTSCILM` | 9% |
| Sahm Rule | `SAHMREALTIME` | 10% |
| CFNAI Diffusion Index (breadth of activity, 3-month average) | `CFNAIDIFF` | 10% |
| Housing Permits YoY | `PERMIT` | 9% |
| Consumer Sentiment z-score, against the trailing 10 years | `UMCSENT` | 6% |
| Corporate Profits YoY | `CP` | 6% |
| Industrial Production 6mo | `INDPRO` | 5% |
| Smoothed Recession Probability (current month, Chauvet–Piger) | `RECPROUSM156N` | 5% |
| Corporate Credit Spread | `BAA10Y` (history: `BAA10YM`) | 9% |
| Jobless Claims, 4-week average | `ICSA` | 7% |
| Continuing Jobless Claims, 4-week average vs a year ago | `CCSA` | 9% |

The diffusion index is used in place of the monthly CFNAI headline. The
Chicago Fed defines its recession thresholds on three-month measures (−0.35
for the diffusion index), and a single month is noisy.

---

## Leading Composite (6–12 Months)

The recession composite mostly measures current conditions. The leading
composite is a separate, equal-weight average of seven indicators that tend to
weaken before a recession. It does not feed into the other scores.

| Indicator | Source | Scores 0 at | Scores 100 at |
|---|---|---|---|
| Yield curve, 10y–3m | `T10Y3M` (history: `T10Y3MM`) | −1.5% | +2.5% |
| Single-family permits, YoY, 3-month average | `PERMIT1` | −25% | +15% |
| Business + household leverage | `NFCINONFINLEVERAGE` | +1.5 | −1.5 |
| Jobless claims, 4-week average vs a year ago | `ICSA` | +25% | −15% |
| Philly Fed 6-month outlook, 3-month average | `GAFDFSA066MSFRBPHI` | 0 | 50 |
| Factory hours, 6-month change, 3-month average | `AWHMAN` | −0.6 hrs | +0.5 hrs |
| Excess bond premium | [Federal Reserve Board CSV](https://www.federalreserve.gov/econres/notes/feds-notes/ebp_csv.csv) | +0.8% | −0.5% |

A missing indicator is left out of the average; below five, no score is shown.
In API-key mode the excess bond premium is unavailable, because it is not on
FRED, so the score uses the other six.

Instead of a fitted probability, the page counts how often a recession began
within 12 months of past readings in the same range (above 70, 50–70, below
50). Limits to keep in mind:

- The count starts in 1983 and covers only four recessions.
- The indicators were chosen with those recessions already known.
- Leverage and the excess bond premium are re-estimated over their whole
  history, so past scores use values nobody had at the time.
- It has given false alarms (1995, 1998, 2022–23) and cannot anticipate a
  shock such as the 2020 pandemic.

---

### Context under the leading indicators (not scored)

**Corporate profit margin**: after-tax corporate profits divided by GDP
(`CPATAX` ÷ `GDP`), shown with how far it sits below its three-year high. It
peaked before each of the 11 recessions since 1950, but anywhere from 2 to 16
quarters ahead. Of 13 falls of 10% or more from the three-year high outside a
recession, 6 were followed by a recession within two years. That is too loose
to score, so it feeds into no composite.

---

## Economic Hardship Composite

The hardship model scores **8 indicators** from 0 to 100 and combines them
using its own independent weight set that also sums to 1.00.

Higher score means healthier household conditions; lower score means more
economic hardship.

Regimes:

| Score Range | Regime |
|---|---|
| **> 70** | Low hardship |
| **50–70** | Elevated hardship |
| **< 50** | High hardship |

### Hardship Indicators

| Indicator | FRED Series |
|---|---|
| Real Personal Income ex-Transfers | `W875RX1` |
| Personal Saving Rate | `PSAVERT` |
| Part-Time for Economic Reasons, as a share of the employed | `LNS12032194` ÷ `CE16OV` |
| Credit Card Delinquency Rate | `DRCCLACBS` |
| Real Retail Sales YoY | `RRSFS` |
| Prime-Age Employment (ages 25–54) | `LNS12300060` |
| Consumer Sentiment z-score | `UMCSENT` |
| Real Median Weekly Earnings YoY | `LES1252881600Q` |

Jobs are measured as shares, not headcounts or overall participation, so the
score is not moved by population growth or by an ageing population.

The hardship tier is architecturally isolated from the recession tier. Even
shared underlying series like `UMCSENT` are fetched and scored independently.

---

## Top 10% Exposure (Not Scored)

The wealthiest households do an outsized share of US spending, though
estimates of that share vary widely. This panel shows how exposed the economy
is if they pull back. It says nothing about how likely a recession is, and it
feeds into none of the scores.

| Measure | FRED Series | Detail |
|---|---|---|
| Stock Market | `NASDAQCOM` | 6-month change in the monthly average |
| Top 10% Share of Wealth | `WFRBLT01026`, `WFRBLN09053`, `WFRBLN40080`, `WFRBLB50107` | Top 10% net worth as a share of all households |
| Wealth Growth Gap | same four series | Top 10% yearly growth minus bottom 90% |
| College-Graduate Unemployment | `LNS14027662`, `LNS14027660` | Shown next to the high-school rate |

### Why it is not scored

Each measure was tested on how well it separated the 12 months before a
recession from normal times, using monthly data since mid-1992. A result of
0.5 is a coin flip and 1.0 is perfect. For wealth share and the growth gap,
the better of the two directions is shown.

| Measure | Result |
|---|---|
| Nasdaq, 6-month change | 0.62 |
| Top 10% share of wealth | 0.62 |
| Wealth growth gap | 0.61 |
| College-graduate unemployment, 12-month change | 0.58 |
| *Yield curve, for comparison* | *0.88* |

Adding the Nasdaq or college unemployment to an approximation of the Leading
composite did not improve it. The test covers only three recessions and uses
today's revised data. If the economy depends more on wealthy households than
it used to, history may understate the signal.

There is no timely free series for top-10% spending itself: the Bureau of
Labor Statistics survey is annual. These measures are stand-ins.

---

## Historical Reconstruction

The app reconstructs both composites in the browser:

- **Recession history:** monthly from **1990-present**
- **Hardship history:** monthly from **1994-present**

Those start dates are determined by series availability, not by UI preference.

### Revisions and look-ahead bias

Most of these indicators are revised after first publication, some heavily.
Industrial production's entire history shifted by about one index point in
the 2026 annual benchmark revision; the smoothed recession probability for
Aug 2026 was first printed at 0.62% and later revised to 0.20%. Only the
market series (`T10Y3M`, `T10Y3MM`, `BAA10Y`, `BAA10YM`) are final when
published, and `SAHMREALTIME` is revision-proof by construction.

Scoring a past month with today's numbers would be look-ahead bias twice
over, so the reconstruction does neither:

- **Revision bias.** The backtest uses each period's *first published*
  value, fetched via FRED `output_type=4` ("Observations, Initial Release
  Only"), not the current revised value.
- **Publication-lag bias.** An observation is withheld until its actual
  release date. August industrial production is not published until
  mid-September, so it does not enter an August score.

Growth rates run from the latest period published at the time to the period
exactly 12 (or 6) months before it. First prints of `INDPRO` and `W875RX1`
are linked across base-year changes, which would otherwise look like growth.

Live indicator readings are unaffected — they intentionally show the latest
revised values, which is what "current conditions" means.

Coverage is reported at runtime under *How this score is built*. Where ALFRED has no
vintage history for a series, that series falls back to current-vintage
values with an estimated publication lag, and the note says from which
month the reconstruction is fully revision-honest.

Measured coverage, from the first live run:

| | revision-honest from | bound by |
|---|---|---|
| Recession composite | **Jul 2012** | `RECPROUSM156N` |
| Hardship composite | **Jan 2015** | `LES1252881600Q` |

Before those dates the chart still corrects for publication lag, but not
for revisions. `NFCI` is the one scored series with no first prints at
all: FRED returns HTTP 504 for its `output_type=4` query at every limit
and real-time window tried, because it is weekly *and* revised weekly, so
ALFRED holds ~800 vintages to traverse. It is excluded from vintage
fetching rather than retried, and the page names it explicitly.

---

## Data Freshness

The "updated" time in each indicator's details is intended to answer whether the dashboard is current
relative to the latest available release, not merely how old the observation
month is.

Current behavior:

- **Daily / weekly series:** freshness is based on observation age
- **Monthly / quarterly macro series:** freshness is release-aware using
  approximate publication timing
- **Quarterly series:** use explicit `freshnessDate` offsets

The data month shown beside it remains the actual observation
period. Only the "updated" time uses the release-aware date when applicable.

---

## Technical Notes

- Single self-contained HTML file
- Vanilla HTML, CSS, and JavaScript only
- No npm, bundler, or server
- Uses CORS proxies in the browser for FRED access
- All external data access goes through `fetchSeries(seriesId, limit)`
- Live view loads first; historical reconstruction runs after
- Demo mode is available and is also used automatically in sandboxed preview environments

---

## FRED / Legal Attribution

This project uses FRED data and includes persistent attribution in the app UI.

- Source: U.S. Federal Reserve Economic Data (FRED), Federal Reserve Bank of St. Louis
- FRED website: [fred.stlouisfed.org](https://fred.stlouisfed.org)
- FRED API Terms: [fred.stlouisfed.org/docs/api/terms_of_use.html](https://fred.stlouisfed.org/docs/api/terms_of_use.html)

This product uses the FRED® API but is not endorsed or certified by the
Federal Reserve Bank of St. Louis.

Some series may include third-party source restrictions. Review the relevant
FRED series page before redistribution.

---

## Deployment

### Local

Open `index.html` directly in a browser.

### Static Hosting

Because the app is a single HTML file, it can be hosted on:

- GitHub Pages
- Netlify
- any static file host

No server runtime is required.

### Daily data snapshot (GitHub Pages)

Browsers cannot call the FRED API directly from a hosted page — FRED sends no
CORS headers, and public CORS proxies are unreliable. Instead, a GitHub Action
fetches the data server-side once a day and commits it as a static file the
page reads same-origin.

- `scripts/fetch-fred-data.mjs` — fetches every series the dashboard uses and
  writes `data/fred-data.json`.
- `.github/workflows/update-data.yml` — runs it daily at 11:10 UTC (plus
  manually via *Run workflow*) and commits the file when it changes.
- `index.html` loads `data/fred-data.json` first. If the file is missing (for
  example when opening the file locally), it falls back to the original
  API-key + CORS-proxy path, and then to demo data.

**Setup, one time:**

1. Repo → Settings → Secrets and variables → Actions → New repository secret,
   named `FRED_API_KEY`, holding your FRED key.
2. Repo → Settings → Actions → General → Workflow permissions → *Read and
   write permissions*, so the job can push the refreshed snapshot.
3. Actions → *Update FRED data* → *Run workflow* to generate the first
   snapshot.

To generate a snapshot locally instead:

```bash
FRED_API_KEY=your_key node scripts/fetch-fred-data.mjs
```

The series ids and observation limits in `scripts/fetch-fred-data.mjs` mirror
`loadData()` and `loadHistory()` in `index.html` — change them together.

---

## Disclaimer

This dashboard is for informational and research purposes only. It is not
financial advice. Economic indicators are lagging or coincident by nature, and
no dashboard can reliably predict recessions in real time.
