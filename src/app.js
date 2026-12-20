import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { localDate } from './dates.js';

const date = { type: 'string', format: 'date' };
const text = { type: 'string', maxLength: 200 };

const productsQuery = {
  type: 'object',
  required: ['date'],
  properties: {
    date,
    q: text,
    category: text,
    subcategory: text,
    min: { type: 'number', minimum: 0 },
    max: { type: 'number', minimum: 0 },
    onSale: { type: 'boolean' },
    sort: { enum: ['name', 'price_asc', 'price_desc', 'discount_desc'], default: 'name' },
    page: { type: 'integer', minimum: 1, maximum: 100000, default: 1 },
    pageSize: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
  },
};

const scrapeBody = {
  type: 'object',
  required: ['auto'],
  properties: { auto: { type: 'boolean' } },
};

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

function isLocal(url) {
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function buildApp({ store, scraper, publicDir, now = () => new Date(), logger = false }) {
  const app = Fastify({ logger });

  // The app has no login, so refuse requests that another website could make through
  // the user's browser: a foreign Host (DNS rebinding) or a foreign Origin.
  app.addHook('onRequest', async (request, reply) => {
    const { host, origin } = request.headers;
    if (!isLocal(`http://${host}`) || (origin !== undefined && !isLocal(origin))) {
      return reply.code(403).send({ statusCode: 403, error: 'Forbidden', message: 'Local access only' });
    }
  });

  const status = () => {
    const today = localDate(now());
    return {
      today,
      hasToday: store.hasDay(today),
      latestDate: store.latestDate(),
      scraper: scraper.getStatus(),
    };
  };

  app.get('/api/status', async () => status());

  app.post('/api/scrape', { schema: { body: scrapeBody } }, async (request) => {
    const started = request.body.auto ? scraper.startIfNeeded() : scraper.start();
    return { started, ...status() };
  });

  app.get('/api/dates', async () => store.listDays());

  app.get(
    '/api/categories',
    { schema: { querystring: { type: 'object', required: ['date'], properties: { date } } } },
    async ({ query }) => ({ hasData: store.hasDay(query.date), categories: store.listCategories(query.date) }),
  );

  app.get('/api/products', { schema: { querystring: productsQuery } }, async ({ query }) => {
    const { page, pageSize } = query;
    if (!store.hasDay(query.date)) return { hasData: false, total: 0, page, pageSize, items: [] };
    return { hasData: true, page, pageSize, ...store.searchProducts(query) };
  });

  if (publicDir) app.register(fastifyStatic, { root: publicDir });

  return app;
}
