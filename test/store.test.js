import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore, normalizeText } from '../src/db/store.js';

const D1 = '2026-01-01';
const D2 = '2026-01-02';

const product = (id, extra = {}) => ({
  productId: String(id),
  sku: `sku${id}`,
  name: `Producto ${id}`,
  brand: null,
  ean: null,
  url: `https://example.test/${id}`,
  price: 100,
  promo: null,
  promoPrice: null,
  unitPrice: null,
  unitLabel: null,
  categories: [{ category: 'Almacén', subcategory: 'Varios' }],
  ...extra,
});

const day = (products, extra = {}) => ({
  startedAt: new Date('2026-01-01T10:00:00Z'),
  finishedAt: new Date('2026-01-01T10:01:00Z'),
  requests: 7,
  products,
  ...extra,
});

const names = (r) => r.items.map((i) => i.name);

function sample() {
  const store = openStore(':memory:');
  store.saveDay(D1, day([
    product(1, { name: 'Leche Entera Ilolay', price: 1000, categories: [{ category: 'Lácteos', subcategory: 'Leches' }] }),
    product(2, { name: 'Yogur Natural', price: 500, promo: '2x1', promoPrice: 250, categories: [{ category: 'Lácteos', subcategory: 'Yogures' }] }),
    product(3, { name: 'Detergente 100% Limón', price: 800, promo: '20% off', promoPrice: 640, categories: [{ category: 'Limpieza', subcategory: 'Cocina' }] }),
    product(4, { name: 'Café_molido', price: null, categories: [{ category: 'Almacén', subcategory: 'Café' }] }),
    product(5, { name: 'Jabón Líquido', price: 300, promo: 'Llevando 2', promoPrice: null, categories: [{ category: 'Limpieza', subcategory: 'Ropa' }] }),
    product(6, {
      name: 'Queso Cremoso', price: 2000, promo: '50%', promoPrice: 1000,
      categories: [{ category: 'Lácteos', subcategory: 'Quesos' }, { category: 'Almacén', subcategory: 'Quesos' }],
    }),
  ]));
  return store;
}

test('normalizeText strips accents, case and extra spaces', () => {
  assert.equal(normalizeText('  CAFÉ   Molído\tÑandú '), 'cafe molido nandu');
  assert.equal(normalizeText(null), '');
});

test('saveDay round trip', () => {
  const store = sample();
  assert.equal(store.hasDay(D1), true);
  const r = store.searchProducts({ date: D1, q: 'yogur' });
  assert.equal(r.total, 1);
  assert.deepEqual(r.items[0], {
    productId: '2', sku: 'sku2', name: 'Yogur Natural', brand: null, ean: null,
    url: 'https://example.test/2', price: 500, promo: '2x1', promoPrice: 250,
    unitPrice: null, unitLabel: null, effectivePrice: 250, onSale: true,
    categories: [{ category: 'Lácteos', subcategory: 'Yogures' }],
  });
  const days = store.listDays();
  assert.deepEqual(days, [{
    date: D1, startedAt: '2026-01-01T10:00:00.000Z', finishedAt: '2026-01-01T10:01:00.000Z', productCount: 6,
  }]);
  store.close();
});

test('effective price rules', () => {
  const store = sample();
  const byId = Object.fromEntries(store.searchProducts({ date: D1 }).items.map((i) => [i.productId, i]));
  assert.equal(byId[1].effectivePrice, 1000);
  assert.equal(byId[1].onSale, false);
  assert.equal(byId[5].onSale, true);
  assert.equal(byId[5].effectivePrice, 300); // promo without promo price
  assert.equal(byId[4].effectivePrice, null);
  store.close();
});

test('overwrite replaces the day and leaves others alone', () => {
  const store = openStore(':memory:');
  store.saveDay(D1, day([product(1), product(2)]));
  store.saveDay(D2, day([product(9)]));
  store.saveDay(D1, day([product(3, { categories: [{ category: 'Nueva', subcategory: 'X' }] })]));
  assert.deepEqual(store.searchProducts({ date: D1 }).items.map((i) => i.productId), ['3']);
  assert.deepEqual(store.listCategories(D1).map((c) => c.name), ['Nueva']);
  assert.equal(store.searchProducts({ date: D2 }).total, 1);
  assert.deepEqual(store.listDays().map((d) => [d.date, d.productCount]), [[D2, 1], [D1, 1]]);
  store.close();
});

test('a failure midway keeps the old data', () => {
  const store = openStore(':memory:');
  store.saveDay(D1, day([product(1), product(2)]));
  assert.throws(() => store.saveDay(D1, day([product(3), product(4, { price: {} }), product(5)])));
  assert.deepEqual(store.searchProducts({ date: D1 }).items.map((i) => i.productId), ['1', '2']);
  assert.equal(store.listDays()[0].productCount, 2);
  assert.equal(store.listCategories(D1)[0].count, 2);
  // a failed first save leaves nothing behind
  assert.throws(() => store.saveDay(D2, day([product(1, { name: undefined })])));
  assert.equal(store.hasDay(D2), false);
  assert.equal(store.searchProducts({ date: D2 }).total, 0);
  store.close();
});

