import 'dotenv/config'
import crypto from 'node:crypto'
import { createClient } from 'redis'

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379'

let warnedUnavailable = false

export const redisClient = createClient({
  url: REDIS_URL,
  socket: {
    connectTimeout: 3000,
    reconnectStrategy(retries) {
      if (retries > 10) return Math.min(retries * 2000, 30000)
      return Math.min(retries * 250, 3000)
    }
  }
})

redisClient.on('ready', () => {
  warnedUnavailable = false
  console.log(`Redis conectado: ${REDIS_URL}`)
})

redisClient.on('error', (err) => {
  if (!warnedUnavailable) {
    warnedUnavailable = true
    console.warn(`[Redis] Indisponível (${err.message || err.code}). Seguindo sem cache até reconectar.`)
  }
})

export async function connectRedis() {
  if (redisClient.isOpen) return
  try {
    await redisClient.connect()
  } catch (err) {
    if (!warnedUnavailable) {
      warnedUnavailable = true
      console.warn(`[Redis] Não foi possível conectar (${err.message || err.code}). Seguindo sem cache.`)
    }
  }
}

export async function closeRedis() {
  if (!redisClient.isOpen) return
  try {
    await redisClient.quit()
  } catch {
    redisClient.destroy?.()
  }
}

export function hashKey(input) {
  return crypto.createHash('sha256').update(String(input)).digest('hex').slice(0, 24)
}

export async function getCache(key) {
  if (!redisClient.isReady) return null
  try {
    const raw = await redisClient.get(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export async function setCache(key, value, ttlSeconds = 60) {
  if (!redisClient.isReady || ttlSeconds <= 0) return
  try {
    await redisClient.set(key, JSON.stringify(value), { EX: Math.floor(ttlSeconds) })
  } catch {
    // Ignore cache write errors so API stays resilient
  }
}

export async function delCache(...keys) {
  const flat = keys.flat().filter(Boolean)
  if (!redisClient.isReady || !flat.length) return
  try {
    await redisClient.del(flat)
  } catch {
    // Ignore cache invalidation errors
  }
}

export async function delCacheByPattern(pattern) {
  if (!redisClient.isReady) return
  try {
    let cursor = '0'
    do {
      const result = await redisClient.scan(cursor, { MATCH: pattern, COUNT: 100 })
      cursor = String(result.cursor)
      if (result.keys?.length) {
        await redisClient.del(result.keys)
      }
    } while (cursor !== '0')
  } catch {
    // Ignore cache invalidation errors
  }
}

export async function getOrSetCache(key, ttlSeconds, fetcher) {
  if (!redisClient.isReady) {
    return { data: await fetcher(), status: 'BYPASS' }
  }
  const cached = await getCache(key)
  if (cached !== null) {
    return { data: cached, status: 'HIT' }
  }
  const data = await fetcher()
  await setCache(key, data, ttlSeconds)
  return { data, status: 'MISS' }
}

export function authCacheKey(token) {
  return `auth:user:${hashKey(token)}`
}

export function tokenTtlSeconds(token, maxTtl = 60) {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return maxTtl
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
    if (typeof payload.exp !== 'number') return maxTtl
    const remaining = Math.floor(payload.exp - Date.now() / 1000)
    return Math.max(0, Math.min(remaining, maxTtl))
  } catch {
    return maxTtl
  }
}
