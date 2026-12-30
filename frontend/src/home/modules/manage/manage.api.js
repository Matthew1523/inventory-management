import { api, jsonOpts } from '../../../shared/api.js';

export const createRoom = (name) => api('/rooms', jsonOpts('POST', { name }));
export const renameRoom = (id, name) => api(`/rooms/${id}`, jsonOpts('PUT', { name }));
export const deleteRoom = (id) => api(`/rooms/${id}`, { method: 'DELETE' });

export const createCategory = (name) => api('/categories', jsonOpts('POST', { name }));
export const renameCategory = (id, name) => api(`/categories/${id}`, jsonOpts('PUT', { name }));
export const deleteCategory = (id) => api(`/categories/${id}`, { method: 'DELETE' });

export const createSubcategory = (categoryId, name) =>
  api(`/categories/${categoryId}/subcategories`, jsonOpts('POST', { name }));
export const renameSubcategory = (id, name) => api(`/subcategories/${id}`, jsonOpts('PUT', { name }));
export const deleteSubcategory = (id) => api(`/subcategories/${id}`, { method: 'DELETE' });
