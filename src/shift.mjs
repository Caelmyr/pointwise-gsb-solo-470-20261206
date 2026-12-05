// Browser wiring for the "收料班次" (intake shift) section.
//
// Every number shown here comes from the real rule stack:
//   plan picks  -> src/plan.mjs exhaustive solver (which calls src/fall.mjs
//                  topple for every transition)
//   evidence     -> those picks executed through src/press.mjs advance()
//   warehouse    -> src/warehouse.mjs evaluated against the FROZEN completed
//                  minimum-beat source (never recomputed on card switch)
// This module only touches the DOM inside initShift(), so it stays importable
// from Node tests.

import { names } from './stock.mjs';
import { mount, advance } from './press.mjs';
import { oldFrame, readingsCsv } from './records.mjs';
import { save } from './archive.mjs';
import { buildKiteShift } from './plan.mjs';
import {
  arrivalsFromCompleted,
  evaluateCard,
  missingOrderDetermination,
  SHIFT_CARDS,
  WAREHOUSE_CAPACITY,
} from './warehouse.mjs';

const $ = (selector, root = document) => root.querySelector(selector);

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function downloadBlob(blob, filename) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function downloadText(text, filename, mime) {
  downloadBlob(new Blob([text], { type: mime }), filename);
}

function downloadFrame(state, filename) {
  const canvas = document.createElement('canvas');
  canvas.width = 5;
  canvas.height = 5;
  canvas.getContext('2d')
    .putImageData(new ImageData(oldFrame(state.heights, state.edgeTotals), 5, 5), 0, 0);
  canvas.toBlob(blob => downloadBlob(blob, filename), 'image/png');
}

