import { $, h, toast } from '../../../shared/dom.js';
import { state } from '../../../shared/state.js';
import { fetchMeta } from '../items/items.api.js';
import * as manageApi from './manage.api.js';

async function manageCall(fn, successMsg) {
  try {
    await fn();
    if (successMsg) toast(successMsg);
    await loadManage();
  } catch (e) {
    toast(e.message);
  }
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
              if (name?.trim() && name.trim() !== r.name) {
                manageCall(() => manageApi.renameRoom(r.id, name), 'Room renamed');
              }
            } }, 'Rename'),
            h('button', { class: 'btn danger', type: 'button', onclick: () => {
              if (confirm(`Delete room "${r.name}"? Items in this room will have no room assigned.`)) {
                manageCall(async () => {
                  await manageApi.deleteRoom(r.id);
                  state.rooms.delete(r.name);
                }, 'Room deleted');
              }
            } }, 'Delete')
          ]
        : h('button', { class: 'btn', type: 'button', onclick: () => manageCall(() => manageApi.createRoom(r.name), 'Room registered') }, 'Register')))));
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
                if (name?.trim() && name.trim() !== sub.name) {
                  manageCall(() => manageApi.renameSubcategory(sub.id, name), 'Subcategory renamed');
                }
              } }, 'Rename'),
              h('button', { class: 'btn danger', type: 'button', onclick: () => {
                if (confirm(`Delete subcategory "${sub.name}"? Associated items will have no subcategory.`)) {
                  manageCall(() => manageApi.deleteSubcategory(sub.id), 'Subcategory deleted');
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
            if (name?.trim()) manageCall(() => manageApi.createSubcategory(cat.id, name), 'Subcategory added');
          } }, '+ Subcategory'),
          h('button', { class: 'btn', type: 'button', onclick: () => {
            const name = prompt('New category name', cat.name);
            if (name?.trim() && name.trim() !== cat.name) {
              manageCall(() => manageApi.renameCategory(cat.id, name), 'Category renamed');
            }
          } }, 'Rename'),
          h('button', { class: 'btn danger', type: 'button', onclick: () => {
            if (confirm(`Delete category "${cat.name}" and all its subcategories? Associated items will become uncategorized.`)) {
              manageCall(async () => {
                await manageApi.deleteCategory(cat.id);
                state.categories.delete(cat.name);
              }, 'Category deleted');
            }
          } }, 'Delete'))),
      subList);
  }));
}

export async function loadManage() {
  try {
    const meta = await fetchMeta();
    state.meta = meta;
    renderManageRooms(meta.rooms);
    renderManageCategories(meta.categories);
  } catch (e) {
    toast(e.message);
  }
}

export function initManageView() {
  $('#room-add-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('#room-name-input');
    const name = input.value.trim();
    if (!name) return;
    await manageCall(async () => {
      await manageApi.createRoom(name);
      input.value = '';
    }, 'Room added');
  });

  $('#category-add-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('#category-name-input');
    const name = input.value.trim();
    if (!name) return;
    await manageCall(async () => {
      await manageApi.createCategory(name);
      input.value = '';
    }, 'Category added');
  });
}
