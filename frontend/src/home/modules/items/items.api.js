import { api } from '../../../shared/api.js';

export function fetchItems(params) {
  return api('/items?' + params);
}

export function fetchMeta() {
  return api('/meta');
}

export function saveItem(url, method, formData) {
  return api(url, { method, body: formData });
}

export function deleteItem(id) {
  return api(`/items/${id}`, { method: 'DELETE' });
}
