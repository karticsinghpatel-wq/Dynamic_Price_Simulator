# Surge Pricing Simulator (India)

An interactive, static web app that explores how surge pricing and fare caps work across Indian **ride apps** (Rapido, Ola, Uber), **domestic airlines**, and **intercity buses** — paired with verified case studies, a beginner PDF guide, a social media post, and vertical carousel slides.

**No backend · No API keys · No build step · Relative paths only (ready for GitHub Pages)**

---

## Deliverables in this repo

| Path | Description |
|---|---|
| `index.html` | Interactive simulator with tabs, sliders, cap toggle, Chart.js `4.4.9` curve, live summary sentence, and crowd-allocation dot grid |
| `kashmir.html` | Pahalgam, Kashmir (April 2025) case study with interactive timeline & **Replay** control |
| `indigo.html` | IndiGo disruption (December 2025 – March 2026) case study with distance-slab cap explorer |
| `assumptions.html` | Model formulas, simplifying assumptions, limits, and comparison of policy remedies |
| `sources.html` | Full verification log for all 6 primary sources (and supplementary checks), including caveats and discrepancies |
| `model.js` | Pure, dependency-free economic model (`window.SurgeModel` in browsers, `module.exports` in Node) |
| `model.test.js` | Zero-dependency Node unit tests covering all required numerical checks and edge cases |
| `app.js` / `cases.js` / `bg-dots.js` / `styles.css` | UI controller (jitter-free persistent Chart.js updates), timeline/slab scripts, ambient moving-dot background, and open editorial light-theme design system |
| `assets/antigravity-logo.svg` | Official Google Antigravity icon used in the minimal footer |
| `docs/surge-pricing-explained.pdf` | 10-page beginner theory & policy guide with diagrams, worked ₹ examples, glossary, and sources |
| `content/post.md` | 150–250 word LinkedIn post + 3-line short version |
| `content/slides/` | 8 vertical slides (1080×1350 PNGs) + combined `surge-pricing-slides.pdf` |
| `.nojekyll` | Tells GitHub Pages to serve files directly as static assets |

---

## Run locally

Because the app uses plain HTML, CSS, JavaScript, and relative paths, you can serve it with any static server:

```bash
# Python 3
python -m http.server 8000
# Open http://localhost:8000/index.html
```

Or with Node (`npx serve .`), or open `index.html` directly in a modern browser. Note: the demand/supply chart uses Chart.js `4.4.9` pinned from jsDelivr CDN (`https://cdn.jsdelivr.net/npm/chart.js@4.4.9/dist/chart.umd.min.js`). If offline, an accessible fallback message displays while all numeric KPIs and the crowd dot view continue to work.

### Run unit tests

```bash
node model.test.js
```

Verified checks include:
- **Panic exit preset** (`k=2.0, e=0.5, h=0, x=0`): `m* = 4.00`
- **Panic exit with `x = 0.10`**: `m* ≈ 3.31`
- **Panic exit with `x = 0.10` and `cap = 1.5`**: `served = 110`, `waiting ≈ 53`

---

## The model

Normal demand and supply are normalised to `100` at normal fare `p0`. Price multiplier `m = fare / p0`.

- **Demand:** `D(m) = 100 × k × m^(−e)` (`k` = demand shock, `e` = price elasticity of demand)
- **Supply:** `S(m) = 100 × (1 + x) × m^h` (`x` = extra capacity fraction, `h` = supply elasticity)
- **Market-clearing multiplier:** `m* = (k / (1 + x))^(1 / (e + h))`
- **Charged multiplier:** `m = max(floor, min(m*, cap))` (`cap = ∞` when switched off; `floor = 0` when none)
- **Outcomes:**
  - `served = min(D(m), S(m))`
  - `waiting = max(0, D(m) − S(m))` (willing to pay charged fare, leaves with no seat)
  - `pricedOut = max(0, 100k − D(m))` (would travel at `p0`, priced out at `m > 1`)
  - `fare = m × p0`, `totalPaid = served × fare`, `extraPaid = served × (fare − p0)`, `operatorRevenue = served × fare`

### Illustrative presets (not estimated from data)

| Preset | `k` | `e` | `h` | `x` | `cap` | `floor` | Default `p0` (illustrative) |
|---|---:|---:|---:|---:|---:|---:|---:|
| Rainy evening cab | 1.8 | 0.6 | 1.0 | 0 | 2.0 | 0.5 | ₹250 |
| Panic exit flight | 2.0 | 0.5 | 0 | 0 | 1.5 (hypothetical) | none | ₹7,500 |
| Festival bus | 3.0 | 0.8 | 0.3 | 0 | 1.5 | none | ₹1,500 |

---

## Design choices recorded

