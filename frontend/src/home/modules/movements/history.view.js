import { $, h, toast } from '../../../shared/dom.js';
import { state } from '../../../shared/state.js';
import { fetchMovements } from './movements.api.js';

const KIND = {
  initial: 'New item',
  in: 'Entry',
  out: 'Exit',
  adjust: 'Adjustment',
  removed: 'Item deleted'
};

function historyRow(m) {
  const sign = m.delta > 0 ? `+${m.delta}` : m.delta < 0 ? `−${Math.abs(m.delta)}` : '0';
  return h('li', { class: 'move' },
    h('span', { class: 'delta ' + (m.delta > 0 ? 'up' : m.delta < 0 ? 'down' : '') }, sign),
    h('span', { class: 'what' },
      h('strong', {}, m.item_name),
      h('span', { class: 'sub' }, [
        KIND[m.kind],
        m.reason,
        m.note,
        m.actor_name && `by ${m.actor_name}`,
        state.me.role === 'admin' && m.owner_name && m.owner_name !== m.actor_name ? `owner ${m.owner_name}` : null
      ].filter(Boolean).join(' – '))),
    h('span', { class: 'when' },
      new Date(m.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }),
      h('span', { class: 'sub' }, `Balance ${m.quantity_after}`)));
}

function syncClearDatesBtn() {
  $('#hist-clear-dates').hidden = !$('#hist-from').value && !$('#hist-to').value && !state.histFrom && !state.histTo;
}

export async function loadHistory() {
  if (state.histFrom && state.histTo && state.histFrom > state.histTo) {
    toast('Start date must be before or equal to end date');
    return;
  }
  try {
    const p = new URLSearchParams();
    if (state.histKind) p.set('kind', state.histKind);
    if (state.histItem) p.set('item_id', state.histItem.id);
    if (state.histFrom) p.set('from', state.histFrom);
    if (state.histTo) p.set('to', state.histTo);
    p.set('tz_offset', String(new Date().getTimezoneOffset()));
    const rows = await fetchMovements(p);
    $('#hist-item').hidden = !state.histItem;
    if (state.histItem) $('#hist-item').textContent = `Item: ${state.histItem.name} (clear filter)`;
    syncClearDatesBtn();
    $('#hist-list').replaceChildren(...rows.map(historyRow));
    const histEmpty = $('#hist-empty');
    histEmpty.hidden = rows.length > 0;
    const filtered = !!(state.histKind || state.histItem || state.histFrom || state.histTo);
    histEmpty.textContent = filtered
      ? 'No movements match the selected filters.'
      : 'No movements yet. Open an item to adjust quantity or register entries and exits.';
  } catch (e) {
    toast(e.message);
  }
}

export function initHistoryView() {
  $('#hist-kind').addEventListener('change', (e) => {
    state.histKind = e.target.value;
    loadHistory();
  });
  $('#hist-from').addEventListener('change', syncClearDatesBtn);
  $('#hist-to').addEventListener('change', syncClearDatesBtn);
  $('#hist-search').addEventListener('click', () => {
    state.histFrom = $('#hist-from').value;
    state.histTo = $('#hist-to').value;
    loadHistory();
  });
  $('#hist-clear-dates').addEventListener('click', () => {
    state.histFrom = '';
    state.histTo = '';
    $('#hist-from').value = '';
    $('#hist-to').value = '';
    syncClearDatesBtn();
    loadHistory();
  });
  $('#hist-item').addEventListener('click', () => {
    state.histItem = null;
    loadHistory();
  });
}
