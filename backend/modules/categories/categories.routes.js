import express from 'express'
import { wrap } from '../../shared/http.js'
import * as categoriesController from './categories.controller.js'

const router = express.Router()

router.get('/categories', wrap(categoriesController.list))
router.post('/categories', wrap(categoriesController.create))
router.put('/categories/:id', wrap(categoriesController.update))
router.delete('/categories/:id', wrap(categoriesController.remove))

router.post('/categories/:categoryId/subcategories', wrap(categoriesController.createSub))
router.put('/subcategories/:id', wrap(categoriesController.updateSub))
router.delete('/subcategories/:id', wrap(categoriesController.removeSub))

export default router
