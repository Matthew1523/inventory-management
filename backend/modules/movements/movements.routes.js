import express from 'express'
import { wrap } from '../../shared/http.js'
import * as movementsController from './movements.controller.js'

const router = express.Router()

router.get('/', wrap(movementsController.list))

export default router
