import { $, h, toast } from '../../../shared/dom.js';
import { money, thumb } from '../../../shared/format.js';
import { state } from '../../../shared/state.js';
import { deleteItem, saveItem } from './items.api.js';
import { populateItemSelects, populateSubcategorySelect, refreshItems } from './items.view.js';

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

const FORM_FIELDS = ['name', 'room', 'category', 'subcategory', 'quantity', 'value', 'purchase_date', 'notes'];

function showPreview(src) {
  $('#preview').hidden = !src;
  if (src) $('#preview').src = src;
  $('#remove-photo').hidden = !src;
}

async function shrink(file, max = 1280) { // phone photos are big; resize before upload
  try {
    if (file.type === 'image/gif') return file;
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
    return blob ? new File([blob], 'photo.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
}

function adjustModalQty(delta) {
  const input = $('#item-quantity');
  const current = Number.parseInt(input.value, 10);
  const next = Math.max(0, (Number.isFinite(current) ? current : 0) + delta);
  input.value = String(next);
}

function formatFieldValue(field, val) {
  if (val === '' || val == null) return '—';
  if (field === 'value') return money.format(Number(val));
  return String(val);
}

function buildFormChanges(editing, next) {
  const changes = [];
  if (!editing) {
    for (const f of FORM_FIELDS) {
      if (f === 'name' || f === 'quantity' || next[f] !== '') {
        changes.push({ label: FIELD_LABELS[f], oldVal: null, newVal: formatFieldValue(f, next[f]), delta: null });
      }
    }
    if (state.newImage) changes.push({ label: 'Photo', oldVal: null, newVal: 'New photo attached', delta: null });
    return changes;
  }

  for (const f of FORM_FIELDS) {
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

export function openItemForm(item = null) {
  const form = $('#item-form');
  state.editing = item;
  state.newImage = null;
  state.removeImage = false;
  form.reset();
  $('#form-error').textContent = '';
  $('#form-title').textContent = item ? 'Edit item' : 'Add item';
  $('#delete-btn').hidden = !item;
  $('#edit-extras').hidden = !item;
  populateItemSelects(item?.room ?? '', item?.category ?? '', item?.subcategory ?? '');
  if (item) {
    for (const f of ['name', 'quantity', 'value', 'purchase_date', 'notes']) {
      form.elements[f].value = item[f] ?? '';
    }
  }
  showPreview(item?.image_url ? thumb(item.image_url) : null);
  $('#item-dialog').showModal();
}

export function initItemForm({ onGoManage, onOpenMove, onViewHistory }) {
  const form = $('#item-form');

  $('#item-category').addEventListener('change', (e) => populateSubcategorySelect(e.target.value, ''));
  $('#go-manage-btn').addEventListener('click', () => {
    $('#item-dialog').close();
    onGoManage();
  });

  $('#image').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    state.newImage = await shrink(file);
    state.removeImage = false;
    showPreview(URL.createObjectURL(state.newImage));
    e.target.value = '';
  });

  $('#remove-photo').addEventListener('click', () => {
    state.newImage = null;
    state.removeImage = true;
    showPreview(null);
  });

  $('#cancel-btn').addEventListener('click', () => $('#item-dialog').close());
  $('#add-btn').addEventListener('click', () => openItemForm());
  $('#qty-dec').addEventListener('click', () => adjustModalQty(-1));
  $('#qty-inc').addEventListener('click', () => adjustModalQty(1));

  $('#move-btn').addEventListener('click', () => onOpenMove(state.editing));
  $('#history-btn').addEventListener('click', () => {
    state.histItem = { id: state.editing.id, name: state.editing.name };
    $('#item-dialog').close();
    onViewHistory();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    $('#form-error').textContent = '';
    const next = {};
    const fd = new FormData();
    for (const f of FORM_FIELDS) {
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
      await saveItem(url, method, fd);
      state.pendingSave = null;
      $('#confirm-changes-dialog').close();
      $('#item-dialog').close();
      toast(isEdit ? 'Item updated' : 'Item added');
      refreshItems();
    } catch (err) {
      $('#confirm-changes-error').textContent = err.message;
    } finally {
      btn.disabled = false;
      btn.textContent = isEdit ? 'Confirm changes' : 'Add item';
    }
  });

  $('#delete-btn').addEventListener('click', async () => {
    if (!confirm(`Delete "${state.editing.name}"? Its photo will be removed too.`)) return;
    try {
      await deleteItem(state.editing.id);
      $('#item-dialog').close();
      toast('Item deleted');
      refreshItems();
    } catch (err) {
      $('#form-error').textContent = err.message;
    }
  });
}
