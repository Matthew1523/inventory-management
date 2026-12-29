import express from 'express'
import { authMiddleware } from '../../middlewares/authMiddleware.js'
import * as usersController from './users.controller.js'

const router = express.Router()

// Rota pública
router.get('/public', usersController.getPublic)

// Rotas privadas
router.get('/profile', authMiddleware, usersController.getProfile)
router.get('/dashboard', authMiddleware, usersController.getDashboard)

export default router