// Exact 32-bit FNV-1a fingerprint of the 100 old-frame pixels (evidence only;
// equality here means the generated pixel buffers are byte-for-byte equal).
function frameFingerprint(heights, edgeTotals) {
  const pixels = oldFrame(heights, edgeTotals);
  let hash = 0x811c9dc5;
  for (const byte of pixels) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function drawFrame(canvas, heights, edgeTotals) {
  canvas.width = 5;
  canvas.height = 5;
  canvas.getContext('2d')
    .putImageData(new ImageData(oldFrame(heights, edgeTotals), 5, 5), 0, 0);
}

const picksText = picks => picks.map(index => names[index]).join('');
const heightsText = heights => heights.join(',');

const PLAN_META = {
  fastest: {
    title: '方案一 · 最少拍（快收）',
    objective: '目标：在所有合法完成法中用最少拍。穷举全部 231 个可达杯态，最短距离为 3 拍，且 3 拍完成法唯一。',
    reproduce: '当场复现：本方案每一拍的实选杯恰好等于当拍全部就绪杯 —— 在上方主盘连按三次「Fire all ready」即可（3 拍，峰值 8）；也可用本卡按钮逐拍走真规则，或点「送到上方主盘引导复现」。',
    fileBase: 'kite-fastest-min-beats',
  },
  quietest: {
    title: '方案二 · 单拍峰值最低优先（稳收）',
    objective: '目标：先让全班单拍总边出量（峰值）尽量低，再在该前提下用最少拍。四个角杯 A/C/G/I 初值均为 5，且只能靠自己被翻减；翻一个角杯当拍必从两条边漏出 2 粒，所以任何方案峰值都 ≥ 2（峰值 0/1 穷举不可行）。峰值压到 2 后最短为 6 拍；该最优层共有 696 条合法拍序，本卡取字典序最小的典案。',
    reproduce: '当场复现：按表中「实选杯」逐拍在上方主盘点选（第 1 拍只点 A，尽管 A/C/E/G/I 此刻都就绪），再用「Fire selected」；或用本卡逐拍按钮 / 主盘引导。',
    fileBase: 'kite-quietest-min-peak',
  },
};

function beatRow(beat, index, runningPeak) {
  const row = document.createElement('tr');
  const values = [
    String(index + 1),
    picksText(beat.picks),
    ...beat.emitted.map(String),
    String(beat.load),
    String(runningPeak),
    heightsText(beat.heights),
  ];
  for (const value of values) {
    const cell = document.createElement('td');
    cell.textContent = value;
    row.append(cell);
  }
  return row;
}

function renderPlayer(player) {
  const { card, plan, state } = player;
  const body = $('.beat-body', card);
  body.replaceChildren();

  if (state.beats.length === 0) {
    const row = element('tr', 'empty-row');
    const cell = element('td', null, '尚未执行：Kite 初始杯态 5,1,5,1,8,1,5,1,5；点「推进下一拍」由真规则走第 1 拍。');
    cell.colSpan = 9;
    row.append(cell);
    body.append(row);
  } else {
    let runningPeak = 0;
    state.beats.forEach((beat, index) => {
      runningPeak = Math.max(runningPeak, beat.load);
      body.append(beatRow(beat, index, runningPeak));
    });
  }

  const loads = state.beats.map(beat => beat.load);
  const remaining = state.heights.reduce((sum, count) => sum + count, 0);
  const stats = $('.plan-stats', card);
  stats.replaceChildren();
  const stat = (dt, dd, extraClass = '') => {
    const wrap = element('div', extraClass);
    wrap.append(element('dt', null, dt), element('dd', null, dd));
    stats.append(wrap);
  };
  stat('拍数', String(state.beats.length));
  stat('峰值', String(state.peak), 'stat-accent');
  stat('盘上余粒', String(remaining));
  stat('每拍总边出量', loads.length ? loads.join(' → ') : '—', 'stat-wide seq');
  stat('四边累计 N·E·S·W', state.edgeTotals.join(' · '), 'stat-wide seq');
  stat('当前帧像素指纹', frameFingerprint(state.heights, state.edgeTotals), 'stat-wide fp');

  const status = $('.player-status', card);
  status.textContent = `真状态复现进度 ${player.cursor}/${plan.beats} 拍 · 当前峰值 ${state.peak} · 盘上余粒 ${remaining}。`
    + (player.cursor >= plan.beats ? ' 方案已逐拍执行完毕，下表即真实 beat 记录。' : '');

  $('[data-act="step"]', card).disabled = player.cursor >= plan.beats;
  $('[data-act="run"]', card).disabled = player.cursor >= plan.beats;
  drawFrame($('.frame-mini', card), state.heights, state.edgeTotals);
}

function buildPlanCard(key, plan, completed, bench) {
  const meta = PLAN_META[key];
  const card = element('article', 'plan-card');
  card.id = `plan-${key}`;

  const head = element('header', 'plan-card-head');
  const titles = element('div', 'plan-titles');
  titles.append(
    element('h3', null, meta.title),
    element('p', 'plan-objective', meta.objective),
  );
  const canvas = document.createElement('canvas');
  canvas.className = 'frame-mini';
  canvas.width = 5;
  canvas.height = 5;
  canvas.setAttribute('aria-label', `${meta.title}终盘旧稳照像素`);
  head.append(titles, canvas);
  card.append(head);

  card.append(element('dl', 'plan-stats'));

  const tableWrap = element('div', 'table-wrap plan-table-wrap');
  const table = document.createElement('table');
  table.className = 'beat-table';
  const headers = ['拍', '实选杯', 'N', 'E', 'S', 'W', '当拍总出量', '累计峰', '拍后 A–I'];
  const thead = document.createElement('thead');
  const headerRow = document.createElement('tr');
  headers.forEach(label => headerRow.append(element('th', null, label)));
  thead.append(headerRow);
  const tbody = element('tbody', 'beat-body');
  table.append(thead, tbody);
  tableWrap.append(table);
  card.append(tableWrap);

  card.append(element('p', 'reproduce-note', meta.reproduce));

  const bar = element('div', 'player-bar');
  const actions = [
    ['reset', '装回 Kite 重置'],
    ['step', '推进下一拍（真规则）', 'primary-small'],
    ['run', '一次跑完'],
    ['csv', 'Beat CSV'],
    ['json', '存开档 JSON'],
    ['frame', '旧帧 PNG'],
    ['bench', '送到上方主盘引导复现', 'bench-send'],
  ];
  for (const [act, label, cls] of actions) {
    const button = element('button', `plan-btn ${cls ?? ''}`.trim(), label);
    button.type = 'button';
    button.dataset.act = act;
    bar.append(button);
  }
  card.append(bar);
  card.append(element('p', 'player-status', ''));

  const player = { key, plan, state: completed, cursor: plan.beats, card };

  bar.addEventListener('click', event => {
    const button = event.target.closest('button[data-act]');
    if (!button || !card.contains(button)) return;
    const act = button.dataset.act;
    const status = $('.player-status', card);
    try {
      if (act === 'reset') {
        player.state = mount('kite');
        player.cursor = 0;
      } else if (act === 'step') {
        if (player.cursor >= plan.beats) return;
        const picks = plan.picks[player.cursor];
        player.state = advance(player.state, picks); // real rule + validation
        player.cursor += 1;
      } else if (act === 'run') {
        while (player.cursor < plan.beats) {
          player.state = advance(player.state, plan.picks[player.cursor]);
          player.cursor += 1;
        }
      } else if (act === 'csv') {
        downloadText(readingsCsv(player.state), `${meta.fileBase}-beats-${player.state.beats.length}.csv`, 'text/csv;charset=utf-8');
        return;
      } else if (act === 'json') {
        downloadText(save(player.state), `${meta.fileBase}-beats-${player.state.beats.length}.json`, 'application/json');
        return;
      } else if (act === 'frame') {
        downloadFrame(player.state, `${meta.fileBase}-frame-beats-${player.state.beats.length}.png`);
        return;
      } else if (act === 'bench') {
        bench?.guidePlan?.({ title: meta.title, picks: plan.picks.map(picks => [...picks]) });
        return;
      }
      status.textContent = '';
      renderPlayer(player);
    } catch (error) {
      status.textContent = `真规则拒绝该操作：${error.message}`;
    }
  });

  renderPlayer(player);
  return { card, player };
}

function renderTradeoff(container, model) {
  container.replaceChildren();
  container.append(element('h3', null, '拍数与峰值的取舍 —— 同一 Kite 原盘的穷举对照'));
  container.append(element('p', 'block-note',
    '对每个单拍总边出量上限 P，模型用现有真实翻杯规则穷举所有合法拍序，给出该约束下的最少拍。P=8 时即方案一（3 拍）；P=2 时即方案二（6 拍）。P=0、1 无任何合法完成法。'));

  const wrap = element('div', 'table-wrap');
  const table = document.createElement('table');
  table.className = 'trade-table';
  const headers = ['峰值上限 P', '该上限最少拍', '典方案每拍总出量', '实际峰值', '典方案拍序（杯）'];
  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  headers.forEach(label => headRow.append(element('th', null, label)));
  thead.append(headRow);
  table.append(thead);

  const tbody = document.createElement('tbody');
  for (const row of model.capRows) {
    const tr = document.createElement('tr');
    if (!row.feasible) {
      tr.append(
        element('td', 'cap-p', String(row.cap)),
        element('td', 'infeasible', '不可行'),
        element('td', 'seq', '—'),
        element('td', 'seq', '—'),
        element('td', 'seq', '—'),
      );
      if (row.cap <= 1) tr.className = 'cap-infeasible';
    } else {
      const highlight = (row.cap === 2 || row.cap === 8) ? `row-endpoint cap-${row.cap}` : '';
      if (highlight) tr.className = highlight;
      tr.append(
        element('td', 'cap-p', String(row.cap)),
        element('td', 'strong', String(row.beats)),
        element('td', 'seq', row.loads.join(' · ')),
        element('td', null, String(row.peak)),
        element('td', 'seq picks', row.picks.map(picksText).join(' → ')),
      );
    }
    tbody.append(tr);
  }
  table.append(tbody);
  wrap.append(table);
  container.append(wrap);

  // Compact bar chart for the improving frontier points.
  const chart = element('div', 'trade-chart');
  const legend = element('div', 'chart-legend');
  const legendBeats = element('span', null);
  legendBeats.append(element('i', 'swatch beats'), document.createTextNode('拍数条长 ÷ 最大 6 拍'));
  const legendPeak = element('span', null);
  legendPeak.append(element('i', 'swatch peak'), document.createTextNode('单拍峰值条长 ÷ 最大 8'));
  legend.append(legendBeats, legendPeak);
  chart.append(legend);

  const maxBeats = Math.max(...model.frontier.map(point => point.beats));
  const maxPeak = Math.max(...model.frontier.map(point => point.peak));
  for (const point of model.frontier) {
    const row = element('div', 'chart-row');
    const label = element('span', 'chart-label', `上限 P=${point.cap}：${point.beats} 拍 · 峰 ${point.peak}`);
    const beatsTrack = element('span', 'chart-track');
    const beatsBar = element('span', 'chart-bar beats');
    beatsBar.style.width = `${(point.beats / maxBeats) * 100}%`;
    beatsBar.title = `峰值上限 ${point.cap} 下最少 ${point.beats} 拍`;
    beatsTrack.append(beatsBar);
    const peakTrack = element('span', 'chart-track');
    const peakBar = element('span', 'chart-bar peak');
    peakBar.style.width = `${(point.peak / maxPeak) * 100}%`;
    peakBar.title = `该典方案实际单拍峰值 ${point.peak}`;
    peakTrack.append(peakBar);
    row.append(label, beatsTrack, peakTrack);
    chart.append(row);
  }
  container.append(chart);
  container.append(element('p', 'block-note proof',
    `最优性核验：最少拍由完整状态图 BFS 给出（${model.facts.reachableStates} 个可达杯态，最短距离 ${model.facts.fastestBeats}，最短拍序唯一）；`
    + `峰值下界 2 来自角杯必须自翻的物理事实，且 P=0/1 穷举不可行；峰值 2 约束下最短 ${model.facts.quietestBeats} 拍（共 ${model.facts.quietestPathCount} 条最优拍序）。`
    + ' 值班员用主盘真控制复现并导出 CSV，可逐拍核对这些结论。'));
}

function renderSamePhoto(container, model, completed) {
  container.replaceChildren();
  container.append(element('h3', null, '为什么同一张旧稳照，当班结果可以不同'));

  const photos = element('div', 'photo-grid');
  for (const key of ['fastest', 'quietest']) {
    const state = completed[key];
    const figure = element('figure', 'photo-figure');
    const canvas = document.createElement('canvas');
    canvas.className = 'frame-canvas-lg';
    canvas.width = 5;
    canvas.height = 5;
    drawFrame(canvas, state.heights, state.edgeTotals);
    const caption = element('figcaption', null,
      `${PLAN_META[key].title}终盘旧稳照 · 指纹 ${frameFingerprint(state.heights, state.edgeTotals)}`);
    const buttons = element('div', 'photo-actions');
    const png = element('button', 'plan-btn', '下载此旧帧 PNG');
    png.type = 'button';
    png.addEventListener('click', () => downloadFrame(state, `kite-${key}-terminal.png`));
    const csv = element('button', 'plan-btn', '下载此方案 CSV');
    csv.type = 'button';
    csv.addEventListener('click', () => downloadText(readingsCsv(state), `kite-${key}.csv`, 'text/csv;charset=utf-8'));
    buttons.append(png, csv);
    figure.append(canvas, caption, buttons);
    photos.append(figure);
  }
  container.append(photos);

  const table = document.createElement('table');
  table.className = 'compare-table';
  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  ['证据项', '方案一 · 最少拍', '方案二 · 最低峰', '对照'].forEach(label => headRow.append(element('th', null, label)));
  thead.append(headRow);
  table.append(thead);
  const tbody = document.createElement('tbody');
  const f = model.plans.fastest;
  const q = model.plans.quietest;
  const terminal = completed.fastest.heights;
  const addRow = (label, fastValue, quietValue, verdict, cls = '') => {
    const tr = element('tr', cls);
    tr.append(element('th', 'row-label', label));
    tr.append(element('td', 'seq', fastValue));
    tr.append(element('td', 'seq', quietValue));
    tr.append(element('td', null, verdict));
    tbody.append(tr);
  };
  addRow('源盘', 'Kite 5,1,5,1,8,1,5,1,5', 'Kite 5,1,5,1,8,1,5,1,5', '同一份');
  addRow('完成拍数', String(f.beats), String(q.beats), '不同 → 节拍不同', 'diff');
  addRow('单拍峰值（最大当拍四边总出量）', String(f.peak), String(q.peak), '不同 → 当班风险不同', 'diff');
  addRow('每拍总边出量序列', f.loads.join(' · '), q.loads.join(' · '), '轨迹不同', 'diff');
  addRow('终盘九杯 A–I', terminal.join(','), terminal.join(','), '相同');
  addRow('四边累计 N·E·S·W', completed.fastest.edgeTotals.join(' · '), completed.quietest.edgeTotals.join(' · '), '相同');
  addRow('旧稳照像素指纹', frameFingerprint(completed.fastest.heights, completed.fastest.edgeTotals),
    frameFingerprint(completed.quietest.heights, completed.quietest.edgeTotals), '逐字节相同');
  table.append(tbody);
  const wrap = element('div', 'table-wrap');
  wrap.append(table);
  container.append(wrap);

  container.append(element('p', 'block-note',
    '旧稳照 PNG 只由「终盘九杯计数 + 四边累计端口量」绘制，是一张终态照片：它不含拍序、每拍实选杯、当拍各边漏粒和峰值。两套合法记录到达同一个终盘、同样的四边总数，于是旧图完全相同；但方案一把 12 粒边出量集中在前三拍（单拍最高 8），方案二把它拆成六个均匀的 2 粒拍。只比较旧稳照、终盘各杯和四边总数，会把两种当班风险误判为一样。收料证据必须连同逐拍 CSV / 存开档拍序，用真实规则重放核验。'));
}

function verdictBanner(result) {
  const banner = element('div', `verdict ${result.verdict}`);
  const badge = element('span', `badge ${result.verdict}`, result.accepted ? '收' : '拒');
  let text;
  if (result.accepted) {
    text = `判定：收。每拍持有 ${result.rows.map(row => row.held).join(' → ')}，均未超过仓容 ${WAREHOUSE_CAPACITY}；`
      + `实际搬出 ${result.rows.map(row => row.out).join(' → ')}；第 4 拍末清空（持有 ${result.finalHeld}）。`;
  } else {
    text = `判定：拒。${result.reasons.join('；')} 表中第 ${result.rejectBeat + 1}–4 拍是按同一搬出规则的完整对账，越限已在第 ${result.rejectBeat} 拍固定，后续记账不改变收拒；超量粒不得被吞掉。`;
  }
  banner.append(badge, element('p', null, text));
  return banner;
}

function warehouseTable(result) {
  const wrap = element('div', 'table-wrap wh-table-wrap');
  const table = document.createElement('table');
  table.className = 'wh-table';
  const headers = ['拍', '班卡能力 c', '拍初旧库存', '实际搬出', '新到（固定源）', '收后持有', '仓容', '越限'];
  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  headers.forEach(label => headRow.append(element('th', null, label)));
  thead.append(headRow);
  table.append(thead);
  const tbody = document.createElement('tbody');
  for (const row of result.rows) {
    const tr = element('tr', row.over ? 'over' : '');
    tr.append(
      element('td', null, String(row.beat)),
      element('td', null, String(row.capacity)),
      element('td', null, String(row.oldStock)),
      element('td', 'out-cell', String(row.out)),
      element('td', 'arrival-cell', String(row.arrival)),
      element('td', `held-cell ${row.over ? 'held-over' : ''}`, String(row.held)),
      element('td', null, String(WAREHOUSE_CAPACITY)),
      element('td', null, row.over ? `超 ${row.overflow}` : '—'),
    );
    tbody.append(tr);
  }
  table.append(tbody);
  wrap.append(table);
  return wrap;
}

function buildWhCard(card, result, title) {
  const cardBox = element('div', 'wh-card');
  cardBox.append(element('h4', null, `${title}　能力卡 [${card.join(',')}]`));
  cardBox.append(warehouseTable(result));
  cardBox.append(verdictBanner(result));
  return cardBox;
}

function initWarehouse(container, sourceArrivals, sourceBeatCount) {
  container.replaceChildren();
  container.append(element('h3', null, '独立旧仓接台 · 容量 8 · 初始空 · 共四拍'));
  container.append(element('p', 'block-note wh-rule',
    '每拍严格按序：① 先最多按当拍能力 c 搬出拍初旧库存（实际搬出 = min(c, 拍初库存)，当拍新到粒不许提前搬）；'
    + '② 紧接收进该拍真实四边总粒数；③ 收后实仓超过 8 即拒，超量不得吞掉；④ 第 4 拍末必须清空。'));

  const sourceStrip = element('div', 'source-strip');
  sourceStrip.append(element('span', 'source-label', '固定逐拍源（只读，切卡不重算）：'));
  const chips = element('span', 'source-chips');
  sourceArrivals.forEach((value, index) => {
    const fromSource = index < sourceBeatCount;
    const chip = element('span', `chip ${fromSource ? 'from-source' : 'padded-zero'}`, String(value));
    chip.title = fromSource
      ? `方案一真状态第 ${index + 1} 拍 beat.load（真实四边总粒）`
      : 'Kite 原盘已完成，接台第 4 拍来量为 0';
    chips.append(chip);
  });
  sourceStrip.append(chips);
  sourceStrip.append(element('span', 'source-provenance',
    `前 ${sourceBeatCount} 粒 = 唯一最少拍方案 ACEGI→BDEFH→E 经 press.advance 真执行的每拍总出量 [8,4,0]；第 4 拍补 0。`));
  container.append(sourceStrip);

  const controls = element('div', 'wh-controls');
  const modes = [
    ['A', '班卡甲 [0,6,2,4]'],
    ['B', '班卡乙 [0,2,6,4]'],
    ['missing', '中间顺序缺失：{2,6} 两序全列'],
  ];
  const buttons = new Map();
  for (const [mode, label] of modes) {
    const button = element('button', 'wh-mode-btn', label);
    button.type = 'button';
    button.dataset.whMode = mode;
    button.setAttribute('aria-pressed', String(mode === 'A'));
    controls.append(button);
    buttons.set(mode, button);
  }
  container.append(controls);

  const view = element('div', 'wh-view');
  container.append(view);

  const render = mode => {
    for (const [key, button] of buttons) {
      button.setAttribute('aria-pressed', String(key === mode));
      button.classList.toggle('active', key === mode);
    }
    view.replaceChildren();
    if (mode === 'missing') {
      const determination = missingOrderDetermination(sourceArrivals);
      const grid = element('div', 'wh-grid');
      for (const scenario of determination.scenarios) {
        grid.append(buildWhCard(scenario.card, scenario.result,
          `可能顺序 ${scenario.key === 'middle-6-then-2' ? '①' : '②'} · ${scenario.orderLabel}`));
      }
      view.append(grid);
      const banner = element('div', 'verdict undetermined');
      banner.append(element('span', 'badge undetermined', '未定'));
      banner.append(element('p', null,
        '只缺中间两拍顺序、已知两项是 2 和 6 时，全部可能恰为以上两种排列：[0,6,2,4] 判定「收」（持有 8→6→4→0），'
        + '[0,2,6,4] 判定「拒」（第 2 拍收后 10 > 8）。两种可能的收拒结论相反，因此不能凭已知的两个数确定收拒；'
        + '必须取回实际班卡第 2、3 拍的顺序。同一份源在两种情形下完全不变。'));
      view.append(banner);
    } else {
      const index = mode === 'A' ? 0 : 1;
      const card = SHIFT_CARDS[index];
      const result = evaluateCard(sourceArrivals, card);
      view.append(buildWhCard(card, result, mode === 'A' ? '班卡甲' : '班卡乙'));
    }
  };

  controls.addEventListener('click', event => {
    const button = event.target.closest('button[data-wh-mode]');
    if (button) render(button.dataset.whMode);
  });
  render('A');
}

export function initShift(bench) {
  const root = typeof document === 'undefined' ? null : document.getElementById('shift');
  if (!root) return;
  const model = buildKiteShift();

  // Two canonical plans, each executed by the REAL press state machine.
  const completed = {};
  for (const key of ['fastest', 'quietest']) {
    const plan = model.plans[key];
    completed[key] = plan.picks.reduce((state, picks) => advance(state, picks), mount('kite'));
  }

  // The warehouse source is built ONCE from the completed minimum-beat run and
  // frozen. Card switching below only passes different capacity arrays.
  const sourceArrivals = arrivalsFromCompleted(completed.fastest);
  if (!Object.isFrozen(sourceArrivals)) throw new Error('warehouse source must be frozen');

  const cardsHost = $('#plan-cards', root);
  for (const key of ['fastest', 'quietest']) {
    const { card } = buildPlanCard(key, model.plans[key], completed[key], bench);
    cardsHost.append(card);
  }

  renderTradeoff($('#tradeoff', root), model);
  renderSamePhoto($('#samephoto', root), model, completed);
  initWarehouse($('#warehouse', root), sourceArrivals, completed.fastest.beats.length);

  if (typeof window !== 'undefined') {
    window.__grainFallShift = { model, completed, sourceArrivals };
  }
}
