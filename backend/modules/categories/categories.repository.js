import { pool, tx } from '../../config/db.js'

export async function fetchUserCategories(userId) {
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

export async function createCategory(userId, name) {
  const { rows } = await pool.query(
    'INSERT INTO categories (user_id, name) VALUES ($1, $2) RETURNING id, name, created_at',
    [userId, name]
  )
  return { ...rows[0], subcategories: [] }
}

export async function renameCategory(userId, id, name) {
  return tx(async (c) => {
    const { rows: [cur] } = await c.query(
      'SELECT id, name FROM categories WHERE id = $1 AND user_id = $2 FOR UPDATE',
      [id, userId]
    )
    if (!cur) return null
    const { rows } = await c.query(
      'UPDATE categories SET name = $1 WHERE id = $2 AND user_id = $3 RETURNING id, name, created_at',
      [name, id, userId]
    )
    if (cur.name !== name) {
      await c.query('UPDATE items SET category = $1, updated_at = now() WHERE category = $2', [name, cur.name])
    }
    return rows[0]
  })
}

export async function deleteCategory(userId, id) {
  return tx(async (c) => {
    const { rows: [deleted] } = await c.query(
      'DELETE FROM categories WHERE id = $1 AND user_id = $2 RETURNING name',
      [id, userId]
    )
    if (!deleted) return false
    await c.query(
      'UPDATE items SET category = NULL, subcategory = NULL, updated_at = now() WHERE category = $1',
      [deleted.name]
    )
    return true
  })
}

export async function findCategoryById(userId, categoryId) {
  const { rows: [cat] } = await pool.query(
    'SELECT id FROM categories WHERE id = $1 AND user_id = $2',
    [categoryId, userId]
  )
  return cat ?? null
}

export async function createSubcategory(userId, categoryId, name) {
  const { rows } = await pool.query(
    'INSERT INTO subcategories (user_id, category_id, name) VALUES ($1, $2, $3) RETURNING id, category_id, name, created_at',
    [userId, categoryId, name]
  )
  return rows[0]
}

export async function renameSubcategory(userId, id, name) {
  return tx(async (c) => {
    const { rows: [cur] } = await c.query(
      `SELECT s.id, s.name, c.name AS category_name
       FROM subcategories s
       JOIN categories c ON c.id = s.category_id
       WHERE s.id = $1 AND s.user_id = $2
       FOR UPDATE OF s`,
      [id, userId]
    )
    if (!cur) return null
    const { rows } = await c.query(
      'UPDATE subcategories SET name = $1 WHERE id = $2 AND user_id = $3 RETURNING id, category_id, name, created_at',
      [name, id, userId]
    )
    if (cur.name !== name) {
      await c.query(
        'UPDATE items SET subcategory = $1, updated_at = now() WHERE category = $2 AND subcategory = $3',
        [name, cur.category_name, cur.name]
      )
    }
    return rows[0]
  })
}

export async function deleteSubcategory(userId, id) {
  return tx(async (c) => {
    const { rows: [cur] } = await c.query(
      `SELECT s.id, s.name, c.name AS category_name
       FROM subcategories s
       JOIN categories c ON c.id = s.category_id
       WHERE s.id = $1 AND s.user_id = $2
       FOR UPDATE OF s`,
      [id, userId]
    )
    if (!cur) return false
    await c.query('DELETE FROM subcategories WHERE id = $1 AND user_id = $2', [id, userId])
    await c.query(
      'UPDATE items SET subcategory = NULL, updated_at = now() WHERE category = $1 AND subcategory = $2',
      [cur.category_name, cur.name]
    )
    return true
  })
}
