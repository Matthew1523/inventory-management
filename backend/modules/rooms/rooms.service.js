import { getOrSetCache } from '../../config/redis.js'
import { CACHE_TTL, invalidateRoomCache, roomsKey } from '../../shared/cache.js'
import { HttpError, withUniqueCheck } from '../../shared/errors.js'
import { parseId, parseName } from '../../shared/validation.js'
import * as roomsRepo from './rooms.repository.js'

export async function listRooms(userId) {
  return getOrSetCache(roomsKey(userId), CACHE_TTL.rooms, () => roomsRepo.findAllWithCounts(userId))
}

export async function createRoom(userId, rawName) {
  const name = parseName(rawName, 'Room name')
  const room = await withUniqueCheck(
    () => roomsRepo.createRoom(userId, name),
    'This room is already registered'
  )
  await invalidateRoomCache(userId)
  return room
}

export async function updateRoom(userId, rawId, rawName) {
  const id = parseId(rawId)
  const name = parseName(rawName, 'Room name')
  const updated = await withUniqueCheck(async () => {
    const room = await roomsRepo.renameRoom(userId, id, name)
    if (!room) throw new HttpError(404, 'Room not found')
    return room
  }, 'This room is already registered')
  await invalidateRoomCache(userId)
  return updated
}

export async function removeRoom(userId, rawId) {
  const id = parseId(rawId)
  const deleted = await roomsRepo.deleteRoom(userId, id)
  if (!deleted) throw new HttpError(404, 'Room not found')
  await invalidateRoomCache(userId)
}
