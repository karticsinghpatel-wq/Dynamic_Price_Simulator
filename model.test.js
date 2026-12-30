/**
 * Unit tests for SurgeModel (model.js)
 * Run with: node model.test.js
 */
'use strict';

const assert = require('assert');
const M = require('./model.js');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL  ${name}`);
    console.error(`      ${err.message}`);
    failed++;
  }
}

function approx(actual, expected, tol, msg) {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${msg || 'approx mismatch'}: expected ${expected} ± ${tol}, got ${actual}`
  );
}

// --- Definition-of-done core tests ---

test('Panic exit preset: m* = 4.00', () => {
  const res = M.simulate(M.PRESETS.flight);
  approx(res.withoutCap.mStar, 4.0, 1e-9, 'm*');
  approx(res.withoutCap.m, 4.0, 1e-9, 'charged m without cap');
  approx(res.withoutCap.served, 100, 1e-9, 'served without cap');
  approx(res.withoutCap.waiting, 0, 1e-9, 'waiting without cap');
  approx(res.withoutCap.pricedOut, 100, 1e-9, 'priced out without cap');
  approx(res.withoutCap.fare, 30000, 1e-6, 'fare at p0=7500');
  approx(res.withoutCap.extraPaid, 2250000, 1e-3, 'extra paid');
  approx(res.withoutCap.operatorRevenue, 3000000, 1e-3, 'operator revenue');
});

test('Panic exit preset with x = 0.10: m* ≈ 3.31', () => {
  const res = M.simulate({ ...M.PRESETS.flight, x: 0.10 });
  approx(res.withoutCap.mStar, 400 / 121, 1e-9, 'exact m*');
  assert.strictEqual(res.withoutCap.mStar.toFixed(2), '3.31');
  approx(res.withoutCap.served, 110, 1e-9, 'served without cap with +10% capacity');
});

test('Panic exit preset with x = 0.10 and cap = 1.5: served = 110, waiting ≈ 53', () => {
  const res = M.simulate({ ...M.PRESETS.flight, x: 0.10, cap: 1.5, capEnabled: true });
  assert.strictEqual(res.withCap.capBinding, true);
  approx(res.withCap.m, 1.5, 1e-9, 'charged m');
  approx(res.withCap.served, 110, 1e-9, 'served');
  approx(res.withCap.waiting, 200 * Math.pow(1.5, -0.5) - 110, 1e-9, 'waiting exact');
  assert.strictEqual(Math.round(res.withCap.waiting), 53);
  approx(res.withCap.pricedOut, 200 - 200 * Math.pow(1.5, -0.5), 1e-9, 'pricedOut exact');
});

// --- Additional presets & edge cases ---

test('Rainy evening cab preset: floor=0.5, cap=2.0 (non-binding at k=1.8)', () => {
  const res = M.simulate(M.PRESETS.cab);
  const expectedM = Math.pow(1.8, 1 / 1.6);
  approx(res.withoutCap.mStar, expectedM, 1e-9);
  assert.strictEqual(res.withCap.capBinding, false);
  approx(res.withCap.m, res.withoutCap.m, 1e-9);
  approx(res.withCap.waiting, 0, 1e-9);
});

test('Rainy evening cab floor binds under weak demand (k=0.2)', () => {
  const res = M.simulate({ ...M.PRESETS.cab, k: 0.2 });
  assert.strictEqual(res.withoutCap.floorBinding, true);
  approx(res.withoutCap.m, 0.5, 1e-9);
  assert.ok(res.withoutCap.surplusSupply > 0, 'expected unused capacity above demand');
  approx(res.withoutCap.waiting, 0, 1e-9);
});

test('Festival bus preset: cap=1.5 binds and reduces supply', () => {
  const res = M.simulate(M.PRESETS.bus);
  approx(res.withoutCap.mStar, Math.pow(3.0, 1 / 1.1), 1e-9);
  assert.strictEqual(res.withCap.capBinding, true);
  assert.ok(res.withCap.served < res.withoutCap.served, 'cap should shrink supply when h > 0');
  assert.ok(res.withCap.waiting > 0, 'cap should create waiting queue');
  assert.ok(res.withCap.pricedOut < res.withoutCap.pricedOut, 'cap should reduce priced out');
  approx(res.withCap.served + res.withCap.waiting + res.withCap.pricedOut, 300, 1e-6, 'conservation of baseline demand');
});

test('Cap off switch disables cap even when m* > cap', () => {
  const res = M.simulate({ ...M.PRESETS.flight, cap: 1.5, capEnabled: false });
  assert.strictEqual(res.withCap.capBinding, false);
  approx(res.withCap.m, 4.0, 1e-9);
  approx(res.withCap.waiting, 0, 1e-9);
});

test('Accounting identities: totalPaid = served * fare, extraPaid = served * (fare - p0)', () => {
  for (const preset of Object.values(M.PRESETS)) {
    const res = M.simulate(preset);
    for (const sc of [res.withoutCap, res.withCap]) {
      approx(sc.totalPaid, sc.served * sc.fare, 1e-6);
      approx(sc.extraPaid, sc.served * (sc.fare - preset.p0), 1e-6);
      approx(sc.operatorRevenue, sc.totalPaid, 1e-6);
    }
  }
});

test('Crowd simulation is deterministic, matches totals, and differs under binding cap', () => {
  const res = M.simulate({ ...M.PRESETS.flight, x: 0.10, cap: 1.5, capEnabled: true });
  const c1 = M.simulateCrowd(res, 12345);
  const c2 = M.simulateCrowd(res, 12345);
  assert.strictEqual(c1.travellers.length, 200);
  assert.deepStrictEqual(c1.withCapSummary, c2.withCapSummary);
  assert.strictEqual(c1.withoutCapSummary ? c1.withoutCapSummary.served : c1.noCapSummary.served, 110);
  assert.strictEqual(c1.noCapSummary.waiting, 0);
  assert.strictEqual(c1.withCapSummary.served, 110);
  approx(c1.withCapSummary.waiting, 53, 1);
  assert.strictEqual(
    c1.withCapSummary.served + c1.withCapSummary.waiting + c1.withCapSummary.pricedOut,
    200
  );
  // Confirm FCFS leaves at least one higher-WTP traveller waiting under binding cap
  const willingAtCap = c1.travellers.filter((t) => t.withCapStatus !== 'pricedOut');
  const maxWaitingRank = Math.min(...willingAtCap.filter((t) => t.withCapStatus === 'waiting').map((t) => t.wtpRank));
  const minServedRank = Math.max(...willingAtCap.filter((t) => t.withCapStatus === 'served').map((t) => t.wtpRank));
  assert.ok(maxWaitingRank < minServedRank, 'FCFS should shuffle who gets served among willing travellers');
});

test('Degenerate e = 0, h = 0 does not produce NaN', () => {
  const res = M.simulate({ k: 2.0, e: 0, h: 0, x: 0, p0: 1000, cap: 1.5, capEnabled: true, floor: 0 });
  assert.strictEqual(res.withoutCap.mStar, Infinity);
  approx(res.withCap.m, 1.5, 1e-9);
  approx(res.withCap.served, 100, 1e-9);
  approx(res.withCap.waiting, 100, 1e-9);
  assert.ok(!Number.isNaN(res.withCap.fare));
});

test('Indian rupee formatter formats lakhs cleanly', () => {
  assert.strictEqual(M.formatINR(30000), '₹30,000');
  assert.strictEqual(M.formatINR(2250000), '₹22,50,000');
  assert.strictEqual(M.formatINR(-5000), '−₹5,000');
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
