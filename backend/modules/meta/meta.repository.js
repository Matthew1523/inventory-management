import { pool } from '../../config/db.js'
import { fetchUserCategories } from '../categories/categories.repository.js'

export async function fetchMetaRaw(userId) {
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

  return {
    registeredRooms: registeredRooms.rows,
    itemRoomCounts: itemRoomCounts.rows,
    categories,
    itemCatCounts: itemCatCounts.rows,
    uncategorizedTotals: uncategorizedTotals.rows[0],
    totals: totals.rows[0]
  }
}
