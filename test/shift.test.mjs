import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { mountGrains } from '../src/stock.mjs';
import { readyCells, topple } from '../src/fall.mjs';
import { mount, advance } from '../src/press.mjs';
import { readingsCsv, oldFrame } from '../src/records.mjs';
import { save, reopen } from '../src/archive.mjs';
import {
  buildKiteShift,
  solvePlan,
  countShortestPaths,
  legalBeatSets,
  comparePickSets,
  exploreGraph,
} from '../src/plan.mjs';
import {
  arrivalsFromCompleted,
  evaluateCard,
  missingOrderDetermination,
  SHIFT_CARDS,
  WAREHOUSE_CAPACITY,
} from '../src/warehouse.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const read = path => readFileSync(join(root, path), 'utf8');

// The canonical plans the task asks for, pinned to the real rule outputs.
const FAST_PICKS = [[0, 2, 4, 6, 8], [1, 3, 4, 5, 7], [4]];
const QUIET_PICKS = [[0], [2], [4, 6], [1, 3, 4], [5, 7], [4, 8]];
const STABLE = [3, 2, 3, 2, 0, 2, 3, 2, 3];

const execute = picks => picks.reduce((state, beat) => advance(state, beat), mount('kite'));

test('plan | canonical endpoints match the two required optimizations', () => {
  const shift = buildKiteShift();
  assert.deepEqual(shift.plans.fastest.picks, FAST_PICKS);
  assert.deepEqual(shift.plans.quietest.picks, QUIET_PICKS);
  assert.equal(shift.plans.fastest.beats, 3);
  assert.equal(shift.plans.fastest.peak, 8);
  assert.deepEqual(shift.plans.fastest.loads, [8, 4, 0]);
  assert.equal(shift.plans.quietest.beats, 6);
  assert.equal(shift.plans.quietest.peak, 2);
  assert.deepEqual(shift.plans.quietest.loads, [2, 2, 2, 2, 2, 2]);
  assert.equal(shift.facts.fastestPathCount, 1);
  assert.equal(shift.facts.quietestPathCount, 696);
  assert.equal(shift.facts.minimumFeasiblePeak, 2);
});

test('plan | minimum beat count is exhaustive, not just a found plan', () => {
  const kite = mountGrains('kite');
  const shortest = solvePlan(kite);
  assert.equal(shortest.beats, 3);
  assert.equal(countShortestPaths(kite), 1);
  // No completion exists under peak ceilings 0 or 1.
  assert.equal(solvePlan(kite, { peakCap: 0 }), null);
  assert.equal(solvePlan(kite, { peakCap: 1 }), null);
  const capped2 = solvePlan(kite, { peakCap: 2 });
  assert.equal(capped2.beats, 6);
  assert.ok(capped2.loads.every(load => load <= 2));
  // Independent graph check: the nearest terminal state in the full graph is
  // exactly three beats away (no 1- or 2-beat legal completion exists).
  const graph = exploreGraph(kite);
  const terminalDists = [...graph.dist.keys()]
    .filter(key => readyCells(graph.heightsByKey.get(key)).length === 0)
    .map(key => graph.dist.get(key));
  assert.deepEqual(terminalDists, [3]);
});

test('plan | every solver transition is the real topple and stays legal', () => {
  const shift = buildKiteShift();
  for (const plan of [shift.plans.fastest, shift.plans.quietest]) {
    let heights = mountGrains('kite');
    let state = mount('kite');
    plan.picks.forEach((picks, index) => {
      // The solver's recorded emitted vector must equal the real rule result.
      const result = topple(heights, picks);
      assert.deepEqual(result.emitted, plan.emitted[index]);
      heights = result.heights;
      state = advance(state, picks);
      // Mass balance against cumulative real edge totals after every beat.
      assert.equal([...state.heights, ...state.edgeTotals].reduce((a, b) => a + b, 0), 32);
    });
    assert.deepEqual(heights, STABLE);
    assert.deepEqual(state.heights, STABLE);
  }
});

test('plan | both canonical plans replay through press and match CSV/PNG evidence', () => {
  const fastState = execute(FAST_PICKS);
  const quietState = execute(QUIET_PICKS);
  assert.deepEqual(fastState.heights, STABLE);
  assert.deepEqual(quietState.heights, STABLE);
  assert.deepEqual(fastState.edgeTotals, [3, 3, 3, 3]);
  assert.deepEqual(quietState.edgeTotals, [3, 3, 3, 3]);
  assert.equal(fastState.peak, 8);
  assert.equal(quietState.peak, 2);
  // Byte-identical old frame pixels despite different histories.
  assert.deepEqual(oldFrame(fastState.heights, fastState.edgeTotals),
    oldFrame(quietState.heights, quietState.edgeTotals));
  // CSV rows carry the real per-beat records and differ between plans.
  const fastCsv = readingsCsv(fastState);
  const quietCsv = readingsCsv(quietState);
  assert.notEqual(fastCsv, quietCsv);
  assert.match(fastCsv.split('\n')[1], /^1,ACEGI,2,2,2,2,8,/);
  assert.match(quietCsv.split('\n')[1], /^1,A,1,0,0,1,2,/);
  // Saved pick files reopen to the identical completed runs.
  assert.deepEqual(reopen(save(fastState)), fastState);
  assert.deepEqual(reopen(save(quietState)), quietState);
});

