import { pool } from '../../config/db.js'

export async function logMove(client, { itemId, name, kind, delta, after, reason = null, note = null }) {
  await client.query(
    `INSERT INTO movements (item_id, item_name, kind, delta, quantity_after, reason, note)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [itemId, name, kind, delta, after, reason, note]
  )
}

export async function listMovements({ itemId, kind, from, to, tzOffset, limit }) {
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
  return rows
}
