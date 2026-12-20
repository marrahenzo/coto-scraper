import test from 'node:test';
import assert from 'node:assert/strict';
import { createScrapeManager } from '../src/scraper/manager.js';
import { mergeProducts } from '../src/scraper/run.js';

const COOLDOWN = 15 * 60 * 1000;

function setup(scrape) {
  const days = new Map();
  const clock = { now: new Date(2026, 11, 19, 10, 0) };
  let runs = 0;
  const manager = createScrapeManager({
    store: { hasDay: (d) => days.has(d), saveDay: (d, r) => days.set(d, r.products) },
    scrape: (options) => {
      runs++;
      return scrape(options, clock);
    },
    cooldownMs: COOLDOWN,
    now: () => clock.now,
  });
  return { manager, days, clock, runs: () => runs };
}

const ok = async () => ({ products: [{ productId: '1' }] });

test('saves the scrape under the current date', async () => {
  const { manager, days } = setup(ok);
  assert.equal(manager.start(), true);
  assert.equal(manager.getStatus().state, 'running');
  await manager.whenIdle();
  assert.equal(manager.getStatus().state, 'done');
  assert.deepEqual([...days.keys()], ['2026-12-19']);
});

test('only one scrape runs at a time', async () => {
  const { manager, runs } = setup(ok);
  assert.equal(manager.start(), true);
  assert.equal(manager.start(), false);
  assert.equal(manager.startIfNeeded(), false);
  await manager.whenIdle();
  assert.equal(runs(), 1);
});

test('a scrape crossing midnight belongs to the day it started', async () => {
  const { manager, days, clock } = setup(async (_, c) => {
    c.now = new Date(2026, 11, 20, 0, 3);
    return ok();
  });
  clock.now = new Date(2026, 11, 19, 23, 58);
  manager.start();
  await manager.whenIdle();
  assert.deepEqual([...days.keys()], ['2026-12-19']);
  // The new day still has no data, so the next page open scrapes again.
  assert.equal(manager.startIfNeeded(), true);
  await manager.whenIdle();
});

test('automatic start is skipped when today is stored, forced start is not', async () => {
  const { manager, days, runs } = setup(ok);
  days.set('2026-12-19', ['old']);
  assert.equal(manager.startIfNeeded(), false);
  assert.equal(manager.start(), true);
  await manager.whenIdle();
  assert.equal(runs(), 1);
  assert.deepEqual(days.get('2026-12-19'), [{ productId: '1' }]);
});

for (const [name, scrape, message] of [
  ['failed', async () => { throw new Error('boom'); }, /boom/],
  ['empty', async () => ({ products: [] }), /no devolvió productos/],
]) {
  test(`${name} scrape keeps stored data and cools down automatic retries`, async () => {
    const { manager, days, clock } = setup(scrape);
    days.set('2026-12-19', ['old']);
    manager.start();
    await manager.whenIdle();
    assert.equal(manager.getStatus().state, 'error');
    assert.match(manager.getStatus().error, message);
    assert.deepEqual(days.get('2026-12-19'), ['old']);

    days.clear();
    assert.equal(manager.startIfNeeded(), false);
    assert.equal(manager.start(), true);
    await manager.whenIdle();
    clock.now = new Date(clock.now.getTime() + COOLDOWN);
    assert.equal(manager.startIfNeeded(), true);
    await manager.whenIdle();
  });
}

test('reports progress while running', async () => {
  const { manager } = setup(async ({ onProgress }) => {
    onProgress({ category: 'Bebidas', categoryIndex: 2, categoryCount: 10, pages: 7 });
    assert.equal(manager.getStatus().progress?.pages, 7);
    return ok();
  });
  // Let start() return before the scrape body reads the manager.
  manager.start();
  await manager.whenIdle();
  assert.equal(manager.getStatus().state, 'done');
  assert.equal(manager.getStatus().progress, null);
});

test('mergeProducts keeps one product with all its categories', () => {
  const row = (id, subcategory) => ({ id, subcategory, subcategoryId: 'x', name: `P${id}`, price: 10 });
  const merged = mergeProducts([
    { category: { name: 'A' }, rows: [row('1', 'a1'), row('1', 'a2'), row('2', 'a1')] },
    { category: { name: 'B' }, rows: [row('1', 'b1')] },
  ]);
  assert.deepEqual(merged, [
    { productId: '1', name: 'P1', price: 10, categories: [
      { category: 'A', subcategory: 'a1' }, { category: 'A', subcategory: 'a2' }, { category: 'B', subcategory: 'b1' },
    ] },
    { productId: '2', name: 'P2', price: 10, categories: [{ category: 'A', subcategory: 'a1' }] },
  ]);
});
