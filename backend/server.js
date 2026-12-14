import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import path from 'path'
import { fileURLToPath } from 'url'

import multer from 'multer'
import userRoutes from './routes/userRoutes.js'
import inventoryRoutes from './routes/inventoryRoutes.js'

const app = express()

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

// Diretório público do frontend
const frontendPath = path.resolve(__dirname, '../frontend/')

app.use(cors())
app.use(express.json())

// Servir frontend
app.use(express.static(frontendPath))

// Página de login
app.get('/login', (req, res) => {
    res.sendFile(path.join(frontendPath, 'src/login/index.html'))
})

// PARA DEBBUGING
/*app.get('/dist/login.js', (req, res) => {
    res.type('text/javascript')

    res.sendFile(
        path.join(frontendPath, 'dist', 'login.js')
    )
})
*/
// API
//
app.get('/dashboard', (req, res) => {
  res.sendFile(path.join(frontendPath, 'src/home/dashboard.html'))
})

app.use('/api/users', userRoutes)
app.use('/api', inventoryRoutes)

app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    err = Object.assign(new Error(err.code === 'LIMIT_FILE_SIZE' ? 'Image is larger than 8 MB' : err.message), { status: 400 })
  }
  const status = err.status ?? (String(err.code).startsWith('22') ? 400 : 500)
  if (status === 500) console.error(err)
  res.status(status).json({ error: status === 500 ? 'Something went wrong on the server' : err.message })
})

const PORT = process.env.PORT || 3000

app.listen(PORT, () => {
    console.log(`Servidor: http://localhost:${PORT}`)
})
