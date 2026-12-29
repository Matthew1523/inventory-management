import { authCacheKey, delCache } from '../../config/redis.js'

export function getMe(req, res) {
  const u = req.user
  res.json({
    id: u.id,
    email: u.email,
    name: u.user_metadata?.name || u.user_metadata?.full_name || u.email,
    role: u.app_metadata?.role || 'user'
  })
}

export async function logout(req, res) {
  if (req.authToken) await delCache(authCacheKey(req.authToken))
  res.status(204).end()
}
