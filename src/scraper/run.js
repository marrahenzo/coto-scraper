import { fetchCategories } from './categories.js';
import { scrapeTopCategory } from './products.js';
import { getRequestCount } from './http.js';

// One entry per product. The scraper emits one row per subcategory a product is listed in.
export function mergeProducts(results) {
  const products = new Map();
  for (const { category, rows } of results) {
    for (const { id, subcategory, subcategoryId, ...fields } of rows) {
      let product = products.get(id);
      if (!product) products.set(id, (product = { productId: id, ...fields, categories: [] }));
      const known = product.categories.some(
        (c) => c.category === category.name && c.subcategory === subcategory,
      );
      if (!known) product.categories.push({ category: category.name, subcategory });
    }
  }
  return [...products.values()];
}

/**
 * Scrape the whole store as it is right now.
 * `onProgress` receives { category, categoryIndex, categoryCount, pages }.
 */
export async function runScrape({ onProgress = () => {} } = {}) {
  const startedAt = new Date();
  const requestsBefore = getRequestCount();

  const categories = await fetchCategories();
  console.log(`Found ${categories.length} categories: ${categories.map((c) => c.name).join(', ')}`);

  const results = [];
  let pages = 0;
  for (const [index, category] of categories.entries()) {
    const report = () =>
      onProgress({ category: category.name, categoryIndex: index + 1, categoryCount: categories.length, pages });
    report();
    results.push(
      await scrapeTopCategory(category, () => {
        pages++;
        report();
      }),
    );
  }

  const products = mergeProducts(results);
  const finishedAt = new Date();
  const requests = getRequestCount() - requestsBefore;
  console.log(`\nDone: ${products.length} products, ${requests} requests`);
  return { startedAt, finishedAt, requests, products };
}
