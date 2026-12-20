import { config } from '../config.js';

let requestCount = 0;
let lastRequestAt = 0;

export const getRequestCount = () => requestCount;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Keep at least delayMs (+ random jitter) between consecutive requests.
async function throttle() {
  const wait = config.delayMs + Math.random() * config.jitterMs - (Date.now() - lastRequestAt);
  if (wait > 0) await sleep(wait);
  lastRequestAt = Date.now();
}

function retryDelay(attempt, response) {
  const retryAfter = Number(response?.headers.get('retry-after'));
  if (retryAfter > 0) return retryAfter * 1000;
  return Math.min(2 ** attempt * 2000, 60000);
}

export async function getJson(url) {
  for (let attempt = 0; ; attempt++) {
    await throttle();
    requestCount++;

    let response;
    try {
      response = await fetch(url, {
        headers: {
          'User-Agent': config.userAgent,
          Accept: 'application/json',
          'Accept-Language': 'es-AR,es;q=0.9',
          Referer: 'https://www.coto.com.ar/',
          Origin: 'https://www.coto.com.ar',
        },
        signal: AbortSignal.timeout(config.timeoutMs),
      });
      if (response.ok) return await response.json();

      const retryable = response.status === 429 || response.status >= 500;
      if (!retryable || attempt >= config.maxRetries) {
        const body = await response.text().catch(() => '');
        console.error(`  ! HTTP ${response.status} for ${url}: ${body.slice(0, 200)}`);
        // Shown to the user as is.
        const hint = retryable ? 'el sitio de Coto no está disponible en este momento' : 'el sitio de Coto rechazó el pedido';
        throw new Error(`HTTP ${response.status}: ${hint}`);
      }
    } catch (err) {
      if (err.message?.startsWith('HTTP ')) throw err;
      if (attempt >= config.maxRetries) {
        throw new Error(`No se pudo conectar con el sitio de Coto (${err.message})`, { cause: err });
      }
      console.warn(`  ! request failed (${err.message}), retrying...`);
    }

    const wait = retryDelay(attempt, response);
    console.warn(`  ! status ${response?.status ?? 'error'}, waiting ${Math.round(wait / 1000)}s (attempt ${attempt + 1}/${config.maxRetries})`);
    await sleep(wait);
  }
}
