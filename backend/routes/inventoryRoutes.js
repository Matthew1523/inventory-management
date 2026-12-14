import express from 'express'
import { pool, tx } from '../config/db.js'
import { upload, uploadImage, deleteImage } from '../config/s3.js'
import { authMiddleware } from '../middlewares/authMiddleware.js'

const router = express.Router()

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)

const COLS = `id, name, room, category, subcategory, quantity, value::float8 AS value,
  to_char(purchase_date, 'YYYY-MM-DD') AS purchase_date, notes, image_url, created_at, updated_at`

const clean = (v) => (v ?? '').toString().trim() || null

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function parseName(value, label = 'Name', max = 80) {
  const name = clean(value)
  if (!name) throw new HttpError(400, `${label} is required`)
  return name.slice(0, max)
}

function parseDateParam(value, label) {
  const d = clean(value)
  if (!d) return null
  if (!DATE_RE.test(d)) throw new HttpError(400, `${label} must be YYYY-MM-DD`)
  return d
}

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

const parseId = (v) => {
  const n = Number(v)
  if (!Number.isSafeInteger(n) || n < 1) throw new HttpError(400, 'Invalid id')
  return n
}

async function withUniqueCheck(fn, duplicateMessage) {
  try {
    return await fn()
  } catch (err) {
    if (err?.code === '23505') throw new HttpError(409, duplicateMessage)
    throw err
  }
}

async function logMove(client, { itemId, name, kind, delta, after, reason = null, note = null }) {
  await client.query(
    `INSERT INTO movements (item_id, item_name, kind, delta, quantity_after, reason, note)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [itemId, name, kind, delta, after, reason, note]
  )
}

async function fetchUserCategories(userId) {
  const [catsRes, subsRes] = await Promise.all([
    pool.query('SELECT id, name, created_at FROM categories WHERE user_id = $1 ORDER BY lower(name), id', [userId]),
    pool.query('SELECT id, category_id, name, created_at FROM subcategories WHERE user_id = $1 ORDER BY lower(name), id', [userId])
  ])
  const byCategory = new Map()
  for (const sub of subsRes.rows) {
    const list = byCategory.get(String(sub.category_id)) || []
    list.push({ id: sub.id, category_id: sub.category_id, name: sub.name })
    byCategory.set(String(sub.category_id), list)
  }
  return catsRes.rows.map((cat) => ({
    id: cat.id,
    name: cat.name,
    subcategories: byCategory.get(String(cat.id)) || []
  }))
}

// Todas as rotas deste router exigem autenticação via JWT do Supabase
router.use(authMiddleware)

// Usuário autenticado
router.get('/auth/me', (req, res) => {
  const u = req.user
  res.json({
    id: u.id,
    email: u.email,
    name: u.user_metadata?.name || u.user_metadata?.full_name || u.email,
    role: u.app_metadata?.role || 'user'
  })
})

router.post('/auth/logout', (req, res) => {
  res.status(204).end()
})

// Resumo / metadados
router.get('/meta', wrap(async (req, res) => {
  const userId = req.user.id
  const [registeredRooms, itemRoomCounts, categories, itemCatCounts, uncategorizedTotals, totals] = await Promise.all([
    pool.query('SELECT id, name FROM rooms WHERE user_id = $1 ORDER BY lower(name), id', [userId]),
    pool.query(
      `SELECT room AS name, COUNT(*)::int AS count
       FROM items
       WHERE room IS NOT NULL
       GROUP BY room
       ORDER BY room`
    ),
    fetchUserCategories(userId),
    pool.query(
      `SELECT category AS name, COUNT(*)::int AS count
       FROM items
       WHERE category IS NOT NULL
       GROUP BY category
       ORDER BY category`
    ),
    pool.query(
      `SELECT COUNT(*) FILTER (WHERE room IS NULL)::int AS no_room_count,
              COUNT(*) FILTER (WHERE category IS NULL)::int AS no_category_count
       FROM items`
    ),
    pool.query(
      `SELECT COUNT(*)::int AS total_items,
              COALESCE(SUM(quantity * value), 0)::float8 AS total_value
       FROM items`
    )
  ])

  const countByRoom = new Map(itemRoomCounts.rows.map((r) => [r.name, r.count]))
  const roomMap = new Map()
  for (const r of registeredRooms.rows) {
    roomMap.set(r.name, { id: r.id, name: r.name, count: countByRoom.get(r.name) ?? 0 })
  }
  for (const r of itemRoomCounts.rows) {
    if (!roomMap.has(r.name)) {
      roomMap.set(r.name, { id: null, name: r.name, count: r.count })
    }
  }

  const countByCat = new Map(itemCatCounts.rows.map((c) => [c.name, c.count]))
  const catMap = new Map()
  for (const c of categories) {
    catMap.set(c.name, { ...c, count: countByCat.get(c.name) ?? 0 })
  }
  for (const c of itemCatCounts.rows) {
    if (!catMap.has(c.name)) {
      catMap.set(c.name, { id: null, name: c.name, subcategories: [], count: c.count })
    }
  }

  res.json({
    rooms: Array.from(roomMap.values()),
    categories: Array.from(catMap.values()),
    ...uncategorizedTotals.rows[0],
    ...totals.rows[0]
  })
}))

/* ---------- Cômodos (Rooms) ---------- */
router.get('/rooms', wrap(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT r.id, r.name, COUNT(i.id)::int AS item_count
     FROM rooms r
     LEFT JOIN items i ON i.room = r.name
     WHERE r.user_id = $1
     GROUP BY r.id, r.name
     ORDER BY lower(r.name), r.id`,
    [req.user.id]
  )
  res.json(rows)
}))

