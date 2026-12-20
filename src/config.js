import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const config = {
  rootDir: ROOT,
  publicDir: path.join(ROOT, 'public'),
  dbPath: process.env.COTO_DB ?? path.join(ROOT, 'data', 'coto.db'),

  // Localhost only: the app has no login.
  host: '127.0.0.1',
  port: Number(process.env.PORT ?? 3000),

  // After a failed scrape, automatic runs wait this long before trying again.
  autoRetryCooldownMs: 15 * 60 * 1000,

  // Category tree used by the site's menu.
  categoriesUrl:
    'https://www.coto.com.ar/rest/model/atg/actors/cBackOfficeActor/constructorCategories?pushSite=CotoDigital',

  // Product listing API (Constructor.io behind Coto's BFF).
  productsBaseUrl:
    'https://api.coto.com.ar/api/v1/ms-digital-sitio-bff-web/api/v1/products/categories/',
  apiKey: 'key_r6xzz4IAoTWcipni',
  clientId: 'cio-fe-web-coto-4.5.5',

  // Store 200 is the online store the website shows by default.
  storeId: '200',

  productBaseUrl: 'https://www.coto.com.ar/productos/',

  // API limits: 200 items per page max, 10,000 results max per query.
  pageSize: 200,
  maxResultsPerQuery: 10000,

  // Politeness: wait between requests, retry on errors.
  delayMs: 1000,
  jitterMs: 500,
  maxRetries: 5,
  timeoutMs: 60000,

  // Top-level menu entries that are not real product categories.
  skipTopCategories: ['Ofertas'],

  userAgent:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
};
