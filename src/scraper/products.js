import { config } from '../config.js';
import { getJson } from './http.js';

const NO_SUBCATEGORY = 'Sin subcategoría';

function pageUrl(categoryId, page) {
  const params = new URLSearchParams({
    key: config.apiKey,
    c: config.clientId,
    us: config.storeId,
    pre_filter_expression: JSON.stringify({ name: 'store_availability', value: config.storeId }),
    num_results_per_page: String(config.pageSize),
    page: String(page),
    // Deterministic order so pagination doesn't skip or repeat items.
    sort_by: 'name',
    sort_order: 'ascending',
  });
  return `${config.productsBaseUrl}${categoryId}?${params}`;
}

async function fetchPage(categoryId, page) {
  const json = await getJson(pageUrl(categoryId, page));
  const res = json.response ?? {};
  return {
    results: res.results ?? [],
    total: res.total_num_results ?? 0,
    // Subcategory counts as reported by the API, for the coverage check.
    children: (res.groups?.[0]?.children ?? []).map((c) => ({ id: c.group_id, name: c.display_name, count: c.count })),
  };
}

// Fetch all pages for a category id, starting from an already fetched first page.
async function fetchRemainingPages(categoryId, first, label, onPage) {
  const total = Math.min(first.total, config.maxResultsPerQuery);
  const pages = Math.ceil(total / config.pageSize);
  const results = [...first.results];
  for (let page = 2; page <= pages; page++) {
    console.log(`  ${label}: page ${page}/${pages}`);
    const { results: pageResults } = await fetchPage(categoryId, page);
    if (pageResults.length === 0) break;
    results.push(...pageResults);
    onPage();
  }
  return results;
}

function slugify(name) {
  return (
    name
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') + '-'
  );
}

function parseMoney(text) {
  if (text == null) return null;
  if (typeof text === 'number') return text;
  const n = Number(String(text).replace(/[^0-9.,-]/g, '').replace(/,(?=\d{3}\b)/g, ''));
  return Number.isFinite(n) ? n : null;
}

// Level-2 subcategories (direct children of the top category) the product belongs to.
function subcategoriesOf(data, topId) {
  const subs = (data.groups ?? [])
    .filter((g) => g.path_list?.length === 2 && g.path_list[1].id === topId)
    .map((g) => ({ id: g.group_id, name: g.display_name.trim() }));
  return subs.length ? subs : [{ id: null, name: NO_SUBCATEGORY }];
}

function toRow(result) {
  const d = result.data ?? {};
  const storePrice = (d.price ?? []).find((p) => p.store === config.storeId);
  const discount = d.discounts?.[0];
  // e.g. "1 Kilo", "100 Gramos", "1 Unidad" (matches the site's "Precio por ..." label).
  const unitLabel = d.product_format ? `${d.product_format_quantity || 1} ${d.product_format}` : null;
  const name = (result.value ?? d.sku_display_name ?? '').trim();

  return {
    id: String(d.id),
    name,
    price: storePrice?.listPrice ?? d.product_list_price ?? null,
    promo: discount ? [discount.discountText, discount.takingText].filter(Boolean).join(' – ') : null,
    promoPrice: discount ? parseMoney(discount.discountPrice) : null,
    unitPrice: storePrice?.formatPrice ?? null,
    unitLabel: storePrice?.formatPrice != null ? unitLabel : null,
    brand: d.product_brand ?? null,
    ean: d.product_main_ean != null ? String(d.product_main_ean) : null,
    sku: d.sku_plu != null ? String(d.sku_plu) : null,
    url: d.url ? `${config.productBaseUrl}${slugify(name)}/${d.url}` : null,
  };
}

/**
 * Scrape one top-level category. Queries the top category directly (fewest requests)
 * and buckets products into subcategories using each product's group path. If the
 * category is larger than the API's 10k result cap, falls back to per-subcategory queries.
 * `onPage` is called after every page fetched, so callers can report progress.
 */
export async function scrapeTopCategory(top, onPage = () => {}) {
  console.log(`\n[${top.name}]`);
  const first = await fetchPage(top.id, 1);
  onPage();
  console.log(`  ${first.total} products reported`);

  let results;
  if (first.total < config.maxResultsPerQuery) {
    results = await fetchRemainingPages(top.id, first, top.name, onPage);
  } else {
    console.log(`  over the ${config.maxResultsPerQuery} result cap, querying by subcategory`);
    results = [...first.results];
    for (const child of first.children) {
      const label = `${top.name} > ${child.name}`;
      console.log(`  ${label}: page 1`);
      const childFirst = await fetchPage(child.id, 1);
      onPage();
      results.push(...(await fetchRemainingPages(child.id, childFirst, label, onPage)));
    }
  }

  // Dedupe by product id, then emit one row per subcategory the product is listed in.
  const seen = new Set();
  const rows = [];
  for (const result of results) {
    const id = result.data?.id;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const row = toRow(result);
    for (const sub of subcategoriesOf(result.data, top.id)) {
      rows.push({ subcategory: sub.name, subcategoryId: sub.id, ...row });
    }
  }

  // Coverage check against the counts the API reports per subcategory.
  const collected = new Map();
  for (const r of rows) collected.set(r.subcategoryId, (collected.get(r.subcategoryId) ?? 0) + 1);
  const coverage = first.children.map((c) => ({ ...c, collected: collected.get(c.id) ?? 0 }));
  for (const c of coverage) {
    if (c.collected < c.count) console.warn(`  ! ${c.name}: got ${c.collected} of ${c.count}`);
  }

  console.log(`  ${seen.size} unique products, ${rows.length} rows`);
  return { category: top, rows, coverage, uniqueProducts: seen.size };
}