router.post('/rooms', wrap(async (req, res) => {
  const name = parseName(req.body.name, 'Room name')
  const room = await withUniqueCheck(async () => {
    const { rows } = await pool.query(
      'INSERT INTO rooms (user_id, name) VALUES ($1, $2) RETURNING id, name, created_at',
      [req.user.id, name]
    )
    return rows[0]
  }, 'This room is already registered')
  res.status(201).json(room)
}))

router.put('/rooms/:id', wrap(async (req, res) => {
  const id = parseId(req.params.id)
  const name = parseName(req.body.name, 'Room name')
  const updated = await withUniqueCheck(() => tx(async (c) => {
    const { rows: [cur] } = await c.query(
      'SELECT id, name FROM rooms WHERE id = $1 AND user_id = $2 FOR UPDATE',
      [id, req.user.id]
    )
    if (!cur) throw new HttpError(404, 'Room not found')
    const { rows } = await c.query(
      'UPDATE rooms SET name = $1 WHERE id = $2 AND user_id = $3 RETURNING id, name, created_at',
      [name, id, req.user.id]
    )
    if (cur.name !== name) {
      await c.query('UPDATE items SET room = $1, updated_at = now() WHERE room = $2', [name, cur.name])
    }
    return rows[0]
  }), 'This room is already registered')
  res.json(updated)
}))

router.delete('/rooms/:id', wrap(async (req, res) => {
  const id = parseId(req.params.id)
  await tx(async (c) => {
    const { rows: [deleted] } = await c.query(
      'DELETE FROM rooms WHERE id = $1 AND user_id = $2 RETURNING name',
      [id, req.user.id]
    )
    if (!deleted) throw new HttpError(404, 'Room not found')
    await c.query('UPDATE items SET room = NULL, updated_at = now() WHERE room = $1', [deleted.name])
  })
  res.status(204).end()
}))

/* ---------- Categorias e Subcategorias ---------- */
router.get('/categories', wrap(async (req, res) => {
  const categories = await fetchUserCategories(req.user.id)
  res.json(categories)
}))

