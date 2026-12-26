import { buildFeatureVector } from './featureEngineering';
import { RegressionModel } from './models';
import { ForecastPoint, Frequency, TimeSeriesPoint } from './types';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function advanceDate(
  lastDate: string,
  step: number,
  frequency: Frequency
): { date: string; label: string; year: number; month: number; quarter: number; day: number; dayOfWeek: number; isWeekend: boolean } {
  if (frequency === 'monthly') {
    const [y0, m0] = lastDate.slice(0, 7).split('-').map(Number);
    const totalMonths = y0 * 12 + (m0 - 1) + step;
    const year = Math.floor(totalMonths / 12);
    const month = (totalMonths % 12) + 1;
    const dt = new Date(Date.UTC(year, month - 1, 1));
    return {
      date: `${year}-${String(month).padStart(2, '0')}`,
      label: `${MONTH_NAMES[month - 1]} ${String(year).slice(2)}`,
      year,
      month,
      quarter: Math.ceil(month / 3),
      day: 1,
      dayOfWeek: dt.getUTCDay(),
      isWeekend: false,
    };
  }

  const [y0, m0, d0] = lastDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y0, m0 - 1, d0 + step));
  const year = dt.getUTCFullYear();
  const month = dt.getUTCMonth() + 1;
  const day = dt.getUTCDate();
  const dow = dt.getUTCDay();
  return {
    date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    label: `${MONTH_NAMES[month - 1]} ${day}, ${year}`,
    year,
    month,
    quarter: Math.ceil(month / 3),
    day,
    dayOfWeek: dow,
    isWeekend: dow === 0 || dow === 6,
  };
}

/**
 * Generates recursive multi-step future sales forecasts from the last known date.
 * Updates lag buffers and monthly averages dynamically after each step.
 *
 * Uncertainty bands are heuristic residual-based estimates (±1.28σ and ±1.96σ
 * scaled by sqrt(1 + 0.08 * h)) — NOT statistically validated parametric confidence intervals.
 */
export function generateForecast(
  series: TimeSeriesPoint[],
  model: RegressionModel,
  monthlyLookupBase: Map<string, number>,
  residualStd: number,
  horizon: number,
  frequency: Frequency
): ForecastPoint[] {
  if (series.length === 0 || horizon <= 0) return [];

  const historySales = series.map((s) => s.sales);
  const monthlyLookup = new Map<string, number>(monthlyLookupBase);
  const monthlyAccum = new Map<string, { sum: number; count: number }>();

  // Seed monthly accum with existing series values for the latest month
  for (const pt of series) {
    const ym = pt.date.slice(0, 7);
    const prev = monthlyAccum.get(ym) ?? { sum: 0, count: 0 };
    prev.sum += pt.sales;
    prev.count += 1;
    monthlyAccum.set(ym, prev);
  }

  const lastDate = series[series.length - 1].date;
  const forecast: ForecastPoint[] = [];

  // Fallback residual floor if holdout error is extremely tiny
  const meanSales = historySales.reduce((a, b) => a + b, 0) / Math.max(1, historySales.length);
  const sigma = Math.max(residualStd, meanSales * 0.04);

  for (let step = 1; step <= horizon; step++) {
    const meta = advanceDate(lastDate, step, frequency);
    const { features } = buildFeatureVector(meta, historySales, monthlyLookup, frequency);
    const predicted = Math.max(0, model.predictOne(features));

    // Heuristic horizon-widening residual uncertainty band
    const spreadFactor = Math.sqrt(1 + (frequency === 'daily' ? 0.035 : 0.12) * (step - 1));
    const band80 = 1.2816 * sigma * spreadFactor;
    const band95 = 1.96 * sigma * spreadFactor;

    forecast.push({
      date: meta.date,
      label: meta.label,
      predicted: Number(predicted.toFixed(2)),
      lower80: Number(Math.max(0, predicted - band80).toFixed(2)),
      upper80: Number((predicted + band80).toFixed(2)),
      lower95: Number(Math.max(0, predicted - band95).toFixed(2)),
      upper95: Number((predicted + band95).toFixed(2)),
      step,
    });

    historySales.push(predicted);
    const ym = meta.date.slice(0, 7);
    const acc = monthlyAccum.get(ym) ?? { sum: 0, count: 0 };
    acc.sum += predicted;
    acc.count += 1;
    monthlyAccum.set(ym, acc);
    monthlyLookup.set(ym, acc.sum / acc.count);
  }

  return forecast;
}
