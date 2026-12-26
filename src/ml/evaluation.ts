import { ModelMetrics, ModelPredictionPoint } from './types';

/**
 * Evaluates predictions against actuals with zero-safe MAPE handling.
 * Zero actual rows are explicitly excluded from the MAPE denominator and counted.
 */
export function computeMetrics(actuals: number[], predicted: number[]): ModelMetrics {
  const n = Math.min(actuals.length, predicted.length);
  if (n === 0) {
    return {
      mae: 0,
      mse: 0,
      rmse: 0,
      mape: null,
      mapeValidCount: 0,
      mapeExcludedZeroCount: 0,
      r2: 0,
    };
  }

  let absErrSum = 0;
  let sqErrSum = 0;
  let pctErrSum = 0;
  let mapeValidCount = 0;
  let mapeExcludedZeroCount = 0;
  let actualSum = 0;

  for (let i = 0; i < n; i++) {
    const a = actuals[i];
    const p = predicted[i];
    const err = a - p;
    actualSum += a;
    absErrSum += Math.abs(err);
    sqErrSum += err * err;

    if (Math.abs(a) > 1e-9) {
      pctErrSum += Math.abs(err / a);
      mapeValidCount++;
    } else {
      mapeExcludedZeroCount++;
    }
  }

  const mae = absErrSum / n;
  const mse = sqErrSum / n;
  const rmse = Math.sqrt(mse);
  const mape = mapeValidCount > 0 ? (pctErrSum / mapeValidCount) * 100 : null;

  const meanActual = actualSum / n;
  let ssTot = 0;
  for (let i = 0; i < n; i++) {
    ssTot += (actuals[i] - meanActual) ** 2;
  }
  const r2 = ssTot > 1e-9 ? 1 - sqErrSum / ssTot : 0;

  return {
    mae: Number(mae.toFixed(2)),
    mse: Number(mse.toFixed(2)),
    rmse: Number(rmse.toFixed(2)),
    mape: mape !== null ? Number(mape.toFixed(2)) : null,
    mapeValidCount,
    mapeExcludedZeroCount,
    r2: Number(r2.toFixed(4)),
  };
}

export function buildPredictionPoints(
  meta: { date: string; label: string }[],
  actuals: number[],
  predicted: number[]
): ModelPredictionPoint[] {
  return meta.map((m, i) => {
    const p = Math.max(0, predicted[i]);
    const a = actuals[i];
    return {
      date: m.date,
      label: m.label,
      actual: Number(a.toFixed(2)),
      predicted: Number(p.toFixed(2)),
      residual: Number((a - p).toFixed(2)),
    };
  });
}

export function computeResidualStd(actuals: number[], predicted: number[]): number {
  const n = Math.min(actuals.length, predicted.length);
  if (n <= 1) return 0;
  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    const err = actuals[i] - Math.max(0, predicted[i]);
    sumSq += err * err;
  }
  return Math.sqrt(sumSq / Math.max(1, n - 1));
}
