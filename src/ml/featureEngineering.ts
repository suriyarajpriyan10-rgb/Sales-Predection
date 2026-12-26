import { EngineeredRow, FeatureSpec, Frequency, TimeSeriesPoint } from './types';

export function getFeatureSpecs(frequency: Frequency): FeatureSpec[] {
  const isDaily = frequency === 'daily';

  const specs: FeatureSpec[] = [
    {
      key: 'year',
      label: 'Year',
      group: 'Calendar',
      description: 'Numeric calendar year (e.g., 2023, 2024, 2025).',
      howItHelps: 'Captures long-term structural growth or contraction across multi-year horizons.',
    },
    {
      key: 'month',
      label: 'Month',
      group: 'Calendar',
      description: 'Month index from 1 (January) to 12 (December).',
      howItHelps: 'Allows tree-based models to learn recurring annual retail cycles and holiday peaks.',
    },
    {
      key: 'quarter',
      label: 'Quarter',
      group: 'Calendar',
      description: 'Fiscal quarter from Q1 (1) to Q4 (4).',
      howItHelps: 'Stabilizes broader seasonal demand shifts across three-month reporting windows.',
    },
  ];

  if (isDaily) {
    specs.push(
      {
        key: 'day',
        label: 'Day of Month',
        group: 'Calendar',
        description: 'Day number from 1 to 31.',
        howItHelps: 'Detects payday cycles, beginning-of-month surges, and end-of-month promotions.',
      },
      {
        key: 'dayOfWeek',
        label: 'Day of Week',
        group: 'Calendar',
        description: 'Weekday index from 0 (Sun) to 6 (Sat).',
        howItHelps: 'Captures recurring weekly shopping rhythms across consumer categories.',
      },
      {
        key: 'isWeekend',
        label: 'Weekend Indicator',
        group: 'Calendar',
        description: 'Binary flag: 1 for Saturday/Sunday, 0 otherwise.',
        howItHelps: 'Explicitly isolates weekend demand lift so models do not blur Sat/Sun with weekday baselines.',
      }
    );
  }

  specs.push(
    {
      key: 'sinMonth',
      label: 'Month Sine',
      group: 'Cyclical',
      description: 'sin(2π · month / 12) smooth seasonal wave.',
      howItHelps: 'Bridges December (12) and January (1) smoothly so linear regression avoids artificial jumps.',
    },
    {
      key: 'cosMonth',
      label: 'Month Cosine',
      group: 'Cyclical',
      description: 'cos(2π · month / 12) phase-shifted seasonal wave.',
      howItHelps: 'Pairs with Month Sine to represent the full 12-month circle uniquely.',
    },
    {
      key: 'lag1',
      label: isDaily ? 'Lag 1 Day' : 'Lag 1 Month',
      group: 'Lag',
      description: 'Sales observed in the immediately preceding period (t − 1).',
      howItHelps: 'Provides immediate momentum memory, strictly computed from past observations only.',
    },
    {
      key: 'lag2',
      label: isDaily ? 'Lag 7 Days' : 'Lag 3 Months',
      group: 'Lag',
      description: isDaily ? 'Sales exactly one week earlier (t − 7).' : 'Sales one quarter earlier (t − 3).',
      howItHelps: isDaily
        ? 'Anchors today to the same weekday last week, eliminating weekday distortion.'
        : 'Anchors forecasts to quarterly demand cadence without future leakage.',
    },
    {
      key: 'prevMonthSales',
      label: 'Previous Month Sales',
      group: 'Lag',
      description: isDaily ? 'Mean daily sales from the prior calendar month.' : 'Sales recorded in the previous month (t − 1).',
      howItHelps: 'Supplies macro monthly baseline context so daily spikes do not over-react.',
    },
    {
      key: 'rollingMeanShort',
      label: isDaily ? 'Rolling Mean (7d)' : 'Rolling Mean (3m)',
      group: 'Rolling',
      description: isDaily ? 'Causal 7-day trailing average (t−7 to t−1).' : 'Causal 3-month trailing average (t−3 to t−1).',
      howItHelps: 'Smooths out random day-to-day noise to reveal the local demand level.',
    },
    {
      key: 'rollingMeanLong',
      label: isDaily ? 'Rolling Mean (28d)' : 'Rolling Mean (6m)',
      group: 'Rolling',
      description: isDaily ? 'Causal 28-day trailing average (t−28 to t−1).' : 'Causal 6-month trailing average (t−6 to t−1).',
      howItHelps: 'Tracks medium-term trajectory and separates durable growth from short-term promotions.',
    }
  );

  return specs;
}

