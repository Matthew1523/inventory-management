import { $, h, toast } from '../../../shared/dom.js';
import { money } from '../../../shared/format.js';
import { state } from '../../../shared/state.js';
import { fetchItems } from '../items/items.api.js';

const ITEM_PALETTE = [
  '#0e6b66', '#e09f2d', '#4c78a8', '#c75b46',
  '#6b8e55', '#8c6bb1', '#2b8a84', '#d97f36',
  '#3a9ea8', '#b8506b', '#526d82', '#7f8c8d'
];

function formatMetric(metric, value) {
  if (metric === 'value') return money.format(value);
  return String(value);
}

function niceMax(value) {
  if (value <= 0) return 4;
  const rawStep = value / 4;
  const mag = 10 ** Math.floor(Math.log10(rawStep));
  const norm = rawStep / mag;
  const niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  return niceNorm * mag * 4;
}

function aggregateByCategory(items) {
  const map = new Map();
  for (const item of items) {
    const name = item.category || 'Uncategorized';
    if (!map.has(name)) {
      map.set(name, { name, unassigned: !item.category, items: 0, units: 0, value: 0, parts: new Map() });
    }
    const row = map.get(name);
    const qty = Number(item.quantity) || 0;
    const val = Number(item.value) || 0;
    row.items += 1;
    row.units += qty;
    row.value += qty * val;

    const partKey = item.name.trim().toLowerCase();
    if (!row.parts.has(partKey)) {
      row.parts.set(partKey, { name: item.name.trim(), items: 0, units: 0, value: 0 });
    }
    const part = row.parts.get(partKey);
    part.items += 1;
    part.units += qty;
    part.value += qty * val;
  }
  return Array.from(map.values()).map((r) => ({ ...r, parts: Array.from(r.parts.values()) }));
}

