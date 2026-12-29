import express from 'express'
import { upload } from '../../config/s3.js'
import { wrap } from '../../shared/http.js'
import * as itemsController from './items.controller.js'

const router = express.Router()

router.get('/', wrap(itemsController.list))
router.post('/', upload.single('image'), wrap(itemsController.create))
router.put('/:id', upload.single('image'), wrap(itemsController.update))
router.post('/:id/movements', wrap(itemsController.moveStock))
router.delete('/:id', wrap(itemsController.remove))

export default router