/**
 * Computes strictly causal features for a single target step `index` given a
 * history array of prior sales values. Used identically during training AND
 * recursive multi-step forecasting to guarantee zero train/serve skew.
 */
export function buildFeatureVector(
  meta: { date: string; year: number; month: number; quarter: number; day: number; dayOfWeek: number; isWeekend: boolean },
  historySales: number[],
  monthlyAvgLookup: Map<string, number>,
  frequency: Frequency
): { features: number[]; featureMap: Record<string, number> } {
  const n = historySales.length;
  const fallback = n > 0 ? historySales[n - 1] : 0;

  const getLag = (k: number) => (n - k >= 0 ? historySales[n - k] : fallback);
  const rollingMean = (win: number) => {
    const start = Math.max(0, n - win);
    const slice = historySales.slice(start, n);
    if (slice.length === 0) return fallback;
    return slice.reduce((a, b) => a + b, 0) / slice.length;
  };

  const prevMonthKey =
    meta.month === 1
      ? `${meta.year - 1}-12`
      : `${meta.year}-${String(meta.month - 1).padStart(2, '0')}`;
  const prevMonthSales = monthlyAvgLookup.get(prevMonthKey) ?? rollingMean(frequency === 'daily' ? 28 : 1);

  const sinMonth = Math.sin((2 * Math.PI * meta.month) / 12);
  const cosMonth = Math.cos((2 * Math.PI * meta.month) / 12);

  const featureMap: Record<string, number> = {
    year: meta.year,
    month: meta.month,
    quarter: meta.quarter,
  };

  if (frequency === 'daily') {
    featureMap.day = meta.day;
    featureMap.dayOfWeek = meta.dayOfWeek;
    featureMap.isWeekend = meta.isWeekend ? 1 : 0;
  }

  featureMap.sinMonth = Number(sinMonth.toFixed(4));
  featureMap.cosMonth = Number(cosMonth.toFixed(4));
  featureMap.lag1 = Number(getLag(1).toFixed(2));
  featureMap.lag2 = Number(getLag(frequency === 'daily' ? 7 : 3).toFixed(2));
  featureMap.prevMonthSales = Number(prevMonthSales.toFixed(2));
  featureMap.rollingMeanShort = Number(rollingMean(frequency === 'daily' ? 7 : 3).toFixed(2));
  featureMap.rollingMeanLong = Number(rollingMean(frequency === 'daily' ? 28 : 6).toFixed(2));

  const specs = getFeatureSpecs(frequency);
  const features = specs.map((s) => featureMap[s.key] ?? 0);

  return { features, featureMap };
}

export function buildMonthlyAverageLookup(series: TimeSeriesPoint[]): Map<string, number> {
  const sumMap = new Map<string, { sum: number; count: number }>();
  for (const pt of series) {
    const ym = pt.date.slice(0, 7);
    const prev = sumMap.get(ym) ?? { sum: 0, count: 0 };
    prev.sum += pt.sales;
    prev.count += 1;
    sumMap.set(ym, prev);
  }
  const avgMap = new Map<string, number>();
  for (const [ym, v] of sumMap.entries()) {
    avgMap.set(ym, v.sum / Math.max(1, v.count));
  }
  return avgMap;
}

export function engineerFeatures(
  series: TimeSeriesPoint[],
  frequency: Frequency
): { rows: EngineeredRow[]; specs: FeatureSpec[]; monthlyLookup: Map<string, number> } {
  const specs = getFeatureSpecs(frequency);
  const monthlyLookup = buildMonthlyAverageLookup(series);
  const warmup = frequency === 'daily' ? Math.min(28, Math.floor(series.length * 0.2)) : Math.min(6, Math.floor(series.length * 0.25));

  const rows: EngineeredRow[] = [];
  const historySales: number[] = [];

  for (let i = 0; i < series.length; i++) {
    const pt = series[i];
    if (i >= warmup) {
      const { features, featureMap } = buildFeatureVector(pt, historySales, monthlyLookup, frequency);
      rows.push({
        date: pt.date,
        label: pt.label,
        target: pt.sales,
        features,
        featureMap,
      });
    }
    historySales.push(pt.sales);
  }

  return { rows, specs, monthlyLookup };
}
