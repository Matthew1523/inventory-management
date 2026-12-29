import 'dotenv/config'
import { createApp } from './app.js'
import { connectRedis, closeRedis } from './config/redis.js'

const PORT = process.env.PORT || 3000
const app = createApp()

connectRedis()

const server = app.listen(PORT, () => {
  console.log(`Servidor: http://localhost:${PORT}`)
})

async function shutdown() {
  await closeRedis()
  server.close(() => process.exit(0))
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
