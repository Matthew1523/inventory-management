import * as itemsService from './items.service.js'

export async function list(req, res) {
  const { data, status } = await itemsService.listItems(req.query)
  res.set('X-Cache', status).json(data)
}

export async function create(req, res) {
  const item = await itemsService.createItem(req.body, req.file)
  res.status(201).json(item)
}

export async function update(req, res) {
  const item = await itemsService.updateItem(req.params.id, req.body, req.file)
  res.json(item)
}

export async function moveStock(req, res) {
  const item = await itemsService.moveItemStock(req.params.id, req.body)
  res.status(201).json(item)
}

export async function remove(req, res) {
  await itemsService.removeItem(req.params.id)
  res.status(204).end()
}
