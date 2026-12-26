import {
  ColumnMapping,
  Frequency,
  PreprocessingReport,
  ProductSummary,
  RegionSummary,
  SalesRecord,
  TimeSeriesPoint,
} from './types';

function normalizeKey(k: string): string {
  return k.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function detectColumnMapping(headers: string[]): ColumnMapping | null {
  const find = (candidates: string[]): string | null => {
    for (const c of candidates) {
      const match = headers.find((h) => normalizeKey(h) === c);
      if (match) return match;
    }
    for (const c of candidates) {
      const match = headers.find((h) => normalizeKey(h).includes(c));
      if (match) return match;
    }
    return null;
  };

  const date = find(['date', 'orderdate', 'transactiondate', 'period', 'timestamp', 'month']);
  const sales = find(['sales', 'revenue', 'totalsales', 'amount', 'total', 'turnover', 'gmv']);

  if (!date || !sales) return null;

  return {
    date,
    product: find(['product', 'productname', 'item', 'sku', 'productid']),
    category: find(['category', 'productcategory', 'dept', 'department', 'segment']),
    region: find(['region', 'territory', 'area', 'zone', 'market', 'location', 'state', 'country']),
    quantity: find(['quantity', 'qty', 'units', 'unitssold', 'volume', 'count']),
    unitPrice: find(['unitprice', 'price', 'rate', 'cost']),
    sales,
  };
}

function parseFlexibleDate(value: unknown): Date | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  if (!s) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) {
    const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  // YYYY-MM
  m = s.match(/^(\d{4})[-/](\d{1,2})$/);
  if (m) {
    const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1));
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  // DD/MM/YYYY or MM/DD/YYYY
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = Number(m[3]);
    const month = a > 12 ? b : a;
    const day = a > 12 ? a : b;
    const dt = new Date(Date.UTC(y, month - 1, day));
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()));
  }
  return null;
}

