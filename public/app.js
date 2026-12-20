'use strict';

/* Coto price browser. Plain JS, no dependencies. */

const PAGE_SIZE = 50;
const POLL_MS = 3000;
const DEBOUNCE_MS = 350;
const DEFAULT_SORT = 'name';
const DEFAULT_VIEW = 'sale';

const money = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' });
const percent = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
const longDate = new Intl.DateTimeFormat('es-AR', { dateStyle: 'long' });

const $ = (id) => document.getElementById(id);

/* ---------- State ---------- */

// Everything here that is also in the URL: view, date, filters, sort, page.
const state = {
  view: DEFAULT_VIEW,
  date: null,
  q: '',
  category: '',
  subcategory: '',
  min: '',
  max: '',
  onlySale: false,
  sort: DEFAULT_SORT,
  page: 1,
};

const app = {
  status: null,
  dates: [],
  categories: [],
  listAbort: null,
  catAbort: null,
  pollTimer: null,
  debounceTimer: null,
  finishedPrompt: false, // a run finished while this page was open
  notice: '',            // transient API error shown in the banner area
  lastResult: null,      // last products response, to re-render pager
};

/* ---------- Helpers ---------- */

function el(tag, props, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(child);
  }
  return node;
}

function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function isIsoDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = parseIsoDate(s);
  return formatIsoDate(d) === s;
}

// Local-time parsing; never new Date('YYYY-MM-DD') (that is UTC).
function parseIsoDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function formatIsoDate(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function prettyDate(s) {
  return s && isIsoDate(s) ? longDate.format(parseIsoDate(s)) : '';
}

function safeHttpUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function errorMessage(err) {
  return err && err.message ? err.message : 'Error desconocido.';
}

async function api(path, { method = 'GET', body, signal } = {}) {
  const init = { method, signal, headers: { Accept: 'application/json' } };
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(path, init);
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new Error('No se pudo conectar con el servidor.');
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    // non-JSON body; handled below
  }
  if (!res.ok) {
    const msg = data && data.message ? data.message : `El servidor respondió con error ${res.status}.`;
    throw new Error(msg);
  }
  if (data === null) throw new Error('Respuesta inválida del servidor.');
  return data;
}

/* ---------- URL <-> state ---------- */

function readUrl() {
  const p = new URLSearchParams(location.search);
  state.view = p.get('view') === 'all' ? 'all' : DEFAULT_VIEW;
  const date = p.get('date');
  state.date = isIsoDate(date) ? date : null;
  state.q = p.get('q') || '';
  state.category = p.get('category') || '';
  state.subcategory = state.category ? p.get('subcategory') || '' : '';
  state.min = p.get('min') || '';
  state.max = p.get('max') || '';
  state.onlySale = p.get('onSale') === 'true';
  const sort = p.get('sort');
  state.sort = ['name', 'price_asc', 'price_desc', 'discount_desc'].includes(sort) ? sort : DEFAULT_SORT;
  const page = parseInt(p.get('page'), 10);
  state.page = page > 0 ? page : 1;
}

function buildQuery() {
  const p = new URLSearchParams();
  if (state.view !== DEFAULT_VIEW) p.set('view', state.view);
  if (state.date) p.set('date', state.date);
  if (state.q) p.set('q', state.q);
  if (state.category) p.set('category', state.category);
  if (state.subcategory) p.set('subcategory', state.subcategory);
  if (state.min !== '') p.set('min', state.min);
  if (state.max !== '') p.set('max', state.max);
  if (state.view === 'all' && state.onlySale) p.set('onSale', 'true');
  if (state.sort !== DEFAULT_SORT) p.set('sort', state.sort);
  if (state.page > 1) p.set('page', String(state.page));
  return p;
}

function writeUrl(push) {
  const qs = buildQuery().toString();
  const url = location.pathname + (qs ? `?${qs}` : '');
  if (url === location.pathname + location.search) return;
  history[push ? 'pushState' : 'replaceState'](null, '', url);
}

/* ---------- Scraper status ---------- */

function scraperState() {
  return app.status ? app.status.scraper.state : 'idle';
}

function applyStatus(status) {
  const prev = scraperState();
  app.status = status;
  const now = scraperState();

  if (prev === 'running' && now === 'done') {
    app.finishedPrompt = true;
    loadDates();
  }
  if (now === 'running') app.finishedPrompt = false;

  $('date-input').max = status.today;
  renderBanner();
  renderRefetch();
  updatePolling();
  // The empty state may mention a running scrape.
  if (app.lastResult && app.lastResult.hasData === false) renderResults(app.lastResult);
}

