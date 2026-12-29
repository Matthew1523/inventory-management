import express from 'express'
import { wrap } from '../../shared/http.js'
import * as authController from './auth.controller.js'

const router = express.Router()

router.get('/me', authController.getMe)
router.post('/logout', wrap(authController.logout))

export default router
