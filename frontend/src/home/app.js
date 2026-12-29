import { supabaseClient } from '../js/supabase.js';

const CURRENCY = 'BRL'; // change to USD, EUR, ...
const money = new Intl.NumberFormat(undefined, { style: 'currency', currency: CURRENCY });
const $ = (s) => document.querySelector(s);
const state = {
  q: '',
  sort: 'name_asc',
  rooms: new Set(),
  categories: new Set(),
  chartMetric: 'units',
  chartItems: [],
  pendingSave: null,
  editing: null,
  newImage: null,
  removeImage: false,
  meta: { rooms: [], categories: [] }
};

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
  return el;
}

let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2500);
}

/* ---------- API ---------- */
let loginPromise = null;
function setDashboardVisible(visible) {
  $('main').hidden = !visible;
  $('#add-btn').hidden = !visible;
  if (!visible) $('#summary').textContent = '';
}
function showLogin() {
  setDashboardVisible(false);
  if (loginPromise) return loginPromise;
  loginPromise = new Promise(() => { // never resolves: a successful sign-in reloads the page
    $('#login-error').textContent = '';
    if (!$('#login-dialog').open) $('#login-dialog').showModal();
    $('#login-form').onsubmit = async (e) => {
      e.preventDefault();
      try {
        const { error } = await supabaseClient.auth.signInWithPassword({
          email: $('#login-email').value.trim(),
          password: $('#login-password').value
        });
        if (error) throw new Error(error.message || 'Sign in failed');
        location.reload();
      } catch (err) { $('#login-error').textContent = err.message; }
    };
  });
  return loginPromise;
}
$('#login-dialog').addEventListener('cancel', (e) => e.preventDefault());

async function getAccessToken() {
  const { data: { session }, error } = await supabaseClient.auth.getSession();
  if (error || !session) return null;
  return session.access_token;
}

async function api(path, opts = {}) {
  const token = await getAccessToken();
  if (!token) return showLogin();
  const headers = new Headers(opts.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch('/api' + path, { ...opts, headers });
  if (res.status === 401) return showLogin();
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || data.message || 'Request failed');
  return data;
}

/* ---------- List ---------- */
// Supabase serves the stored file as is (the browser already shrinks photos before upload).
// Older photos still on Cloudinary keep their on-the-fly thumbnail.
const thumb = (url) => (url.includes('res.cloudinary.com') ? url.replace('/upload/', '/upload/c_fill,w_480,h_360,q_auto,f_auto/') : url);