function updatePolling() {
  const running = scraperState() === 'running';
  if (running && !app.pollTimer) {
    app.pollTimer = setInterval(pollStatus, POLL_MS);
  } else if (!running && app.pollTimer) {
    clearInterval(app.pollTimer);
    app.pollTimer = null;
  }
}

async function pollStatus() {
  try {
    const status = await api('/api/status');
    app.notice = '';
    applyStatus(status);
  } catch (err) {
    app.notice = `No se pudo consultar el estado del scraper: ${errorMessage(err)}`;
    renderBanner();
  }
}

async function requestScrape(auto) {
  app.notice = '';
  try {
    applyStatus(await api('/api/scrape', { method: 'POST', body: { auto } }));
  } catch (err) {
    app.notice = `No se pudo iniciar la descarga: ${errorMessage(err)}`;
    renderBanner();
  }
}

async function onRefetchClick() {
  // The page may have been open for hours: check again whether today is stored.
  await pollStatus();
  if (scraperState() === 'running') return;
  if (app.status && app.status.hasToday) {
    // Esc keeps the previous returnValue, so an old "ok" must not survive.
    $('confirm-dialog').returnValue = '';
    $('confirm-dialog').showModal();
  } else {
    requestScrape(false);
  }
}

/* ---------- Banner ---------- */

function renderBanner() {
  const box = $('banner');
  clear(box);
  if (app.notice) box.append(noticeBanner(app.notice));
  if (!app.status) return;

  const sc = app.status.scraper;
  if (sc.state === 'running') box.append(runningBanner(sc));
  else if (sc.state === 'error') box.append(errorBanner(sc));
  else if (sc.state === 'done' && app.finishedPrompt) box.append(doneBanner());
}

function noticeBanner(message) {
  return el('div', { class: 'banner is-error' }, el('p', { text: message }));
}

function runningBanner(sc) {
  const pr = sc.progress;
  let detail = 'Iniciando…';
  if (pr) {
    const pages = isNum(pr.pages) ? `, ${pr.pages} páginas leídas` : '';
    const name = pr.category ? ` (${pr.category})` : '';
    detail = `Categoría ${pr.categoryIndex} de ${pr.categoryCount}${name}${pages}.`;
  }
  const hasData = app.lastResult && app.lastResult.hasData;
  const shown = hasData ? `Mientras tanto se muestran los datos del ${prettyDate(state.date)}.` : null;
  return el('div', { class: 'banner' },
    el('p', { class: 'banner-title', text: 'Descargando precios de hoy en segundo plano.' }),
    el('p', { text: detail }),
    shown && el('p', { text: shown }),
  );
}

function errorBanner(sc) {
  return el('div', { class: 'banner is-error' },
    el('p', { class: 'banner-title', text: 'La descarga de precios falló.' }),
    el('p', { text: sc.error || 'Error desconocido.' }),
    el('div', { class: 'banner-actions' },
      el('button', { type: 'button', class: 'btn btn-small', text: 'Reintentar', onclick: onRefetchClick }),
    ),
  );
}

function doneBanner() {
  const target = app.status.today;
  const alreadyShown = state.date === target;
  return el('div', { class: 'banner is-done' },
    el('p', { class: 'banner-title', text: 'Ya están los datos de hoy.' }),
    el('div', { class: 'banner-actions' },
      el('button', {
        type: 'button', class: 'btn btn-primary btn-small',
        text: alreadyShown ? 'Actualizar el listado' : 'Ver los datos de hoy',
        onclick: () => {
          app.finishedPrompt = false;
          renderBanner();
          if (alreadyShown) refreshAll(); else setDate(target, true);
        },
      }),
      el('button', {
        type: 'button', class: 'btn btn-small', text: 'Cerrar',
        onclick: () => { app.finishedPrompt = false; renderBanner(); },
      }),
    ),
  );
}

function renderRefetch() {
  const running = scraperState() === 'running';
  $('refetch-btn').disabled = running;
  const today = app.status ? prettyDate(app.status.today) : 'hoy';
  $('refetch-hint').textContent =
    `Los datos siempre se guardan como los de hoy (${today}), sea cual sea el día elegido.`;
}

/* ---------- Dates ---------- */

async function loadDates() {
  try {
    app.dates = await api('/api/dates');
  } catch (err) {
    app.dates = [];
    app.notice = `No se pudo leer la lista de días: ${errorMessage(err)}`;
    renderBanner();
  }
  renderDays();
}

