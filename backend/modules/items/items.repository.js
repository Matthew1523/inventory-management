import { pool } from '../../config/db.js'

export const ITEM_COLS = `id, name, room, category, subcategory, quantity, value::float8 AS value,
  to_char(purchase_date, 'YYYY-MM-DD') AS purchase_date, notes, image_url, created_at, updated_at`

export const ITEM_SORTS = {
  name_asc: 'lower(name) ASC, id ASC',
  name_desc: 'lower(name) DESC, id DESC',
  qty_desc: 'quantity DESC, lower(name) ASC',
  qty_asc: 'quantity ASC, lower(name) ASC',
  value_desc: 'value DESC NULLS LAST, lower(name) ASC',
  value_asc: 'value ASC NULLS LAST, lower(name) ASC',
  newest: 'created_at DESC, id DESC',
  oldest: 'created_at ASC, id ASC',
  purchase_desc: 'purchase_date DESC NULLS LAST, lower(name) ASC',
  purchase_asc: 'purchase_date ASC NULLS LAST, lower(name) ASC'
}

export async function findItems({ q, roomFilter, catFilter, orderBy }) {
  const { rows } = await pool.query(
    `SELECT ${ITEM_COLS} FROM items
     WHERE ($1::text IS NULL OR name ILIKE '%' || $1 || '%' OR category ILIKE '%' || $1 || '%' OR subcategory ILIKE '%' || $1 || '%' OR notes ILIKE '%' || $1 || '%')
       AND ($2::text[] IS NULL OR room = ANY($2::text[]) OR ($3::boolean AND room IS NULL))
       AND ($4::text[] IS NULL OR category = ANY($4::text[]) OR ($5::boolean AND category IS NULL))
     ORDER BY ${orderBy}`,
    [q, roomFilter.list, roomFilter.includeNone, catFilter.list, catFilter.includeNone]
  )
  return rows
}

export async function insertItem(client, data, img) {
  const { rows } = await client.query(
    `INSERT INTO items (name, room, category, subcategory, quantity, value, purchase_date, notes, image_url, image_public_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING ${ITEM_COLS}`,
    [
      data.name,
      data.room,
      data.category,
      data.subcategory,
      data.quantity,
      data.value,
      data.purchase_date,
      data.notes,
      img?.secure_url ?? null,
      img?.public_id ?? null
    ]
  )
  return rows[0]
}

export async function findItemForUpdate(client, id) {
  const { rows: [row] } = await client.query(
    'SELECT name, quantity, image_public_id FROM items WHERE id = $1 FOR UPDATE',
    [id]
  )
  return row ?? null
}

export async function updateItem(client, id, data, { changeImage, img }) {
  const { rows } = await client.query(
    `UPDATE items SET name=$1, room=$2, category=$3, subcategory=$4, quantity=$5, value=$6, purchase_date=$7, notes=$8,
       image_url = CASE WHEN $9::boolean THEN $10::text ELSE image_url END,
       image_public_id = CASE WHEN $9::boolean THEN $11::text ELSE image_public_id END,
       updated_at = now()
     WHERE id = $12
     RETURNING ${ITEM_COLS}`,
    [
      data.name,
      data.room,
      data.category,
      data.subcategory,
      data.quantity,
      data.value,
      data.purchase_date,
      data.notes,
      changeImage,
      img?.secure_url ?? null,
      img?.public_id ?? null,
      id
    ]
  )
  return rows[0]
}

export async function adjustItemQuantity(client, id, delta) {
  const { rows } = await client.query(
    `UPDATE items SET quantity = quantity + $1, updated_at = now() WHERE id = $2 RETURNING ${ITEM_COLS}`,
    [delta, id]
  )
  return rows[0]
}

export async function deleteItem(client, id) {
  await client.query('DELETE FROM items WHERE id = $1', [id])
}