function card(item) {
  const media = h('span', { class: 'media' },
    item.image_url ? h('img', { src: thumb(item.image_url), alt: '', loading: 'lazy' })
                   : h('span', { class: 'noimg', 'aria-hidden': 'true' }, item.name.trim().charAt(0).toUpperCase()));
  const catLabel = [item.category, item.subcategory].filter(Boolean).join(' / ');
  const line = h('span', { class: 'line' },
    catLabel ? h('span', { class: 'badge-cat' }, catLabel) : null,
    item.owner_id && item.owner_id !== state.me?.id && h('span', {}, `Owner: ${item.owner_name ?? 'unknown'}`),
    item.value != null && h('span', { class: 'badge-price' }, money.format(item.value)));
  return h('li', {},
    h('button', { class: 'card', type: 'button', onclick: () => openForm(item) },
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
      refresh();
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

function fillSelect(sel, options, emptyLabel, currentValue) {
  const list = [...options];
  if (currentValue && !list.includes(currentValue)) list.push(currentValue);
  sel.replaceChildren(
    h('option', { value: '' }, emptyLabel),
    ...list.map((val) => h('option', { value: val }, val))
  );
  sel.value = currentValue || '';
}

function populateSubcategorySelect(categoryName, selectedSub = '') {
  const cat = state.meta.categories.find((c) => c.name === categoryName);
  const subs = (cat?.subcategories || []).map((s) => s.name);
  const sel = $('#item-subcategory');
  fillSelect(sel, subs, categoryName ? 'No subcategory' : 'Select a category first', selectedSub);
  sel.disabled = !categoryName && !selectedSub;
}

function populateItemSelects(room = '', category = '', subcategory = '') {
  fillSelect($('#item-room'), state.meta.rooms.map((r) => r.name), 'No room', room);
  fillSelect($('#item-category'), state.meta.categories.map((c) => c.name), 'No category', category);
  populateSubcategorySelect(category, subcategory);
}

async function refresh() {
  try {
    const params = new URLSearchParams();
    params.set('sort', state.sort);
    if (state.q) params.set('q', state.q);
    if (state.rooms.size) params.set('rooms', Array.from(state.rooms).join(','));
    if (state.categories.size) params.set('categories', Array.from(state.categories).join(','));
    if (state.owner) params.set('owner_id', state.owner);
    const [items, meta] = await Promise.all([api('/items?' + params), api('/meta')]);
    state.meta = meta;
    $('#summary').textContent = meta.total_items
      ? `${meta.total_items} items` + (meta.total_value > 0 ? ` worth ${money.format(meta.total_value)}` : '') : '';
    renderTagGroup($('#rooms'), state.rooms, meta.rooms, 'All rooms', meta.no_room_count || 0, 'No room');
    renderTagGroup($('#categories-filter'), state.categories, meta.categories, 'All categories', meta.no_category_count || 0, 'Uncategorized');
    const hasFilters = !!(state.q || state.rooms.size || state.categories.size);
    $('#clear-filters').hidden = !hasFilters;
    $('#grid').replaceChildren(...renderRoomSections(items, meta));
    const empty = $('#empty');
    empty.hidden = items.length > 0;
    empty.textContent = hasFilters ? 'No items match these filters. Try adjusting or clearing tags.' : 'Nothing here yet. Add your first item to start the inventory.';
  } catch (e) { toast(e.message); }
}

$('#sort').addEventListener('change', (e) => {
  state.sort = e.target.value;
  refresh();
});

$('#clear-filters').addEventListener('click', () => {
  state.q = '';
  $('#search').value = '';
  state.rooms.clear();
  state.categories.clear();
  refresh();
});

/* ---------- Form ---------- */
const form = $('#item-form');
function showPreview(src) {
  $('#preview').hidden = !src; if (src) $('#preview').src = src;
  $('#remove-photo').hidden = !src;
}

function openForm(item = null) {
  state.editing = item; state.newImage = null; state.removeImage = false;
  form.reset(); $('#form-error').textContent = '';
  $('#form-title').textContent = item ? 'Edit item' : 'Add item';
  $('#delete-btn').hidden = !item;
  $('#edit-extras').hidden = !item;
  populateItemSelects(item?.room ?? '', item?.category ?? '', item?.subcategory ?? '');
  if (item) {
    for (const f of ['name', 'quantity', 'value', 'purchase_date', 'notes']) form.elements[f].value = item[f] ?? '';
  }
  showPreview(item?.image_url ? thumb(item.image_url) : null);
  $('#item-dialog').showModal();
}
$('#item-category').addEventListener('change', (e) => populateSubcategorySelect(e.target.value, ''));
$('#go-manage-btn').addEventListener('click', () => { $('#item-dialog').close(); showTab('manage'); });

async function shrink(file, max = 1280) { // phone photos are big; resize before upload
  try {
    if (file.type === 'image/gif') return file;
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
    return blob ? new File([blob], 'photo.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
}

$('#image').addEventListener('change', async (e) => {
  const file = e.target.files[0]; if (!file) return;
  state.newImage = await shrink(file); state.removeImage = false;
  showPreview(URL.createObjectURL(state.newImage)); e.target.value = '';
});
$('#remove-photo').addEventListener('click', () => { state.newImage = null; state.removeImage = true; showPreview(null); });
$('#cancel-btn').addEventListener('click', () => $('#item-dialog').close());
$('#add-btn').addEventListener('click', () => openForm());

function adjustModalQty(delta) {
  const input = $('#item-quantity');
  const current = Number.parseInt(input.value, 10);
  const next = Math.max(0, (Number.isFinite(current) ? current : 0) + delta);
  input.value = String(next);
}
$('#qty-dec').addEventListener('click', () => adjustModalQty(-1));
$('#qty-inc').addEventListener('click', () => adjustModalQty(1));

const FIELD_LABELS = {
  name: 'Name',
  room: 'Room',
  category: 'Category',
  subcategory: 'Subcategory',
  quantity: 'Quantity',
  value: 'Value each',
  purchase_date: 'Purchase date',
  notes: 'Notes'
};

function formatFieldValue(field, val) {
  if (val === '' || val == null) return '—';
  if (field === 'value') return money.format(Number(val));
  return String(val);
}

function buildFormChanges(editing, next) {
  const changes = [];
  if (!editing) {
    for (const f of ['name', 'room', 'category', 'subcategory', 'quantity', 'value', 'purchase_date', 'notes']) {
      if (f === 'name' || f === 'quantity' || next[f] !== '') {
        changes.push({ label: FIELD_LABELS[f], oldVal: null, newVal: formatFieldValue(f, next[f]), delta: null });
      }
    }
    if (state.newImage) changes.push({ label: 'Photo', oldVal: null, newVal: 'New photo attached', delta: null });
    return changes;
  }

  for (const f of ['name', 'room', 'category', 'subcategory', 'quantity', 'value', 'purchase_date', 'notes']) {
    const oldRaw = editing[f] ?? '';
    const newRaw = next[f] ?? '';
    let changed = false;
    let delta = null;
    if (f === 'quantity') {
      const o = Number(oldRaw) || 0;
      const n = Number(newRaw) || 0;
      changed = o !== n;
      if (changed) delta = n - o;
    } else if (f === 'value') {
      const o = oldRaw === '' ? null : Number(oldRaw);
      const n = newRaw === '' ? null : Number(newRaw);
      changed = o !== n;
    } else {
      changed = String(oldRaw).trim() !== String(newRaw).trim();
    }
    if (changed) {
      changes.push({
        label: FIELD_LABELS[f],
        oldVal: formatFieldValue(f, oldRaw),
        newVal: formatFieldValue(f, newRaw),
        delta
      });
    }
  }
  if (state.newImage) {
    changes.push({ label: 'Photo', oldVal: editing.image_url ? 'Current photo' : 'No photo', newVal: 'New photo', delta: null });
  } else if (state.removeImage && editing.image_url) {
    changes.push({ label: 'Photo', oldVal: 'Current photo', newVal: 'Removed', delta: null });
  }
  return changes;
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  $('#form-error').textContent = '';
  const next = {};
  const fd = new FormData();
  for (const f of ['name', 'room', 'category', 'subcategory', 'quantity', 'value', 'purchase_date', 'notes']) {
    next[f] = form.elements[f].value.trim();
    fd.append(f, next[f]);
  }
  if (!next.name) {
    $('#form-error').textContent = 'Name is required';
    return;
  }
  const qty = next.quantity === '' ? 1 : Number(next.quantity);
  if (!Number.isInteger(qty) || qty < 0) {
    $('#form-error').textContent = 'Quantity must be a whole number, 0 or more';
    return;
  }
  next.quantity = String(qty);
  if (next.value !== '' && (!Number.isFinite(Number(next.value)) || Number(next.value) < 0)) {
    $('#form-error').textContent = 'Value must be a number, 0 or more';
    return;
  }
  if (state.newImage) fd.append('image', state.newImage);
  else if (state.removeImage) fd.append('remove_image', 'true');

  const isEdit = !!state.editing;
  const changes = buildFormChanges(state.editing, next);
  if (isEdit && !changes.length) {
    toast('No changes to save');
    return;
  }

  state.pendingSave = {
    url: isEdit ? `/items/${state.editing.id}` : '/items',
    method: isEdit ? 'PUT' : 'POST',
    fd,
    isEdit
  };

  $('#confirm-changes-title').textContent = isEdit ? 'Confirm changes' : 'Confirm new item';
  $('#confirm-changes-desc').textContent = isEdit
    ? `Review the updates for "${state.editing.name}" before saving:`
    : 'Review the item details before adding it to your inventory:';
  $('#confirm-changes-submit').textContent = isEdit ? 'Confirm changes' : 'Add item';
  $('#confirm-changes-error').textContent = '';

  $('#confirm-changes-list').replaceChildren(...changes.map((c) => {
    const valRow = c.oldVal == null
      ? h('span', { class: 'diff-values' }, h('span', { class: 'diff-new' }, c.newVal))
      : h('span', { class: 'diff-values' },
          h('span', { class: 'diff-old' }, c.oldVal),
          h('span', { class: 'diff-arrow', 'aria-hidden': 'true' }, '→'),
          h('span', { class: 'diff-new' }, c.newVal),
          c.delta != null && h('span', { class: 'diff-delta ' + (c.delta > 0 ? 'up' : 'down') },
            c.delta > 0 ? `+${c.delta}` : `−${Math.abs(c.delta)}`));
    return h('li', { class: 'diff-item' }, h('span', { class: 'diff-field' }, c.label), valRow);
  }));

  $('#confirm-changes-dialog').showModal();
});

$('#confirm-changes-cancel').addEventListener('click', () => {
  state.pendingSave = null;
  $('#confirm-changes-dialog').close();
});

$('#confirm-changes-submit').addEventListener('click', async () => {
  if (!state.pendingSave) return;
  const { url, method, fd, isEdit } = state.pendingSave;
  const btn = $('#confirm-changes-submit');
  btn.disabled = true;
  btn.textContent = 'Saving…';
  $('#confirm-changes-error').textContent = '';
  try {
    await api(url, { method, body: fd });
    state.pendingSave = null;
    $('#confirm-changes-dialog').close();
    $('#item-dialog').close();
    toast(isEdit ? 'Item updated' : 'Item added');
    refresh();
  } catch (err) {
    $('#confirm-changes-error').textContent = err.message;
  } finally {
    btn.disabled = false;
    btn.textContent = isEdit ? 'Confirm changes' : 'Add item';
  }
});

$('#delete-btn').addEventListener('click', async () => {
  if (!confirm(`Delete "${state.editing.name}"? Its photo will be removed too.`)) return;
  try { await api(`/items/${state.editing.id}`, { method: 'DELETE' }); $('#item-dialog').close(); toast('Item deleted'); refresh(); }
  catch (err) { $('#form-error').textContent = err.message; }
});

let searchTimer;
$('#search').addEventListener('input', (e) => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { state.q = e.target.value.trim(); refresh(); }, 250); });

/* ---------- Stock movements ---------- */
const jsonOpts = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

async function quickMove(item, type) {
  try { await api(`/items/${item.id}/movements`, jsonOpts('POST', { type, amount: 1 })); refresh(); }
  catch (e) { toast(e.message); }
}

const moveForm = $('#move-form');
function openMove(item) {
  state.moving = item; moveForm.reset(); $('#move-error').textContent = '';
  $('#move-item').textContent = `${item.name} – ${item.quantity} in stock`;
  $('#move-dialog').showModal();
}
$('#move-btn').addEventListener('click', () => openMove(state.editing));
$('#move-cancel').addEventListener('click', () => $('#move-dialog').close());
moveForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(moveForm);
  try {
    await api(`/items/${state.moving.id}/movements`, jsonOpts('POST', Object.fromEntries(fd)));
    $('#move-dialog').close(); $('#item-dialog').close(); toast('Movement registered'); refresh();
  } catch (err) { $('#move-error').textContent = err.message; }
});

