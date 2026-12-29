import supabase from '../config/supabase.js'
import { authCacheKey, getCache, setCache, tokenTtlSeconds } from '../config/redis.js'

export async function authMiddleware(req, res, next) {
  try {
    const authHeader = req.headers.authorization

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        message: 'Token não fornecido'
      })
    }

    const token = authHeader.split(' ')[1]
    const cacheKey = authCacheKey(token)
    const cachedUser = await getCache(cacheKey)

    if (cachedUser) {
      req.user = cachedUser
      req.authToken = token
      return next()
    }

    const { data, error } = await supabase.auth.getUser(token)

    if (error || !data.user) {
      return res.status(401).json({
        message: 'Token inválido ou expirado'
      })
    }

    const ttl = tokenTtlSeconds(token, 60)
    if (ttl > 0) {
      await setCache(cacheKey, data.user, ttl)
    }

    // Disponibiliza o utilizador nas rotas seguintes
    req.user = data.user
    req.authToken = token

    next()

  } catch (error) {
    return res.status(500).json({
      message: 'Erro na autenticação'
    })
  }
}
