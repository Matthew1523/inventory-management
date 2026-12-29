import * as movementsService from './movements.service.js'

export async function list(req, res) {
  const { data, status } = await movementsService.listMovements(req.query)
  res.set('X-Cache', status).json(data)
}