/* ---------- History ---------- */
const KIND = { initial: 'New item', in: 'Entry', out: 'Exit', adjust: 'Adjustment', removed: 'Item deleted' };
state.tab = 'items'; state.histKind = ''; state.histItem = null; state.histFrom = ''; state.histTo = '';

function historyRow(m) {
  const sign = m.delta > 0 ? `+${m.delta}` : m.delta < 0 ? `−${Math.abs(m.delta)}` : '0';
  return h('li', { class: 'move' },
    h('span', { class: 'delta ' + (m.delta > 0 ? 'up' : m.delta < 0 ? 'down' : '') }, sign),
    h('span', { class: 'what' }, h('strong', {}, m.item_name),
      h('span', { class: 'sub' }, [KIND[m.kind], m.reason, m.note, m.actor_name && `by ${m.actor_name}`,
        state.me.role === 'admin' && m.owner_name && m.owner_name !== m.actor_name ? `owner ${m.owner_name}` : null].filter(Boolean).join(' – '))),
    h('span', { class: 'when' }, new Date(m.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }),
      h('span', { class: 'sub' }, `Balance ${m.quantity_after}`)));
}

async function loadHistory() {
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
    const rows = await api('/movements?' + p);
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
  } catch (e) { toast(e.message); }
}

/* ---------- Manage: rooms, categories & subcategories ---------- */
async function manageCall(fn, successMsg) {
  try {
    await fn();
    if (successMsg) toast(successMsg);
    await loadManage();
  } catch (e) { toast(e.message); }
}