Where details were unspecified in the brief, the following sensible choices were made:
1. **Normal fares (`p0`)**: Set to ₹250 (city cab/auto), ₹7,500 (middle of The Tribune's ₹5,000–10,000 Srinagar–Delhi range), and ₹1,500 (inside The Hitavada's ₹1,000–1,800 Pune–Nagpur range). All labelled illustrative.
2. **Chart.js version**: Pinned to `4.4.9` via jsDelivr CDN.
3. **Crowd allocation**: `N = round(100 × k)` travellers ranked on the exact inverse demand curve so counts match `D(m)` and `S(m)` within ±1 rounding. Mixed income & urgency tags use a deterministic Mulberry32 PRNG (default seed `20250422`, with a **Shuffle queue order** button). Shapes distinguish outcomes without relying on colour alone (green circle = served, amber diamond = waiting, coral crossed square = priced out, dark border = high urgency).
4. **Degenerate `e = h = 0` case**: Guarded in `model.js` to return `m* = Infinity` when `k > 1 + x` rather than `NaN`.
5. **Colour & layout**: Open editorial light theme only (`#f8f7f4` warm porcelain canvas with subtle ambient moving dots respecting `prefers-reduced-motion`, `#141e26` slate-charcoal ink, `#0b5d8a` deep ocean-blue accent, `#15803d` green, `#a15206`/`#d97706` amber, `#b8322a`/`#dc4c46` coral). Hairline dividers replace nested boxes.
6. **PDF & slides generation**: Built with Chromium print/screenshot via Playwright using `Segoe UI` + `Nirmala UI` fallback so the `₹` symbol renders crisply without missing glyphs.

---

## Assumptions, limits & source caveats

See [`assumptions.html`](assumptions.html) and [`sources.html`](sources.html) for full details. Key highlights:
- Presets are **illustrative teaching values**, not econometric estimates.
- Operator revenue is **gross fare revenue**, excluding taxes, UDF/PSF, platform commissions, fuel spikes, and empty return legs.
- **Kashmir (Apr 2025):** No formal statutory fare-cap order was located; press reports differ slightly between “advisory” (*The Tribune*, *Outlook*) and “instructed to cap” (*Kashmir Life*, citing a July 2025 Rajya Sabha reply). *Kashmir Life* prints “April 21” for the >₹20,000 spike (one day before the 22 April attack). Added flights (51 → 56), fee waivers, highway efforts, and advisories coincided, so the fare fall below ₹10,000 by 24 April is not credited to a single measure.
- **IndiGo (Dec 2025):** *Business Today* reports caps of ₹7,500 (≤500 km), ₹15,000 (1,000–1,500 km), and ₹18,000 (>1,500 km) imposed 6 Dec 2025 and lifted 23 Mar 2026, omitting the 500–1,000 km slab (₹12,000 in secondary reporting such as *Indian Express* / *FL360 Aero*). Secondary coverage also documents airline financial-strain arguments.
- **Ride apps (MVAG 2025):** `prsindia.in` is a commercial software-vendor blog summarising MoRTH’s 2025 guidelines (not PRS Legislative Research, `prsindia.org`). The central 0.5×–2× band matches independent press coverage; states set their own stricter rules.
- **Buses (Diwali 2026):** *The Hitavada* (28 Oct 2026) documents Pune–Nagpur fares of ₹3,000–9,000 against Maharashtra’s 1.5× MSRTC limit (normal ₹1,000–1,800). Its printed per-km ceiling (“Rs 69.30/km to Rs 169.86/km”) appears to be a unit error and is omitted.

---

## Sources

1. Kashmir Life (21 Jul 2025): https://kashmirlife.net/centre-caps-airfares-after-pahalgam-attack-as-dgca-moves-to-stop-surge-pricing-397966/
2. Outlook India (23 Apr 2025): https://www.outlookindia.com/national/when-tragedy-becomes-business-opportunity-airlines-surge-fare-of-flights-out-of-kashmir
3. The Tribune (23 Apr 2025): https://www.tribuneindia.com/news/j-k/pahalgam-attack-aftermath-civil-aviation-ministry-dgca-act-on-surge-in-airfares
4. Business Today (updated 22 Mar 2026): https://www.businesstoday.in/india/story/centre-lifts-domestic-airfare-caps-from-march-23-after-indigo-crisis-cautions-airlines-against-price-surge-521729-2026-03-22
5. prsindia.in blog on MVAG 2025 (14 Nov 2026, updated 28 Dec 2026): https://prsindia.in/blog/motor-vehicle-aggregator-guidelines-2025-india
6. The Hitavada (28 Oct 2026): https://www.thehitavada.com/Encyc/2026/10/28/pune-ngp-bus-fares-soar-to-rs-9000.html

All six URLs were accessed and verified on 30 December 2026.

---

## Publishing to GitHub Pages

```bash
git init -b main
git add .
git commit -m "Build Surge Pricing Simulator (India)"
git remote add origin https://github.com/<your-username>/<repo-name>.git
git push -u origin main
```

Then in GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main`, folder: `/ (root)` → Save.**
Your site will go live at `https://<your-username>.github.io/<repo-name>/` within ~1–2 minutes.
If your live URL differs from `https://karticsinghpatel-wq.github.io/Dynamic_Price_Simulator/`, update the link in `content/post.md` and slide 8.
