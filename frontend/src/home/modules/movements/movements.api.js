import { api, jsonOpts } from '../../../shared/api.js';

export function createMovement(itemId, body) {
  return api(`/items/${itemId}/movements`, jsonOpts('POST', body));
}

export function fetchMovements(params) {
  return api('/movements?' + params);
}
