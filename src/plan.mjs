// Exhaustive shift planner for Grain Fall.
//
// The search is a model of the REAL rule in ./fall.mjs: every transition calls
// `topple(heights, picks)` (start-of-beat eligibility, distinct cells, one
// firing per cell per beat). No parallel re-implementation of the cup rule and
// no history back-filling is used. The height vector is the complete state:
// future legality depends only on current counts; edge totals / peak are
// derived evidence, not state.

import { mountGrains } from './stock.mjs';
import { readyCells, topple } from './fall.mjs';

export const TRAY_ID = 'kite';
export const CORNER_INDEXES = Object.freeze([0, 2, 6, 8]);
// A beat can discharge at most the boundary-side count of every picked cell:
// four corners contribute 2 each, four edge cells 1 each, the centre 0.
export const MAX_BEAT_LOAD = 12;

/** Lexicographic order of two sorted pick lists (cell indices ascending). */
export function comparePickSets(a, b) {
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) {
    // End of a shorter list sorts before any real cell index.
    const x = a[i] ?? -1;
    const y = b[i] ?? -1;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

/** Every legal non-empty beat pick-set for a state, canonically ordered. */
export function legalBeatSets(heights) {
  const ready = readyCells(heights);
  const sets = [];
  for (let mask = 1; mask < 1 << ready.length; mask++) {
    sets.push(ready.filter((_, i) => (mask >> i) & 1));
  }
  sets.sort(comparePickSets);
  return sets;
}

export const loadOf = emitted => emitted.reduce((sum, value) => sum + value, 0);
const stateKey = heights => heights.join('.');

/**
 * Explore the whole reachable state graph (optionally forbidding beats whose
 * total edge discharge exceeds `peakCap`). Returns forward shortest distances
 * from the start and the ordered legal edges out of every reached state.
 */
export function exploreGraph(startHeights, { peakCap = null } = {}) {
  const start = [...startHeights];
  const startKey = stateKey(start);
  const dist = new Map([[startKey, 0]]);
  const heightsByKey = new Map([[startKey, start]]);
  const edges = new Map();
  const queue = [startKey];
  let head = 0;

  while (head < queue.length) {
    const key = queue[head++];
    const heights = heightsByKey.get(key);
    const depth = dist.get(key);
    const out = [];
    for (const picks of legalBeatSets(heights)) {
      const result = topple(heights, picks);
      const load = loadOf(result.emitted);
      if (peakCap !== null && load > peakCap) continue;
      const toKey = stateKey(result.heights);
      out.push({ toKey, picks: [...picks], emitted: [...result.emitted], load });
      if (!dist.has(toKey)) {
        dist.set(toKey, depth + 1);
        heightsByKey.set(toKey, result.heights);
        queue.push(toKey);
      }
    }
    edges.set(key, out);
  }
  return { startKey, dist, heightsByKey, edges, peakCap };
}

function terminalDistance(graph) {
  const terminalKeys = [...graph.dist.keys()].filter(
    key => readyCells(graph.heightsByKey.get(key)).length === 0,
  );
  if (terminalKeys.length === 0) return null;
  return Math.min(...terminalKeys.map(key => graph.dist.get(key)));
}

/**
 * Canonical optimal completion under an optional per-beat peak ceiling.
 *
 * Objective when `peakCap` is null: fewest beats over ALL legal completions.
 * Objective when a cap is given: fewest beats among completions whose every
 * beat load is <= cap. The returned path is the lexicographically smallest
 * shortest path (deterministic canonical replay plan).
 */
export function solvePlan(startHeights, options = {}) {
  const graph = exploreGraph(startHeights, options);
  const beats = terminalDistance(graph);
  if (beats === null) return null;

  const pathPicks = [];
  const pathEmitted = [];
  const pathLoads = [];
  let answer = null;

  const walk = (key, depth) => {
    if (answer) return;
    if (depth === beats) {
      if (readyCells(graph.heightsByKey.get(key)).length === 0) {
        answer = {
          picks: pathPicks.map(picks => [...picks]),
          emitted: pathEmitted.map(emitted => [...emitted]),
          loads: [...pathLoads],
        };
      }
      return;
    }
    for (const edge of graph.edges.get(key) ?? []) {
      // Stay on forward shortest-distance layers, so every DFS leaf at
      // `beats` is a genuine minimum-length completion.
      if (graph.dist.get(edge.toKey) !== depth + 1) continue;
      pathPicks.push(edge.picks);
      pathEmitted.push(edge.emitted);
      pathLoads.push(edge.load);
      walk(edge.toKey, depth + 1);
      pathPicks.pop();
      pathEmitted.pop();
      pathLoads.pop();
      if (answer) return;
    }
  };
  walk(graph.startKey, 0);
  if (!answer) throw new Error('plan solver failed to reconstruct a shortest path');

  const endHeights = answer.picks.reduce(
    (heights, picks) => topple(heights, picks).heights,
    [...startHeights],
  );
  return {
    beats,
    ...answer,
    peak: Math.max(0, ...answer.loads),
    endHeights,
    visitedStates: graph.dist.size,
  };
}

/** Count all minimum-length completions under the same optional peak cap. */
export function countShortestPaths(startHeights, options = {}) {
  const graph = exploreGraph(startHeights, options);
  const beats = terminalDistance(graph);
  if (beats === null) return 0;
  const limit = options.limit ?? Number.POSITIVE_INFINITY;
  let count = 0;
  const walk = (key, depth) => {
    if (count > limit) return;
    if (depth === beats) {
      if (readyCells(graph.heightsByKey.get(key)).length === 0) count++;
      return;
    }
    for (const edge of graph.edges.get(key) ?? []) {
      if (graph.dist.get(edge.toKey) !== depth + 1) continue;
      walk(edge.toKey, depth + 1);
      if (count > limit) return;
    }
  };
  walk(graph.startKey, 0);
  return count;
}

/**
 * The two required Kite shift plans plus the full peak-ceiling tradeoff.
 * Everything here is computed from the real rule at call time.
 */
export function buildKiteShift() {
  const start = mountGrains(TRAY_ID);
  const fastest = solvePlan(start);
  const quietest = solvePlan(start, { peakCap: 2 });
  if (!fastest || !quietest) throw new Error('Kite must be solvable');

  const capRows = [];
  for (let cap = 0; cap <= MAX_BEAT_LOAD; cap++) {
    const plan = solvePlan(start, { peakCap: cap });
    capRows.push(plan
      ? { cap, feasible: true, beats: plan.beats, peak: plan.peak, loads: plan.loads, picks: plan.picks }
      : { cap, feasible: false });
  }

  // Caps at which the minimum beat count improves as the ceiling relaxes:
  // the readable beat/peak tradeoff curve.
  const frontier = [];
  let bestBeats = Number.POSITIVE_INFINITY;
  for (const row of capRows) {
    if (row.feasible && row.beats < bestBeats) {
      frontier.push(row);
      bestBeats = row.beats;
    }
  }

  const minimumFeasiblePeak = capRows.find(row => row.feasible)?.cap ?? null;

  return {
    tray: TRAY_ID,
    start,
    plans: {
      fastest: { key: 'fastest', ...fastest },
      quietest: { key: 'quietest', ...quietest },
    },
    capRows,
    frontier,
    facts: {
      reachableStates: fastest.visitedStates,
      fastestBeats: fastest.beats,
      fastestPathCount: countShortestPaths(start),
      minimumFeasiblePeak,
      quietestBeats: quietest.beats,
      quietestPathCount: countShortestPaths(start, { peakCap: 2 }),
      cornerIndexes: CORNER_INDEXES,
      maxBeatLoad: MAX_BEAT_LOAD,
    },
  };
}
