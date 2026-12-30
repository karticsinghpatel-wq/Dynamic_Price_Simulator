/**
 * Surge Pricing Simulator (India) — UI Controller
 * Wires index.html to SurgeModel (model.js) and Chart.js 4.4.9.
 * Uses persistent Chart.js datasets, hysteresis-stabilized axis bounds,
 * animation: false, and requestAnimationFrame coalescing for butter-smooth curves.
 * Also handles the responsive mobile navigation toggle on all pages.
 */
(function () {
  'use strict';

  // ---- Shared Mobile Nav Toggle (all pages) ----
  const navToggle = document.getElementById('nav-toggle');
  const siteNav = document.getElementById('site-nav');
  if (navToggle && siteNav) {
    navToggle.addEventListener('click', () => {
      const isOpen = siteNav.classList.toggle('open');
      navToggle.setAttribute('aria-expanded', String(isOpen));
    });
  }

  // Exit early on subpages that do not mount the simulator.
  const simPanel = document.getElementById('simulator-panel');
  if (!simPanel || typeof window.SurgeModel === 'undefined') return;

  const M = window.SurgeModel;

  // ---- State ----
  const sp = new URLSearchParams(window.location.search);
  const urlPreset = sp.get('preset');
  let activePresetId = (urlPreset && M.PRESETS[urlPreset]) ? urlPreset : 'cab';
  let state = { ...M.PRESETS[activePresetId] };
  let queueSeed = 20250422;
  let chart = null;

  // Axis hysteresis so gridlines stay rock-steady while dragging sliders
  let stableMaxX = 350;
  let stableMaxY = 4.0;
  let rafPending = false;

  if (sp.has('x')) {
    const xv = parseFloat(sp.get('x'));
    if (Number.isFinite(xv)) state.x = Math.max(-0.3, Math.min(0.6, xv));
  }
  if (sp.has('k')) {
    const kv = parseFloat(sp.get('k'));
    if (Number.isFinite(kv)) state.k = Math.max(0.2, Math.min(4.5, kv));
  }
  if (sp.has('cap')) {
    const cv = parseFloat(sp.get('cap'));
    if (Number.isFinite(cv)) state.cap = Math.max(1.0, Math.min(6.0, cv));
  }

  // ---- DOM refs ----
  const tabButtons = Array.from(document.querySelectorAll('.tab-btn'));
  const el = {
    presetNote: document.getElementById('preset-note-text'),
    resetBtn: document.getElementById('reset-preset-btn'),
    trySupplyBtn: document.getElementById('try-extra-supply'),
    trySpikeBtn: document.getElementById('try-spike'),
    shuffleBtn: document.getElementById('shuffle-seed-btn'),
    seedDisplay: document.getElementById('seed-display'),

    p0: document.getElementById('slider-p0'),
    k: document.getElementById('slider-k'),
    x: document.getElementById('slider-x'),
    e: document.getElementById('slider-e'),
    h: document.getElementById('slider-h'),
    cap: document.getElementById('slider-cap'),
    capToggle: document.getElementById('toggle-cap'),
    capGroup: document.getElementById('cap-group'),

    valP0: document.getElementById('val-p0'),
    valK: document.getElementById('val-k'),
    valX: document.getElementById('val-x'),
    valE: document.getElementById('val-e'),
    valH: document.getElementById('val-h'),
    valCap: document.getElementById('val-cap'),
    valFloor: document.getElementById('val-floor'),
    hintP0: document.getElementById('hint-p0'),
    hintCap: document.getElementById('hint-cap'),
    hintFloor: document.getElementById('hint-floor'),

    ncFare: document.getElementById('nc-fare'),
    ncMult: document.getElementById('nc-mult'),
    ncSub: document.getElementById('nc-sub'),
    ncPill: document.getElementById('pill-nocap'),
    ncServed: document.getElementById('nc-served'),
    ncWaiting: document.getElementById('nc-waiting'),
    ncPriced: document.getElementById('nc-priced'),
    ncTotal: document.getElementById('nc-total'),
    ncExtra: document.getElementById('nc-extra'),
    ncRev: document.getElementById('nc-rev'),
    ncExtraNote: document.getElementById('nc-extra-note'),

    cardCap: document.getElementById('card-cap'),
    wcFare: document.getElementById('wc-fare'),
    wcMult: document.getElementById('wc-mult'),
    wcSub: document.getElementById('wc-sub'),
    wcPill: document.getElementById('pill-cap'),
    wcServed: document.getElementById('wc-served'),
    wcWaiting: document.getElementById('wc-waiting'),
    wcPriced: document.getElementById('wc-priced'),
    wcTotal: document.getElementById('wc-total'),
    wcExtra: document.getElementById('wc-extra'),
    wcRev: document.getElementById('wc-rev'),
    wcExtraNote: document.getElementById('wc-extra-note'),

    summary: document.getElementById('summary-sentence'),
    chartCanvas: document.getElementById('ds-chart'),
    chartFallback: document.getElementById('chart-fallback'),

    crowdTotalLabel: document.getElementById('crowd-total-label'),
    crowdNoCap: document.getElementById('crowd-nocap'),
    crowdCap: document.getElementById('crowd-cap'),
    crowdStatsNoCap: document.getElementById('crowd-stats-nocap'),
    crowdStatsCap: document.getElementById('crowd-stats-cap'),
    crowdCapRulePill: document.getElementById('crowd-cap-rule-pill'),
    crowdCapRuleText: document.getElementById('crowd-cap-rule-text'),
    dotInspector: document.getElementById('dot-inspector')
  };

  function resetStableAxesForPreset(presetId) {
    if (presetId === 'cab') {
      stableMaxX = 300;
      stableMaxY = 3.5;
    } else if (presetId === 'flight') {
      stableMaxX = 250;
      stableMaxY = 5.0;
    } else {
      stableMaxX = 350;
      stableMaxY = 4.0;
    }
  }

  function updateStableAxes(res) {
    const { params, withoutCap, withCap } = res;
    const neededY = Math.max(
      2.8,
      Number.isFinite(withoutCap.mStar) ? Math.min(withoutCap.mStar * 1.15, 7.0) : 5.0,
      params.capEnabled ? params.cap * 1.2 : 0
    );
    if (neededY > stableMaxY) {
      stableMaxY = Math.ceil(neededY);
    } else if (neededY < stableMaxY * 0.52 && stableMaxY > 3.5) {
      stableMaxY = Math.max(3.5, Math.ceil(neededY + 0.5));
    }

    const neededX = Math.max(
      220,
      params.k * 100 * 1.08,
      Number.isFinite(withCap.demanded) ? Math.min(withCap.demanded * 1.08, 600) : 250,
      Number.isFinite(withCap.supplied) ? Math.min(withCap.supplied * 1.08, 600) : 250
    );
    if (neededX > stableMaxX) {
      stableMaxX = Math.ceil(neededX / 50) * 50;
    } else if (neededX < stableMaxX * 0.58 && stableMaxX > 250) {
      stableMaxX = Math.max(250, Math.ceil(neededX / 50) * 50);
    }
  }

  function syncSlidersFromState() {
    const preset = M.PRESETS[activePresetId];
    el.p0.min = preset.sliderBounds.p0Min;
    el.p0.max = preset.sliderBounds.p0Max;
    el.p0.step = preset.sliderBounds.p0Step;
    el.cap.min = preset.sliderBounds.capMin;
    el.cap.max = preset.sliderBounds.capMax;

    el.p0.value = state.p0;
    el.k.value = state.k;
    el.x.value = state.x;
    el.e.value = state.e;
    el.h.value = state.h;
    el.cap.value = state.cap;
    el.capToggle.checked = state.capEnabled;
    el.cap.disabled = !state.capEnabled;
    el.capGroup.classList.toggle('disabled', !state.capEnabled);

    el.presetNote.textContent = preset.note;
    el.hintP0.textContent = preset.fareRangeHint;
    simPanel.setAttribute('aria-labelledby', `tab-${activePresetId}`);

    tabButtons.forEach((btn) => {
      const selected = btn.dataset.preset === activePresetId;
      btn.setAttribute('aria-selected', String(selected));
      btn.setAttribute('tabindex', selected ? '0' : '-1');
    });
  }

  function applyPreset(id) {
    activePresetId = id;
    state = { ...M.PRESETS[id] };
    resetStableAxesForPreset(id);
    syncSlidersFromState();
    render();
  }

  function scheduleRender() {
    if (rafPending) return;
    rafPending = true;
    window.requestAnimationFrame(() => {
      rafPending = false;
      render();
    });
  }

  function formatSignedPct(val) {
    const pct = Math.round(val * 100);
    return (pct > 0 ? '+' : '') + pct + '%';
  }

  function renderScenarioCards(res) {
    const { params, withoutCap, withCap } = res;
    const preset = M.PRESETS[activePresetId];

    // Without cap
    el.ncFare.textContent = M.formatINR(withoutCap.fare);
    el.ncMult.textContent = Number.isFinite(withoutCap.m) ? `${M.formatNum(withoutCap.m, 2)}×` : '∞';
    if (withoutCap.floorBinding) {
      el.ncPill.textContent = `Floor binding (${M.formatNum(params.floor, 2)}×)`;
      el.ncPill.className = 'status-pill floor';
      el.ncSub.textContent = `Clearing m* = ${M.formatNum(withoutCap.mStar, 2)}× lies below the floor`;
    } else if (!Number.isFinite(withoutCap.mStar)) {
      el.ncPill.textContent = 'Unbounded';
      el.ncPill.className = 'status-pill floor';
      el.ncSub.textContent = 'Both demand and supply have zero elasticity (e = h = 0)';
    } else {
      el.ncPill.textContent = 'Market clearing';
      el.ncPill.className = 'status-pill';
      el.ncSub.textContent = `m* = ${M.formatNum(withoutCap.mStar, 2)}× (demand equals supply)`;
    }
    el.ncServed.textContent = Math.round(withoutCap.served);
    el.ncWaiting.textContent = Math.round(withoutCap.waiting);
    el.ncPriced.textContent = Math.round(withoutCap.pricedOut);
    el.ncTotal.textContent = M.formatINR(withoutCap.totalPaid);
    el.ncExtra.textContent = M.formatINR(withoutCap.extraPaid);
    el.ncRev.textContent = M.formatINR(withoutCap.operatorRevenue);

    if (withoutCap.surplusSupply > 0.5) {
      el.ncExtraNote.hidden = false;
      el.ncExtraNote.textContent = `Unused capacity: ~${Math.round(withoutCap.surplusSupply)} empty ${preset.unitPlural}.`;
    } else if (withoutCap.discountNewDemand > 0.5) {
      el.ncExtraNote.hidden = false;
      el.ncExtraNote.textContent = `Discount draws ~${Math.round(withoutCap.discountNewDemand)} extra trips beyond the baseline ${Math.round(withoutCap.baseDemand)} pool.`;
    } else {
      el.ncExtraNote.hidden = true;
    }

    // With cap
    el.wcFare.textContent = M.formatINR(withCap.fare);
    el.wcMult.textContent = Number.isFinite(withCap.m) ? `${M.formatNum(withCap.m, 2)}×` : '∞';
    if (!params.capEnabled) {
      el.cardCap.classList.remove('is-capped');
      el.wcPill.textContent = 'Cap switched off';
      el.wcPill.className = 'status-pill';
      el.wcSub.textContent = 'Same as uncapped market until you enable the cap';
    } else if (withCap.capBinding) {
      el.cardCap.classList.add('is-capped');
      el.wcPill.textContent = 'Cap binding';
      el.wcPill.className = 'status-pill binding';
      el.wcSub.textContent = `Held at ${M.formatNum(params.cap, 2)}× (${M.formatINR(params.cap * params.p0)}) below m* = ${M.formatNum(withoutCap.mStar, 2)}×`;
    } else if (withCap.floorBinding) {
      el.cardCap.classList.remove('is-capped');
      el.wcPill.textContent = `Floor binding (${M.formatNum(params.floor, 2)}×)`;
      el.wcPill.className = 'status-pill floor';
      el.wcSub.textContent = `Cap at ${M.formatNum(params.cap, 2)}× is above clearing price`;
    } else {
      el.cardCap.classList.remove('is-capped');
      el.wcPill.textContent = 'Not binding';
      el.wcPill.className = 'status-pill';
      el.wcSub.textContent = `Cap at ${M.formatNum(params.cap, 2)}× (${M.formatINR(params.cap * params.p0)}) is above m*`;
    }
    el.wcServed.textContent = Math.round(withCap.served);
    el.wcWaiting.textContent = Math.round(withCap.waiting);
    el.wcPriced.textContent = Math.round(withCap.pricedOut);
    el.wcTotal.textContent = M.formatINR(withCap.totalPaid);
    el.wcExtra.textContent = M.formatINR(withCap.extraPaid);
    el.wcRev.textContent = M.formatINR(withCap.operatorRevenue);

    if (withCap.surplusSupply > 0.5) {
      el.wcExtraNote.hidden = false;
      el.wcExtraNote.textContent = `Unused capacity: ~${Math.round(withCap.surplusSupply)} empty ${preset.unitPlural}.`;
    } else if (withCap.discountNewDemand > 0.5) {
      el.wcExtraNote.hidden = false;
      el.wcExtraNote.textContent = `Discount draws ~${Math.round(withCap.discountNewDemand)} extra trips beyond the baseline ${Math.round(withCap.baseDemand)} pool.`;
    } else {
      el.wcExtraNote.hidden = true;
    }

    el.summary.textContent = M.buildSummarySentence(res, preset);
  }

  function initChart() {
    chart = new window.Chart(el.chartCanvas.getContext('2d'), {
      type: 'scatter',
      data: {
        datasets: [
          {
            label: 'Demand D(m)',
            data: [],
            borderColor: '#b8322a',
            backgroundColor: '#b8322a',
            borderWidth: 2.6,
            pointRadius: 0,
            pointHitRadius: 8,
            showLine: true,
            fill: false,
            tension: 0,
            order: 3
          },
          {
            label: 'Supply S(m)',
            data: [],
            borderColor: '#15803d',
            backgroundColor: '#15803d',
            borderWidth: 2.6,
            pointRadius: 0,
            pointHitRadius: 8,
            showLine: true,
            fill: false,
            tension: 0,
            order: 3
          },
          {
            label: 'Cap line',
            data: [],
            borderColor: '#0b5d8a',
            borderDash: [7, 5],
            borderWidth: 2,
            pointRadius: 0,
            showLine: true,
            order: 2
          },
          {
            label: 'Floor line',
            data: [],
            borderColor: '#6b7c8a',
            borderDash: [3, 4],
            borderWidth: 1.5,
            pointRadius: 0,
            showLine: true,
            order: 4
          },
          {
            label: 'Shortage gap (waiting)',
            data: [],
            borderColor: '#d97706',
            borderWidth: 4.5,
            pointStyle: ['circle', 'rectRot'],
            pointBackgroundColor: ['#16a34a', '#d97706'],
            pointBorderColor: ['#ffffff', '#ffffff'],
            pointBorderWidth: 1.6,
            pointRadius: [5.5, 6.5],
            showLine: true,
            order: 1
          },
          {
            label: 'Clearing point (m*)',
            data: [],
            borderColor: '#ffffff',
            borderWidth: 2.2,
            backgroundColor: '#141e26',
            pointRadius: 6.5,
            pointHoverRadius: 8,
            showLine: false,
            order: 0
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,          // eliminates slider-drag jitter completely
        animations: false,
        transitions: { active: { animation: { duration: 0 } } },
        interaction: { mode: 'nearest', intersect: false },
        scales: {
          x: {
            type: 'linear',
            min: 0,
            max: stableMaxX,
            title: {
              display: true,
              text: 'Quantity (normal = 100)',
              color: '#374754',
              font: { weight: '650', size: 12 }
            },
            grid: { color: 'rgba(20, 30, 38, 0.08)' },
            border: { color: 'rgba(20, 30, 38, 0.22)' },
            ticks: { color: '#566775', stepSize: 50 }
          },
          y: {
            type: 'linear',
            min: 0,
            max: stableMaxY,
            title: {
              display: true,
              text: 'Price multiplier (× normal fare p₀)',
              color: '#374754',
              font: { weight: '650', size: 12 }
            },
            grid: { color: 'rgba(20, 30, 38, 0.08)' },
            border: { color: 'rgba(20, 30, 38, 0.22)' },
            ticks: {
              color: '#566775',
              stepSize: 0.5,
              callback: (val) => `${val.toFixed(1)}×`
            }
          }
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#141e26',
            titleFont: { weight: '650' },
            callbacks: {
              title: (items) => {
                const p = items[0] && items[0].raw;
                if (!p) return '';
                return `${M.formatNum(p.y, 2)}× (${M.formatINR(p.y * state.p0)})`;
              },
              label: (item) => `${item.dataset.label}: ${Math.round(item.raw.x)} ${M.PRESETS[activePresetId].unitPlural}`
            }
          }
        }
      }
    });
  }

  function renderChart(res) {
    if (typeof window.Chart === 'undefined') {
      el.chartCanvas.hidden = true;
      el.chartFallback.hidden = false;
      return;
    }
    el.chartCanvas.hidden = false;
    el.chartFallback.hidden = true;

    updateStableAxes(res);
    if (!chart) initChart();

    const { params, withoutCap, withCap } = res;
    const curves = M.buildCurves(params, stableMaxY, 220);

    // Keep smooth clipped curves right to the viewport border
    const maxClipX = stableMaxX * 1.15;
    chart.data.datasets[0].data = curves.demandPoints.filter((p) => p.x <= maxClipX && p.x >= 0);
    chart.data.datasets[1].data = curves.supplyPoints.filter((p) => p.x <= maxClipX && p.x >= 0);

    if (params.capEnabled && Number.isFinite(params.cap)) {
      chart.data.datasets[2].label = `Cap (${M.formatNum(params.cap, 2)}×)`;
      chart.data.datasets[2].data = [{ x: 0, y: params.cap }, { x: stableMaxX, y: params.cap }];
    } else {
      chart.data.datasets[2].data = [];
    }

    if (params.floor > 0) {
      chart.data.datasets[3].label = `Floor (${M.formatNum(params.floor, 2)}×)`;
      chart.data.datasets[3].data = [{ x: 0, y: params.floor }, { x: stableMaxX, y: params.floor }];
    } else {
      chart.data.datasets[3].data = [];
    }

    if (withCap.capBinding) {
      chart.data.datasets[4].label = `Shortage / waiting (${Math.round(withCap.waiting)})`;
      chart.data.datasets[4].data = [
        { x: withCap.supplied, y: withCap.m },
        { x: withCap.demanded, y: withCap.m }
      ];
    } else {
      chart.data.datasets[4].data = [];
    }

    if (Number.isFinite(withoutCap.mStar) && withoutCap.mStar <= stableMaxY && withoutCap.served <= stableMaxX) {
      chart.data.datasets[5].label = `Clearing point (m* = ${M.formatNum(withoutCap.mStar, 2)}×)`;
      chart.data.datasets[5].data = [{ x: withoutCap.served, y: withoutCap.mStar }];
    } else {
      chart.data.datasets[5].data = [];
    }

    chart.options.scales.x.max = stableMaxX;
    chart.options.scales.x.title.text = `Quantity (${M.PRESETS[activePresetId].unitPlural}, normal = 100)`;
    chart.options.scales.x.ticks.stepSize = stableMaxX > 450 ? 100 : 50;
    chart.options.scales.y.max = stableMaxY;
    chart.options.scales.y.ticks.stepSize = stableMaxY > 5.5 ? 1.0 : 0.5;

    chart.update('none');
  }

  function svgEl(tag, attrs) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, String(v));
    }
    return node;
  }

  function inspectTraveller(t) {
    const statusLabel = {
      served: 'Served',
      waiting: 'Waiting (no seat)',
      pricedOut: 'Priced out'
    };
    const incLabel = {
      lower: 'Lower income',
      middle: 'Middle income',
      higher: 'Higher income'
    };
    const urgLabel = {
      urgent: 'High urgency',
      important: 'Important trip',
      routine: 'Routine / flexible'
    };
    const wtpStr = t.wtpMultiplier >= 12 ? '>12×' : `${M.formatNum(t.wtpMultiplier, 2)}× (${M.formatINR(t.wtpRupees)})`;
    el.dotInspector.textContent =
      `Traveller #${t.id + 1} · ${incLabel[t.incomeTier]} · ${urgLabel[t.urgency]} · Max WTP: ${wtpStr} · Arrival #${t.arrivalOrder + 1} → Without cap: ${statusLabel[t.noCapStatus]} | With cap: ${statusLabel[t.withCapStatus]}.`;
  }

  function drawCrowdGrid(svgNode, travellers, statusField, orderMode, params) {
    while (svgNode.firstChild) svgNode.removeChild(svgNode.firstChild);

    const ordered = travellers.slice().sort((a, b) =>
      orderMode === 'wtp' ? a.wtpRank - b.wtpRank : a.arrivalOrder - b.arrivalOrder
    );

    const N = ordered.length;
    const cols = N <= 100 ? 15 : (N <= 220 ? 20 : 25);
    const cell = 20;
    const pad = 8;
    const rows = Math.ceil(N / cols);
    const width = cols * cell + pad * 2;
    const height = rows * cell + pad * 2;

    svgNode.setAttribute('viewBox', `0 0 ${width} ${height}`);

    ordered.forEach((t, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = pad + col * cell + cell / 2;
      const cy = pad + row * cell + cell / 2;
      const st = t[statusField];
      const urgent = t.urgency === 'urgent';

      const g = svgEl('g', {
        tabindex: '0',
        role: 'button',
        'aria-label': `Traveller ${t.id + 1}, ${st}, ${t.urgency} urgency, ${t.incomeTier} income`,
        style: 'cursor:pointer'
      });

      if (st === 'served') {
        g.appendChild(svgEl('circle', {
          cx,
          cy,
          r: urgent ? 6.6 : 5.8,
          fill: '#16a34a',
          stroke: urgent ? '#141e26' : '#f8f7f4',
          'stroke-width': urgent ? 2 : 0.9
        }));
      } else if (st === 'waiting') {
        g.appendChild(svgEl('polygon', {
          points: `${cx},${cy - 6.8} ${cx + 6.8},${cy} ${cx},${cy + 6.8} ${cx - 6.8},${cy}`,
          fill: '#d97706',
          stroke: urgent ? '#141e26' : '#f8f7f4',
          'stroke-width': urgent ? 1.8 : 0.9
        }));
      } else {
        g.appendChild(svgEl('rect', {
          x: cx - 5.2,
          y: cy - 5.2,
          width: 10.4,
          height: 10.4,
          rx: 1.5,
          fill: '#ffffff',
          stroke: urgent ? '#141e26' : '#dc4c46',
          'stroke-width': urgent ? 1.9 : 1.5
        }));
        g.appendChild(svgEl('line', {
          x1: cx - 4.4,
          y1: cy + 4.4,
          x2: cx + 4.4,
          y2: cy - 4.4,
          stroke: '#dc4c46',
          'stroke-width': 1.6
        }));
      }

      const show = () => inspectTraveller(t, params);
      g.addEventListener('mouseenter', show);
      g.addEventListener('click', show);
      g.addEventListener('focus', show);
      svgNode.appendChild(g);
    });
  }

  function renderCrowdStats(container, summary) {
    const pct = (num, den) => den > 0 ? `${Math.round((num / den) * 100)}%` : '—';
    container.innerHTML = `
      <div>
        <span class="crowd-stat-label">Urgent travellers served</span>
        <span class="crowd-stat-val">${summary.urgentServed} / ${summary.urgentTotal} (${pct(summary.urgentServed, summary.urgentTotal)})</span>
      </div>
      <div>
        <span class="crowd-stat-label">Lower-income urgent served</span>
        <span class="crowd-stat-val">${summary.lowerUrgentServed} / ${summary.lowerUrgentTotal} (${pct(summary.lowerUrgentServed, summary.lowerUrgentTotal)})</span>
      </div>
      <div>
        <span class="crowd-stat-label">Higher-income routine served</span>
        <span class="crowd-stat-val">${summary.higherRoutineServed} / ${summary.higherRoutineTotal} (${pct(summary.higherRoutineServed, summary.higherRoutineTotal)})</span>
      </div>
      <div>
        <span class="crowd-stat-label">Left behind (wait + priced out)</span>
        <span class="crowd-stat-val">${summary.waiting + summary.pricedOut} of ${summary.total}</span>
      </div>
    `;
  }

  function renderCrowd(res) {
    const crowd = M.simulateCrowd(res, queueSeed);
    el.crowdTotalLabel.textContent = crowd.travellers.length;
    el.seedDisplay.textContent = queueSeed;

    drawCrowdGrid(el.crowdNoCap, crowd.travellers, 'noCapStatus', 'wtp', res.params);
    const capOrder = res.withCap.capBinding ? 'fcfs' : 'wtp';
    drawCrowdGrid(el.crowdCap, crowd.travellers, 'withCapStatus', capOrder, res.params);

    if (!res.params.capEnabled) {
      el.crowdCapRulePill.textContent = 'Cap off (highest WTP)';
      el.crowdCapRulePill.className = 'status-pill';
      el.crowdCapRuleText.textContent = 'With the cap switched off, both grids follow willingness to pay.';
    } else if (res.withCap.capBinding) {
      el.crowdCapRulePill.textContent = 'First come, first served';
      el.crowdCapRulePill.className = 'status-pill binding';
      el.crowdCapRuleText.textContent = 'Travellers shown in seeded random arrival order (top-left → bottom-right). Priced-out riders stay crossed squares.';
    } else {
      el.crowdCapRulePill.textContent = 'Cap not binding';
      el.crowdCapRulePill.className = 'status-pill';
      el.crowdCapRuleText.textContent = 'No queue forms because the cap sits above the clearing price; everyone willing to pay gets a seat.';
    }

    renderCrowdStats(el.crowdStatsNoCap, crowd.noCapSummary);
    renderCrowdStats(el.crowdStatsCap, crowd.withCapSummary);
  }

  function renderControlsReadout() {
    el.valP0.textContent = M.formatINR(state.p0);
    el.valK.textContent = `${M.formatNum(state.k, 1)}×`;
    el.valX.textContent = formatSignedPct(state.x);
    el.valE.textContent = M.formatNum(state.e, 2);
    el.valH.textContent = M.formatNum(state.h, 2);
    el.valCap.textContent = `${M.formatNum(state.cap, 2)}×`;
    el.hintCap.textContent = state.capEnabled
      ? `Maximum fare: ${M.formatINR(state.cap * state.p0)} per trip.`
      : 'Cap is switched off (cap = ∞). Toggle on to test a ceiling.';

    if (state.floor > 0) {
      el.valFloor.textContent = `${M.formatNum(state.floor, 2)}×`;
      el.hintFloor.textContent = `Active floor at ${M.formatINR(state.floor * state.p0)} (MVAG 2025 allows 0.5× base fare as minimum).`;
    } else {
      el.valFloor.textContent = 'None';
      el.hintFloor.textContent = 'No fare floor in this preset (floor = 0).';
    }
  }

  function render() {
    renderControlsReadout();
    const res = M.simulate(state);
    renderScenarioCards(res);
    renderChart(res);
    renderCrowd(res);
  }

  // ---- Event Listeners ----
  tabButtons.forEach((btn, idx) => {
    btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const dir = e.key === 'ArrowRight' ? 1 : -1;
        const next = tabButtons[(idx + dir + tabButtons.length) % tabButtons.length];
        next.focus();
        applyPreset(next.dataset.preset);
      }
    });
  });

  function bindRange(input, key) {
    input.addEventListener('input', () => {
      state[key] = parseFloat(input.value);
      scheduleRender();
    });
  }
  bindRange(el.p0, 'p0');
  bindRange(el.k, 'k');
  bindRange(el.x, 'x');
  bindRange(el.e, 'e');
  bindRange(el.h, 'h');
  bindRange(el.cap, 'cap');

  el.capToggle.addEventListener('change', () => {
    state.capEnabled = el.capToggle.checked;
    el.cap.disabled = !state.capEnabled;
    el.capGroup.classList.toggle('disabled', !state.capEnabled);
    render();
  });

  el.resetBtn.addEventListener('click', () => {
    state = { ...M.PRESETS[activePresetId] };
    resetStableAxesForPreset(activePresetId);
    syncSlidersFromState();
    render();
  });

  el.trySupplyBtn.addEventListener('click', () => {
    state.x = 0.10;
    syncSlidersFromState();
    render();
  });

  el.trySpikeBtn.addEventListener('click', () => {
    state.k = Math.min(4.5, Math.max(3.5, state.k + 1.0));
    syncSlidersFromState();
    render();
  });

  el.shuffleBtn.addEventListener('click', () => {
    queueSeed = ((queueSeed * 1664525 + 1013904223) >>> 0) % 99999999;
    render();
  });

  resetStableAxesForPreset(activePresetId);
  syncSlidersFromState();
  render();
})();