test('filters alone and combined', () => {
  const store = sample();
  const ids = (f) => store.searchProducts({ date: D1, ...f }).items.map((i) => i.productId).sort();
  assert.deepEqual(ids({ onSale: true }), ['2', '3', '5', '6']);
  assert.deepEqual(ids({ onSale: false }), ['1', '4']);
  assert.deepEqual(ids({ category: 'Limpieza' }), ['3', '5']);
  assert.deepEqual(ids({ subcategory: 'Quesos' }), ['6']);
  assert.deepEqual(ids({ min: 500 }), ['1', '3', '6']); // inclusive, effective price
  assert.deepEqual(ids({ max: 300 }), ['2', '5']);
  assert.deepEqual(ids({ min: 300, max: 640 }), ['3', '5']);
  assert.deepEqual(ids({ q: 'leche', category: 'Lácteos' }), ['1']);
  assert.deepEqual(ids({ category: 'Lácteos', onSale: true, max: 300 }), ['2']);
  assert.deepEqual(ids({ category: 'Limpieza', onSale: false }), []);
  store.close();
});

test('search is accent/case insensitive and any-order by word', () => {
  const store = sample();
  const q = (s) => names(store.searchProducts({ date: D1, q: s }));
  assert.deepEqual(q('JABON'), ['Jabón Líquido']);
  assert.deepEqual(q('liquido jabon'), ['Jabón Líquido']);
  assert.deepEqual(q('  limon   detergente '), ['Detergente 100% Limón']);
  assert.deepEqual(q('leche zzz'), []);
  assert.equal(q('').length, 6);
  store.close();
});

test('literal % and _ in search', () => {
  const store = sample();
  const q = (s) => names(store.searchProducts({ date: D1, q: s }));
  assert.deepEqual(q('100%'), ['Detergente 100% Limón']);
  assert.deepEqual(q('%'), ['Detergente 100% Limón']);
  assert.deepEqual(q('_'), ['Café_molido']);
  assert.deepEqual(q('e_m'), ['Café_molido']);
  assert.deepEqual(q('fe_'), ['Café_molido']);
  assert.deepEqual(q('\\'), []);
  store.close();
});

test('category + subcategory must match the same entry', () => {
  const store = sample();
  const ids = (f) => store.searchProducts({ date: D1, ...f }).items.map((i) => i.productId);
  assert.deepEqual(ids({ category: 'Lácteos', subcategory: 'Quesos' }), ['6']);
  assert.deepEqual(ids({ category: 'Almacén', subcategory: 'Quesos' }), ['6']);
  // product 6 has Lácteos and Quesos in different entries only if they were mixed up
  assert.deepEqual(ids({ category: 'Limpieza', subcategory: 'Quesos' }), []);
  assert.deepEqual(ids({ category: 'Almacén', subcategory: 'Leches' }), []);
  store.close();
});

test('mixed entries do not match across categories', () => {
  const store = openStore(':memory:');
  store.saveDay(D1, day([product(1, {
    categories: [{ category: 'A', subcategory: 'x' }, { category: 'B', subcategory: 'y' }],
  })]));
  assert.equal(store.searchProducts({ date: D1, category: 'A', subcategory: 'y' }).total, 0);
  assert.equal(store.searchProducts({ date: D1, category: 'B', subcategory: 'x' }).total, 0);
  assert.equal(store.searchProducts({ date: D1, category: 'B', subcategory: 'y' }).total, 1);
  store.close();
});

test('multi-category product is returned and counted once', () => {
  const store = sample();
  const all = store.searchProducts({ date: D1 });
  assert.equal(all.total, 6);
  assert.equal(all.items.length, 6);
  const q = store.searchProducts({ date: D1, q: 'queso' });
  assert.equal(q.total, 1);
  assert.deepEqual(q.items[0].categories, [
    { category: 'Almacén', subcategory: 'Quesos' },
    { category: 'Lácteos', subcategory: 'Quesos' },
  ]);
  const sub = store.searchProducts({ date: D1, subcategory: 'Quesos' });
  assert.equal(sub.total, 1);
  assert.equal(store.listDays()[0].productCount, 6);
  store.close();
});

