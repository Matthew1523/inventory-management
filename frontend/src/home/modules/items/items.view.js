import { $, h, toast, fillSelect } from '../../../shared/dom.js';
import { money, thumb } from '../../../shared/format.js';
import { state } from '../../../shared/state.js';
import { fetchItems, fetchMeta } from './items.api.js';

let onOpenForm = () => {};

function card(item) {
  const media = h('span', { class: 'media' },
    item.image_url
      ? h('img', { src: thumb(item.image_url), alt: '', loading: 'lazy' })
      : h('span', { class: 'noimg', 'aria-hidden': 'true' }, item.name.trim().charAt(0).toUpperCase()));
  const catLabel = [item.category, item.subcategory].filter(Boolean).join(' / ');
  const line = h('span', { class: 'line' },
    catLabel ? h('span', { class: 'badge-cat' }, catLabel) : null,
    item.owner_id && item.owner_id !== state.me?.id && h('span', {}, `Owner: ${item.owner_name ?? 'unknown'}`),
    item.value != null && h('span', { class: 'badge-price' }, money.format(item.value)));
  return h('li', {},
    h('button', { class: 'card', type: 'button', onclick: () => onOpenForm(item) },
      media,
      h('span', { class: 'body' }, h('span', { class: 'name' }, item.name), line),
      h('span', { class: 'card-meta' },
        h('span', { class: 'qty-badge' }, `Qty ${item.quantity}`),
        h('span', { class: 'card-meta-hint' }, 'Edit ›'))));
}

function renderTagGroup(container, selectedSet, entries, allLabel, noneCount, noneLabel) {
  const makeTag = (value, label, count, pressed) => h('button', {
    class: 'tag-btn',
    type: 'button',
    'aria-pressed': String(pressed),
    onclick: () => {
      if (value === '') {
        selectedSet.clear();
      } else if (selectedSet.has(value)) {
        selectedSet.delete(value);
      } else {
        selectedSet.add(value);
      }
      refreshItems();
    }
  }, label, count != null ? h('span', { class: 'tag-count' }, String(count)) : null);

  const tags = [
    makeTag('', allLabel, null, selectedSet.size === 0),
    ...entries.map((entry) => makeTag(entry.name, entry.name, entry.count, selectedSet.has(entry.name)))
  ];
  if (noneCount > 0 || selectedSet.has('__none__')) {
    tags.push(makeTag('__none__', noneLabel, noneCount, selectedSet.has('__none__')));
  }
  container.replaceChildren(...tags);
}

function renderRoomSections(items, meta) {
  const grouped = new Map();
  for (const item of items) {
    const key = item.room || '__none__';
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(item);
  }

  const orderedKeys = [];
  for (const r of meta.rooms) {
    if (grouped.has(r.name)) orderedKeys.push(r.name);
  }
  for (const key of grouped.keys()) {
    if (key !== '__none__' && !orderedKeys.includes(key)) orderedKeys.push(key);
  }
  if (grouped.has('__none__')) orderedKeys.push('__none__');

  return orderedKeys.map((key) => {
    const groupItems = grouped.get(key);
    const totalUnits = groupItems.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);
    const sectionValue = groupItems.reduce((sum, it) => sum + ((Number(it.quantity) || 0) * (Number(it.value) || 0)), 0);
    const statsParts = [
      `${groupItems.length} ${groupItems.length === 1 ? 'item' : 'items'}`,
      `${totalUnits} ${totalUnits === 1 ? 'unit' : 'units'}`
    ];
    if (sectionValue > 0) statsParts.push(money.format(sectionValue));
    const unassigned = key === '__none__';
    return h('section', { class: 'room-section' + (unassigned ? ' is-unassigned' : '') },
      h('header', { class: 'room-header' },
        h('h2', { class: 'room-title' }, unassigned ? 'No room' : key),
        h('span', { class: 'room-stats' }, statsParts.join(' · '))),
      h('ul', { class: 'grid' }, ...groupItems.map(card)));
  });
}

export function populateSubcategorySelect(categoryName, selectedSub = '') {
  const cat = state.meta.categories.find((c) => c.name === categoryName);
  const subs = (cat?.subcategories || []).map((s) => s.name);
  const sel = $('#item-subcategory');
  fillSelect(sel, subs, categoryName ? 'No subcategory' : 'Select a category first', selectedSub);
  sel.disabled = !categoryName && !selectedSub;
}

export function populateItemSelects(room = '', category = '', subcategory = '') {
  fillSelect($('#item-room'), state.meta.rooms.map((r) => r.name), 'No room', room);
  fillSelect($('#item-category'), state.meta.categories.map((c) => c.name), 'No category', category);
  populateSubcategorySelect(category, subcategory);
}

export async function refreshItems() {
  try {
    const params = new URLSearchParams();
    params.set('sort', state.sort);
    if (state.q) params.set('q', state.q);
    if (state.rooms.size) params.set('rooms', Array.from(state.rooms).join(','));
    if (state.categories.size) params.set('categories', Array.from(state.categories).join(','));
    if (state.owner) params.set('owner_id', state.owner);
    const [items, meta] = await Promise.all([fetchItems(params), fetchMeta()]);
    state.meta = meta;
    $('#summary').textContent = meta.total_items
      ? `${meta.total_items} items` + (meta.total_value > 0 ? ` worth ${money.format(meta.total_value)}` : '')
      : '';
    renderTagGroup($('#rooms'), state.rooms, meta.rooms, 'All rooms', meta.no_room_count || 0, 'No room');
    renderTagGroup($('#categories-filter'), state.categories, meta.categories, 'All categories', meta.no_category_count || 0, 'Uncategorized');
    const hasFilters = !!(state.q || state.rooms.size || state.categories.size);
    $('#clear-filters').hidden = !hasFilters;
    $('#grid').replaceChildren(...renderRoomSections(items, meta));
    const empty = $('#empty');
    empty.hidden = items.length > 0;
    empty.textContent = hasFilters
      ? 'No items match these filters. Try adjusting or clearing tags.'
      : 'Nothing here yet. Add your first item to start the inventory.';
  } catch (e) {
    toast(e.message);
  }
}

export function initItemsView({ openForm }) {
  onOpenForm = openForm;

  $('#sort').addEventListener('change', (e) => {
    state.sort = e.target.value;
    refreshItems();
  });

  $('#clear-filters').addEventListener('click', () => {
    state.q = '';
    $('#search').value = '';
    state.rooms.clear();
    state.categories.clear();
    refreshItems();
  });

  let searchTimer;
  $('#search').addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.q = e.target.value.trim();
      refreshItems();
    }, 250);
  });
}
