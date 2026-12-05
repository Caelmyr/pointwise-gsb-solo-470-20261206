// Independent old-warehouse intake station.
//
// The warehouse is fed by ONE frozen, already-completed correct Kite
// minimum-beat source: the real per-beat total edge discharge (`beat.load`)
// of the plan executed through src/press.mjs. Switching shift capacity cards
// only changes `capacity`; the arrivals vector is passed in and never
// recomputed, rewritten, or replaced by a quieter trajectory here.
//
// Protocol for each of WAREHOUSE_BEATS beats, in strict order:
//   1. move OUT old stock first, at most the beat capacity c (the executed
//      move is min(c, stock-at-beat-start); newly arriving grains are old in
//      no sense and cannot be moved in the same beat);
//   2. receive the beat's real four-edge total arrival;
//   3. the held amount after receipt must not exceed WAREHOUSE_CAPACITY;
//   4. after the final beat the warehouse must be empty (nothing is swallowed).

export const WAREHOUSE_CAPACITY = 8;
export const WAREHOUSE_BEATS = 4;

// The two shift capability cards from the task, in the given order.
export const SHIFT_CARDS = Object.freeze([
  Object.freeze([0, 6, 2, 4]),
  Object.freeze([0, 2, 6, 4]),
]);

// Only the middle two beat capacities are known to be {2,6}, order missing.
export const MISSING_MIDDLE_VALUES = Object.freeze([2, 6]);
export const MISSING_MIDDLE_ORDERS = Object.freeze([
  Object.freeze([0, 6, 2, 4]),
  Object.freeze([0, 2, 6, 4]),
]);

/**
 * Derive the fixed four-beat arrival vector from a completed real press state.
 * Source beats beyond the completed tray (the fourth warehouse beat after the
 * Kite plan finished) have arrival 0. The returned array is frozen.
 */
export function arrivalsFromCompleted(state, beats = WAREHOUSE_BEATS) {
  const loads = Array.isArray(state?.beats) ? state.beats.map(beat => beat.load) : [];
  return Object.freeze(
    Array.from({ length: beats }, (_, index) => {
      const value = loads[index];
      return Number.isInteger(value) && value >= 0 ? value : 0;
    }),
  );
}

/**
 * Evaluate one capacity card against the fixed arrivals. Pure: neither input
 * array is mutated. Returns every beat's actual out / new arrival / held
 * amount plus the accept-or-reject verdict and human-readable reasons.
 */
export function evaluateCard(arrivals, capacity, options = {}) {
  const cap = options.capacity ?? WAREHOUSE_CAPACITY;
  const beats = options.beats ?? WAREHOUSE_BEATS;
  if (!Array.isArray(arrivals) || !Array.isArray(capacity)) {
    throw new RangeError('Warehouse evaluation needs arrivals and a capacity card.');
  }

  let stock = 0;
  const rows = [];
  let rejectBeat = null;

  for (let beat = 1; beat <= beats; beat++) {
    const index = beat - 1;
    const c = Math.max(0, Number(capacity[index] ?? 0) | 0);
    const arrival = Math.max(0, Number(arrivals[index] ?? 0) | 0);

    const oldStock = stock;                 // only inventory carried in
    const out = Math.min(c, oldStock);      // max capability, executed fully
    stock = oldStock - out + arrival;       // new grains never moved this beat

    const over = stock > cap;
    const overflow = Math.max(0, stock - cap);
    if (over && rejectBeat === null) rejectBeat = beat;

    rows.push(Object.freeze({
      beat, capacity: c, oldStock, out,
      arrival, held: stock, over, overflow,
    }));
  }

  const finalHeld = stock;
  const finalEmpty = finalHeld === 0;
  const accepted = rejectBeat === null && finalEmpty;
  const reasons = [];
  if (rejectBeat !== null) {
    const row = rows[rejectBeat - 1];
    reasons.push(`第 ${rejectBeat} 拍收后实仓 ${row.held} 粒，超过仓容 ${cap}（超出 ${row.overflow} 粒，不得吞掉）`);
  }
  if (!finalEmpty) reasons.push(`第 ${beats} 拍末实仓仍有 ${finalHeld} 粒，必须清空`);

  return Object.freeze({
    rows: Object.freeze(rows),
    verdict: accepted ? 'accept' : 'reject',
    accepted,
    rejectBeat,
    finalHeld,
    finalEmpty,
    reasons: Object.freeze(reasons),
  });
}

/** All two possibilities when only the middle order of {2,6} is missing. */
export function missingMiddleOrders(arrivals) {
  return MISSING_MIDDLE_ORDERS.map((card, index) => Object.freeze({
    key: index === 0 ? 'middle-6-then-2' : 'middle-2-then-6',
    orderLabel: index === 0 ? '第2拍 = 6，第3拍 = 2' : '第2拍 = 2，第3拍 = 6',
    card: Object.freeze([...card]),
    result: evaluateCard(arrivals, card),
  }));
}

/** Can the accept/reject verdict be determined from the unordered {2,6}? */
export function missingOrderDetermination(arrivals) {
  const scenarios = missingMiddleOrders(arrivals);
  const verdicts = new Set(scenarios.map(scenario => scenario.result.verdict));
  return Object.freeze({
    scenarios,
    determinable: verdicts.size === 1,
    verdict: verdicts.size === 1 ? [...verdicts][0] : 'undetermined',
  });
}