test('sorts', () => {
  const store = sample();
  const s = (sort) => names(store.searchProducts({ date: D1, sort }));
  assert.deepEqual(s(undefined), [
    'Café_molido', 'Detergente 100% Limón', 'Jabón Líquido', 'Leche Entera Ilolay', 'Queso Cremoso', 'Yogur Natural',
  ]);
  assert.deepEqual(s('name'), s(undefined));
  // effective prices: Yogur 250, Jabón 300, Detergente 640, Queso 1000, Leche 1000, Café null
  assert.deepEqual(s('price_asc'), [
    'Yogur Natural', 'Jabón Líquido', 'Detergente 100% Limón', 'Leche Entera Ilolay', 'Queso Cremoso', 'Café_molido',
  ]);
  assert.deepEqual(s('price_desc'), [
    'Leche Entera Ilolay', 'Queso Cremoso', 'Detergente 100% Limón', 'Jabón Líquido', 'Yogur Natural', 'Café_molido',
  ]);
  // discounts: Queso 50%, Yogur 50%, Detergente 20%; the rest have none
  assert.deepEqual(s('discount_desc'), [
    'Queso Cremoso', 'Yogur Natural', 'Detergente 100% Limón', 'Café_molido', 'Jabón Líquido', 'Leche Entera Ilolay',
  ]);
  assert.deepEqual(s('bogus; DROP TABLE products'), s('name'));
  assert.equal(store.searchProducts({ date: D1 }).total, 6);
  store.close();
});

test('pagination is stable and complete', () => {
  const store = openStore(':memory:');
  // many equal names and prices force the tie-breakers
  const products = Array.from({ length: 103 }, (_, i) => product(i + 1, { name: 'Igual', price: i % 2 ? 10 : 20 }));
  store.saveDay(D1, day(products));
  for (const sort of ['name', 'price_asc', 'price_desc', 'discount_desc']) {
    const seen = [];
    let total;
    for (let page = 1; page <= 5; page++) {
      const r = store.searchProducts({ date: D1, sort, page, pageSize: 25 });
      total = r.total;
      assert.equal(r.items.length, page === 5 ? 3 : 25);
      seen.push(...r.items.map((i) => i.productId));
    }
    assert.equal(total, 103);
    assert.equal(new Set(seen).size, 103, sort);
    const again = [];
    for (let page = 1; page <= 5; page++) {
      again.push(...store.searchProducts({ date: D1, sort, page, pageSize: 25 }).items.map((i) => i.productId));
    }
    assert.deepEqual(again, seen);
  }
  assert.deepEqual(store.searchProducts({ date: D1, page: 6, pageSize: 25 }), { total: 103, items: [] });
  assert.equal(store.searchProducts({ date: D1 }).items.length, 50);
  store.close();
});

test('empty and missing days', () => {
  const store = openStore(':memory:');
  assert.equal(store.hasDay(D1), false);
  assert.equal(store.latestDate(), null);
  assert.deepEqual(store.listDays(), []);
  assert.deepEqual(store.listCategories(D1), []);
  assert.deepEqual(store.searchProducts({ date: D1 }), { total: 0, items: [] });
  store.saveDay(D1, day([]));
  assert.equal(store.hasDay(D1), true);
  assert.equal(store.listDays()[0].productCount, 0);
  assert.deepEqual(store.searchProducts({ date: D1, q: 'x' }), { total: 0, items: [] });
  store.close();
});

test('listDays, latestDate, hasDay', () => {
  const store = openStore(':memory:');
  store.saveDay(D2, day([product(1)]));
  store.saveDay(D1, day([product(1), product(2)]));
  store.saveDay('2025-12-31', day([]));
  assert.equal(store.latestDate(), D2);
  assert.deepEqual(store.listDays().map((d) => d.date), [D2, D1, '2025-12-31']);
  assert.equal(store.hasDay(D1), true);
  assert.equal(store.hasDay('2030-01-01'), false);
  store.close();
});

test('listCategories counts distinct products with Spanish ordering', () => {
  const store = openStore(':memory:');
  store.saveDay(D1, day([
    product(1, { categories: [{ category: 'Lácteos', subcategory: 'Leches' }, { category: 'Lácteos', subcategory: 'Quesos' }] }),
    product(2, { categories: [{ category: 'Lácteos', subcategory: 'Quesos' }] }),
    product(3, { categories: [{ category: 'Almacén', subcategory: 'Quesos' }, { category: 'Almacén', subcategory: 'Quesos' }] }),
    product(4, { categories: [{ category: 'Ñoquis', subcategory: 'a' }, { category: 'Zeta', subcategory: 'b' }] }),
    product(5, { categories: [{ category: 'Lácteos', subcategory: 'Ñandú' }, { category: 'Lácteos', subcategory: 'Óleo' }, { category: 'Lácteos', subcategory: 'Ovo' }] }),
  ]));
  const cats = store.listCategories(D1);
  assert.deepEqual(cats.map((c) => [c.name, c.count]), [['Almacén', 1], ['Lácteos', 3], ['Ñoquis', 1], ['Zeta', 1]]);
  assert.deepEqual(cats[1].subcategories, [
    { name: 'Leches', count: 1 }, { name: 'Ñandú', count: 1 }, { name: 'Óleo', count: 1 }, { name: 'Ovo', count: 1 }, { name: 'Quesos', count: 2 },
  ]);
  assert.deepEqual(store.listCategories('2000-01-01'), []);
  store.close();
});
