CREATE TABLE IF NOT EXISTS items (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  room TEXT,
  category TEXT,
  subcategory TEXT,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 0),
  value NUMERIC(12,2) CHECK (value >= 0),
  purchase_date DATE,
  notes TEXT,
  image_url TEXT,
  image_public_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE items ADD COLUMN IF NOT EXISTS subcategory TEXT;
CREATE INDEX IF NOT EXISTS items_room_idx ON items (room);

CREATE TABLE IF NOT EXISTS rooms (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS rooms_user_name_idx ON rooms (user_id, lower(name));

CREATE TABLE IF NOT EXISTS categories (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS categories_user_name_idx ON categories (user_id, lower(name));

CREATE TABLE IF NOT EXISTS subcategories (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL,
  category_id BIGINT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS subcategories_user_cat_idx ON subcategories (user_id, category_id);
CREATE UNIQUE INDEX IF NOT EXISTS subcategories_cat_name_idx ON subcategories (category_id, lower(name));

CREATE TABLE IF NOT EXISTS movements (
  id BIGSERIAL PRIMARY KEY,
  item_id BIGINT REFERENCES items(id) ON DELETE SET NULL,
  item_name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('initial','in','out','adjust','removed')),
  delta INTEGER NOT NULL,
  quantity_after INTEGER NOT NULL,
  reason TEXT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS movements_item_idx ON movements (item_id, created_at DESC);

-- Give items that existed before the history feature a starting entry
INSERT INTO movements (item_id, item_name, kind, delta, quantity_after, created_at)
SELECT i.id, i.name, 'initial', i.quantity, i.quantity, i.created_at FROM items i
WHERE i.quantity > 0 AND NOT EXISTS (SELECT 1 FROM movements m WHERE m.item_id = i.id);
