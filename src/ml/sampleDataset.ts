// Deterministic PRNG (Mulberry32) so results are fully reproducible across reloads
function createSeededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussianNoise(rand: () => number): number {
  const u1 = Math.max(1e-7, rand());
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

interface ProductProfile {
  name: string;
  category: string;
  basePrice: number;
  baseDailyUnits: number;
  growthPerYear: number;
  seasonAmp: number;
  peakMonth: number; // 0-indexed (11 = Dec)
  weekendLift: number;
}

const PRODUCTS: ProductProfile[] = [
  {
    name: 'AeroBook Pro 14',
    category: 'Electronics',
    basePrice: 1149,
    baseDailyUnits: 1.5,
    growthPerYear: 0.14,
    seasonAmp: 0.34,
    peakMonth: 10, // Nov/Dec peak
    weekendLift: 1.18,
  },
  {
    name: 'PulseWatch S3',
    category: 'Electronics',
    basePrice: 279,
    baseDailyUnits: 3.1,
    growthPerYear: 0.22,
    seasonAmp: 0.38,
    peakMonth: 11,
    weekendLift: 1.24,
  },
  {
    name: 'ErgoMesh Chair',
    category: 'Furniture',
    basePrice: 389,
    baseDailyUnits: 2.0,
    growthPerYear: 0.08,
    seasonAmp: 0.2,
    peakMonth: 8, // Back-to-office / Sep
    weekendLift: 0.94,
  },
  {
    name: 'Nordic Standing Desk',
    category: 'Furniture',
    basePrice: 529,
    baseDailyUnits: 1.25,
    growthPerYear: 0.11,
    seasonAmp: 0.22,
    peakMonth: 0, // Jan resolutions
    weekendLift: 0.92,
  },
  {
    name: 'BrewCraft Espresso',
    category: 'Home Appliances',
    basePrice: 319,
    baseDailyUnits: 2.3,
    growthPerYear: 0.05,
    seasonAmp: 0.3,
    peakMonth: 11,
    weekendLift: 1.32,
  },
  {
    name: 'PureAir Purifier',
    category: 'Home Appliances',
    basePrice: 199,
    baseDailyUnits: 2.7,
    growthPerYear: -0.04, // Slight lifecycle decline for contrast
    seasonAmp: 0.32,
    peakMonth: 5, // Summer pollen/air quality
    weekendLift: 1.15,
  },
];

const REGIONS = [
  { name: 'North', weight: 1.18, growthBonus: 0.03 },
  { name: 'South', weight: 1.04, growthBonus: 0.06 },
  { name: 'East', weight: 0.96, growthBonus: -0.01 },
  { name: 'West', weight: 1.12, growthBonus: 0.04 },
];

export interface RawCsvRow {
  Date: string;
  Product: string;
  Category: string;
  Region: string;
  Quantity: string | number;
  'Unit Price': string | number;
  Sales: string | number;
}

/**
 * Generates a realistic 3-year daily retail dataset (2023-01-01 to 2025-12-31)
 * with trend growth/decline, annual seasonality, weekend uplift, holiday peaks,
 * subtle anomaly days, plus a few intentional missing values & duplicates to
 * demonstrate Module 1 preprocessing in action.
 */
export function generateSampleRawRows(): RawCsvRow[] {
  const rand = createSeededRandom(20260405);
  const rows: RawCsvRow[] = [];

  const start = new Date(Date.UTC(2023, 0, 1));
  const end = new Date(Date.UTC(2025, 11, 31));
  const totalDays = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;

  // Pick a few realistic promotional spike days and outage dip days
  const spikeDays = new Set<string>([
    '2023-11-24',
    '2024-07-16',
    '2024-11-29',
    '2025-07-15',
    '2025-11-28',
  ]);
  const dipDays = new Set<string>(['2023-04-12', '2024-02-07', '2025-03-19']);

  for (let d = 0; d < totalDays; d++) {
    const dt = new Date(start.getTime() + d * 86400000);
    const yyyy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    const dateStr = `${yyyy}-${mm}-${dd}`;
    const month = dt.getUTCMonth();
    const dow = dt.getUTCDay();
    const isWeekend = dow === 0 || dow === 6;
    const yearsElapsed = d / 365.25;

    // Holiday surge late Nov & Dec
    const holidayFactor =
      (month === 10 && dt.getUTCDate() >= 20) || (month === 11 && dt.getUTCDate() <= 23)
        ? 1.38
        : month === 11 && dt.getUTCDate() >= 24
        ? 0.85
        : 1.0;

    // Event anomaly multiplier
    const eventFactor = spikeDays.has(dateStr) ? 1.85 : dipDays.has(dateStr) ? 0.34 : 1.0;

    // Sample 3-4 product-region transactions per day for realistic volume & clean size (~3,800 rows)
    const txCount = isWeekend ? 4 : 3;
    const usedPairs = new Set<string>();

    for (let t = 0; t < txCount; t++) {
      const prodIdx = Math.floor(rand() * PRODUCTS.length);
      const regIdx = Math.floor(rand() * REGIONS.length);
      const pairKey = `${prodIdx}-${regIdx}`;
      if (usedPairs.has(pairKey)) continue;
      usedPairs.add(pairKey);

      const p = PRODUCTS[prodIdx];
      const r = REGIONS[regIdx];

      const annualTrend = 1 + (p.growthPerYear + r.growthBonus) * yearsElapsed;
      const seasonalAngle = ((month - p.peakMonth) / 12) * Math.PI * 2;
      const seasonal = 1 + p.seasonAmp * Math.cos(seasonalAngle);
      const wkFactor = isWeekend ? p.weekendLift : 1.0;
      const noise = Math.max(0.58, 1 + gaussianNoise(rand) * 0.16);

      const rawQty = p.baseDailyUnits * annualTrend * seasonal * wkFactor * holidayFactor * eventFactor * r.weight * noise * 1.45;
      const quantity = Math.max(1, Math.round(rawQty));

      // Gentle price drift & occasional discount
      const discount = rand() < 0.14 ? 0.9 : spikeDays.has(dateStr) ? 0.86 : 1.0;
      const unitPrice = Number((p.basePrice * (1 + 0.015 * yearsElapsed) * discount).toFixed(2));
      const sales = Number((quantity * unitPrice).toFixed(2));

      rows.push({
        Date: dateStr,
        Product: p.name,
        Category: p.category,
        Region: r.name,
        Quantity: quantity,
        'Unit Price': unitPrice,
        Sales: sales,
      });
    }
  }

  // Inject a handful of realistic missing values & duplicates for Module 1 preprocessing demonstration
  const missingPriceIndices = [42, 187, 512, 899, 1412, 2033, 2740, 3110];
  for (const idx of missingPriceIndices) {
    if (rows[idx]) {
      if (idx % 2 === 0) {
        rows[idx] = { ...rows[idx], 'Unit Price': '' };
      } else {
        rows[idx] = { ...rows[idx], Sales: '' };
      }
    }
  }

  const dupIndices = [12, 95, 310, 620, 940, 1280, 1650, 1990, 2310, 2600, 2900, 3250];
  for (const idx of dupIndices) {
    if (rows[idx]) {
      rows.push({ ...rows[idx] });
    }
  }

  return rows;
}

export function getSampleCsvText(): string {
  const rows = generateSampleRawRows();
  const header = 'Date,Product,Category,Region,Quantity,Unit Price,Sales';
  const lines = rows.map((r) =>
    [
      r.Date,
      r.Product,
      r.Category,
      r.Region,
      r.Quantity,
      r['Unit Price'],
      r.Sales,
    ].join(',')
  );
  return [header, ...lines].join('\n');
}
