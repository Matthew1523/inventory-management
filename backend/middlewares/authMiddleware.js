import  supabase from '../config/supabase.js'

export async function authMiddleware(req, res, next) {
  try {
    const authHeader = req.headers.authorization

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        message: 'Token não fornecido'
      })
    }

    const token = authHeader.split(' ')[1]

    const { data, error } = await supabase.auth.getUser(token)

    if (error || !data.user) {
      return res.status(401).json({
        message: 'Token inválido ou expirado'
      })
    }

    // Disponibiliza o utilizador nas rotas seguintes
    req.user = data.user

    next()

  } catch (error) {
    return res.status(500).json({
      message: 'Erro na autenticação'
    })
  }
}