router.post('/categories', wrap(async (req, res) => {
  const name = parseName(req.body.name, 'Category name')
  const category = await withUniqueCheck(async () => {
    const { rows } = await pool.query(
      'INSERT INTO categories (user_id, name) VALUES ($1, $2) RETURNING id, name, created_at',
      [req.user.id, name]
    )
    return { ...rows[0], subcategories: [] }
  }, 'This category is already registered')
  res.status(201).json(category)
}))

router.put('/categories/:id', wrap(async (req, res) => {
  const id = parseId(req.params.id)
  const name = parseName(req.body.name, 'Category name')
  const updated = await withUniqueCheck(() => tx(async (c) => {
    const { rows: [cur] } = await c.query(
      'SELECT id, name FROM categories WHERE id = $1 AND user_id = $2 FOR UPDATE',
      [id, req.user.id]
    )
    if (!cur) throw new HttpError(404, 'Category not found')
    const { rows } = await c.query(
      'UPDATE categories SET name = $1 WHERE id = $2 AND user_id = $3 RETURNING id, name, created_at',
      [name, id, req.user.id]
    )
    if (cur.name !== name) {
      await c.query('UPDATE items SET category = $1, updated_at = now() WHERE category = $2', [name, cur.name])
    }
    return rows[0]
  }), 'This category is already registered')
  res.json(updated)
}))

router.delete('/categories/:id', wrap(async (req, res) => {
  const id = parseId(req.params.id)
  await tx(async (c) => {
    const { rows: [deleted] } = await c.query(
      'DELETE FROM categories WHERE id = $1 AND user_id = $2 RETURNING name',
      [id, req.user.id]
    )
    if (!deleted) throw new HttpError(404, 'Category not found')
    await c.query(
      'UPDATE items SET category = NULL, subcategory = NULL, updated_at = now() WHERE category = $1',
      [deleted.name]
    )
  })
  res.status(204).end()
}))

router.post('/categories/:categoryId/subcategories', wrap(async (req, res) => {
  const categoryId = parseId(req.params.categoryId)
  const name = parseName(req.body.name, 'Subcategory name')
  const sub = await withUniqueCheck(async () => {
    const { rows: [cat] } = await pool.query(
      'SELECT id FROM categories WHERE id = $1 AND user_id = $2',
      [categoryId, req.user.id]
    )
    if (!cat) throw new HttpError(404, 'Category not found')
    const { rows } = await pool.query(
      'INSERT INTO subcategories (user_id, category_id, name) VALUES ($1, $2, $3) RETURNING id, category_id, name, created_at',
      [req.user.id, categoryId, name]
    )
    return rows[0]
  }, 'This subcategory already exists in this category')
  res.status(201).json(sub)
}))

router.put('/subcategories/:id', wrap(async (req, res) => {
  const id = parseId(req.params.id)
  const name = parseName(req.body.name, 'Subcategory name')
  const updated = await withUniqueCheck(() => tx(async (c) => {
    const { rows: [cur] } = await c.query(
      `SELECT s.id, s.name, c.name AS category_name
       FROM subcategories s
       JOIN categories c ON c.id = s.category_id
       WHERE s.id = $1 AND s.user_id = $2
       FOR UPDATE OF s`,
      [id, req.user.id]
    )
    if (!cur) throw new HttpError(404, 'Subcategory not found')
    const { rows } = await c.query(
      'UPDATE subcategories SET name = $1 WHERE id = $2 AND user_id = $3 RETURNING id, category_id, name, created_at',
      [name, id, req.user.id]
    )
    if (cur.name !== name) {
      await c.query(
        'UPDATE items SET subcategory = $1, updated_at = now() WHERE category = $2 AND subcategory = $3',
        [name, cur.category_name, cur.name]
      )
    }
    return rows[0]
  }), 'This subcategory already exists in this category')
  res.json(updated)
}))

