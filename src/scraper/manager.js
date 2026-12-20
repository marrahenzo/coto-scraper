import { localDate } from '../dates.js';

/**
 * Owns the single background scrape and its status.
 * `scrape({ onProgress })` resolves to { startedAt, finishedAt, requests, products }.
 */
export function createScrapeManager({ store, scrape, cooldownMs, now = () => new Date() }) {
  let status = { state: 'idle', date: null, startedAt: null, finishedAt: null, progress: null, error: null };
  let current = null;

  async function run(date) {
    try {
      const result = await scrape({
        onProgress: (progress) => {
          status = { ...status, progress };
        },
      });
      // An empty result means the site changed or misbehaved; never replace good data with it.
      if (!result.products.length) throw new Error('El sitio no devolvió productos');
      store.saveDay(date, result);
      status = { ...status, state: 'done', finishedAt: now().toISOString(), progress: null };
    } catch (err) {
      console.error(`Scrape failed: ${err.stack ?? err}`);
      status = {
        ...status,
        state: 'error',
        finishedAt: now().toISOString(),
        progress: null,
        error: err.message ?? String(err),
      };
    } finally {
      current = null;
    }
  }

  // Data always belongs to the day the scrape started, even if it ends after midnight.
  // Returns false if a scrape was already running.
  function start() {
    if (current) return false;
    const startedAt = now();
    const date = localDate(startedAt);
    status = { state: 'running', date, startedAt: startedAt.toISOString(), finishedAt: null, progress: null, error: null };
    current = run(date);
    return true;
  }

  function startIfNeeded() {
    if (current || store.hasDay(localDate(now()))) return false;
    const coolingDown = status.state === 'error' && now() - new Date(status.finishedAt) < cooldownMs;
    return coolingDown ? false : start();
  }

  return {
    start,
    startIfNeeded,
    getStatus: () => status,
    // Resolves when the running scrape (if any) has ended; never rejects.
    whenIdle: () => current ?? Promise.resolve(),
  };
}
