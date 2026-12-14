import { supabaseClient } from '../js/supabase.js';

const CURRENCY = 'BRL'; // change to USD, EUR, ...
const money = new Intl.NumberFormat(undefined, { style: 'currency', currency: CURRENCY });
const $ = (s) => document.querySelector(s);
const state = { q: '', room: '', editing: null, newImage: null, removeImage: false, meta: { rooms: [], categories: [] } };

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
  const line = h('span', { class: 'line' },
    item.room && h('span', { class: 'tape' }, item.room),
    item.category,
    item.owner_id && item.owner_id !== state.me?.id && h('span', {}, `Owner: ${item.owner_name ?? 'unknown'}`),
    item.value != null && h('span', {}, money.format(item.value)));
  return h('li', {},
    h('button', { class: 'card', type: 'button', onclick: () => openForm(item) },
      media, h('span', { class: 'body' }, h('span', { class: 'name' }, item.name), line)),
    h('div', { class: 'stepper' },
      h('button', { class: 'btn', type: 'button', 'aria-label': `Remove one ${item.name}`, disabled: item.quantity < 1, onclick: () => quickMove(item, 'out') }, '−'),
      h('span', { class: 'qty' }, `Qty ${item.quantity}`),
      h('button', { class: 'btn', type: 'button', 'aria-label': `Add one ${item.name}`, onclick: () => quickMove(item, 'in') }, '+')));
}

async function refresh() {
  try {
    const params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.room) params.set('room', state.room);
    if (state.owner) params.set('owner_id', state.owner);
    const [items, meta] = await Promise.all([api('/items?' + params), api('/meta')]);
    state.meta = meta;
    $('#summary').textContent = meta.total_items
      ? `${meta.total_items} items` + (meta.total_value > 0 ? ` worth ${money.format(meta.total_value)}` : '') : '';
    $('#rooms').replaceChildren(
      ...[{ name: '', label: 'All rooms' }, ...meta.rooms.map((r) => ({ name: r.name, label: `${r.name} (${r.count})` }))]
        .map((r) => h('button', { class: 'btn', type: 'button', 'aria-pressed': String(state.room === r.name),
          onclick: () => { state.room = r.name; refresh(); } }, r.label)));
    $('#rooms-list').replaceChildren(...meta.rooms.map((r) => h('option', { value: r.name })));
    $('#cats-list').replaceChildren(...meta.categories.map((c) => h('option', { value: c })));
    $('#grid').replaceChildren(...items.map(card));
    const empty = $('#empty');
    empty.hidden = items.length > 0;
    empty.textContent = state.q || state.room ? 'No items match. Try another search or room.' : 'Nothing here yet. Add your first item to start the inventory.';
  } catch (e) { toast(e.message); }
}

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
  if (item) {
    for (const f of ['name', 'room', 'category', 'quantity', 'value', 'purchase_date', 'notes']) form.elements[f].value = item[f] ?? '';
  }
  showPreview(item?.image_url ? thumb(item.image_url) : null);
  $('#item-dialog').showModal();
}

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
  for (const f of ['name', 'room', 'category', 'quantity', 'value', 'purchase_date', 'notes']) fd.append(f, form.elements[f].value);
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
state.tab = 'items'; state.histKind = ''; state.histItem = null;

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
  try {
    const p = new URLSearchParams();
    if (state.histKind) p.set('kind', state.histKind);
    if (state.histItem) p.set('item_id', state.histItem.id);
    const rows = await api('/movements?' + p);
    $('#hist-item').hidden = !state.histItem;
    if (state.histItem) $('#hist-item').textContent = `Item: ${state.histItem.name} (clear filter)`;
    $('#hist-list').replaceChildren(...rows.map(historyRow));
    $('#hist-empty').hidden = rows.length > 0;
  } catch (e) { toast(e.message); }
}

function showTab(tab) {
  state.tab = tab;
  $('#view-items').hidden = tab !== 'items';
  $('#view-history').hidden = tab !== 'history';
  $('#add-btn').hidden = tab !== 'items';
  $('#tab-items').setAttribute('aria-pressed', String(tab === 'items'));
  $('#tab-history').setAttribute('aria-pressed', String(tab === 'history'));
  $('#view-users').hidden = tab !== 'users';
  $('#tab-users').setAttribute('aria-pressed', String(tab === 'users'));
  if (tab === 'items') { $('#owner-filter').value = state.owner || ''; refresh(); }
  else if (tab === 'history') loadHistory(); else loadUsers();
}
$('#tab-items').addEventListener('click', () => showTab('items'));
$('#tab-history').addEventListener('click', () => showTab('history'));
$('#tab-users').addEventListener('click', () => showTab('users'));
$('#hist-kind').addEventListener('change', (e) => { state.histKind = e.target.value; loadHistory(); });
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
