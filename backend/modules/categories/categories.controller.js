import * as categoriesService from './categories.service.js'

export async function list(req, res) {
  const { data, status } = await categoriesService.listCategories(req.user.id)
  res.set('X-Cache', status).json(data)
}

export async function create(req, res) {
  const category = await categoriesService.createCategory(req.user.id, req.body.name)
  res.status(201).json(category)
}

export async function update(req, res) {
  const updated = await categoriesService.updateCategory(req.user.id, req.params.id, req.body.name)
  res.json(updated)
}

export async function remove(req, res) {
  await categoriesService.removeCategory(req.user.id, req.params.id)
  res.status(204).end()
}

export async function createSub(req, res) {
  const sub = await categoriesService.createSubcategory(req.user.id, req.params.categoryId, req.body.name)
  res.status(201).json(sub)
}

export async function updateSub(req, res) {
  const updated = await categoriesService.updateSubcategory(req.user.id, req.params.id, req.body.name)
  res.json(updated)
}

export async function removeSub(req, res) {
  await categoriesService.removeSubcategory(req.user.id, req.params.id)
  res.status(204).end()
}