function formatDateIso(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toNumeric(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const cleaned = String(v).replace(/[$,£€₹,\s]/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function preprocessSalesRows(
  rawRows: Record<string, unknown>[],
  sourceName: string,
  customMapping?: ColumnMapping
): { records: SalesRecord[]; report: PreprocessingReport } {
  const headers = rawRows.length > 0 ? Object.keys(rawRows[0]) : [];
  const mapping = customMapping ?? detectColumnMapping(headers);
  if (!mapping) {
    throw new Error('Could not find required Date and Sales columns in the uploaded CSV.');
  }

  let invalidDatesDropped = 0;
  let missingValuesImputed = 0;
  let duplicatesRemoved = 0;
  let zeroOrNegativeSalesAdjusted = 0;

  // First pass: collect valid numeric medians for imputation
  const knownPrices: number[] = [];
  const knownQtys: number[] = [];
  const knownSales: number[] = [];
  for (const row of rawRows) {
    const q = mapping.quantity ? toNumeric(row[mapping.quantity]) : null;
    const p = mapping.unitPrice ? toNumeric(row[mapping.unitPrice]) : null;
    const s = toNumeric(row[mapping.sales]);
    if (q !== null && q > 0) knownQtys.push(q);
    if (p !== null && p > 0) knownPrices.push(p);
    if (s !== null && s >= 0) knownSales.push(s);
  }
  const medQty = Math.max(1, Math.round(median(knownQtys) || 1));
  const medPrice = Number((median(knownPrices) || 100).toFixed(2));
  const medSales = Number((median(knownSales) || medQty * medPrice).toFixed(2));

  const seenKeys = new Set<string>();
  const cleaned: SalesRecord[] = [];

  for (let i = 0; i < rawRows.length; i++) {
    const row = rawRows[i];
    const dt = parseFlexibleDate(row[mapping.date]);
    if (!dt) {
      invalidDatesDropped++;
      continue;
    }

    const dateStr = formatDateIso(dt);
    const productRaw = mapping.product ? String(row[mapping.product] ?? '').trim() : '';
    const categoryRaw = mapping.category ? String(row[mapping.category] ?? '').trim() : '';
    const regionRaw = mapping.region ? String(row[mapping.region] ?? '').trim() : '';

    const product = productRaw || 'General Retail';
    const category = categoryRaw || 'General';
    const region = regionRaw || 'All Regions';
    if (mapping.product && !productRaw) missingValuesImputed++;
    if (mapping.category && !categoryRaw) missingValuesImputed++;
    if (mapping.region && !regionRaw) missingValuesImputed++;

    let qty = mapping.quantity ? toNumeric(row[mapping.quantity]) : null;
    let price = mapping.unitPrice ? toNumeric(row[mapping.unitPrice]) : null;
    let sales = toNumeric(row[mapping.sales]);

    // Cross-column algebraic imputation first, then median fallback
    if (sales === null && qty !== null && price !== null) {
      sales = Number((qty * price).toFixed(2));
      missingValuesImputed++;
    }
    if (price === null && sales !== null && qty !== null && qty > 0) {
      price = Number((sales / qty).toFixed(2));
      missingValuesImputed++;
    }
    if (qty === null && sales !== null && price !== null && price > 0) {
      qty = Math.max(1, Math.round(sales / price));
      missingValuesImputed++;
    }

    if (qty === null) {
      qty = medQty;
      if (mapping.quantity) missingValuesImputed++;
    }
    if (price === null) {
      price = sales !== null && qty > 0 ? Number((sales / qty).toFixed(2)) : medPrice;
      if (mapping.unitPrice) missingValuesImputed++;
    }
    if (sales === null) {
      sales = medSales;
      missingValuesImputed++;
    }

    if (sales < 0) {
      sales = Math.abs(sales);
      zeroOrNegativeSalesAdjusted++;
    }

    const dedupKey = `${dateStr}|${product}|${category}|${region}|${qty}|${price.toFixed(2)}|${sales.toFixed(2)}`;
    if (seenKeys.has(dedupKey)) {
      duplicatesRemoved++;
      continue;
    }
    seenKeys.add(dedupKey);

    cleaned.push({
      id: cleaned.length + 1,
      date: dateStr,
      timestamp: dt.getTime(),
      product,
      category,
      region,
      quantity: Math.max(0, qty),
      unitPrice: Number(Math.max(0, price).toFixed(2)),
      sales: Number(sales.toFixed(2)),
    });
  }

  cleaned.sort((a, b) => a.timestamp - b.timestamp || a.product.localeCompare(b.product));
  cleaned.forEach((r, idx) => {
    r.id = idx + 1;
  });

  // Detect frequency from median gap between unique dates
  const uniqueTimestamps = Array.from(new Set(cleaned.map((r) => r.timestamp))).sort((a, b) => a - b);
  const gaps: number[] = [];
  for (let i = 1; i < uniqueTimestamps.length; i++) {
    gaps.push((uniqueTimestamps[i] - uniqueTimestamps[i - 1]) / 86400000);
  }
  const medGap = median(gaps);
  const detectedFrequency: Frequency = medGap >= 20 ? 'monthly' : 'daily';

  const uniqueProducts = new Set(cleaned.map((r) => r.product)).size;
  const uniqueCategories = new Set(cleaned.map((r) => r.category)).size;
  const uniqueRegions = new Set(cleaned.map((r) => r.region)).size;

  const cleaningNotes: string[] = [
    `Parsed ${cleaned.length.toLocaleString()} clean records from ${rawRows.length.toLocaleString()} source rows.`,
    duplicatesRemoved > 0
      ? `Removed ${duplicatesRemoved} exact duplicate record${duplicatesRemoved === 1 ? '' : 's'}.`
      : 'No duplicate records detected.',
    missingValuesImputed > 0
      ? `Resolved ${missingValuesImputed} missing cell${missingValuesImputed === 1 ? '' : 's'} using cross-column formulas (Sales = Qty × Unit Price) and median fallback.`
      : 'Zero missing values required imputation.',
    invalidDatesDropped > 0
      ? `Dropped ${invalidDatesDropped} row${invalidDatesDropped === 1 ? '' : 's'} with unparseable dates.`
      : 'All timestamps converted cleanly to ISO YYYY-MM-DD format.',
    `Detected ${detectedFrequency} reporting cadence across ${uniqueProducts} products and ${uniqueRegions} regions.`,
  ];

  return {
    records: cleaned,
    report: {
      sourceName,
      rawRowCount: rawRows.length,
      cleanRowCount: cleaned.length,
      duplicatesRemoved,
      missingValuesImputed,
      invalidDatesDropped,
      zeroOrNegativeSalesAdjusted,
      detectedFrequency,
      dateRangeStart: cleaned[0]?.date ?? '—',
      dateRangeEnd: cleaned[cleaned.length - 1]?.date ?? '—',
      uniqueProducts,
      uniqueCategories,
      uniqueRegions,
      columnMapping: mapping,
      cleaningNotes,
    },
  };
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function aggregateTimeSeries(
  records: SalesRecord[],
  frequency: Frequency,
  options?: { product?: string; region?: string; startDate?: string; endDate?: string }
): TimeSeriesPoint[] {
  const filtered = records.filter((r) => {
    if (options?.product && options.product !== 'ALL' && r.product !== options.product) return false;
    if (options?.region && options.region !== 'ALL' && r.region !== options.region) return false;
    if (options?.startDate && r.date < options.startDate) return false;
    if (options?.endDate && r.date > options.endDate) return false;
    return true;
  });

  if (filtered.length === 0) return [];

  const buckets = new Map<string, { sales: number; quantity: number; orders: number }>();
  for (const r of filtered) {
    const key = frequency === 'monthly' ? r.date.slice(0, 7) : r.date;
    const prev = buckets.get(key) ?? { sales: 0, quantity: 0, orders: 0 };
    prev.sales += r.sales;
    prev.quantity += r.quantity;
    prev.orders += 1;
    buckets.set(key, prev);
  }

  const keys = Array.from(buckets.keys()).sort();
  const points: TimeSeriesPoint[] = [];

  for (const key of keys) {
    const b = buckets.get(key)!;
    if (frequency === 'monthly') {
      const [y, m] = key.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, 1));
      points.push({
        date: key,
        label: `${MONTH_NAMES[m - 1]} ${String(y).slice(2)}`,
        sales: Number(b.sales.toFixed(2)),
        quantity: b.quantity,
        orders: b.orders,
        isWeekend: false,
        year: y,
        month: m,
        quarter: Math.ceil(m / 3),
        day: 1,
        dayOfWeek: dt.getUTCDay(),
      });
    } else {
      const [y, m, d] = key.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d));
      const dow = dt.getUTCDay();
      points.push({
        date: key,
        label: `${MONTH_NAMES[m - 1]} ${d}, ${y}`,
        sales: Number(b.sales.toFixed(2)),
        quantity: b.quantity,
        orders: b.orders,
        isWeekend: dow === 0 || dow === 6,
        year: y,
        month: m,
        quarter: Math.ceil(m / 3),
        day: d,
        dayOfWeek: dow,
      });
    }
  }

  return points;
}