function renderDays() {
  const box = $('days-list');
  clear(box);
  for (const d of app.dates.slice(0, 7)) {
    box.append(el('button', {
      type: 'button',
      class: 'day-chip',
      'aria-pressed': String(d.date === state.date),
      title: `${d.productCount} productos`,
      text: formatChip(d.date),
      onclick: () => setDate(d.date, true),
    }));
  }
}

function formatChip(iso) {
  const d = parseIsoDate(iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function latestStoredDate() {
  if (app.dates.length) return app.dates[0].date;
  return app.status ? app.status.latestDate : null;
}

function setDate(date, push) {
  state.date = date;
  state.category = '';
  state.subcategory = '';
  state.page = 1;
  syncControls();
  writeUrl(push);
  refreshAll();
}

/* ---------- Categories ---------- */

async function loadCategories() {
  if (app.catAbort) app.catAbort.abort();
  app.categories = [];
  if (!state.date) { renderCategoryOptions(); return; }
  const ctrl = new AbortController();
  app.catAbort = ctrl;
  try {
    const data = await api(`/api/categories?date=${encodeURIComponent(state.date)}`, { signal: ctrl.signal });
    app.categories = data.categories || [];
  } catch (err) {
    if (err.name === 'AbortError') return;
    app.notice = `No se pudieron leer las categorías: ${errorMessage(err)}`;
    renderBanner();
    return;
  }
  renderCategoryOptions();
  dropUnknownCategory();
}

// The stored day may not have the category named in the URL.
function dropUnknownCategory() {
  state.category = $('f-category').value;
  state.subcategory = $('f-subcategory').value;
  writeUrl(false);
}

function fillSelect(select, items, value, allLabel) {
  clear(select);
  select.append(el('option', { value: '', text: allLabel }));
  for (const it of items) {
    select.append(el('option', { value: it.name, text: `${it.name} (${it.count})` }));
  }
  select.value = items.some((it) => it.name === value) ? value : '';
}

function renderCategoryOptions() {
  fillSelect($('f-category'), app.categories, state.category, 'Todas');
  renderSubcategoryOptions();
}

function renderSubcategoryOptions() {
  const sub = $('f-subcategory');
  const parent = app.categories.find((c) => c.name === state.category);
  const items = parent ? parent.subcategories : [];
  fillSelect(sub, items, state.subcategory, 'Todas');
  sub.disabled = !parent || items.length === 0;
}

/* ---------- Products ---------- */

function productsQuery() {
  const p = new URLSearchParams();
  p.set('date', state.date);
  if (state.q.trim()) p.set('q', state.q.trim());
  if (state.category) p.set('category', state.category);
  if (state.subcategory) p.set('subcategory', state.subcategory);
  if (state.min !== '') p.set('min', state.min);
  if (state.max !== '') p.set('max', state.max);
  if (state.view === 'sale' || state.onlySale) p.set('onSale', 'true');
  p.set('sort', state.sort);
  p.set('page', String(state.page));
  p.set('pageSize', String(PAGE_SIZE));
  return p.toString();
}

async function loadProducts() {
  if (app.listAbort) app.listAbort.abort();
  if (!state.date) {
    app.lastResult = { hasData: false, total: 0, items: [] };
    renderResults(app.lastResult);
    return;
  }
  const ctrl = new AbortController();
  app.listAbort = ctrl;
  $('results').setAttribute('aria-busy', 'true');
  try {
    const data = await api(`/api/products?${productsQuery()}`, { signal: ctrl.signal });
    if (ctrl.signal.aborted) return;
    const lastPage = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
    if (state.page > lastPage) {
      state.page = lastPage;
      writeUrl(false);
      await loadProducts();
      return;
    }
    app.lastResult = data;
    renderResults(data);
  } catch (err) {
    if (err.name === 'AbortError') return;
    app.lastResult = null;
    renderLoadError(err);
  } finally {
    if (app.listAbort === ctrl) $('results').setAttribute('aria-busy', 'false');
  }
}

function refreshAll() {
  renderDays();
  $('date-input').value = state.date || '';
  // Sequential on purpose: categories may reset an invalid category filter first.
  loadCategories().then(loadProducts);
}

function renderResults(data) {
  const box = $('results');
  clear(box);
  const count = $('count');
  const pager = $('pager');
  pager.hidden = true;
  renderBanner(); // it names the shown date

  if (!data.hasData) {
    count.textContent = '';
    box.append(noDataNotice());
    return;
  }
  const total = data.total || 0;
  count.textContent = total === 1 ? '1 producto' : `${total.toLocaleString('es-AR')} productos`;
  if (total === 0) {
    box.append(noMatchNotice());
    return;
  }
  const list = el('ul', { class: 'product-list' });
  for (const item of data.items) list.append(renderProduct(item));
  box.append(list);
  renderPager(total);
}

function renderLoadError(err, retry = loadProducts) {
  const box = $('results');
  clear(box);
  $('count').textContent = '';
  $('pager').hidden = true;
  box.append(el('div', { class: 'notice is-error' },
    el('h2', { text: 'No se pudieron cargar los productos' }),
    el('p', { text: errorMessage(err) }),
    el('button', { type: 'button', class: 'btn', text: 'Reintentar', onclick: retry }),
  ));
}

/* ---------- Product rendering ---------- */

function renderProduct(p) {
  const url = safeHttpUrl(p.url);
  const nameNode = url
    ? el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', text: p.name })
    : document.createTextNode(p.name || '(sin nombre)');

  const meta = [];
  if (p.brand) meta.push(p.brand);
  const cats = (p.categories || [])
    .map((c) => (c.subcategory ? `${c.category} › ${c.subcategory}` : c.category))
    .filter(Boolean);
  if (cats.length) meta.push(cats.slice(0, 2).join(' · ') + (cats.length > 2 ? ` (+${cats.length - 2})` : ''));

  return el('li', { class: `product${p.onSale ? ' on-sale' : ''}` },
    el('div', { class: 'p-info' },
      el('h3', { class: 'p-name' }, nameNode),
      meta.length ? el('p', { class: 'p-meta', text: meta.join(' — ') }) : null,
      p.onSale && p.promo ? el('p', { class: 'p-promo', text: p.promo }) : null,
    ),
    renderPrice(p),
  );
}

function renderPrice(p) {
  const box = el('div', { class: 'p-price' });
  const hasPromoPrice = p.onSale && isNum(p.promoPrice);
  const main = hasPromoPrice ? p.promoPrice : p.price;

  box.append(el('span', {
    class: 'price-main',
    text: isNum(main) ? money.format(main) : 'Sin precio',
  }));

  if (hasPromoPrice && isNum(p.price) && p.promoPrice < p.price) {
    box.append(el('span', { class: 'price-old', text: money.format(p.price) }));
    const off = Math.round((1 - p.promoPrice / p.price) * 100);
    if (off > 0) box.append(el('span', { class: 'price-off', text: `-${percent.format(off)}%` }));
  }
  if (isNum(p.unitPrice)) {
    // e.g. "1 Kilo", "100 Gramos"
    const label = p.unitLabel ? ` por ${p.unitLabel.replace(/^1 /, '')}` : '';
    box.append(el('span', { class: 'p-unit', text: `${money.format(p.unitPrice)}${label}` }));
  }
  return box;
}

/* ---------- Pager ---------- */

function renderPager(total) {
  const pager = $('pager');
  clear(pager);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (pages <= 1) { pager.hidden = true; return; }
  pager.hidden = false;
  pager.append(
    el('button', {
      type: 'button', class: 'btn', text: 'Anterior',
      disabled: state.page <= 1, onclick: () => goToPage(state.page - 1),
    }),
    el('span', { text: `Página ${state.page} de ${pages}` }),
    el('button', {
      type: 'button', class: 'btn', text: 'Siguiente',
      disabled: state.page >= pages, onclick: () => goToPage(state.page + 1),
    }),
  );
}

function goToPage(page) {
  state.page = Math.max(1, page);
  writeUrl(true);
  loadProducts().then(() => window.scrollTo({ top: $('filters').offsetTop, behavior: 'auto' }));
}

/* ---------- Empty states ---------- */

function noDataNotice() {
  const status = app.status;
  const running = scraperState() === 'running';
  const isToday = status && state.date === status.today;
  const latest = latestStoredDate();

  // Nothing stored at all (first run).
  if (!state.date && !latest) {
    return el('div', { class: 'notice' },
      el('h2', { text: 'Todavía no hay datos guardados' }),
      el('p', {
        text: running
          ? 'Se están descargando los precios de hoy. La primera descarga tarda entre 5 y 10 minutos; el avance se ve arriba.'
          : 'La primera descarga de precios tarda entre 5 y 10 minutos. Tocá «Actualizar datos» para empezar.',
      }),
    );
  }

  const children = [
    el('h2', { text: `No hay datos para el ${prettyDate(state.date)}` }),
  ];
  if (isToday && running) {
    children.push(el('p', { text: 'Los datos de hoy están en camino: se están descargando ahora mismo.' }));
  } else {
    children.push(el('p', {
      text: 'Solo se pueden descargar datos del día actual, porque el sitio de Coto muestra únicamente los precios de hoy.',
    }));
  }
  if (latest && latest !== state.date) {
    children.push(el('button', {
      type: 'button', class: 'btn',
      text: `Ver el último día guardado (${prettyDate(latest)})`,
      onclick: () => setDate(latest, true),
    }));
  }
  return el('div', { class: 'notice' }, children);
}

function noMatchNotice() {
  return el('div', { class: 'notice' },
    el('h2', { text: 'Ningún producto coincide con los filtros' }),
    el('p', { text: 'Probá con otra búsqueda o ampliando el rango de precios.' }),
    el('button', { type: 'button', class: 'btn', text: 'Limpiar filtros', onclick: clearFilters }),
  );
}

/* ---------- Controls ---------- */

function syncControls() {
  $('tab-sale').setAttribute('aria-current', state.view === 'sale' ? 'page' : 'false');
  $('tab-all').setAttribute('aria-current', state.view === 'all' ? 'page' : 'false');
  $('only-sale-field').hidden = state.view !== 'all';
  $('date-input').value = state.date || '';
  $('f-q').value = state.q;
  $('f-min').value = state.min;
  $('f-max').value = state.max;
  $('f-sort').value = state.sort;
  $('f-onsale').checked = state.onlySale;
  renderCategoryOptions();
}

function clearFilters() {
  state.q = '';
  state.category = '';
  state.subcategory = '';
  state.min = '';
  state.max = '';
  state.onlySale = false;
  state.sort = DEFAULT_SORT;
  state.page = 1;
  syncControls();
  writeUrl(true);
  loadProducts();
}

// Called after any filter change. `push` is false while typing.
function filtersChanged(push) {
  state.page = 1;
  writeUrl(push);
  loadProducts();
}

function debounced(fn) {
  clearTimeout(app.debounceTimer);
  app.debounceTimer = setTimeout(fn, DEBOUNCE_MS);
}

function bindControls() {
  $('filters').addEventListener('submit', (e) => e.preventDefault());

  $('f-q').addEventListener('input', (e) => {
    state.q = e.target.value;
    debounced(() => filtersChanged(false));
  });
  for (const [id, key] of [['f-min', 'min'], ['f-max', 'max']]) {
    $(id).addEventListener('input', (e) => {
      state[key] = e.target.value;
      debounced(() => filtersChanged(false));
    });
  }
  $('f-category').addEventListener('change', (e) => {
    state.category = e.target.value;
    state.subcategory = '';
    renderSubcategoryOptions();
    filtersChanged(true);
  });
  $('f-subcategory').addEventListener('change', (e) => {
    state.subcategory = e.target.value;
    filtersChanged(true);
  });
  $('f-sort').addEventListener('change', (e) => {
    state.sort = e.target.value;
    filtersChanged(true);
  });
  $('f-onsale').addEventListener('change', (e) => {
    state.onlySale = e.target.checked;
    filtersChanged(true);
  });
  $('clear-btn').addEventListener('click', clearFilters);

  for (const tab of document.querySelectorAll('.tab')) {
    tab.addEventListener('click', () => {
      if (state.view === tab.dataset.view) return;
      state.view = tab.dataset.view;
      state.page = 1;
      syncControls();
      writeUrl(true);
      loadProducts();
    });
  }

  $('date-input').addEventListener('change', (e) => {
    if (isIsoDate(e.target.value)) setDate(e.target.value, true);
    else e.target.value = state.date || '';
  });

  $('refetch-btn').addEventListener('click', onRefetchClick);
  $('confirm-dialog').addEventListener('close', () => {
    if ($('confirm-dialog').returnValue === 'ok') requestScrape(false);
  });

  window.addEventListener('popstate', () => {
    readUrl();
    if (!state.date && app.status) state.date = latestStoredDate();
    syncControls();
    refreshAll();
  });
}

/* ---------- Startup ---------- */

async function init() {
  readUrl();
  bindControls();
  syncControls();
  renderRefetch();
  $('results').append(el('p', { class: 'count', text: 'Cargando…' }));

  try {
    applyStatus(await api('/api/status'));
  } catch (err) {
    renderLoadError(err, () => location.reload());
    return;
  }
  // Starts a scrape only if today has no data; the server decides.
  await requestScrape(true);
  await loadDates();

  if (!state.date) {
    state.date = latestStoredDate();
    writeUrl(false);
  }
  syncControls();
  refreshAll();
}

init();
