import express from 'express'
import { wrap } from '../../shared/http.js'
import * as roomsController from './rooms.controller.js'

const router = express.Router()

router.get('/', wrap(roomsController.list))
router.post('/', wrap(roomsController.create))
router.put('/:id', wrap(roomsController.update))
router.delete('/:id', wrap(roomsController.remove))

export default router
