import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';
import { fetchCategories } from './categories.js';
import { scrapeTopCategory } from './products.js';
import { writeWorkbook } from './excel.js';
import { getRequestCount } from './http.js';

function localDate(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function main() {
  const startedAt = new Date();
  console.log(`Coto scraper - ${startedAt.toLocaleString('es-AR')}`);

  const categories = await fetchCategories();
  console.log(`Found ${categories.length} categories: ${categories.map((c) => c.name).join(', ')}`);

  const results = [];
  for (const category of categories) {
    results.push(await scrapeTopCategory(category));
  }

  await fs.mkdir(config.outputDir, { recursive: true });
  const filePath = path.join(config.outputDir, `coto_${localDate(startedAt)}.xlsx`);
  const durationMs = Date.now() - startedAt.getTime();
  await writeWorkbook(filePath, results, { startedAt, requests: getRequestCount(), durationMs });

  const total = results.reduce((n, r) => n + r.uniqueProducts, 0);
  console.log(`\nDone: ${total} products, ${getRequestCount()} requests, ${Math.round(durationMs / 1000)}s`);
  console.log(`Saved: ${filePath}`);
}

main().catch((err) => {
  console.error(`\nERROR: ${err.stack ?? err}`);
  process.exit(1);
});