function renderManageRooms(rooms) {
  const list = $('#manage-rooms-list');
  if (!rooms.length) {
    list.replaceChildren(h('li', { class: 'move user' }, h('span', { class: 'sub' }, 'No rooms registered yet.')));
    return;
  }
  list.replaceChildren(...rooms.map((r) => h('li', { class: 'move user' },
    h('span', { class: 'what' },
      h('strong', {}, r.name),
      h('span', { class: 'sub' }, `${r.count} ${r.count === 1 ? 'item' : 'items'}${r.id ? '' : ' (not registered yet)'}`)),
    h('span', { class: 'row-actions' },
      r.id
        ? [
            h('button', { class: 'btn', type: 'button', onclick: () => {
              const name = prompt('New room name', r.name);
              if (name?.trim() && name.trim() !== r.name) manageCall(() => api(`/rooms/${r.id}`, jsonOpts('PUT', { name })), 'Room renamed');
            } }, 'Rename'),
            h('button', { class: 'btn danger', type: 'button', onclick: () => {
              if (confirm(`Delete room "${r.name}"? Items in this room will have no room assigned.`)) {
                manageCall(async () => {
                  await api(`/rooms/${r.id}`, { method: 'DELETE' });
                  state.rooms.delete(r.name);
                }, 'Room deleted');
              }
            } }, 'Delete')
          ]
        : h('button', { class: 'btn', type: 'button', onclick: () => manageCall(() => api('/rooms', jsonOpts('POST', { name: r.name })), 'Room registered') }, 'Register')))));
}

