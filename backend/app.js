import express from 'express'
import cors from 'cors'
import path from 'path'
import { fileURLToPath } from 'url'

import { authMiddleware } from './middlewares/authMiddleware.js'
import { errorHandler } from './shared/http.js'

import authRoutes from './modules/auth/auth.routes.js'
import usersRoutes from './modules/users/users.routes.js'
import metaRoutes from './modules/meta/meta.routes.js'
import roomsRoutes from './modules/rooms/rooms.routes.js'
import categoriesRoutes from './modules/categories/categories.routes.js'
import itemsRoutes from './modules/items/items.routes.js'
import movementsRoutes from './modules/movements/movements.routes.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const frontendPath = path.resolve(__dirname, '../frontend/')

export function createApp() {
  const app = express()

  app.use(cors())
  app.use(express.json())

  // Frontend estático
  app.use(express.static(frontendPath))

  app.get('/', (req, res) => {
    res.redirect('/login')
  })

  app.get('/login', (req, res) => {
    res.sendFile(path.join(frontendPath, 'src/login/index.html'))
  })

  app.get('/dashboard', (req, res) => {
    res.sendFile(path.join(frontendPath, 'src/home/dashboard.html'))
  })

  // Módulo de usuários (inclui rota pública /api/users/public)
  app.use('/api/users', usersRoutes)

  // API autenticada — módulos de domínio
  const api = express.Router()
  api.use(authMiddleware)
  api.use('/auth', authRoutes)
  api.use('/meta', metaRoutes)
  api.use('/rooms', roomsRoutes)
  api.use('/', categoriesRoutes)
  api.use('/items', itemsRoutes)
  api.use('/movements', movementsRoutes)

  app.use('/api', api)

  // Rotas /api inexistentes retornam JSON 404
  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'API route not found' })
  })

  // Qualquer outro caminho redireciona para /login
  app.get('*', (req, res) => {
    res.redirect('/login')
  })

  app.use(errorHandler)

  return app
}
