import express from 'express'
import { authMiddleware } from '../middlewares/authMiddleware.js'

const router = express.Router()

// Rota pública
router.get('/public', (req, res) => {
  res.json({
    success: true,
    message: 'Esta rota não exige autenticação.'
  })
})

// Rota privada
router.get('/profile', authMiddleware, (req, res) => {
  res.json({
    success: true,
    message: 'Autenticação realizada com sucesso!',
    user: {
      id: req.user.id,
      email: req.user.email
    }
  })
})

// Outra rota privada
router.get('/dashboard', authMiddleware, (req, res) => {
  res.json({
    success: true,
    message: 'Bem-vindo ao dashboard!',
    userId: req.user.id
  })
})


export default router
