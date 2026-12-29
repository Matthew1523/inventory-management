import express from 'express'
import { wrap } from '../../shared/http.js'
import * as metaController from './meta.controller.js'

const router = express.Router()

router.get('/', wrap(metaController.get))

export default router
