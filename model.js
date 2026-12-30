/**
 * Surge Pricing Simulator (India) — Core Economic Model
 *
 * Pure, dependency-free module usable both in browsers (window.SurgeModel)
 * and in Node.js (module.exports).
 *
 * Model specification (normal demand and supply = 100, normal fare = p0, m = fare / p0):
 *   Demand:                   D(m) = 100 * k * m^(-e)
 *   Supply:                   S(m) = 100 * (1 + x) * m^h
 *   Market-clearing mult.:    m*   = (k / (1 + x))^(1 / (e + h))
 *   Charged multiplier:       m    = max(floor, min(m*, cap))   [no cap => cap = Infinity]
 *   Served:                   min(D(m), S(m))
 *   Waiting:                  max(0, D(m) - S(m))   [wants to pay at fare m*p0, gets nothing]
 *   Priced out:               max(0, 100 * k - D(m))
 *   Fare (INR):               m * p0
 *   Total paid (INR):         served * fare
 *   Extra paid vs p0 (INR):   served * (fare - p0)
 *   Operator revenue (INR):   served * fare  (gross, before commissions/taxes/operating costs)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SurgeModel = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const BASE_QTY = 100;

  /**
   * Illustrative presets (NOT estimated from empirical Indian datasets).
   */
  const PRESETS = {
    cab: {
      id: 'cab',
      tabLabel: 'Ride apps',
      subtitle: 'Rapido, Ola, Uber',
      name: 'Rainy evening cab',
      note: 'Uses the central MVAG 2025 band (0.5× to 2.0×) as a reference; individual states set stricter rules.',
      k: 1.8,
      e: 0.6,
      h: 1.0,
      x: 0.0,
      p0: 250,
      cap: 2.0,
      capEnabled: true,
      capLabel: 'Central guideline cap (2.0x)',
      floor: 0.5,
      unitSingular: 'ride',
      unitPlural: 'rides',
      travellerSingular: 'rider',
      travellerPlural: 'riders',
      fareRangeHint: 'Typical short-to-mid city ride base fare (illustrative)',
      sliderBounds: {
        p0Min: 50,
        p0Max: 1500,
        p0Step: 10,
        capMin: 1.0,
        capMax: 5.0
      }
    },
    flight: {
      id: 'flight',
      tabLabel: 'Airlines',
      subtitle: 'Panic exit flight',
      name: 'Panic exit flight',
      note: 'Normal fare ₹7,500 sits inside the ₹5,000–10,000 Srinagar–Delhi band reported by The Tribune; the 1.5× cap is hypothetical.',
      k: 2.0,
      e: 0.5,
      h: 0.0,
      x: 0.0,
      p0: 7500,
      cap: 1.5,
      capEnabled: true,
      capLabel: 'Hypothetical cap (1.5x)',
      floor: 0,
      unitSingular: 'seat',
      unitPlural: 'seats',
      travellerSingular: 'passenger',
      travellerPlural: 'passengers',
      fareRangeHint: 'Illustrative normal one-way economy fare (Srinagar–Delhi normal band: ₹5,000–10,000)',
      sliderBounds: {
        p0Min: 2000,
        p0Max: 15000,
        p0Step: 250,
        capMin: 1.0,
        capMax: 6.0
      }
    },
    bus: {
      id: 'bus',
      tabLabel: 'Buses',
      subtitle: 'Festival bus',
      name: 'Festival bus',
      note: 'Normal fare ₹1,500 sits inside the ₹1,000–1,800 Pune–Nagpur band reported by The Hitavada; Maharashtra caps private festive fares at 1.5× MSRTC.',
      k: 3.0,
      e: 0.8,
      h: 0.3,
      x: 0.0,
      p0: 1500,
      cap: 1.5,
      capEnabled: true,
      capLabel: 'Maharashtra guideline cap (1.5x MSRTC)',
      floor: 0,
      unitSingular: 'seat',
      unitPlural: 'seats',
      travellerSingular: 'passenger',
      travellerPlural: 'passengers',
      fareRangeHint: 'Illustrative normal one-way fare (Pune–Nagpur normal band: ₹1,000–1,800)',
      sliderBounds: {
        p0Min: 300,
        p0Max: 4000,
        p0Step: 50,
        capMin: 1.0,
        capMax: 5.0
      }
    }
  };

  /**
   * Mulberry32 deterministic PRNG so queue ordering is reproducible.
   */
  function createRng(seed) {
    let a = (seed >>> 0) || 1;
    return function next() {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Quantity demanded at multiplier m.
   * D(m) = 100 * k * m^(-e)
   */
  function demandAt(m, k, e) {
    if (m <= 0) {
      return e > 0 ? Infinity : BASE_QTY * k;
    }
    return BASE_QTY * k * Math.pow(m, -e);
  }

  /**
   * Quantity supplied at multiplier m.
   * S(m) = 100 * (1 + x) * m^h
   */
  function supplyAt(m, x, h) {
    if (m <= 0) {
      return h > 0 ? 0 : BASE_QTY * (1 + x);
    }
    return BASE_QTY * (1 + x) * Math.pow(m, h);
  }

  /**
   * Market-clearing multiplier m* = (k / (1 + x))^(1 / (e + h)).
   * Handles the degenerate case e + h === 0 safely without NaN.
   */
  function marketClearingMultiplier(k, e, h, x) {
    const ratio = k / (1 + x);
    const sumElast = e + h;
    if (sumElast <= 0) {
      if (Math.abs(ratio - 1) < 1e-12) return 1;
      return ratio > 1 ? Infinity : 0;
    }
    if (ratio <= 0) return 0;
    return Math.pow(ratio, 1 / sumElast);
  }

  /**
   * Solve outcomes at a given multiplier bound set (floor, cap).
   */
  function evaluateScenario(params, options) {
    const k = Number(params.k);
    const e = Number(params.e);
    const h = Number(params.h);
    const x = Number(params.x);
    const p0 = Number(params.p0);
    const floor = (params.floor === null || params.floor === undefined || params.floor === 'none')
      ? 0
      : Math.max(0, Number(params.floor));

    const capRaw = options && options.cap !== undefined ? options.cap : Infinity;
    const cap = (capRaw === null || capRaw === Infinity) ? Infinity : Math.max(0.01, Number(capRaw));

    const mStar = marketClearingMultiplier(k, e, h, x);

    // Charged multiplier: m = max(floor, min(m*, cap))
    const mCapped = Math.min(mStar, cap);
    const m = Math.max(floor, mCapped);

    // Guard if m* is Infinity and cap is Infinity
    const mFinite = Number.isFinite(m) ? m : m;
    const demanded = demandAt(mFinite, k, e);
    const supplied = supplyAt(mFinite, x, h);
    const served = Math.min(demanded, supplied);
    const waiting = Math.max(0, demanded - supplied);
    const baseDemand = BASE_QTY * k;
    const pricedOut = Math.max(0, baseDemand - demanded);
    const surplusSupply = Math.max(0, supplied - demanded);
    const discountNewDemand = Math.max(0, demanded - baseDemand);

    const fare = Number.isFinite(m) ? m * p0 : Infinity;
    const totalPaid = Number.isFinite(fare) ? served * fare : Infinity;
    const extraPaid = Number.isFinite(fare) ? served * (fare - p0) : Infinity;
    const operatorRevenue = totalPaid;

    const capBinding = Number.isFinite(cap) && mStar > cap + 1e-9 && m <= cap + 1e-9;
    const floorBinding = floor > 0 && mCapped < floor - 1e-9;

    return {
      mStar,
      m,
      cap,
      floor,
      baseDemand,
      demanded,
      supplied,
      served,
      waiting,
      pricedOut,
      surplusSupply,
      discountNewDemand,
      fare,
      totalPaid,
      extraPaid,
      operatorRevenue,
      capBinding,
      floorBinding
    };
  }

  /**
   * Simulate both "without cap" and "with cap" side by side.
   */
  function simulate(params) {
    const capEnabled = params.capEnabled !== false;
    const configuredCap = (params.cap === null || params.cap === undefined || !Number.isFinite(Number(params.cap)))
      ? Infinity
      : Number(params.cap);

    const withoutCap = evaluateScenario(params, { cap: Infinity });
    const withCap = evaluateScenario(params, { cap: capEnabled ? configuredCap : Infinity });

    return {
      params: {
        k: Number(params.k),
        e: Number(params.e),
        h: Number(params.h),
        x: Number(params.x),
        p0: Number(params.p0),
        cap: configuredCap,
        capEnabled,
        floor: (params.floor === null || params.floor === undefined || params.floor === 'none')
          ? 0
          : Math.max(0, Number(params.floor))
      },
      withoutCap,
      withCap
    };
  }

  /**
   * Build demand & supply curves over a range of multipliers for plotting.
   */
  function buildCurves(params, maxMultiplier, steps) {
    const count = steps || 120;
    const mMax = maxMultiplier || 6;
    const minM = 0.25;
    const demandPoints = [];
    const supplyPoints = [];

    for (let i = 0; i <= count; i++) {
      const m = minM + ((mMax - minM) * i) / count;
      const d = demandAt(m, params.k, params.e);
      const s = supplyAt(m, params.x, params.h);
      demandPoints.push({ x: d, y: m });
      supplyPoints.push({ x: s, y: m });
    }
    return { demandPoints, supplyPoints, minM, maxM: mMax };
  }

  /**
   * Generate a deterministic crowd of travellers for the dot visualization.
   *
   * Each traveller has:
   *  - id (0..N-1)
   *  - wtpMultiplier: inverse-demand quantile matching D(m) = 100 * k * m^(-e)
   *  - incomeTier: 'lower' | 'middle' | 'higher'
   *  - urgency: 'routine' | 'important' | 'urgent'
   *  - arrivalOrder: seeded random permutation index (0..N-1)
   *  - noCapStatus: 'served' | 'waiting' | 'pricedOut'
   *  - withCapStatus: 'served' | 'waiting' | 'pricedOut'
   *
   * Note: We keep counts faithful to D(m) and S(m) (rounded to integer travellers).
   * Mixed income + urgency illustrates that high WTP reflects both urgency and ability to pay.
   */
  function simulateCrowd(result, seed) {
    const rng = createRng(seed === undefined ? 20250422 : seed);
    const { params, withoutCap, withCap } = result;
    const N = Math.max(1, Math.round(params.k * BASE_QTY));

    // Create shuffled arrival order (first come, first served under a cap)
    const arrivalOrder = Array.from({ length: N }, (_, idx) => idx);
    for (let i = arrivalOrder.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arrivalOrder[i];
      arrivalOrder[i] = arrivalOrder[j];
      arrivalOrder[j] = tmp;
    }

    // Build travellers ranked from highest WTP (rank 1) to lowest WTP (rank N).
    // Inverse demand: m(r) = (r / (100 * k))^(-1 / e), capped at 12 for display readability.
    const travellers = [];
    for (let rank = 1; rank <= N; rank++) {
      let wtp;
      if (params.e <= 0) {
        wtp = 12;
      } else {
        wtp = Math.pow(rank / (BASE_QTY * params.k), -1 / params.e);
        if (!Number.isFinite(wtp) || wtp > 12) wtp = 12;
      }

      // Higher WTP correlates positively (but imperfectly!) with both income & urgency.
      const quantile = 1 - (rank - 1) / N; // 1 = highest WTP, 0 = lowest WTP
      const rInc = rng();
      const rUrg = rng();

      let incomeTier;
      if (quantile > 0.65) {
        incomeTier = rInc < 0.55 ? 'higher' : (rInc < 0.85 ? 'middle' : 'lower');
      } else if (quantile > 0.30) {
        incomeTier = rInc < 0.25 ? 'higher' : (rInc < 0.72 ? 'middle' : 'lower');
      } else {
        incomeTier = rInc < 0.08 ? 'higher' : (rInc < 0.38 ? 'middle' : 'lower');
      }

      let urgency;
      if (quantile > 0.65) {
        urgency = rUrg < 0.48 ? 'urgent' : (rUrg < 0.82 ? 'important' : 'routine');
      } else if (quantile > 0.30) {
        urgency = rUrg < 0.30 ? 'urgent' : (rUrg < 0.68 ? 'important' : 'routine');
      } else {
        urgency = rUrg < 0.22 ? 'urgent' : (rUrg < 0.56 ? 'important' : 'routine');
      }

      travellers.push({
        id: rank - 1,
        wtpRank: rank,
        wtpMultiplier: wtp,
        wtpRupees: wtp * params.p0,
        incomeTier,
        urgency,
        arrivalOrder: arrivalOrder[rank - 1],
        noCapStatus: 'pricedOut',
        withCapStatus: 'pricedOut'
      });
    }

    // Helper: assign statuses matching model counts cleanly.
    function assignStatuses(scenario, field, allocationMode) {
      const willingCount = Math.min(N, Math.round(scenario.demanded));
      const servedTarget = Math.min(willingCount, Math.round(scenario.served));

      const willing = travellers.slice(0, willingCount);
      for (let i = 0; i < travellers.length; i++) {
        travellers[i][field] = 'pricedOut';
      }

      let orderedWilling;
      if (allocationMode === 'wtp') {
        orderedWilling = willing.slice().sort((a, b) => a.wtpRank - b.wtpRank);
      } else {
        // First come, first served among those willing to pay the capped fare
        orderedWilling = willing.slice().sort((a, b) => a.arrivalOrder - b.arrivalOrder);
      }

      for (let i = 0; i < orderedWilling.length; i++) {
        orderedWilling[i][field] = i < servedTarget ? 'served' : 'waiting';
      }
    }

    // Without cap: seats go to highest willingness to pay.
    // (If a floor binds above m*, shortage is zero; if somehow waiting > 0, still highest WTP.)
    assignStatuses(withoutCap, 'noCapStatus', 'wtp');

    // With cap: if cap actually binds (waiting > 0), seats go first come, first served.
    // If cap does not bind, everyone willing to pay m is served regardless of order.
    assignStatuses(withCap, 'withCapStatus', withCap.capBinding ? 'fcfs' : 'wtp');

    function summarize(field) {
      const counts = {
        total: N,
        served: 0,
        waiting: 0,
        pricedOut: 0,
        urgentTotal: 0,
        urgentServed: 0,
        urgentWaiting: 0,
        urgentPricedOut: 0,
        lowerUrgentTotal: 0,
        lowerUrgentServed: 0,
        higherRoutineTotal: 0,
        higherRoutineServed: 0
      };
      for (const t of travellers) {
        const s = t[field];
        counts[s]++;
        if (t.urgency === 'urgent') {
          counts.urgentTotal++;
          if (s === 'served') counts.urgentServed++;
          else if (s === 'waiting') counts.urgentWaiting++;
          else counts.urgentPricedOut++;
          if (t.incomeTier === 'lower') {
            counts.lowerUrgentTotal++;
            if (s === 'served') counts.lowerUrgentServed++;
          }
        }
        if (t.incomeTier === 'higher' && t.urgency === 'routine') {
          counts.higherRoutineTotal++;
          if (s === 'served') counts.higherRoutineServed++;
        }
      }
      return counts;
    }

    return {
      travellers,
      noCapSummary: summarize('noCapStatus'),
      withCapSummary: summarize('withCapStatus'),
      note: 'Each dot represents one traveller in the baseline demand pool (100 × k). Income and urgency tags are illustrative and seeded for reproducibility; discounts below p0 can draw extra trips beyond this pool.'
    };
  }

  /**
   * Format INR cleanly using Indian digit grouping (e.g., ₹1,25,000).
   */
  function formatINR(value) {
    if (!Number.isFinite(value)) return 'Unbounded';
    const rounded = Math.round(value);
    const sign = rounded < 0 ? '−' : '';
    return sign + '₹' + Math.abs(rounded).toLocaleString('en-IN');
  }

  function formatNum(value, decimals) {
    if (!Number.isFinite(value)) return '∞';
    return value.toFixed(decimals === undefined ? 1 : decimals);
  }

  /**
   * Build a plain-language summary sentence that updates with every slider.
   */
  function buildSummarySentence(result, meta) {
    const unit = (meta && meta.unitPlural) || 'seats';
    const { params, withoutCap, withCap } = result;
    const capOn = params.capEnabled && Number.isFinite(params.cap);

    if (params.e + params.h <= 0) {
      if (params.k > 1 + params.x) {
        return `Both demand and supply are completely unresponsive to price (e = 0, h = 0), so no price can clear a ${formatNum(params.k, 1)}× rush against ${formatNum(1 + params.x, 2)}× capacity; ${capOn ? `at the ${formatNum(params.cap, 2)}× cap (${formatINR(withCap.fare)}), ${Math.round(withCap.served)} ${unit} are filled and ${Math.round(withCap.waiting)} travellers stay queued.` : 'without a cap, the theoretical clearing price shoots off without bound.'}`;
      }
      return `Supply matches or exceeds demand with zero price sensitivity, so there is no shortage at normal fare (${formatINR(params.p0)}).`;
    }

    if (withoutCap.floorBinding && !capOn) {
      return `Demand is weak enough that the ${formatNum(params.floor, 2)}× fare floor (${formatINR(withoutCap.fare)}) sits above the ${formatNum(withoutCap.mStar, 2)}× clearing point; ${Math.round(withoutCap.served)} ${unit} are taken, leaving roughly ${Math.round(withoutCap.surplusSupply)} unused.`;
    }

    if (!capOn) {
      if (withoutCap.mStar <= 1.001) {
        return `With the cap switched off and ${formatNum(params.x * 100, 0)}% extra capacity added, the market clears at ${formatNum(withoutCap.m, 2)}× (${formatINR(withoutCap.fare)}), serving ${Math.round(withoutCap.served)} ${unit} with no shortage.`;
      }
      return `With the cap switched off, the fare rises to ${formatNum(withoutCap.m, 2)}× (${formatINR(withoutCap.fare)}) to clear the market: ${Math.round(withoutCap.served)} ${unit} are served, zero travellers wait in a queue, and ${Math.round(withoutCap.pricedOut)} are priced out.`;
    }

    if (!withCap.capBinding) {
      if (withCap.floorBinding) {
        return `The ${formatNum(params.floor, 2)}× floor (${formatINR(withCap.fare)}) holds the fare above the ${formatNum(withCap.mStar, 2)}× clearing point, so the ${formatNum(params.cap, 2)}× cap does not bite; ${Math.round(withCap.served)} ${unit} are used and about ${Math.round(withCap.surplusSupply)} go empty.`;
      }
      return `The ${formatNum(params.cap, 2)}× cap (${formatINR(params.cap * params.p0)}) does not bind here because the market already clears at ${formatNum(withoutCap.mStar, 2)}× (${formatINR(withoutCap.fare)}): both panels match at ${Math.round(withCap.served)} ${unit} served and ${Math.round(withCap.pricedOut)} priced out.`;
    }

    // Cap IS binding
    const supplyDelta = Math.round(withoutCap.served - withCap.served);
    const supplyClause = supplyDelta > 0
      ? `supply shrinks by ${supplyDelta} ${unit} (${Math.round(withoutCap.served)} → ${Math.round(withCap.served)})`
      : `all ${Math.round(withCap.served)} ${unit} still operate (h = 0, so capacity doesn’t fall)`;
    const pricedOutDrop = Math.round(withoutCap.pricedOut - withCap.pricedOut);

    return `Capping the fare at ${formatNum(withCap.m, 2)}× (${formatINR(withCap.fare)}) instead of letting it reach ${formatNum(withoutCap.m, 2)}× (${formatINR(withoutCap.fare)}) saves riders ${formatINR(withoutCap.fare - withCap.fare)} per trip and brings ${pricedOutDrop} priced-out travellers back into the market — but ${supplyClause}, leaving about ${Math.round(withCap.waiting)} travellers waiting with no seat and ${Math.round(withCap.pricedOut)} still priced out.`;
  }

  return {
    BASE_QTY,
    PRESETS,
    demandAt,
    supplyAt,
    marketClearingMultiplier,
    evaluateScenario,
    simulate,
    buildCurves,
    simulateCrowd,
    createRng,
    formatINR,
    formatNum,
    buildSummarySentence
  };
});