router.delete('/subcategories/:id', wrap(async (req, res) => {
  const id = parseId(req.params.id)
  await tx(async (c) => {
    const { rows: [cur] } = await c.query(
      `SELECT s.id, s.name, c.name AS category_name
       FROM subcategories s
       JOIN categories c ON c.id = s.category_id
       WHERE s.id = $1 AND s.user_id = $2
       FOR UPDATE OF s`,
      [id, req.user.id]
    )
    if (!cur) throw new HttpError(404, 'Subcategory not found')
    await c.query('DELETE FROM subcategories WHERE id = $1 AND user_id = $2', [id, req.user.id])
    await c.query(
      'UPDATE items SET subcategory = NULL, updated_at = now() WHERE category = $1 AND subcategory = $2',
      [cur.category_name, cur.name]
    )
  })
  res.status(204).end()
}))

function parseFilterList(raw) {
  if (raw == null) return { list: null, includeNone: false }
  const items = (Array.isArray(raw) ? raw : String(raw).split(','))
    .map((v) => v.trim())
    .filter(Boolean)
  if (!items.length) return { list: null, includeNone: false }
  const includeNone = items.includes('__none__')
  const named = items.filter((v) => v !== '__none__')
  return { list: named, includeNone }
}

// Listar itens
router.get('/items', wrap(async (req, res) => {
  const q = clean(req.query.q)
  const roomFilter = parseFilterList(req.query.rooms ?? req.query.room)
  const catFilter = parseFilterList(req.query.categories ?? req.query.category)
  const { rows } = await pool.query(
    `SELECT ${COLS} FROM items
     WHERE ($1::text IS NULL OR name ILIKE '%' || $1 || '%' OR category ILIKE '%' || $1 || '%' OR subcategory ILIKE '%' || $1 || '%' OR notes ILIKE '%' || $1 || '%')
       AND ($2::text[] IS NULL OR room = ANY($2::text[]) OR ($3::boolean AND room IS NULL))
       AND ($4::text[] IS NULL OR category = ANY($4::text[]) OR ($5::boolean AND category IS NULL))
     ORDER BY created_at DESC, id DESC`,
    [q, roomFilter.list, roomFilter.includeNone, catFilter.list, catFilter.includeNone]
  )
  res.json(rows)
}))

// Criar item
router.post('/items', upload.single('image'), wrap(async (req, res) => {
  const d = parseItem(req.body)
  const img = req.file ? await uploadImage(req.file) : null
  try {
    const item = await tx(async (c) => {
      const { rows } = await c.query(
        `INSERT INTO items (name, room, category, subcategory, quantity, value, purchase_date, notes, image_url, image_public_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING ${COLS}`,
        [d.name, d.room, d.category, d.subcategory, d.quantity, d.value, d.purchase_date, d.notes, img?.secure_url ?? null, img?.public_id ?? null]
      )
      if (d.quantity > 0) {
        await logMove(c, { itemId: rows[0].id, name: d.name, kind: 'initial', delta: d.quantity, after: d.quantity })
      }
      return rows[0]
    })
    res.status(201).json(item)
  } catch (e) {
    if (img) await deleteImage(img.public_id).catch(() => {})
    throw e
  }
}))

// Atualizar item
router.put('/items/:id', upload.single('image'), wrap(async (req, res) => {
  const id = parseId(req.params.id)
  const d = parseItem(req.body)
  const img = req.file ? await uploadImage(req.file) : null
  const changeImage = !!img || req.body.remove_image === 'true'
  try {
    const { item, oldImage } = await tx(async (c) => {
      const { rows: [old] } = await c.query('SELECT quantity, image_public_id FROM items WHERE id = $1 FOR UPDATE', [id])
      if (!old) throw new HttpError(404, 'Item not found')
      const { rows } = await c.query(
        `UPDATE items SET name=$1, room=$2, category=$3, subcategory=$4, quantity=$5, value=$6, purchase_date=$7, notes=$8,
           image_url = CASE WHEN $9::boolean THEN $10::text ELSE image_url END,
           image_public_id = CASE WHEN $9::boolean THEN $11::text ELSE image_public_id END,
           updated_at = now()
         WHERE id = $12
         RETURNING ${COLS}`,
        [d.name, d.room, d.category, d.subcategory, d.quantity, d.value, d.purchase_date, d.notes, changeImage, img?.secure_url ?? null, img?.public_id ?? null, id]
      )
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
      return { item: rows[0], oldImage: old.image_public_id }
    })
    if (changeImage && oldImage) await deleteImage(oldImage).catch(console.error)
    res.json(item)
  } catch (e) {
    if (img) await deleteImage(img.public_id).catch(() => {})
    throw e
  }
}))

