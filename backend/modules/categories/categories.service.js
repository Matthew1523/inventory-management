import { getOrSetCache } from '../../config/redis.js'
import { CACHE_TTL, categoriesKey, invalidateCategoryCache } from '../../shared/cache.js'
import { HttpError, withUniqueCheck } from '../../shared/errors.js'
import { parseId, parseName } from '../../shared/validation.js'
import * as categoriesRepo from './categories.repository.js'

export async function listCategories(userId) {
  return getOrSetCache(
    categoriesKey(userId),
    CACHE_TTL.categories,
    () => categoriesRepo.fetchUserCategories(userId)
  )
}

export async function createCategory(userId, rawName) {
  const name = parseName(rawName, 'Category name')
  const category = await withUniqueCheck(
    () => categoriesRepo.createCategory(userId, name),
    'This category is already registered'
  )
  await invalidateCategoryCache(userId)
  return category
}

export async function updateCategory(userId, rawId, rawName) {
  const id = parseId(rawId)
  const name = parseName(rawName, 'Category name')
  const updated = await withUniqueCheck(async () => {
    const category = await categoriesRepo.renameCategory(userId, id, name)
    if (!category) throw new HttpError(404, 'Category not found')
    return category
  }, 'This category is already registered')
  await invalidateCategoryCache(userId)
  return updated
}

export async function removeCategory(userId, rawId) {
  const id = parseId(rawId)
  const deleted = await categoriesRepo.deleteCategory(userId, id)
  if (!deleted) throw new HttpError(404, 'Category not found')
  await invalidateCategoryCache(userId)
}

export async function createSubcategory(userId, rawCategoryId, rawName) {
  const categoryId = parseId(rawCategoryId)
  const name = parseName(rawName, 'Subcategory name')
  const sub = await withUniqueCheck(async () => {
    const cat = await categoriesRepo.findCategoryById(userId, categoryId)
    if (!cat) throw new HttpError(404, 'Category not found')
    return categoriesRepo.createSubcategory(userId, categoryId, name)
  }, 'This subcategory already exists in this category')
  await invalidateCategoryCache(userId)
  return sub
}

export async function updateSubcategory(userId, rawId, rawName) {
  const id = parseId(rawId)
  const name = parseName(rawName, 'Subcategory name')
  const updated = await withUniqueCheck(async () => {
    const sub = await categoriesRepo.renameSubcategory(userId, id, name)
    if (!sub) throw new HttpError(404, 'Subcategory not found')
    return sub
  }, 'This subcategory already exists in this category')
  await invalidateCategoryCache(userId)
  return updated
}

export async function removeSubcategory(userId, rawId) {
  const id = parseId(rawId)
  const deleted = await categoriesRepo.deleteSubcategory(userId, id)
  if (!deleted) throw new HttpError(404, 'Subcategory not found')
  await invalidateCategoryCache(userId)
}
