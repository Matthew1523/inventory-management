import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';

const { DATABASE_URL, APP_PASSWORD, PORT = 3000 } = process.env;
if (!DATABASE_URL) { console.error('Missing DATABASE_URL (see .env.example)'); process.exit(1); }

// Tentar contatar com FETCH ou AwAIT, essas paradas

const client = new S3Client({
  forcePathStyle: true,
  region: process.env.REGION,
  endpoint: process.env.SUPABASE_STORAGE_S3_ENDPOINT,
  credentials: {
    accessKeyId: process.env.SUPABASE_ACCESS_ID_KEY,
    secretAccessKey: process.env.SUPABASE_STORAGE_S3_SECRET_KEY,
  }
})

const uploadImage = async (fileName, fileBuffer) => {
  const params = {
    Bucket: 'item-img',
    Key: fileName,
    Body: fileBuffer,
    ContentType: 'image/jpeg', // Or detect dynamically
  };

  await client.send(new PutObjectCommand(params));
};


const pool = new pg.Pool({
  connectionString: DATABASE_URL,
  ssl: /localhost|127\.0\.0\.1/.test(DATABASE_URL) ? false : { rejectUnauthorized: false },
  max: 5,
  connectionTimeoutMillis: 15000, // free cloud DBs may need a few seconds to wake up
});

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) =>
    file.mimetype.startsWith('image/') ? cb(null, true) : cb(new HttpError(400, 'Only image files are allowed')),
});


const COLS = `id, name, room, category, quantity, value::float8 AS value,
  to_char(purchase_date, 'YYYY-MM-DD') AS purchase_date, notes, image_url, created_at, updated_at`;

const clean = (v) => (v ?? '').toString().trim() || null;
function parseItem(item) {
  const name = clean(item.name);
  if (!name) throw new HttpError(400, 'Name is required');
  const quantity = clean(item.quantity) === null ? 1 : Number(item.quantity);
  if (!Number.isInteger(quantity) || quantity < 0) throw new HttpError(400, 'Quantity must be a whole number, 0 or more');
  const value = clean(item.value) === null ? null : Number(item.value);
  if (value !== null && (!Number.isFinite(value) || value < 0)) throw new HttpError(400, 'Value must be a number, 0 or more');
  const purchase_date = clean(item.purchase_date);
  if (purchase_date && !/^\d{4}-\d{2}-\d{2}$/.test(purchase_date)) throw new HttpError(400, 'Purchase date must be YYYY-MM-DD');
  return {
    name: name.slice(0, 200), room: clean(item.room)?.slice(0, 80) ?? null, category: clean(item.category)?.slice(0, 80) ?? null,
    quantity, value, purchase_date, notes: clean(item.notes)?.slice(0, 2000) ?? null,
  };
}
const parseId = (v) => { const n = Number(v); if (!Number.isSafeInteger(n) || n < 1) throw new HttpError(400, 'Invalid id'); return n; };

const app = express();
app.use(express.static(fileURLToPath(new URL('./public', import.meta.url))));

app.use('/api', (req, res, next) => {
  if (!APP_PASSWORD) return next();
  const hash = (s) => crypto.createHash('sha256').update(String(s)).digest();
  if (crypto.timingSafeEqual(hash(req.get('x-app-password') ?? ''), hash(APP_PASSWORD))) return next();
  res.status(401).json({ error: 'Wrong or missing password' });
});


app.get('/api/meta', wrap(async (req, res) => {
  const [rooms, cats, totals] = await Promise.all([
    pool.query(
      `SELECT room AS name,
                COUNT(*)::int AS count FROM items
                WHERE room IS NOT NULL GROUP
                BY room
                ORDER BY room`),

    pool.query(
      `SELECT DISTINCT category AS name FROM items
      WHERE category IS NOT NULL
      ORDER BY category`),

    pool.query(
      `SELECT COUNT(*)::int AS total_items,
      COALESCE(SUM(quantity * value), 0)::float8 AS total_value
      FROM items`),
  ]);
  res.json({ rooms: rooms.rows, categories: cats.rows.map((r) => r.name), ...totals.rows[0] });
}));


app.get('/api/items', wrap(async (req, res) => {
  const q = clean(req.query.q), room = clean(req.query.room);
  const { rows } = await pool.query(
    `SELECT ${COLS} FROM items
     WHERE ($1::text IS NULL OR name ILIKE '%' || $1 || '%' OR category ILIKE '%' || $1 || '%' OR notes ILIKE '%' || $1 || '%')
       AND ($2::text IS NULL OR room = $2)
     ORDER BY created_at DESC, id DESC`, [q, room]);
  res.json(rows);
}));

app.use('/api', express.json());

