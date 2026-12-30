import { api, jsonOpts } from '../../../shared/api.js';
import { $, h, toast } from '../../../shared/dom.js';
import { money, roleLabel } from '../../../shared/format.js';
import { state } from '../../../shared/state.js';
import { refreshItems } from '../items/items.view.js';

let onViewUserItems = () => {};

export function fillOwnerFilter() {
  const sel = $('#owner-filter');
  if (state.me?.role !== 'admin') return;
  sel.hidden = false;
  sel.replaceChildren(
    h('option', { value: '' }, 'All users'),
    ...state.users.map((u) => h('option', { value: u.id }, u.name))
  );
  sel.value = state.owner || '';
}

async function groupCall(fn) {
  try {
    await fn();
    loadUsers();
  } catch (e) {
    toast(e.message);
  }
}

function renameGroup(g) {
  const name = prompt('New group name', g.name);
  if (!name?.trim() || name === g.name) return;
  groupCall(() => api(`/admin/groups/${g.id}`, jsonOpts('PUT', { name })));
}

function deleteGroup(g) {
  if (!confirm(`Delete group "${g.name}"? Its members keep their own items but stop sharing them.`)) return;
  groupCall(() => api(`/admin/groups/${g.id}`, { method: 'DELETE' }));
}

function groupRow(g) {
  return h('li', { class: 'move' },
    h('span', { class: 'delta' }, String(g.member_count)),
    h('span', { class: 'what' }, h('strong', {}, g.name), h('span', { class: 'sub' }, g.member_count === 1 ? 'member' : 'members')),
    h('span', { class: 'row-actions' },
      h('button', { class: 'btn', type: 'button', onclick: () => renameGroup(g) }, 'Rename'),
      h('button', { class: 'btn danger', type: 'button', onclick: () => deleteGroup(g) }, 'Delete')));
}

async function saveUser(u, patch) {
  const body = { name: u.name, email: u.email, role: u.role, group_id: u.group_id ?? '', active: u.active, ...patch };
  try {
    await api(`/admin/users/${u.id}`, jsonOpts('PUT', body));
    toast('User updated');
  } catch (e) {
    toast(e.message);
  }
  loadUsers();
}

function openUser(u = null) {
  const userForm = $('#user-form');
  state.editingUser = u;
  userForm.reset();
  $('#user-error').textContent = '';
  $('#user-title').textContent = u ? 'Edit user' : 'Add user';
  $('#user-group').replaceChildren(
    h('option', { value: '' }, 'No group'),
    ...state.groups.map((g) => h('option', { value: g.id }, g.name))
  );
  const f = userForm.elements;
  if (u) {
    f['name'].value = u.name;
    f['email'].value = u.email;
    f['role'].value = u.role;
    f['group_id'].value = u.group_id ?? '';
    f['active'].checked = u.active;
  }
  f['password'].required = !u;
  $('#pw-hint').textContent = u ? 'Leave empty to keep the current password' : 'At least 8 characters';
  $('#user-dialog').showModal();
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
      h('button', { class: 'btn', type: 'button', onclick: () => { state.owner = String(u.id); onViewUserItems(); } }, 'View items'),
      h('button', { class: 'btn', type: 'button', onclick: () => openUser(u) }, 'Edit')));
}

export async function loadUsers() {
  try {
    const [users, groups] = await Promise.all([api('/admin/users'), api('/admin/groups')]);
    state.users = users;
    state.groups = groups;
    fillOwnerFilter();
    $('#group-list').replaceChildren(...(groups.length
      ? groups.map(groupRow)
      : [h('li', { class: 'move' }, h('span', {}), h('span', { class: 'sub' }, 'No groups yet. Members of a group share the same inventory.'))]));
    $('#user-list').replaceChildren(...users.map(userRow));
  } catch (e) {
    toast(e.message);
  }
}

export function initAdminView({ viewUserItems }) {
  onViewUserItems = viewUserItems;

  $('#owner-filter').addEventListener('change', (e) => {
    state.owner = e.target.value;
    refreshItems();
  });

  $('#add-group').addEventListener('click', () => {
    const name = prompt('Group name');
    if (!name?.trim()) return;
    groupCall(() => api('/admin/groups', jsonOpts('POST', { name })));
  });

  $('#add-user').addEventListener('click', () => openUser());
  $('#user-cancel').addEventListener('click', () => $('#user-dialog').close());

  $('#user-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = $('#user-form').elements;
    const editing = state.editingUser;
    const body = {
      name: f['name'].value,
      email: f['email'].value,
      role: f['role'].value,
      group_id: f['group_id'].value,
      password: f['password'].value,
      active: f['active'].checked
    };
    try {
      await api(editing ? `/admin/users/${editing.id}` : '/admin/users', jsonOpts(editing ? 'PUT' : 'POST', body));
      $('#user-dialog').close();
      toast('User saved');
      loadUsers();
    } catch (err) {
      $('#user-error').textContent = err.message;
    }
  });
}
