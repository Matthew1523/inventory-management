import { pool, tx } from '../../config/db.js'

export async function findAllWithCounts(userId) {
  const { rows } = await pool.query(
    `SELECT r.id, r.name, COUNT(i.id)::int AS item_count
     FROM rooms r
     LEFT JOIN items i ON i.room = r.name
     WHERE r.user_id = $1
     GROUP BY r.id, r.name
     ORDER BY lower(r.name), r.id`,
    [userId]
  )
  return rows
}

export async function createRoom(userId, name) {
  const { rows } = await pool.query(
    'INSERT INTO rooms (user_id, name) VALUES ($1, $2) RETURNING id, name, created_at',
    [userId, name]
  )
  return rows[0]
}

export async function renameRoom(userId, id, name) {
  return tx(async (c) => {
    const { rows: [cur] } = await c.query(
      'SELECT id, name FROM rooms WHERE id = $1 AND user_id = $2 FOR UPDATE',
      [id, userId]
    )
    if (!cur) return null
    const { rows } = await c.query(
      'UPDATE rooms SET name = $1 WHERE id = $2 AND user_id = $3 RETURNING id, name, created_at',
      [name, id, userId]
    )
    if (cur.name !== name) {
      await c.query('UPDATE items SET room = $1, updated_at = now() WHERE room = $2', [name, cur.name])
    }
    return rows[0]
  })
}

export async function deleteRoom(userId, id) {
  return tx(async (c) => {
    const { rows: [deleted] } = await c.query(
      'DELETE FROM rooms WHERE id = $1 AND user_id = $2 RETURNING name',
      [id, userId]
    )
    if (!deleted) return false
    await c.query('UPDATE items SET room = NULL, updated_at = now() WHERE room = $1', [deleted.name])
    return true
  })
}