async function tx(fn) {
  const client = await pool.connect();
  try { await client.query('BEGIN'); const out = await fn(client); await client.query('COMMIT'); return out; }
  catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
  finally { client.release(); }
}
const logMove = (c, { itemId, name, kind, delta, after, reason = null, note = null }) =>
  c.query(`INSERT INTO movements (item_id, item_name, kind, delta, quantity_after, reason, note) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [itemId, name, kind, delta, after, reason, note]);


app.post('/api/items', upload.single('image'), wrap(async (req, res) => {
  const d = parseItem(req.body);
  const randomBytes = crypto.randomBytes(16)
  const imageName = randomBytes.toString('hex')
  const img = req.file ? await uploadImage(imageName, req.file.buffer) : null;
  try {
    const item = await tx(async (c) => {
      const { rows } = await c.query(
        `INSERT INTO items (name, room, category, quantity, value, purchase_date, notes, image_url, image_public_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING ${COLS}`,
        [d.name, d.room, d.category, d.quantity, d.value, d.purchase_date, d.notes, img?.secure_url ?? null, img?.public_id ?? null]);
      if (d.quantity > 0) await logMove(c, { itemId: rows[0].id, name: d.name, kind: 'initial', delta: d.quantity, after: d.quantity });
      return rows[0];
    });
    res.status(201).json(item);
  } catch (e) { if (img) await deleteImage(img.public_id).catch(() => {}); throw e; }
}));


app.put('/api/items/:id', upload.single('image'), wrap(async (req, res) => {
  const id = parseId(req.params.id), d = parseItem(req.body);
  const img = req.file ? await uploadImage(req.file.originalname, req.file.buffer) : null;
  const changeImage = !!img || req.body.remove_image === 'true';
  try {
    const { item, oldImage } = await tx(async (c) => {
      const { rows: [old] } = await c.query('SELECT quantity, image_public_id FROM items WHERE id = $1 FOR UPDATE', [id]);
      if (!old) throw new HttpError(404, 'Item not found');
      const { rows } = await c.query(
        `UPDATE items SET name=$1, room=$2, category=$3, quantity=$4, value=$5, purchase_date=$6, notes=$7,
           image_url = CASE WHEN $8::boolean THEN $9::text ELSE image_url END,
           image_public_id = CASE WHEN $8::boolean THEN $10::text ELSE image_public_id END,
           updated_at = now()
         WHERE id = $11 RETURNING ${COLS}`,
        [d.name, d.room, d.category, d.quantity, d.value, d.purchase_date, d.notes, changeImage, img?.secure_url ?? null, img?.public_id ?? null, id]);
      if (d.quantity !== old.quantity)
        await logMove(c, { itemId: id, name: d.name, kind: 'adjust', delta: d.quantity - old.quantity, after: d.quantity, reason: 'Edited item' });
      return { item: rows[0], oldImage: old.image_public_id };
    });
    if (changeImage && oldImage) await deleteImage(oldImage).catch(console.error);
    res.json(item);
  } catch (e) { if (img) await deleteImage(img.public_id).catch(() => {}); throw e; }
}));



app.post('/api/items/:id/movements', wrap(async (req, res) => {
  const id = parseId(req.params.id), type = req.body.type, amount = Number(req.body.amount);
  if (!['in', 'out'].includes(type)) throw new HttpError(400, 'Type must be "in" or "out"');
  if (!Number.isInteger(amount) || amount < 1 || amount > 1000000) throw new HttpError(400, 'Amount must be a whole number, 1 or more');
  const delta = type === 'in' ? amount : -amount;
  const item = await tx(async (c) => {
    const { rows: [cur] } = await c.query('SELECT name, quantity FROM items WHERE id = $1 FOR UPDATE', [id]);
    if (!cur) throw new HttpError(404, 'Item not found');
    if (cur.quantity + delta < 0) throw new HttpError(409, `Only ${cur.quantity} in stock`);
    const { rows } = await c.query(`UPDATE items SET quantity = quantity + $1, updated_at = now() WHERE id = $2 RETURNING ${COLS}`, [delta, id]);
    await logMove(c, { itemId: id, name: cur.name, kind: type, delta, after: rows[0].quantity,
      reason: clean(req.body.reason)?.slice(0, 80) ?? null, note: clean(req.body.note)?.slice(0, 500) ?? null });
    return rows[0];
  });
  res.status(201).json(item);
}));


app.get('/api/movements', wrap(async (req, res) => {
  const itemId = clean(req.query.item_id) ? parseId(req.query.item_id) : null;
  const kind = clean(req.query.kind);
  const limit = Math.min(Number(req.query.limit) || 100, 500);
  const { rows } = await pool.query(
    `SELECT id, item_id, item_name, kind, delta, quantity_after, reason, note, created_at FROM movements
     WHERE ($1::bigint IS NULL OR item_id = $1) AND ($2::text IS NULL OR kind = $2)
     ORDER BY created_at DESC, id DESC LIMIT $3`, [itemId, kind, limit]);
  res.json(rows);
}));


app.delete('/api/items/:id', wrap(async (req, res) => {
  const id = parseId(req.params.id);
  const imageId = await tx(async (c) => {
    const { rows: [row] } = await c.query('SELECT name, quantity, image_public_id FROM items WHERE id = $1 FOR UPDATE', [id]);
    if (!row) throw new HttpError(404, 'Item not found');
    await logMove(c, { itemId: id, name: row.name, kind: 'removed', delta: -row.quantity, after: 0, reason: 'Item deleted' });
    await c.query('DELETE FROM items WHERE id = $1', [id]);
    return row.image_public_id;
  });
  if (imageId) await deleteImage(imageId).catch(console.error);
  res.status(204).end();
}));


app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) err = new HttpError(400, err.code === 'LIMIT_FILE_SIZE' ? 'Image is larger than 8 MB' : err.message);
  const status = err.status ?? (String(err.code).startsWith('22') ? 400 : 500);
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Something went wrong on the server' : err.message });
});

await pool.query(await fs.readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
app.listen(PORT, () => console.log(`Home Inventory running on http://localhost:${PORT}`));