function renderManageCategories(categories) {
  const list = $('#manage-categories-list');
  if (!categories.length) {
    list.replaceChildren(h('li', { class: 'cat-block' }, h('span', { class: 'sub' }, 'No categories registered yet.')));
    return;
  }
  list.replaceChildren(...categories.map((cat) => {
    const subList = cat.subcategories.length
      ? h('ul', { class: 'subcat-list' }, ...cat.subcategories.map((sub) =>
          h('li', { class: 'subcat-row' },
            h('span', {}, sub.name),
            h('span', { class: 'row-actions' },
              h('button', { class: 'btn', type: 'button', onclick: () => {
                const name = prompt('New subcategory name', sub.name);
                if (name?.trim() && name.trim() !== sub.name) manageCall(() => api(`/subcategories/${sub.id}`, jsonOpts('PUT', { name })), 'Subcategory renamed');
              } }, 'Rename'),
              h('button', { class: 'btn danger', type: 'button', onclick: () => {
                if (confirm(`Delete subcategory "${sub.name}"? Associated items will have no subcategory.`)) {
                  manageCall(() => api(`/subcategories/${sub.id}`, { method: 'DELETE' }), 'Subcategory deleted');
                }
              } }, 'Delete')))))
      : h('p', { class: 'sub', style: 'margin: 8px 0 0;' }, 'No subcategories yet.');

    return h('li', { class: 'cat-block' },
      h('div', { class: 'cat-head' },
        h('span', { class: 'what' },
          h('strong', {}, cat.name),
          h('span', { class: 'sub' }, ` (${cat.subcategories.length} ${cat.subcategories.length === 1 ? 'subcategory' : 'subcategories'})`)),
        h('span', { class: 'row-actions' },
          h('button', { class: 'btn', type: 'button', onclick: () => {
            const name = prompt(`New subcategory inside "${cat.name}"`);
            if (name?.trim()) manageCall(() => api(`/categories/${cat.id}/subcategories`, jsonOpts('POST', { name })), 'Subcategory added');
          } }, '+ Subcategory'),
          h('button', { class: 'btn', type: 'button', onclick: () => {
            const name = prompt('New category name', cat.name);
            if (name?.trim() && name.trim() !== cat.name) manageCall(() => api(`/categories/${cat.id}`, jsonOpts('PUT', { name })), 'Category renamed');
          } }, 'Rename'),
          h('button', { class: 'btn danger', type: 'button', onclick: () => {
            if (confirm(`Delete category "${cat.name}" and all its subcategories? Associated items will become uncategorized.`)) {
              manageCall(async () => {
                await api(`/categories/${cat.id}`, { method: 'DELETE' });
                state.categories.delete(cat.name);
              }, 'Category deleted');
            }
          } }, 'Delete'))),
      subList);
  }));
}

