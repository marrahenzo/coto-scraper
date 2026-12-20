import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { openStore } from '../src/db/store.js';
import { createScrapeManager } from '../src/scraper/manager.js';

const TODAY = '2026-12-19';
const now = () => new Date(2026, 11, 19, 10, 0);

const product = (id, over = {}) => ({
  productId: id, sku: id, name: `Producto ${id}`, brand: null, ean: null, url: null,
  price: 100, promo: null, promoPrice: null, unitPrice: null, unitLabel: null,
  categories: [{ category: 'Almacén', subcategory: 'Golosinas' }], ...over,
});
const day = (products) => ({ startedAt: now(), finishedAt: now(), requests: 1, products });

function setup(t, scrape = async () => day([product('new')])) {
  const store = openStore(':memory:');
  const scraper = createScrapeManager({ store, scrape, cooldownMs: 1000, now });
  const app = buildApp({ store, scraper, now });
  t.after(async () => {
    await scraper.whenIdle();
    await app.close();
    store.close();
  });
  const get = async (url) => (await app.inject(url)).json();
  const scrapeNow = (auto, headers) =>
    app.inject({ method: 'POST', url: '/api/scrape', payload: { auto }, headers });
  return { store, scraper, app, get, scrapeNow };
}

test('day without data', async (t) => {
  const { get } = setup(t);
  assert.deepEqual(await get('/api/products?date=2026-01-01'), {
    hasData: false, total: 0, page: 1, pageSize: 50, items: [],
  });
  assert.deepEqual(await get('/api/categories?date=2026-01-01'), { hasData: false, categories: [] });
  assert.equal((await get('/api/status')).latestDate, null);
});

test('automatic scrape fills today once and old days stay', async (t) => {
  const { store, scraper, get, scrapeNow } = setup(t);
  store.saveDay('2026-12-18', day([product('old')]));

  const started = (await scrapeNow(true)).json();
  assert.equal(started.started, true);
  assert.equal(started.scraper.state, 'running');
  assert.equal(started.latestDate, '2026-12-18');
  await scraper.whenIdle();

  const status = await get('/api/status');
  assert.equal(status.scraper.state, 'done');
  assert.equal(status.hasToday, true);
  assert.equal(status.latestDate, TODAY);
  assert.equal((await scrapeNow(true)).json().started, false);
  assert.deepEqual((await get('/api/dates')).map((d) => d.date), [TODAY, '2026-12-18']);
  assert.equal((await get('/api/products?date=2026-12-18')).items[0].productId, 'old');
});

test('forced scrape overwrites today completely', async (t) => {
  const { store, scraper, get, scrapeNow } = setup(t);
  store.saveDay(TODAY, day([product('a'), product('b')]));
  assert.equal((await scrapeNow(false)).json().started, true);
  await scraper.whenIdle();
  const { total, items } = await get(`/api/products?date=${TODAY}`);
  assert.equal(total, 1);
  assert.equal(items[0].productId, 'new');
});

test('filters arrive at the store with the right types', async (t) => {
  const { store, get } = setup(t);
  store.saveDay(TODAY, day([
    product('1', { name: 'Café', price: 100, promo: '30%Dto', promoPrice: 70 }),
    product('2', { name: 'Café molido', price: 90 }),
    product('3', { name: 'Té', price: 70 }),
  ]));
  const ids = async (query) =>
    (await get(`/api/products?date=${TODAY}&${query}`)).items.map((i) => i.productId);
  assert.deepEqual(await ids('q=cafe'), ['1', '2']);
  assert.deepEqual(await ids('onSale=true'), ['1']);
  assert.deepEqual(await ids('onSale=false'), ['2', '3']);
  assert.deepEqual(await ids('min=70&max=70&sort=price_asc'), ['1', '3']);
  assert.deepEqual(await ids('q=cafe&max=80&category=Almac%C3%A9n'), ['1']);
  assert.deepEqual(await ids('page=2&pageSize=2'), ['3']);
});

test('rejects invalid input', async (t) => {
  const { app } = setup(t);
  for (const url of [
    '/api/products',
    '/api/products?date=2026-13-40',
    `/api/products?date=${TODAY}&sort=evil`,
    `/api/products?date=${TODAY}&min=abc`,
    `/api/products?date=${TODAY}&pageSize=100000`,
  ]) {
    assert.equal((await app.inject(url)).statusCode, 400, url);
  }
});

test('refuses other sites', async (t) => {
  const { app, scraper, scrapeNow } = setup(t);
  assert.equal((await scrapeNow(false, { origin: 'https://evil.example' })).statusCode, 403);
  assert.equal((await app.inject({ url: '/api/status', headers: { host: 'evil.example' } })).statusCode, 403);
  assert.equal(scraper.getStatus().state, 'idle');
  assert.equal((await scrapeNow(false, { origin: 'http://localhost:3000' })).statusCode, 200);
});
