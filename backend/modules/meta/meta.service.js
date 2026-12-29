import { getOrSetCache } from '../../config/redis.js'
import { CACHE_TTL, metaKey } from '../../shared/cache.js'
import { fetchMetaRaw } from './meta.repository.js'

export async function getMeta(userId) {
  return getOrSetCache(metaKey(userId), CACHE_TTL.meta, async () => {
    const {
      registeredRooms,
      itemRoomCounts,
      categories,
      itemCatCounts,
      uncategorizedTotals,
      totals
    } = await fetchMetaRaw(userId)

    const countByRoom = new Map(itemRoomCounts.map((r) => [r.name, r.count]))
    const roomMap = new Map()
    for (const r of registeredRooms) {
      roomMap.set(r.name, { id: r.id, name: r.name, count: countByRoom.get(r.name) ?? 0 })
    }
    for (const r of itemRoomCounts) {
      if (!roomMap.has(r.name)) {
        roomMap.set(r.name, { id: null, name: r.name, count: r.count })
      }
    }

    const countByCat = new Map(itemCatCounts.map((c) => [c.name, c.count]))
    const catMap = new Map()
    for (const c of categories) {
      catMap.set(c.name, { ...c, count: countByCat.get(c.name) ?? 0 })
    }
    for (const c of itemCatCounts) {
      if (!catMap.has(c.name)) {
        catMap.set(c.name, { id: null, name: c.name, subcategories: [], count: c.count })
      }
    }

    return {
      rooms: Array.from(roomMap.values()),
      categories: Array.from(catMap.values()),
      ...uncategorizedTotals,
      ...totals
    }
  })
}
