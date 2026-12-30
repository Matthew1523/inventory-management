import { supabaseClient } from '../../../js/supabase.js';
import { $, toast } from '../../../shared/dom.js';
import { roleLabel } from '../../../shared/format.js';

export function renderAccountSummary(me) {
  $('#account-who').textContent =
    `${me.name} (${me.email}) – ${roleLabel[me.role] || me.role}` +
    (me.group_name ? `, group ${me.group_name}` : '');
}

export function initAccountView() {
  $('#account-btn').addEventListener('click', () => {
    $('#account-form').reset();
    $('#account-msg').textContent = '';
    $('#account-dialog').showModal();
  });

  $('#account-close').addEventListener('click', () => $('#account-dialog').close());

  $('#account-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const next = new FormData(e.target).get('next');
    try {
      const { error } = await supabaseClient.auth.updateUser({ password: String(next) });
      if (error) throw error;
      $('#account-dialog').close();
      toast('Password changed');
    } catch (err) {
      $('#account-msg').textContent = err.message;
    }
  });

  $('#logout-btn').addEventListener('click', async () => {
    try {
      await supabaseClient.auth.signOut();
    } catch {}
    location.href = '/login';
  });
}
