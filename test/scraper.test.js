import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';
import { runScrape } from '../src/scraper/run.js';

Object.assign(config, { delayMs: 0, jitterMs: 0, pageSize: 2, maxResultsPerQuery: 5, maxRetries: 1 });
console.log = console.warn = console.error = () => {};

// Category A has 3 products (2 pages). B has 6, over the 5 result cap, so it is read by subcategory.
const groups = (top, ...subs) =>
  subs.map((id) => ({ group_id: id, display_name: ` ${id} `, path_list: [{ id: 'root' }, { id: top }] }));
const result = (id, top, subs, extra = {}) => ({
  value: `Ñoquis ${id}`,
  data: { id, sku_plu: id, url: `_/R-${id}`, groups: groups(top, ...subs), price: [{ store: '200', listPrice: 1000, formatPrice: 500 }], product_format: 'Kilo', ...extra },
});
const A = [
  result('1', 'A', ['a1', 'a2'], { discounts: [{ discountText: '2x1', takingText: 'Llevando 2', discountPrice: '$1,500.50' }] }),
  result('2', 'A', ['a1']),
  result('3', 'A', []),
];
const b1 = ['4', '5', '6'].map((id) => result(id, 'B', ['b1']));
const b2 = ['7', '8', '9'].map((id) => result(id, 'B', ['b2']));
const LISTS = { A, B: [...b1, ...b2], b1, b2 };

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

function fakeCoto(input) {
  const url = new URL(input);
  if (String(input) === config.categoriesUrl) {
    const top = (id, subs) => ({ topLevelCategory: { categoryId: id, displayName: id, subCategories: subs.map((s) => ({ categoryId: s, displayName: s })) } });
    return json({ output: [top('Ofertas', []), top('A', ['a1', 'a2']), top('B', ['b1', 'b2'])] });
  }
  const id = url.pathname.split('/').pop();
  const page = Number(url.searchParams.get('page'));
  const children = id === 'B' ? [['b1', 3], ['b2', 3]].map(([c, count]) => ({ group_id: c, display_name: c, count })) : [];
  return json({
    response: {
      results: LISTS[id].slice((page - 1) * 2, page * 2),
      total_num_results: LISTS[id].length,
      groups: [{ children }],
    },
  });
}

test('collects every product once, across pages and the result cap', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => fakeCoto(url));
  const progress = [];
  const { products, requests } = await runScrape({ onProgress: (p) => progress.push(p) });

  assert.deepEqual(products.map((p) => p.productId).sort(), ['1', '2', '3', '4', '5', '6', '7', '8', '9']);
  assert.deepEqual(products.find((p) => p.productId === '1'), {
    productId: '1', name: 'Ñoquis 1', price: 1000, promo: '2x1 – Llevando 2', promoPrice: 1500.5,
    unitPrice: 500, unitLabel: '1 Kilo', brand: null, ean: null, sku: '1',
    url: 'https://www.coto.com.ar/productos/noquis-1-/_/R-1',
    categories: [{ category: 'A', subcategory: 'a1' }, { category: 'A', subcategory: 'a2' }],
  });
  assert.deepEqual(products.find((p) => p.productId === '3').categories, [{ category: 'A', subcategory: 'Sin subcategoría' }]);
  assert.deepEqual(progress.at(-1), { category: 'B', categoryIndex: 2, categoryCount: 2, pages: requests - 1 });
});

test('fails with a readable message when the site is down', async (t) => {
  t.mock.method(globalThis, 'setTimeout', (fn) => queueMicrotask(fn));
  t.mock.method(globalThis, 'fetch', async () => new Response('<html>down</html>', { status: 503 }));
  await assert.rejects(runScrape(), /^Error: HTTP 503: el sitio de Coto no está disponible/);
  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('fetch failed'); });
  await assert.rejects(runScrape(), /No se pudo conectar con el sitio de Coto/);
});