async function loadManage() {
  try {
    const meta = await api('/meta');
    state.meta = meta;
    renderManageRooms(meta.rooms);
    renderManageCategories(meta.categories);
  } catch (e) { toast(e.message); }
}

$('#room-add-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $('#room-name-input');
  const name = input.value.trim();
  if (!name) return;
  await manageCall(async () => {
    await api('/rooms', jsonOpts('POST', { name }));
    input.value = '';
  }, 'Room added');
});

$('#category-add-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $('#category-name-input');
  const name = input.value.trim();
  if (!name) return;
  await manageCall(async () => {
    await api('/categories', jsonOpts('POST', { name }));
    input.value = '';
  }, 'Category added');
});

/* ---------- Charts ---------- */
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

const ITEM_PALETTE = [
  '#0e6b66', '#e09f2d', '#4c78a8', '#c75b46',
  '#6b8e55', '#8c6bb1', '#2b8a84', '#d97f36',
  '#3a9ea8', '#b8506b', '#526d82', '#7f8c8d'
];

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

function renderCharts() {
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

async function loadCharts() {
  try {
    state.chartItems = await api('/items?sort=name_asc');
    renderCharts();
  } catch (e) { toast(e.message); }
}

for (const btn of document.querySelectorAll('.chart-metric-group .tag-btn')) {
  btn.addEventListener('click', () => {
    state.chartMetric = btn.dataset.metric;
    renderCharts();
  });
}

function showTab(tab) {
  state.tab = tab;
  $('#view-items').hidden = tab !== 'items';
  $('#view-charts').hidden = tab !== 'charts';
  $('#view-history').hidden = tab !== 'history';
  $('#view-manage').hidden = tab !== 'manage';
  $('#view-users').hidden = tab !== 'users';
  $('#add-btn').hidden = tab !== 'items';
  $('#tab-items').setAttribute('aria-pressed', String(tab === 'items'));
  $('#tab-charts').setAttribute('aria-pressed', String(tab === 'charts'));
  $('#tab-history').setAttribute('aria-pressed', String(tab === 'history'));
  $('#tab-manage').setAttribute('aria-pressed', String(tab === 'manage'));
  $('#tab-users').setAttribute('aria-pressed', String(tab === 'users'));
  if (tab === 'items') { $('#owner-filter').value = state.owner || ''; refresh(); }
  else if (tab === 'charts') loadCharts();
  else if (tab === 'history') loadHistory();
  else if (tab === 'manage') loadManage();
  else loadUsers();
}
$('#tab-items').addEventListener('click', () => showTab('items'));
$('#tab-charts').addEventListener('click', () => showTab('charts'));
$('#tab-history').addEventListener('click', () => showTab('history'));
$('#tab-manage').addEventListener('click', () => showTab('manage'));
$('#tab-users').addEventListener('click', () => showTab('users'));
function syncClearDatesBtn() {
  $('#hist-clear-dates').hidden = !$('#hist-from').value && !$('#hist-to').value && !state.histFrom && !state.histTo;
}
$('#hist-kind').addEventListener('change', (e) => { state.histKind = e.target.value; loadHistory(); });
$('#hist-from').addEventListener('change', syncClearDatesBtn);
$('#hist-to').addEventListener('change', syncClearDatesBtn);
$('#hist-search').addEventListener('click', () => {
  state.histFrom = $('#hist-from').value;
  state.histTo = $('#hist-to').value;
  loadHistory();
});
$('#hist-clear-dates').addEventListener('click', () => {
  state.histFrom = ''; state.histTo = '';
  $('#hist-from').value = ''; $('#hist-to').value = '';
  syncClearDatesBtn();
  loadHistory();
});
$('#hist-item').addEventListener('click', () => { state.histItem = null; loadHistory(); });
$('#history-btn').addEventListener('click', () => {
  state.histItem = { id: state.editing.id, name: state.editing.name };
  $('#item-dialog').close(); showTab('history');
});

/* ---------- Account ---------- */
state.me = null; state.owner = ''; state.users = []; state.groups = [];
const roleLabel = { admin: 'Administrator', user: 'Regular user' };

$('#account-btn').addEventListener('click', () => { $('#account-form').reset(); $('#account-msg').textContent = ''; $('#account-dialog').showModal(); });
$('#account-close').addEventListener('click', () => $('#account-dialog').close());
$('#account-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const next = new FormData(e.target).get('next');
  try {
    const { error } = await supabaseClient.auth.updateUser({ password: String(next) });
    if (error) throw error;
    $('#account-dialog').close();
    toast('Password changed');
  } catch (err) { $('#account-msg').textContent = err.message; }
});
$('#logout-btn').addEventListener('click', async () => {
  try { await supabaseClient.auth.signOut(); } catch {}
  location.href = '/login';
});