export function computeProductSummaries(records: SalesRecord[]): ProductSummary[] {
  if (records.length === 0) return [];
  const totalSalesAll = records.reduce((s, r) => s + r.sales, 0) || 1;
  const timestamps = records.map((r) => r.timestamp);
  const midTs = (Math.min(...timestamps) + Math.max(...timestamps)) / 2;

  const map = new Map<
    string,
    {
      category: string;
      sales: number;
      qty: number;
      priceSum: number;
      orders: number;
      firstHalf: number;
      secondHalf: number;
    }
  >();

  for (const r of records) {
    const entry = map.get(r.product) ?? {
      category: r.category,
      sales: 0,
      qty: 0,
      priceSum: 0,
      orders: 0,
      firstHalf: 0,
      secondHalf: 0,
    };
    entry.sales += r.sales;
    entry.qty += r.quantity;
    entry.priceSum += r.unitPrice;
    entry.orders += 1;
    if (r.timestamp < midTs) entry.firstHalf += r.sales;
    else entry.secondHalf += r.sales;
    map.set(r.product, entry);
  }

  return Array.from(map.entries())
    .map(([product, v]) => ({
      product,
      category: v.category,
      totalSales: Number(v.sales.toFixed(2)),
      totalQuantity: v.qty,
      avgUnitPrice: Number((v.priceSum / Math.max(1, v.orders)).toFixed(2)),
      orderCount: v.orders,
      sharePct: Number(((v.sales / totalSalesAll) * 100).toFixed(1)),
      firstHalfSales: Number(v.firstHalf.toFixed(2)),
      secondHalfSales: Number(v.secondHalf.toFixed(2)),
      growthPct: v.firstHalf > 0 ? Number((((v.secondHalf - v.firstHalf) / v.firstHalf) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.totalSales - a.totalSales);
}

export function computeRegionSummaries(records: SalesRecord[]): RegionSummary[] {
  if (records.length === 0) return [];
  const totalSalesAll = records.reduce((s, r) => s + r.sales, 0) || 1;
  const timestamps = records.map((r) => r.timestamp);
  const midTs = (Math.min(...timestamps) + Math.max(...timestamps)) / 2;

  const map = new Map<
    string,
    {
      sales: number;
      qty: number;
      orders: number;
      firstHalf: number;
      secondHalf: number;
      categories: Record<string, number>;
    }
  >();

  for (const r of records) {
    const entry = map.get(r.region) ?? {
      sales: 0,
      qty: 0,
      orders: 0,
      firstHalf: 0,
      secondHalf: 0,
      categories: {},
    };
    entry.sales += r.sales;
    entry.qty += r.quantity;
    entry.orders += 1;
    entry.categories[r.category] = (entry.categories[r.category] ?? 0) + r.sales;
    if (r.timestamp < midTs) entry.firstHalf += r.sales;
    else entry.secondHalf += r.sales;
    map.set(r.region, entry);
  }

  return Array.from(map.entries())
    .map(([region, v]) => {
      const topCat = Object.entries(v.categories).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '—';
      return {
        region,
        totalSales: Number(v.sales.toFixed(2)),
        totalQuantity: v.qty,
        orderCount: v.orders,
        sharePct: Number(((v.sales / totalSalesAll) * 100).toFixed(1)),
        topCategory: topCat,
        growthPct: v.firstHalf > 0 ? Number((((v.secondHalf - v.firstHalf) / v.firstHalf) * 100).toFixed(1)) : 0,
        categoryBreakdown: v.categories,
      };
    })
    .sort((a, b) => b.totalSales - a.totalSales);
}

export function formatCurrency(value: number, compact = false): string {
  if (!Number.isFinite(value)) return '$0';
  if (compact) {
    if (Math.abs(value) >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
    if (Math.abs(value) >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: Math.abs(value) >= 1000 ? 0 : 2,
  }).format(value);
}