// Movimentar estoque
router.post('/items/:id/movements', wrap(async (req, res) => {
  const id = parseId(req.params.id)
  const type = req.body.type
  const amount = Number(req.body.amount)
  if (!['in', 'out'].includes(type)) throw new HttpError(400, 'Type must be "in" or "out"')
  if (!Number.isInteger(amount) || amount < 1 || amount > 1000000) {
    throw new HttpError(400, 'Amount must be a whole number, 1 or more')
  }
  const delta = type === 'in' ? amount : -amount
  const item = await tx(async (c) => {
    const { rows: [cur] } = await c.query('SELECT name, quantity FROM items WHERE id = $1 FOR UPDATE', [id])
    if (!cur) throw new HttpError(404, 'Item not found')
    if (cur.quantity + delta < 0) throw new HttpError(409, `Only ${cur.quantity} in stock`)
    const { rows } = await c.query(
      `UPDATE items SET quantity = quantity + $1, updated_at = now() WHERE id = $2 RETURNING ${COLS}`,
      [delta, id]
    )
    await logMove(c, {
      itemId: id,
      name: cur.name,
      kind: type,
      delta,
      after: rows[0].quantity,
      reason: clean(req.body.reason)?.slice(0, 80) ?? null,
      note: clean(req.body.note)?.slice(0, 500) ?? null
    })
    return rows[0]
  })
  res.status(201).json(item)
}))

// Listar histórico de movimentações
router.get('/movements', wrap(async (req, res) => {
  const itemId = clean(req.query.item_id) ? parseId(req.query.item_id) : null
  const kind = clean(req.query.kind)
  const from = parseDateParam(req.query.from, 'From date')
  const to = parseDateParam(req.query.to, 'To date')
  if (from && to && from > to) {
    throw new HttpError(400, 'Start date must be before or equal to end date')
  }
  const rawTz = Number(req.query.tz_offset)
  const tzOffset = Number.isInteger(rawTz) && rawTz >= -840 && rawTz <= 840 ? rawTz : 0
  const limit = Math.min(Number(req.query.limit) || 100, 500)
  const { rows } = await pool.query(
    `SELECT id, item_id, item_name, kind, delta, quantity_after, reason, note, created_at
     FROM movements
     WHERE ($1::bigint IS NULL OR item_id = $1)
       AND ($2::text IS NULL OR kind = $2)
       AND ($3::date IS NULL OR (created_at - ($5::int * interval '1 minute'))::date >= $3::date)
       AND ($4::date IS NULL OR (created_at - ($5::int * interval '1 minute'))::date <= $4::date)
     ORDER BY created_at DESC, id DESC
     LIMIT $6`,
    [itemId, kind, from, to, tzOffset, limit]
  )
  res.json(rows)
}))

// Remover item
router.delete('/items/:id', wrap(async (req, res) => {
  const id = parseId(req.params.id)
  const imageId = await tx(async (c) => {
    const { rows: [row] } = await c.query('SELECT name, quantity, image_public_id FROM items WHERE id = $1 FOR UPDATE', [id])
    if (!row) throw new HttpError(404, 'Item not found')
    await logMove(c, { itemId: id, name: row.name, kind: 'removed', delta: -row.quantity, after: 0, reason: 'Item deleted' })
    await c.query('DELETE FROM items WHERE id = $1', [id])
    return row.image_public_id
  })
  if (imageId) await deleteImage(imageId).catch(console.error)
  res.status(204).end()
}))

export default router