export function renderCharts() {
  const items = state.chartItems;
  const metric = state.chartMetric;
  const rows = aggregateByCategory(items).sort((a, b) => b[metric] - a[metric] || a.name.localeCompare(b.name));

  const totalUnits = items.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
  const totalValue = items.reduce((s, it) => s + ((Number(it.quantity) || 0) * (Number(it.value) || 0)), 0);

  $('#charts-kpis').replaceChildren(
    h('div', { class: 'kpi-card' }, h('div', { class: 'kpi-label' }, 'Categories'), h('div', { class: 'kpi-value' }, String(rows.length))),
    h('div', { class: 'kpi-card' }, h('div', { class: 'kpi-label' }, 'Items'), h('div', { class: 'kpi-value' }, String(items.length))),
    h('div', { class: 'kpi-card' }, h('div', { class: 'kpi-label' }, 'Total units'), h('div', { class: 'kpi-value' }, String(totalUnits))),
    h('div', { class: 'kpi-card' }, h('div', { class: 'kpi-label' }, 'Total value'), h('div', { class: 'kpi-value' }, money.format(totalValue)))
  );

  const subtitles = {
    units: 'Sum of each individual item quantity per category (stacked by item)',
    items: 'Number of distinct items registered per category (stacked by item)',
    value: 'Sum of (quantity × value) per category (stacked by item)'
  };
  $('#chart-subtitle').textContent = subtitles[metric];
  for (const btn of document.querySelectorAll('.chart-metric-group .tag-btn')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.metric === metric));
  }

  const empty = $('#chart-empty');
  const container = $('#chart-container');
  const breakdown = $('#chart-breakdown');

  if (!rows.length) {
    container.replaceChildren();
    empty.hidden = false;
    breakdown.hidden = true;
    return;
  }

  empty.hidden = true;
  breakdown.hidden = false;

  const maxData = Math.max(...rows.map((r) => r[metric]), 0);
  const maxAxis = niceMax(maxData);
  const ticks = [4, 3, 2, 1, 0].map((i) => (maxAxis * i) / 4);

  const yAxis = h('div', { class: 'col-yaxis', 'aria-hidden': 'true' },
    ...ticks.map((t) => h('span', {}, metric === 'value' ? money.format(t) : String(Math.round(t))))
  );

  const enrichedRows = rows.map((r) => {
    const sortedParts = [...r.parts]
      .sort((a, b) => b[metric] - a[metric] || a.name.localeCompare(b.name))
      .map((p, idx) => ({
        ...p,
        color: ITEM_PALETTE[idx % ITEM_PALETTE.length]
      }));
    return { ...r, sortedParts };
  });

  const bars = enrichedRows.map((r) => {
    const totalVal = r[metric];
    const barPct = maxAxis > 0 ? Math.max(0, (totalVal / maxAxis) * 100) : 0;
    const formulaParts = r.sortedParts
      .filter((p) => p[metric] > 0)
      .map((p) => `${p.name} (${formatMetric(metric, p[metric])})`);
    const barTip = formulaParts.length
      ? `${r.name}: ${formatMetric(metric, totalVal)} = ${formulaParts.join(' + ')}`
      : `${r.name}: ${formatMetric(metric, totalVal)}`;

    const segments = r.sortedParts
      .filter((p) => p[metric] > 0)
      .map((p) => {
        const segChartPct = maxAxis > 0 ? (p[metric] / maxAxis) * 100 : 0;
        const segShare = totalVal > 0 ? (p[metric] / totalVal) * 100 : 0;
        const segTip = `${r.name} · ${p.name}: ${formatMetric(metric, p[metric])} (${segShare.toFixed(1)}%)`;
        const showInline = segChartPct >= 9 && metric !== 'value';
        return h('div', {
          class: 'col-seg',
          style: `flex: ${p[metric]} 0 0; background-color: ${p.color};`,
          title: segTip,
          role: 'img',
          'aria-label': segTip
        }, showInline ? h('span', { class: 'col-seg-label' }, formatMetric(metric, p[metric])) : null);
      });

    return h('div', { class: 'col-bar-group' },
      h('span', { class: 'col-val', title: barTip }, formatMetric(metric, totalVal)),
      h('div', {
        class: 'col-bar-stack',
        style: `height: ${totalVal > 0 ? Math.max(barPct, 2) : 0}%`,
        title: barTip
      }, ...segments));
  });

  const xLabels = enrichedRows.map((r) => h('div', { class: 'col-xlabel' }, r.name));

  container.replaceChildren(
    h('div', { class: 'col-chart' },
      yAxis,
      h('div', { class: 'col-plot-wrap' },
        h('div', { class: 'col-plot' }, ...bars),
        h('div', { class: 'col-xlabels' }, ...xLabels)))
  );

  const totalMetric = enrichedRows.reduce((s, r) => s + r[metric], 0);
  $('#chart-table-body').replaceChildren(...enrichedRows.map((r) => {
    const share = totalMetric > 0 ? (r[metric] / totalMetric) * 100 : 0;
    const legend = h('div', { class: 'seg-legend' },
      ...r.sortedParts.map((p) =>
        h('span', { class: 'seg-chip' },
          h('span', { class: 'seg-swatch', style: `background-color: ${p.color};`, 'aria-hidden': 'true' }),
          `${p.name}: `,
          h('strong', {}, formatMetric(metric, p[metric]))))
    );
    return h('tr', {},
      h('td', {}, h('strong', {}, r.name), legend),
      h('td', { class: 'num' }, String(r.items)),
      h('td', { class: 'num' }, String(r.units)),
      h('td', { class: 'num' },
        h('span', { class: 'share-cell' },
          h('span', { class: 'share-track', 'aria-hidden': 'true' }, h('span', { class: 'share-fill', style: `width: ${share.toFixed(1)}%` })),
          `${share.toFixed(1)}%`)),
      h('td', { class: 'num' }, money.format(r.value)));
  }));
}

export async function loadCharts() {
  try {
    state.chartItems = await fetchItems('sort=name_asc');
    renderCharts();
  } catch (e) {
    toast(e.message);
  }
}

export function initChartsView() {
  for (const btn of document.querySelectorAll('.chart-metric-group .tag-btn')) {
    btn.addEventListener('click', () => {
      state.chartMetric = btn.dataset.metric;
      renderCharts();
    });
  }
}
