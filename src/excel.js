import ExcelJS from 'exceljs';

const MONEY = '"$"#,##0.00';

const COLUMNS = [
  { header: 'Subcategoría', key: 'subcategory', width: 28 },
  { header: 'Producto', key: 'name', width: 60 },
  { header: 'Precio', key: 'price', width: 14, style: { numFmt: MONEY } },
  { header: 'Promo', key: 'promo', width: 26 },
  { header: 'Precio promo', key: 'promoPrice', width: 14, style: { numFmt: MONEY } },
  { header: 'Precio x unidad', key: 'unitPrice', width: 16, style: { numFmt: MONEY } },
  { header: 'Unidad', key: 'unitLabel', width: 22 },
  { header: 'Marca', key: 'brand', width: 20 },
  { header: 'EAN', key: 'ean', width: 16 },
  { header: 'SKU', key: 'sku', width: 10 },
  { header: 'URL', key: 'url', width: 50 },
];

// Excel sheet names: max 31 chars, no []:*?/\ and must be unique.
function sheetName(name, used) {
  const base = name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31).trim() || 'Hoja';
  let candidate = base;
  for (let i = 2; used.has(candidate.toLowerCase()); i++) candidate = `${base.slice(0, 28)} ${i}`;
  used.add(candidate.toLowerCase());
  return candidate;
}

function styleHeader(sheet) {
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC8102E' } };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
}

const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true });

export async function writeWorkbook(filePath, categoryResults, meta) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'coto-scraper';
  wb.created = meta.startedAt;
  const used = new Set();

  // Summary sheet first.
  const summary = wb.addWorksheet(sheetName('Resumen', used));
  summary.columns = [
    { header: 'Categoría', key: 'category', width: 22 },
    { header: 'Subcategoría', key: 'subcategory', width: 40 },
    { header: 'Productos', key: 'count', width: 12 },
    { header: 'Según el sitio', key: 'expected', width: 14 },
  ];
  styleHeader(summary);

  for (const { category, rows, coverage } of categoryResults) {
    const counts = new Map();
    for (const r of rows) counts.set(r.subcategory, (counts.get(r.subcategory) ?? 0) + 1);
    const expected = new Map(coverage.map((c) => [c.name.trim(), c.count]));
    for (const [sub, count] of [...counts].sort((a, b) => collator.compare(a[0], b[0]))) {
      summary.addRow({ category: category.name, subcategory: sub, count, expected: expected.get(sub) ?? null });
    }

    const sheet = wb.addWorksheet(sheetName(category.name, used));
    sheet.columns = COLUMNS;
    styleHeader(sheet);
    const sorted = [...rows].sort(
      (a, b) => collator.compare(a.subcategory, b.subcategory) || collator.compare(a.name, b.name),
    );
    for (const row of sorted) {
      const added = sheet.addRow(row);
      if (row.url) added.getCell('url').value = { text: row.url, hyperlink: row.url };
    }
    sheet.autoFilter = { from: 'A1', to: { row: 1, column: COLUMNS.length } };
  }

  summary.addRow({});
  summary.addRow({ category: 'Fecha', subcategory: meta.startedAt.toLocaleString('es-AR') });
  summary.addRow({ category: 'Pedidos al sitio', subcategory: String(meta.requests) });
  summary.addRow({ category: 'Duración', subcategory: `${Math.round(meta.durationMs / 1000)} s` });

  await wb.xlsx.writeFile(filePath);
}