test('plan | tradeoff sweep carries the four improving frontier points', () => {
  const { capRows, frontier } = buildKiteShift();
  const feasible = capRows.filter(row => row.feasible).map(row => [row.cap, row.beats]);
  assert.deepEqual(feasible, [
    [2, 6], [3, 5], [4, 4], [5, 4], [6, 4], [7, 4], [8, 3], [9, 3], [10, 3], [11, 3], [12, 3],
  ]);
  assert.deepEqual(frontier.map(row => [row.cap, row.beats, row.peak]),
    [[2, 6, 2], [3, 5, 3], [4, 4, 4], [8, 3, 8]]);
  assert.deepEqual(frontier[0].picks, QUIET_PICKS);
  assert.deepEqual(frontier[3].picks, FAST_PICKS);
});

test('plan | canonical beat sets are sorted and deterministic', () => {
  const sets = legalBeatSets([5, 1, 5, 1, 8, 1, 5, 1, 5]);
  assert.deepEqual(sets[0], [0]);
  // Lex order over sorted index lists with end-of-sequence smallest: [8] is
  // the greatest set because its first (only) index is the largest.
  assert.deepEqual(sets.at(-1), [8]);
  assert.ok(sets.some(picks => JSON.stringify(picks) === '[0,2,4,6,8]'));
  assert.equal(comparePickSets([0], [0, 2]), -1);
  assert.equal(comparePickSets([1], [0]), 1);
  // Repeated builds return the same canonical plans.
  assert.deepEqual(buildKiteShift().plans.quietest.picks, QUIET_PICKS);
});

test('warehouse | fixed source is the completed minimum-beat real load vector', () => {
  const source = arrivalsFromCompleted(execute(FAST_PICKS));
  assert.deepEqual(source, [8, 4, 0, 0]);
  assert.ok(Object.isFrozen(source));
  // A completed 6-beat quiet run would not be used: the source is the fast one.
  const quietSource = arrivalsFromCompleted(execute(QUIET_PICKS));
  assert.deepEqual(quietSource, [2, 2, 2, 2]);
  // Missing beats beyond the source plan pad with zero.
  assert.deepEqual(arrivalsFromCompleted(mount('kite')), [0, 0, 0, 0]);
});

test('warehouse | card [0,6,2,4] is accepted with exact beat ledger', () => {
  const source = [8, 4, 0, 0];
  const result = evaluateCard(source, SHIFT_CARDS[0]);
  assert.equal(result.verdict, 'accept');
  assert.equal(result.accepted, true);
  assert.equal(result.rejectBeat, null);
  assert.equal(result.finalEmpty, true);
  assert.deepEqual(result.rows.map(r => r.out), [0, 6, 2, 4]);
  assert.deepEqual(result.rows.map(r => r.arrival), [8, 4, 0, 0]);
  assert.deepEqual(result.rows.map(r => r.oldStock), [0, 8, 6, 4]);
  assert.deepEqual(result.rows.map(r => r.held), [8, 6, 4, 0]);
  assert.ok(result.rows.every(r => r.held <= WAREHOUSE_CAPACITY));
});

test('warehouse | card [0,2,6,4] is rejected at beat 2 with hold 10', () => {
  const source = [8, 4, 0, 0];
  const result = evaluateCard(source, SHIFT_CARDS[1]);
  assert.equal(result.verdict, 'reject');
  assert.equal(result.rejectBeat, 2);
  assert.deepEqual(result.rows[1], {
    beat: 2, capacity: 2, oldStock: 8, out: 2, arrival: 4, held: 10, over: true, overflow: 2,
  });
  assert.match(result.reasons[0], /第 2 拍收后实仓 10 粒，超过仓容 8（超出 2 粒/);
  // Max possible outbound at beat 2 is 2, so the overflow is unavoidable.
  const minimalHold = 8 - 2 + 4;
  assert.equal(minimalHold, 10);
});

test('warehouse | new arrivals cannot be moved in their own beat', () => {
  // Beat 1 has capability 8 but starts empty: arrival 8 is stored, not out.
  const result = evaluateCard([8, 0, 0, 0], [8, 0, 0, 0]);
  assert.deepEqual(result.rows[0], {
    beat: 1, capacity: 8, oldStock: 0, out: 0, arrival: 8, held: 8, over: false, overflow: 0,
  });
});

