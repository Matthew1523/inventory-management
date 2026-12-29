export function getPublic(req, res) {
  res.json({
    success: true,
    message: 'Esta rota não exige autenticação.'
  })
}

export function getProfile(req, res) {
  res.json({
    success: true,
    message: 'Autenticação realizada com sucesso!',
    user: {
      id: req.user.id,
      email: req.user.email
    }
  })
}

export function getDashboard(req, res) {
  res.json({
    success: true,
    message: 'Bem-vindo ao dashboard!',
    userId: req.user.id
  })
}