/* ---------- Admin: users and groups ---------- */
function fillOwnerFilter() {
  const sel = $('#owner-filter');
  if (state.me?.role !== 'admin') return;
  sel.hidden = false;
  sel.replaceChildren(h('option', { value: '' }, 'All users'), ...state.users.map((u) => h('option', { value: u.id }, u.name)));
  sel.value = state.owner || '';
}
$('#owner-filter').addEventListener('change', (e) => { state.owner = e.target.value; refresh(); });

async function loadUsers() {
  try {
    const [users, groups] = await Promise.all([api('/admin/users'), api('/admin/groups')]);
    state.users = users; state.groups = groups; fillOwnerFilter();
    $('#group-list').replaceChildren(...(groups.length ? groups.map(groupRow)
      : [h('li', { class: 'move' }, h('span', {}), h('span', { class: 'sub' }, 'No groups yet. Members of a group share the same inventory.'))]));
    $('#user-list').replaceChildren(...users.map(userRow));
  } catch (e) { toast(e.message); }
}

function groupRow(g) {
  return h('li', { class: 'move' },
    h('span', { class: 'delta' }, String(g.member_count)),
    h('span', { class: 'what' }, h('strong', {}, g.name), h('span', { class: 'sub' }, g.member_count === 1 ? 'member' : 'members')),
    h('span', { class: 'row-actions' },
      h('button', { class: 'btn', type: 'button', onclick: () => renameGroup(g) }, 'Rename'),
      h('button', { class: 'btn danger', type: 'button', onclick: () => deleteGroup(g) }, 'Delete')));
}
async function groupCall(fn) { try { await fn(); loadUsers(); } catch (e) { toast(e.message); } }
$('#add-group').addEventListener('click', () => {
  const name = prompt('Group name'); if (!name?.trim()) return;
  groupCall(() => api('/admin/groups', jsonOpts('POST', { name })));
});
function renameGroup(g) {
  const name = prompt('New group name', g.name); if (!name?.trim() || name === g.name) return;
  groupCall(() => api(`/admin/groups/${g.id}`, jsonOpts('PUT', { name })));
}
function deleteGroup(g) {
  if (!confirm(`Delete group "${g.name}"? Its members keep their own items but stop sharing them.`)) return;
  groupCall(() => api(`/admin/groups/${g.id}`, { method: 'DELETE' }));
}

