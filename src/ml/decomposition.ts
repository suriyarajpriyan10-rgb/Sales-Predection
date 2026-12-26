import { DecompositionPoint, TimeSeriesPoint } from './types';

/**
 * Genuine additive seasonal decomposition (matching statsmodels seasonal_decompose):
 *   Observed(t) = Trend(t) + Seasonal(t) + Residual(t)
 * Uses a centered moving average for Trend (with 2xMA for even periods),
 * phase-averaged zero-centered Seasonal indices, and Z-score anomaly detection on Residuals.
 */
export function decomposeSeries(
  series: TimeSeriesPoint[],
  period: number,
  anomalyThreshold = 2.4
): {
  points: DecompositionPoint[];
  periodUsed: number;
  trendSlopePct: number;
  seasonalStrength: number;
  anomalyCount: number;
  peakSeasonLabel: string;
  lowSeasonLabel: string;
} {
  const n = series.length;
  const effectivePeriod = Math.max(2, Math.min(period, Math.floor(n / 2)));

  if (n < 6) {
    return {
      points: series.map((pt) => ({
        date: pt.date,
        label: pt.label,
        observed: pt.sales,
        trend: pt.sales,
        seasonal: 0,
        residual: 0,
        zScore: 0,
        isAnomaly: false,
        anomalyDirection: null,
      })),
      periodUsed: effectivePeriod,
      trendSlopePct: 0,
      seasonalStrength: 0,
      anomalyCount: 0,
      peakSeasonLabel: '—',
      lowSeasonLabel: '—',
    };
  }

  const values = series.map((p) => p.sales);
  const trend: (number | null)[] = new Array(n).fill(null);

  if (effectivePeriod % 2 === 1) {
    const half = Math.floor(effectivePeriod / 2);
    for (let i = half; i < n - half; i++) {
      let sum = 0;
      for (let j = i - half; j <= i + half; j++) sum += values[j];
      trend[i] = sum / effectivePeriod;
    }
  } else {
    const half = effectivePeriod / 2;
    for (let i = half; i < n - half; i++) {
      let sum = 0.5 * values[i - half] + 0.5 * values[i + half];
      for (let j = i - half + 1; j < i + half; j++) sum += values[j];
      trend[i] = sum / effectivePeriod;
    }
  }

  // Detrended phase averages
  const phaseSums = new Array(effectivePeriod).fill(0);
  const phaseCounts = new Array(effectivePeriod).fill(0);

  for (let i = 0; i < n; i++) {
    if (trend[i] !== null) {
      const phase = i % effectivePeriod;
      phaseSums[phase] += values[i] - trend[i]!;
      phaseCounts[phase] += 1;
    }
  }

  const rawSeasonal = phaseSums.map((sum, p) => (phaseCounts[p] > 0 ? sum / phaseCounts[p] : 0));
  const seasonalMean = rawSeasonal.reduce((a, b) => a + b, 0) / effectivePeriod;
  const centeredSeasonal = rawSeasonal.map((s) => s - seasonalMean);

  const residuals: (number | null)[] = new Array(n).fill(null);
  const validResiduals: number[] = [];
  for (let i = 0; i < n; i++) {
    if (trend[i] !== null) {
      const res = values[i] - trend[i]! - centeredSeasonal[i % effectivePeriod];
      residuals[i] = res;
      validResiduals.push(res);
    }
  }

  const resMean =
    validResiduals.length > 0 ? validResiduals.reduce((a, b) => a + b, 0) / validResiduals.length : 0;
  const resVar =
    validResiduals.length > 1
      ? validResiduals.reduce((s, v) => s + (v - resMean) ** 2, 0) / (validResiduals.length - 1)
      : 0;
  const resStd = Math.sqrt(resVar) || 1;

  // Compute seasonal strength: 1 - Var(R) / Var(S + R)
  const srValues: number[] = [];
  for (let i = 0; i < n; i++) {
    if (trend[i] !== null) srValues.push(values[i] - trend[i]!);
  }
  const srMean = srValues.length > 0 ? srValues.reduce((a, b) => a + b, 0) / srValues.length : 0;
  const srVar =
    srValues.length > 1 ? srValues.reduce((s, v) => s + (v - srMean) ** 2, 0) / (srValues.length - 1) : 0;
  const seasonalStrength = srVar > 0 ? Math.max(0, Math.min(1, 1 - resVar / srVar)) : 0;

  // Trend slope percentage from start to end of non-null trend values
  const validTrendPts = trend.filter((v): v is number => v !== null);
  const firstTrend = validTrendPts.slice(0, Math.max(1, Math.floor(validTrendPts.length * 0.1)));
  const lastTrend = validTrendPts.slice(-Math.max(1, Math.floor(validTrendPts.length * 0.1)));
  const startAvg = firstTrend.reduce((a, b) => a + b, 0) / Math.max(1, firstTrend.length);
  const endAvg = lastTrend.reduce((a, b) => a + b, 0) / Math.max(1, lastTrend.length);
  const trendSlopePct = startAvg > 0 ? ((endAvg - startAvg) / startAvg) * 100 : 0;

  // Identify peak and trough season labels
  let maxIdx = 0;
  let minIdx = 0;
  for (let i = 1; i < centeredSeasonal.length; i++) {
    if (centeredSeasonal[i] > centeredSeasonal[maxIdx]) maxIdx = i;
    if (centeredSeasonal[i] < centeredSeasonal[minIdx]) minIdx = i;
  }

  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  const labelForPhase = (phaseIdx: number) => {
    const samplePt = series[phaseIdx];
    if (effectivePeriod === 7 && samplePt) return dayNames[samplePt.dayOfWeek];
    if (effectivePeriod === 12 && samplePt) return monthNames[samplePt.month - 1];
    return `Phase ${phaseIdx + 1}`;
  };

  let anomalyCount = 0;
  const points: DecompositionPoint[] = series.map((pt, i) => {
    const tr = trend[i];
    const seas = centeredSeasonal[i % effectivePeriod];
    const res = residuals[i];
    const z = res !== null ? (res - resMean) / resStd : 0;
    const isAnomaly = res !== null && Math.abs(z) >= anomalyThreshold;
    if (isAnomaly) anomalyCount++;

    return {
      date: pt.date,
      label: pt.label,
      observed: Number(pt.sales.toFixed(2)),
      trend: tr !== null ? Number(tr.toFixed(2)) : null,
      seasonal: Number(seas.toFixed(2)),
      residual: res !== null ? Number(res.toFixed(2)) : null,
      zScore: Number(z.toFixed(2)),
      isAnomaly,
      anomalyDirection: isAnomaly ? (z > 0 ? 'spike' : 'dip') : null,
    };
  });

  return {
    points,
    periodUsed: effectivePeriod,
    trendSlopePct: Number(trendSlopePct.toFixed(1)),
    seasonalStrength: Number(seasonalStrength.toFixed(2)),
    anomalyCount,
    peakSeasonLabel: labelForPhase(maxIdx),
    lowSeasonLabel: labelForPhase(minIdx),
  };
}
