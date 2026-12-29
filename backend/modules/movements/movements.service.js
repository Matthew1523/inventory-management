import { getOrSetCache, hashKey } from '../../config/redis.js'
import { CACHE_TTL } from '../../shared/cache.js'
import { HttpError } from '../../shared/errors.js'
import { clean, parseDateParam, parseId } from '../../shared/validation.js'
import * as movementsRepo from './movements.repository.js'

export async function listMovements(query) {
  const itemId = clean(query.item_id) ? parseId(query.item_id) : null
  const kind = clean(query.kind)
  const from = parseDateParam(query.from, 'From date')
  const to = parseDateParam(query.to, 'To date')
  if (from && to && from > to) {
    throw new HttpError(400, 'Start date must be before or equal to end date')
  }
  const rawTz = Number(query.tz_offset)
  const tzOffset = Number.isInteger(rawTz) && rawTz >= -840 && rawTz <= 840 ? rawTz : 0
  const limit = Math.min(Number(query.limit) || 100, 500)
  const key = `inv:movements:${hashKey(JSON.stringify({ itemId, kind, from, to, tzOffset, limit }))}`

  return getOrSetCache(
    key,
    CACHE_TTL.movements,
    () => movementsRepo.listMovements({ itemId, kind, from, to, tzOffset, limit })
  )
}
