import { supabaseClient } from '../js/supabase.js';

const CURRENCY = 'BRL'; // change to USD, EUR, ...
const money = new Intl.NumberFormat(undefined, { style: 'currency', currency: CURRENCY });
const $ = (s) => document.querySelector(s);
const state = {
  q: '',
  rooms: new Set(),
  categories: new Set(),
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
      media, h('span', { class: 'body' }, h('span', { class: 'name' }, item.name), line)),
    h('div', { class: 'stepper' },
      h('button', { class: 'btn', type: 'button', 'aria-label': `Remove one ${item.name}`, disabled: item.quantity < 1, onclick: () => quickMove(item, 'out') }, '−'),
      h('span', { class: 'qty' }, `Qty ${item.quantity}`),
      h('button', { class: 'btn', type: 'button', 'aria-label': `Add one ${item.name}`, onclick: () => quickMove(item, 'in') }, '+')));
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
        h('h2', { class: 'room-title' }, h('span', { class: 'room-dot', 'aria-hidden': 'true' }), unassigned ? 'No room' : key),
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

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData();
  for (const f of ['name', 'room', 'category', 'subcategory', 'quantity', 'value', 'purchase_date', 'notes']) fd.append(f, form.elements[f].value);
  if (state.newImage) fd.append('image', state.newImage);
  else if (state.removeImage) fd.append('remove_image', 'true');
  const btn = $('#save-btn'); btn.disabled = true; btn.textContent = 'Saving…';
  try {
    await api(state.editing ? `/items/${state.editing.id}` : '/items', { method: state.editing ? 'PUT' : 'POST', body: fd });
    $('#item-dialog').close(); toast('Item saved'); refresh();
  } catch (err) { $('#form-error').textContent = err.message; }
  finally { btn.disabled = false; btn.textContent = 'Save item'; }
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
      : 'No movements yet. Use + and − on an item to register entries and exits.';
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

function showTab(tab) {
  state.tab = tab;
  $('#view-items').hidden = tab !== 'items';
  $('#view-history').hidden = tab !== 'history';
  $('#view-manage').hidden = tab !== 'manage';
  $('#view-users').hidden = tab !== 'users';
  $('#add-btn').hidden = tab !== 'items';
  $('#tab-items').setAttribute('aria-pressed', String(tab === 'items'));
  $('#tab-history').setAttribute('aria-pressed', String(tab === 'history'));
  $('#tab-manage').setAttribute('aria-pressed', String(tab === 'manage'));
  $('#tab-users').setAttribute('aria-pressed', String(tab === 'users'));
  if (tab === 'items') { $('#owner-filter').value = state.owner || ''; refresh(); }
  else if (tab === 'history') loadHistory();
  else if (tab === 'manage') loadManage();
  else loadUsers();
}
$('#tab-items').addEventListener('click', () => showTab('items'));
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
