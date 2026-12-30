import { supabaseClient } from '../js/supabase.js';
import { $ } from './dom.js';

let loginPromise = null;

export function setDashboardVisible(visible) {
  $('main').hidden = !visible;
  $('#add-btn').hidden = !visible;
  if (!visible) $('#summary').textContent = '';
}

export function showLogin() {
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
      } catch (err) {
        $('#login-error').textContent = err.message;
      }
    };
  });
  return loginPromise;
}

export function bindLoginDialog() {
  $('#login-dialog').addEventListener('cancel', (e) => e.preventDefault());
}

export async function getAccessToken() {
  const { data: { session }, error } = await supabaseClient.auth.getSession();
  if (error || !session) return null;
  return session.access_token;
}

export const jsonOpts = (method, body) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

export async function api(path, opts = {}) {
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
