import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS scrapes (
  date TEXT PRIMARY KEY,
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  requests INTEGER,
  product_count INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  date TEXT NOT NULL,
  product_id TEXT NOT NULL,
  sku TEXT,
  name TEXT NOT NULL,
  name_norm TEXT NOT NULL,
  brand TEXT,
  ean TEXT,
  url TEXT,
  price REAL,
  promo TEXT,
  promo_price REAL,
  unit_price REAL,
  unit_label TEXT,
  effective_price REAL,
  on_sale INTEGER NOT NULL,
  PRIMARY KEY (date, product_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS products_sale ON products (date, on_sale);

CREATE TABLE IF NOT EXISTS product_categories (
  date TEXT NOT NULL,
  product_id TEXT NOT NULL,
  category TEXT NOT NULL,
  subcategory TEXT NOT NULL,
  PRIMARY KEY (date, product_id, category, subcategory)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS product_categories_filter
  ON product_categories (date, category, subcategory);
`;

const SORTS = {
  name: 'p.name_norm, p.product_id',
  price_asc: 'p.effective_price IS NULL, p.effective_price ASC, p.name_norm, p.product_id',
  price_desc: 'p.effective_price IS NULL, p.effective_price DESC, p.name_norm, p.product_id',
  discount_desc: 'discount IS NULL, discount DESC, p.name_norm, p.product_id',
};

// Fraction off the list price; null when there is no real discount.
const DISCOUNT_SQL = `CASE WHEN p.on_sale = 1 AND p.promo_price IS NOT NULL AND p.price > 0
  AND p.promo_price < p.price THEN (p.price - p.promo_price) / p.price END`;

export function normalizeText(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const escapeLike = (s) => s.replace(/[\\%_]/g, '\\$&');
const nullable = (v) => v ?? null;

export function openStore(dbPath) {
  if (dbPath !== ':memory:') mkdirSync(dirname(resolve(dbPath)), { recursive: true });
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.exec(SCHEMA);

  const cache = new Map();
  const stmt = (sql) => {
    let s = cache.get(sql);
    if (!s) cache.set(sql, (s = db.prepare(sql)));
    return s;
  };

  const insertScrape = db.prepare(
    'INSERT INTO scrapes (date, started_at, finished_at, duration_ms, requests, product_count) VALUES (?, ?, ?, ?, ?, ?)',
  );
  const insertProduct = db.prepare(`INSERT INTO products
    (date, product_id, sku, name, name_norm, brand, ean, url, price, promo, promo_price,
     unit_price, unit_label, effective_price, on_sale)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const insertCategory = db.prepare(
    'INSERT OR IGNORE INTO product_categories (date, product_id, category, subcategory) VALUES (?, ?, ?, ?)',
  );

  const saveTx = db.transaction((date, { startedAt, finishedAt, requests, products }) => {
    for (const table of ['product_categories', 'products', 'scrapes']) {
      db.prepare(`DELETE FROM ${table} WHERE date = ?`).run(date);
    }
    const seen = new Set();
    for (const p of products) {
      const id = String(p.productId);
      if (!seen.has(id)) {
        seen.add(id);
        const onSale = p.promo != null && String(p.promo).trim() !== '';
        const effective = onSale && p.promoPrice != null ? p.promoPrice : nullable(p.price);
        insertProduct.run(
          date, id, nullable(p.sku), p.name, normalizeText(p.name), nullable(p.brand),
          nullable(p.ean), nullable(p.url), nullable(p.price), nullable(p.promo),
          nullable(p.promoPrice), nullable(p.unitPrice), nullable(p.unitLabel),
          nullable(effective), onSale ? 1 : 0,
        );
      }
      for (const c of p.categories ?? []) insertCategory.run(date, id, c.category, c.subcategory);
    }
    insertScrape.run(
      date, startedAt.toISOString(), finishedAt.toISOString(),
      finishedAt - startedAt, nullable(requests), seen.size,
    );
  });

  function buildWhere({ date, q, category, subcategory, min, max, onSale }) {
    const where = ['p.date = ?'];
    const params = [date];
    for (const word of normalizeText(q).split(' ').filter(Boolean)) {
      where.push("p.name_norm LIKE ? ESCAPE '\\'");
      params.push(`%${escapeLike(word)}%`);
    }
    if (category != null || subcategory != null) {
      let sub = 'SELECT c.product_id FROM product_categories c WHERE c.date = ?';
      params.push(date);
      if (category != null) {
        sub += ' AND c.category = ?';
        params.push(category);
      }
      if (subcategory != null) {
        sub += ' AND c.subcategory = ?';
        params.push(subcategory);
      }
      where.push(`p.product_id IN (${sub})`);
    }
    if (min != null) {
      where.push('p.effective_price >= ?');
      params.push(min);
    }
    if (max != null) {
      where.push('p.effective_price <= ?');
      params.push(max);
    }
    if (onSale != null) {
      where.push('p.on_sale = ?');
      params.push(onSale ? 1 : 0);
    }
    return { clause: where.join(' AND '), params };
  }

  return {
    saveDay(date, data) {
      saveTx(date, data);
    },

    hasDay(date) {
      return stmt('SELECT 1 FROM scrapes WHERE date = ?').get(date) !== undefined;
    },

    latestDate() {
      return stmt('SELECT MAX(date) AS d FROM scrapes').get().d;
    },

    listDays() {
      return stmt(
        'SELECT date, started_at, finished_at, product_count FROM scrapes ORDER BY date DESC',
      ).all().map((r) => ({
        date: r.date,
        startedAt: r.started_at,
        finishedAt: r.finished_at,
        productCount: r.product_count,
      }));
    },

    listCategories(date) {
      const collator = new Intl.Collator('es');
      const byName = (a, b) => collator.compare(a.name, b.name);
      const totals = stmt(
        `SELECT category AS name, COUNT(DISTINCT product_id) AS count
         FROM product_categories WHERE date = ? GROUP BY category`,
      ).all(date);
      const subs = stmt(
        `SELECT category, subcategory AS name, COUNT(*) AS count
         FROM product_categories WHERE date = ? GROUP BY category, subcategory`,
      ).all(date);
      const map = new Map(totals.map((t) => [t.name, { ...t, subcategories: [] }]));
      for (const s of subs) map.get(s.category).subcategories.push({ name: s.name, count: s.count });
      const result = [...map.values()].sort(byName);
      for (const c of result) c.subcategories.sort(byName);
      return result;
    },

    searchProducts({ date, q, category, subcategory, min, max, onSale, sort = 'name', page = 1, pageSize = 50 } = {}) {
      const order = Object.hasOwn(SORTS, sort) ? SORTS[sort] : SORTS.name;
      const size = Math.max(1, Math.floor(Number(pageSize)) || 50);
      const pageNo = Math.max(1, Math.floor(Number(page)) || 1);
      const { clause, params } = buildWhere({ date, q, category, subcategory, min, max, onSale });

      const total = stmt(`SELECT COUNT(*) AS n FROM products p WHERE ${clause}`).get(...params).n;
      if (total === 0) return { total, items: [] };

      const rows = stmt(
        `SELECT p.*, ${DISCOUNT_SQL} AS discount FROM products p WHERE ${clause}
         ORDER BY ${order} LIMIT ? OFFSET ?`,
      ).all(...params, size, (pageNo - 1) * size);
      if (rows.length === 0) return { total, items: [] };

      // One query for the whole page instead of one per item.
      const ids = rows.map((r) => r.product_id);
      const cats = stmt(
        `SELECT product_id, category, subcategory FROM product_categories
         WHERE date = ? AND product_id IN (${ids.map(() => '?').join(',')})
         ORDER BY category, subcategory`,
      ).all(date, ...ids);
      const catsById = new Map();
      for (const c of cats) {
        if (!catsById.has(c.product_id)) catsById.set(c.product_id, []);
        catsById.get(c.product_id).push({ category: c.category, subcategory: c.subcategory });
      }

      const items = rows.map((r) => ({
        productId: r.product_id,
        sku: r.sku,
        name: r.name,
        brand: r.brand,
        ean: r.ean,
        url: r.url,
        price: r.price,
        promo: r.promo,
        promoPrice: r.promo_price,
        unitPrice: r.unit_price,
        unitLabel: r.unit_label,
        effectivePrice: r.effective_price,
        onSale: r.on_sale === 1,
        categories: catsById.get(r.product_id) ?? [],
      }));
      return { total, items };
    },

    close() {
      db.close();
    },
  };
}