test('warehouse | inputs are never mutated and repeated card switches share the source', () => {
  const source = Object.freeze([8, 4, 0, 0]);
  const cardA = [...SHIFT_CARDS[0]];
  const cardB = [...SHIFT_CARDS[1]];
  const beforeSource = [...source];
  const a = evaluateCard(source, cardA);
  const b = evaluateCard(source, cardB);
  const aAgain = evaluateCard(source, [...cardA]);
  assert.deepEqual(source, beforeSource);
  assert.deepEqual(cardA, [0, 6, 2, 4]);
  assert.deepEqual(cardB, [0, 2, 6, 4]);
  assert.deepEqual(aAgain.rows, a.rows);
  // Switching cards changes only the verdict/ledger, never the source.
  assert.notEqual(a.verdict, b.verdict);
  assert.deepEqual(a.rows.map(r => r.arrival), b.rows.map(r => r.arrival));
});

test('warehouse | missing middle order {2,6} shows both possibilities and undetermined verdict', () => {
  const determination = missingOrderDetermination([8, 4, 0, 0]);
  assert.equal(determination.determinable, false);
  assert.equal(determination.verdict, 'undetermined');
  assert.deepEqual(determination.scenarios.map(s => s.card), [[0, 6, 2, 4], [0, 2, 6, 4]]);
  assert.deepEqual(determination.scenarios.map(s => s.result.verdict), ['accept', 'reject']);
  assert.equal(determination.scenarios[0].result.rows[1].held, 6);
  assert.equal(determination.scenarios[1].result.rows[1].held, 10);
});

test('warehouse | final non-empty is itself a rejection even without overflow', () => {
  // Capacity card that can move at most 3 on beat 4 while 4 remain.
  const result = evaluateCard([8, 4, 0, 0], [0, 6, 2, 3]);
  assert.equal(result.verdict, 'reject');
  assert.equal(result.rejectBeat, null);
  assert.equal(result.finalEmpty, false);
  assert.match(result.reasons.join(''), /第 4 拍末实仓仍有 1 粒/);
});

test('ui | shift section is present and wired to the real model and controls', () => {
  const html = read('index.html');
  const panel = read('src/panel.mjs');
  const shift = read('src/shift.mjs');
  const plan = read('src/plan.mjs');
  const wh = read('src/warehouse.mjs');
  // New section and guide controls exist in the static page.
  assert.match(html, /id="shift"/);
  assert.match(html, /id="plan-cards"/);
  assert.match(html, /id="tradeoff"/);
  assert.match(html, /id="samephoto"/);
  assert.match(html, /id="warehouse"/);
  assert.match(html, /id="guide-bar"[^>]*hidden/);
  assert.match(html, /id="guide-next"/);
  assert.match(html, /id="guide-run"/);
  assert.match(html, /id="guide-stop"/);
  // Panel imports and uses the shift init with a bench callback that drives real fire.
  assert.match(panel, /import \{initShift\} from '\.\/shift\.mjs'/);
  assert.match(panel, /initShift\(\{guidePlan\}\)/);
  assert.match(panel, /function guideStep\(\)[\s\S]*?fire\(\[\.\.\.picks\]\)/);
  // Shift UI computes plans with the exhaustive solver and executes via press.
  assert.match(shift, /buildKiteShift\(\)/);
  assert.match(shift, /plan\.picks\.reduce\(\(state, picks\) => advance\(state, picks\), mount\('kite'\)\)/);
  assert.match(shift, /arrivalsFromCompleted\(completed\.fastest\)/);
  assert.match(shift, /missingOrderDetermination\(sourceArrivals\)/);
  // Solver genuinely calls the shared rule; warehouse never imports the planner.
  assert.match(plan, /import \{ readyCells, topple \} from '\.\/fall\.mjs'/);
  assert.doesNotMatch(wh, /plan\.mjs/);
  // Existing capabilities remain in the page and panel.
  for (const token of ['id="stock"', 'id="mount"', 'id="apply"', 'id="all"', 'id="legacy"', 'id="csv"', 'id="save"', 'for="open"']) {
    assert.ok(html.includes(token), `missing existing control ${token}`);
  }
  assert.match(panel, /fire\(\[\.\.\.pending\]\)/);
  assert.match(panel, /fire\(snapshot\(state\)\.ready\)/);
  assert.match(panel, /state=reopen\(await file\.text\(\)\)/);
});

test('ui | shift module has no top-level DOM access so it stays testable', async () => {
  const module = await import('../src/shift.mjs');
  assert.equal(typeof module.initShift, 'function');
  // initShift on a document-less/root-less environment returns safely.
  assert.doesNotThrow(() => module.initShift(undefined));
});

test('docs | usage documents the new verification path', () => {
  const usage = read('USAGE.txt');
  assert.match(usage, /verify-shift/);
  assert.match(usage, /node --test/);
});
