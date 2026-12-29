import { tx } from '../../config/db.js'
import { deleteImage, uploadImage } from '../../config/s3.js'
import { getOrSetCache, hashKey } from '../../config/redis.js'
import { CACHE_TTL, invalidateItemCache, normalizeList } from '../../shared/cache.js'
import { HttpError } from '../../shared/errors.js'
import { clean, parseDateParam, parseFilterList, parseId, parseName } from '../../shared/validation.js'
import { logMove } from '../movements/movements.repository.js'
import * as itemsRepo from './items.repository.js'

function parseItem(item) {
  const name = parseName(item.name, 'Name', 200)
  const quantity = clean(item.quantity) === null ? 1 : Number(item.quantity)
  if (!Number.isInteger(quantity) || quantity < 0) {
    throw new HttpError(400, 'Quantity must be a whole number, 0 or more')
  }
  const value = clean(item.value) === null ? null : Number(item.value)
  if (value !== null && (!Number.isFinite(value) || value < 0)) {
    throw new HttpError(400, 'Value must be a number, 0 or more')
  }
  const purchase_date = parseDateParam(item.purchase_date, 'Purchase date')
  return {
    name,
    room: clean(item.room)?.slice(0, 80) ?? null,
    category: clean(item.category)?.slice(0, 80) ?? null,
    subcategory: clean(item.subcategory)?.slice(0, 80) ?? null,
    quantity,
    value,
    purchase_date,
    notes: clean(item.notes)?.slice(0, 2000) ?? null
  }
}

export async function listItems(query) {
  const q = clean(query.q)
  const roomFilter = parseFilterList(query.rooms ?? query.room)
  const catFilter = parseFilterList(query.categories ?? query.category)
  const sortKey = Object.prototype.hasOwnProperty.call(itemsRepo.ITEM_SORTS, query.sort) ? query.sort : 'name_asc'
  const orderBy = itemsRepo.ITEM_SORTS[sortKey]
  const key = `inv:items:${hashKey(JSON.stringify({
    q: q || '',
    r: normalizeList(roomFilter.list, roomFilter.includeNone),
    c: normalizeList(catFilter.list, catFilter.includeNone),
    s: sortKey
  }))}`

  return getOrSetCache(
    key,
    CACHE_TTL.items,
    () => itemsRepo.findItems({ q, roomFilter, catFilter, orderBy })
  )
}

export async function createItem(body, file) {
  const d = parseItem(body)
  const img = file ? await uploadImage(file) : null
  try {
    const item = await tx(async (c) => {
      const created = await itemsRepo.insertItem(c, d, img)
      if (d.quantity > 0) {
        await logMove(c, {
          itemId: created.id,
          name: d.name,
          kind: 'initial',
          delta: d.quantity,
          after: d.quantity
        })
      }
      return created
    })
    await invalidateItemCache()
    return item
  } catch (e) {
    if (img) await deleteImage(img.public_id).catch(() => {})
    throw e
  }
}

export async function updateItem(rawId, body, file) {
  const id = parseId(rawId)
  const d = parseItem(body)
  const img = file ? await uploadImage(file) : null
  const changeImage = !!img || body.remove_image === 'true'
  try {
    const { item, oldImage } = await tx(async (c) => {
      const old = await itemsRepo.findItemForUpdate(c, id)
      if (!old) throw new HttpError(404, 'Item not found')
      const updated = await itemsRepo.updateItem(c, id, d, { changeImage, img })
      if (d.quantity !== old.quantity) {
        await logMove(c, {
          itemId: id,
          name: d.name,
          kind: 'adjust',
          delta: d.quantity - old.quantity,
          after: d.quantity,
          reason: 'Edited item'
        })
      }
      return { item: updated, oldImage: old.image_public_id }
    })
    if (changeImage && oldImage) await deleteImage(oldImage).catch(console.error)
    await invalidateItemCache()
    return item
  } catch (e) {
    if (img) await deleteImage(img.public_id).catch(() => {})
    throw e
  }
}

export async function moveItemStock(rawId, body) {
  const id = parseId(rawId)
  const type = body.type
  const amount = Number(body.amount)
  if (!['in', 'out'].includes(type)) throw new HttpError(400, 'Type must be "in" or "out"')
  if (!Number.isInteger(amount) || amount < 1 || amount > 1000000) {
    throw new HttpError(400, 'Amount must be a whole number, 1 or more')
  }
  const delta = type === 'in' ? amount : -amount
  const item = await tx(async (c) => {
    const cur = await itemsRepo.findItemForUpdate(c, id)
    if (!cur) throw new HttpError(404, 'Item not found')
    if (cur.quantity + delta < 0) throw new HttpError(409, `Only ${cur.quantity} in stock`)
    const updated = await itemsRepo.adjustItemQuantity(c, id, delta)
    await logMove(c, {
      itemId: id,
      name: cur.name,
      kind: type,
      delta,
      after: updated.quantity,
      reason: clean(body.reason)?.slice(0, 80) ?? null,
      note: clean(body.note)?.slice(0, 500) ?? null
    })
    return updated
  })
  await invalidateItemCache()
  return item
}

export async function removeItem(rawId) {
  const id = parseId(rawId)
  const imageId = await tx(async (c) => {
    const row = await itemsRepo.findItemForUpdate(c, id)
    if (!row) throw new HttpError(404, 'Item not found')
    await logMove(c, {
      itemId: id,
      name: row.name,
      kind: 'removed',
      delta: -row.quantity,
      after: 0,
      reason: 'Item deleted'
    })
    await itemsRepo.deleteItem(c, id)
    return row.image_public_id
  })
  if (imageId) await deleteImage(imageId).catch(console.error)
  await invalidateItemCache()
}
