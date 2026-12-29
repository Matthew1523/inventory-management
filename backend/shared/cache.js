import { delCache, delCacheByPattern } from '../config/redis.js'

export const CACHE_TTL = {
  meta: 120,
  rooms: 120,
  categories: 120,
  items: 60,
  movements: 60
}

export const metaKey = (userId) => `inv:${userId}:meta`
export const roomsKey = (userId) => `inv:${userId}:rooms`
export const categoriesKey = (userId) => `inv:${userId}:categories`

export function normalizeList(list, includeNone) {
  const parts = list ? [...list].sort((a, b) => a.localeCompare(b)) : []
  if (includeNone) parts.push('__none__')
  return parts.join(',')
}

export async function invalidateItemCache() {
  await Promise.all([
    delCacheByPattern('inv:items:*'),
    delCacheByPattern('inv:movements:*'),
    delCacheByPattern('inv:*:meta'),
    delCacheByPattern('inv:*:rooms'),
    delCacheByPattern('inv:*:categories')
  ])
}

export async function invalidateRoomCache(userId) {
  await Promise.all([
    delCache(metaKey(userId), roomsKey(userId)),
    delCacheByPattern('inv:items:*')
  ])
}

export async function invalidateCategoryCache(userId) {
  await Promise.all([
    delCache(metaKey(userId), categoriesKey(userId)),
    delCacheByPattern('inv:items:*')
  ])
}
