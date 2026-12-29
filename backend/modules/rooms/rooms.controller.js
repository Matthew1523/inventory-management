import * as roomsService from './rooms.service.js'

export async function list(req, res) {
  const { data, status } = await roomsService.listRooms(req.user.id)
  res.set('X-Cache', status).json(data)
}

export async function create(req, res) {
  const room = await roomsService.createRoom(req.user.id, req.body.name)
  res.status(201).json(room)
}

export async function update(req, res) {
  const updated = await roomsService.updateRoom(req.user.id, req.params.id, req.body.name)
  res.json(updated)
}

export async function remove(req, res) {
  await roomsService.removeRoom(req.user.id, req.params.id)
  res.status(204).end()
}