function userRow(u) {
  const sel = h('select', { 'aria-label': `Group for ${u.name}`, onchange: (e) => saveUser(u, { group_id: e.target.value }) },
    h('option', { value: '' }, 'No group'),
    ...state.groups.map((g) => h('option', { value: g.id, selected: u.group_id === g.id }, g.name)));
  return h('li', { class: 'move user' },
    h('span', { class: 'what' },
      h('strong', {}, u.name, ' ', h('span', { class: 'tape' }, roleLabel[u.role]), u.active ? '' : ' (inactive)'),
      h('span', { class: 'sub' }, `${u.email} – ${u.item_count} items, ${money.format(u.total_value)}`)),
    h('span', { class: 'row-actions' }, sel,
      h('button', { class: 'btn', type: 'button', onclick: () => { state.owner = String(u.id); showTab('items'); } }, 'View items'),
      h('button', { class: 'btn', type: 'button', onclick: () => openUser(u) }, 'Edit')));
}

async function saveUser(u, patch) {
  const body = { name: u.name, email: u.email, role: u.role, group_id: u.group_id ?? '', active: u.active, ...patch };
  try { await api(`/admin/users/${u.id}`, jsonOpts('PUT', body)); toast('User updated'); } catch (e) { toast(e.message); }
  loadUsers();
}

const userForm = $('#user-form');
function openUser(u = null) {
  state.editingUser = u; userForm.reset(); $('#user-error').textContent = '';
  $('#user-title').textContent = u ? 'Edit user' : 'Add user';
  $('#user-group').replaceChildren(h('option', { value: '' }, 'No group'), ...state.groups.map((g) => h('option', { value: g.id }, g.name)));
  const f = userForm.elements;
  if (u) { f['name'].value = u.name; f['email'].value = u.email; f['role'].value = u.role; f['group_id'].value = u.group_id ?? ''; f['active'].checked = u.active; }
  f['password'].required = !u;
  $('#pw-hint').textContent = u ? 'Leave empty to keep the current password' : 'At least 8 characters';
  $('#user-dialog').showModal();
}
$('#add-user').addEventListener('click', () => openUser());
$('#user-cancel').addEventListener('click', () => $('#user-dialog').close());
userForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = userForm.elements, editing = state.editingUser;
  const body = { name: f['name'].value, email: f['email'].value, role: f['role'].value, group_id: f['group_id'].value,
    password: f['password'].value, active: f['active'].checked };
  try {
    await api(editing ? `/admin/users/${editing.id}` : '/admin/users', jsonOpts(editing ? 'PUT' : 'POST', body));
    $('#user-dialog').close(); toast('User saved'); loadUsers();
  } catch (err) { $('#user-error').textContent = err.message; }
});

async function init() {
  const token = await getAccessToken();
  if (!token) return showLogin();
  try {
    state.me = await api('/auth/me');
    if (!state.me) return;
    setDashboardVisible(true);
    $('#tab-users').hidden = state.me.role !== 'admin';
    $('#account-who').textContent = `${state.me.name} (${state.me.email}) – ${roleLabel[state.me.role] || state.me.role}` + (state.me.group_name ? `, group ${state.me.group_name}` : '');
    if (state.me.role === 'admin') { state.users = await api('/admin/users'); fillOwnerFilter(); }
  } catch (e) { return toast(e.message); }
  showTab('items');
}
init();
