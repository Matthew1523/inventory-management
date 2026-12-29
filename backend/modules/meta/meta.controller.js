import * as metaService from './meta.service.js'

export async function get(req, res) {
  const { data, status } = await metaService.getMeta(req.user.id)
  res.set('X-Cache', status).json(data)
}
