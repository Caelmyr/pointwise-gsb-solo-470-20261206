#!/usr/bin/env node
// Reproducible command-line evidence for the Grain Fall intake shift.
// Run: node tools/verify-shift.mjs
// It uses the SAME real rule stack as the browser page and exits non-zero if
// any required optimum or warehouse verdict fails.

import { buildKiteShift } from '../src/plan.mjs';
import { mount, advance } from '../src/press.mjs';
import { names } from '../src/stock.mjs';
import { readingsCsv } from '../src/records.mjs';
import {
  arrivalsFromCompleted,
  evaluateCard,
  missingOrderDetermination,
  SHIFT_CARDS,
} from '../src/warehouse.mjs';

const failures = [];
function check(condition, message) {
  if (condition) {
    console.log(`  PASS  ${message}`);
  } else {
    failures.push(message);
    console.error(`  FAIL  ${message}`);
  }
}

const letter = picks => picks.map(i => names[i]).join('');
const shift = buildKiteShift();
const { fastest, quietest } = shift.plans;

console.log('\n=== 1. Exhaustive Kite plans (rule: src/fall.mjs topple) ===');
console.log(`reachable cup states: ${shift.facts.reachableStates}`);
console.log('\n[方案一] 最少拍 (all legal completions)');
console.log(`  beats=${fastest.beats} peak=${fastest.peak} loads=[${fastest.loads}]`);
fastest.picks.forEach((picks, i) => console.log(`  beat ${i + 1}: ${letter(picks).padEnd(6)} emitted=[${fastest.emitted[i]}] load=${fastest.loads[i]}`));
console.log(`  unique shortest path count: ${shift.facts.fastestPathCount}`);

console.log('\n[方案二] 单拍峰值最低优先, then fewest beats');
console.log(`  beats=${quietest.beats} peak=${quietest.peak} loads=[${quietest.loads}]`);
quietest.picks.forEach((picks, i) => console.log(`  beat ${i + 1}: ${letter(picks).padEnd(6)} emitted=[${quietest.emitted[i]}] load=${quietest.loads[i]}`));
console.log(`  minimum feasible peak ceiling: ${shift.facts.minimumFeasiblePeak}`);
console.log(`  optimal peak-2 path count: ${shift.facts.quietestPathCount}`);

console.log('\nTradeoff sweep (peak ceiling P -> min beats):');
for (const row of shift.capRows) {
  console.log(row.feasible
    ? `  P=${String(row.cap).padStart(2)} -> ${row.beats} beats, canonical loads [${row.loads.join(',')}]`
    : `  P=${String(row.cap).padStart(2)} -> infeasible`);
}

console.log('\n=== 2. Replay both plans through the REAL press state ===');
const doneFast = fastest.picks.reduce((state, picks) => advance(state, picks), mount('kite'));
const doneQuiet = quietest.picks.reduce((state, picks) => advance(state, picks), mount('kite'));
console.log(`  fast  terminal=${doneFast.heights.join(',')} edgeTotals=[${doneFast.edgeTotals}] peak=${doneFast.peak}`);
console.log(`  quiet terminal=${doneQuiet.heights.join(',')} edgeTotals=[${doneQuiet.edgeTotals}] peak=${doneQuiet.peak}`);
check(JSON.stringify(doneFast.heights) === JSON.stringify([3, 2, 3, 2, 0, 2, 3, 2, 3]), 'both plans reach the stable Kite terminal board');
check(JSON.stringify(doneFast.edgeTotals) === '[3,3,3,3]' && JSON.stringify(doneQuiet.edgeTotals) === '[3,3,3,3]', 'both plans discharge N=E=S=W=3 in total');
check(doneFast.peak === 8 && doneQuiet.peak === 2, 'peaks are 8 (fast) and 2 (quiet)');
check(doneFast.beats.length === 3 && doneQuiet.beats.length === 6, 'beat counts are 3 and 6');
console.log('\n--- fast Beat CSV (first lines) ---');
console.log(readingsCsv(doneFast).split('\n').slice(0, 4).map(line => `  ${line}`).join('\n'));
console.log('--- quiet Beat CSV (first lines) ---');
console.log(readingsCsv(doneQuiet).split('\n').slice(0, 4).map(line => `  ${line}`).join('\n'));

console.log('\n=== 3. Independent old warehouse (capacity 8, empty start, 4 beats) ===');
const source = arrivalsFromCompleted(doneFast);
console.log(`  frozen source arrivals from completed MIN-BEAT run: [${source}]`);
check(JSON.stringify(source) === '[8,4,0,0]', 'warehouse source is the true min-beat load vector padded with one zero');

for (const [index, card] of SHIFT_CARDS.entries()) {
  const result = evaluateCard(source, card);
  console.log(`\n  Card ${index === 0 ? 'A' : 'B'} [${card.join(',')}] -> ${result.verdict.toUpperCase()}${result.rejectBeat ? ` (reject at beat ${result.rejectBeat})` : ''}`);
  console.log('    beat | c | old | out | arrival | held | over');
  for (const row of result.rows) {
    console.log(`    ${row.beat}    | ${row.capacity} | ${row.oldStock} | ${row.out} | ${row.arrival} | ${row.held} | ${row.over ? `OVER +${row.overflow}` : 'ok'}`);
  }
  for (const reason of result.reasons) console.log(`    reason: ${reason}`);
}
const cardA = evaluateCard(source, SHIFT_CARDS[0]);
const cardB = evaluateCard(source, SHIFT_CARDS[1]);
check(cardA.verdict === 'accept' && JSON.stringify(cardA.rows.map(r => r.held)) === '[8,6,4,0]', 'card [0,6,2,4] accepted with holdings 8,6,4,0');
check(cardB.verdict === 'reject' && cardB.rejectBeat === 2 && cardB.rows[1].held === 10, 'card [0,2,6,4] rejected at beat 2 (hold 10 > 8)');

console.log('\n=== 4. Missing middle order: known values {2,6}, order unknown ===');
const determination = missingOrderDetermination(source);
for (const scenario of determination.scenarios) {
  console.log(`  ${scenario.orderLabel} card [${scenario.card.join(',')}] -> ${scenario.result.verdict.toUpperCase()}`);
}
console.log(`  determination from unordered {2,6}: ${determination.verdict}`);
check(determination.determinable === false, 'accept/reject cannot be determined without the middle order');

console.log('\n=== Result ===');
if (failures.length) {
  console.error(`\n${failures.length} check(s) failed.`);
  process.exit(1);
}
console.log('All shift evidence checks passed.');
