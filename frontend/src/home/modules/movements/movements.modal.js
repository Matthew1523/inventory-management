import { $, toast } from '../../../shared/dom.js';
import { state } from '../../../shared/state.js';
import { refreshItems } from '../items/items.view.js';
import { createMovement } from './movements.api.js';

export function openMoveModal(item) {
  const moveForm = $('#move-form');
  state.moving = item;
  moveForm.reset();
  $('#move-error').textContent = '';
  $('#move-item').textContent = `${item.name} – ${item.quantity} in stock`;
  $('#move-dialog').showModal();
}

export function initMoveModal() {
  const moveForm = $('#move-form');
  $('#move-cancel').addEventListener('click', () => $('#move-dialog').close());
  moveForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(moveForm);
    try {
      await createMovement(state.moving.id, Object.fromEntries(fd));
      $('#move-dialog').close();
      $('#item-dialog').close();
      toast('Movement registered');
      refreshItems();
    } catch (err) {
      $('#move-error').textContent = err.message;
    }
  });
}
