import { spawn } from 'node:child_process';
import { config } from './config.js';
import { buildApp } from './app.js';
import { openStore } from './db/store.js';
import { createScrapeManager } from './scraper/manager.js';
import { runScrape } from './scraper/run.js';

const url = `http://localhost:${config.port}`;

// Set by ejecutar.bat.
function openBrowser() {
  if (process.env.COTO_OPEN !== '1' || process.platform !== 'win32') return;
  spawn('explorer.exe', [url], { detached: true, stdio: 'ignore' })
    .on('error', () => {})
    .unref();
}

const store = openStore(config.dbPath);
const scraper = createScrapeManager({ store, scrape: runScrape, cooldownMs: config.autoRetryCooldownMs });
const app = buildApp({ store, scraper, publicDir: config.publicDir });

try {
  await app.listen({ host: config.host, port: config.port });
} catch (err) {
  if (err.code !== 'EADDRINUSE') throw err;
  console.error(`El puerto ${config.port} ya esta en uso. Si la app ya esta abierta, entra a ${url}`);
  openBrowser();
  process.exit(1);
}

console.log(`Coto precios: ${url}`);
// Only after owning the port, so a second copy of the app never scrapes too.
if (scraper.startIfNeeded()) console.log('No hay datos de hoy: descargando en segundo plano...');
openBrowser();

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await app.close();
    store.close();
    process.exit(0);
  });
}
