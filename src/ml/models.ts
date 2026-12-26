import { buildPredictionPoints, computeMetrics, computeResidualStd } from './evaluation';
import { engineerFeatures } from './featureEngineering';
import {
  FeatureImportance,
  FeatureSpec,
  Frequency,
  ModelId,
  TimeSeriesPoint,
  TrainedModelResult,
  TrainingBundle,
} from './types';

function mulberry32(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface RegressionModel {
  id: ModelId;
  predictOne(x: number[]): number;
  getImportances(): number[];
}

/* ---------------- 1. Linear Regression (Standardized Ridge-stabilized OLS) ---------------- */

function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivotRow][col])) pivotRow = r;
    }
    if (Math.abs(M[pivotRow][col]) < 1e-12) continue;
    [M[col], M[pivotRow]] = [M[pivotRow], M[col]];

    const div = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= div;

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let j = col; j <= n; j++) M[r][j] -= factor * M[col][j];
    }
  }

  return M.map((row) => (Number.isFinite(row[n]) ? row[n] : 0));
}

function fitLinearRegression(X: number[][], y: number[], ridgeLambda = 0.2): RegressionModel {
  const n = X.length;
  const p = X[0]?.length ?? 0;

  const means = new Array(p).fill(0);
  const stds = new Array(p).fill(1);
  for (let j = 0; j < p; j++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += X[i][j];
    means[j] = s / Math.max(1, n);
    let v = 0;
    for (let i = 0; i < n; i++) v += (X[i][j] - means[j]) ** 2;
    const sd = Math.sqrt(v / Math.max(1, n));
    stds[j] = sd > 1e-8 ? sd : 1;
  }

  const yMean = y.reduce((a, b) => a + b, 0) / Math.max(1, n);

  // Build normal equations: (Z^T Z + λI) w = Z^T (y - yMean)
  const A: number[][] = Array.from({ length: p }, () => new Array(p).fill(0));
  const b: number[] = new Array(p).fill(0);

  for (let i = 0; i < n; i++) {
    const z = X[i].map((val, j) => (val - means[j]) / stds[j]);
    const yc = y[i] - yMean;
    for (let j = 0; j < p; j++) {
      b[j] += z[j] * yc;
      for (let k = j; k < p; k++) {
        A[j][k] += z[j] * z[k];
      }
    }
  }
  for (let j = 0; j < p; j++) {
    A[j][j] += ridgeLambda;
    for (let k = 0; k < j; k++) A[j][k] = A[k][j];
  }

  const weights = solveLinearSystem(A, b);
  const absW = weights.map((w) => Math.abs(w));
  const sumW = absW.reduce((a, c) => a + c, 0) || 1;

  return {
    id: 'linear',
    predictOne(x: number[]) {
      let pred = yMean;
      for (let j = 0; j < p; j++) {
        pred += weights[j] * ((x[j] - means[j]) / stds[j]);
      }
      return Math.max(0, pred);
    },
    getImportances() {
      return absW.map((w) => w / sumW);
    },
  };
}

/* ---------------- 2. CART Decision Tree Regressor ---------------- */

interface TreeNode {
  isLeaf: boolean;
  value: number;
  featureIdx?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
}

function fitDecisionTree(
  X: number[][],
  y: number[],
  options: {
    maxDepth: number;
    minSamplesLeaf: number;
    maxFeatures?: number;
    rand?: () => number;
  }
): { root: TreeNode; importances: number[] } {
  const n = X.length;
  const p = X[0]?.length ?? 0;
  const importances = new Array(p).fill(0);
  const rand = options.rand ?? mulberry32(42);
  const featureIndicesAll = Array.from({ length: p }, (_, i) => i);

  const pickFeatures = (): number[] => {
    const k = options.maxFeatures;
    if (!k || k >= p) return featureIndicesAll;
    const pool = [...featureIndicesAll];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, k);
  };

  function meanOf(indices: number[]): number {
    let s = 0;
    for (const idx of indices) s += y[idx];
    return s / Math.max(1, indices.length);
  }

  function build(indices: number[], depth: number): TreeNode {
    const leafVal = meanOf(indices);
    if (
      depth >= options.maxDepth ||
      indices.length < options.minSamplesLeaf * 2
    ) {
      return { isLeaf: true, value: leafVal };
    }

    let totalSum = 0;
    let totalSq = 0;
    for (const idx of indices) {
      totalSum += y[idx];
      totalSq += y[idx] * y[idx];
    }
    const parentSSE = Math.max(0, totalSq - (totalSum * totalSum) / indices.length);
    if (parentSSE < 1e-9) return { isLeaf: true, value: leafVal };

    let bestGain = 0;
    let bestFeat = -1;
    let bestThresh = 0;

    const candidates = pickFeatures();

    for (const f of candidates) {
      const pairs = indices.map((idx) => ({ x: X[idx][f], y: y[idx] }));
      pairs.sort((a, b) => a.x - b.x);

      let leftSum = 0;
      let leftSq = 0;
      const m = pairs.length;

      // Sample up to 24 evenly spaced candidate thresholds per feature for speed
      const step = Math.max(1, Math.floor(m / 24));
      let nextCheck = options.minSamplesLeaf - 1;

      for (let i = 0; i < m - options.minSamplesLeaf; i++) {
        const yi = pairs[i].y;
        leftSum += yi;
        leftSq += yi * yi;

        if (i < nextCheck) continue;
        if (pairs[i].x === pairs[i + 1].x) continue;
        nextCheck = i + step;

        const leftN = i + 1;
        const rightN = m - leftN;
        if (leftN < options.minSamplesLeaf || rightN < options.minSamplesLeaf) continue;

        const rightSum = totalSum - leftSum;
        const rightSq = totalSq - leftSq;
        const leftSSE = Math.max(0, leftSq - (leftSum * leftSum) / leftN);
        const rightSSE = Math.max(0, rightSq - (rightSum * rightSum) / rightN);
        const gain = parentSSE - (leftSSE + rightSSE);

        if (gain > bestGain) {
          bestGain = gain;
          bestFeat = f;
          bestThresh = 0.5 * (pairs[i].x + pairs[i + 1].x);
        }
      }
    }

    if (bestFeat === -1 || bestGain <= 1e-7) {
      return { isLeaf: true, value: leafVal };
    }

    const leftIdx: number[] = [];
    const rightIdx: number[] = [];
    for (const idx of indices) {
      if (X[idx][bestFeat] <= bestThresh) leftIdx.push(idx);
      else rightIdx.push(idx);
    }

    if (leftIdx.length < options.minSamplesLeaf || rightIdx.length < options.minSamplesLeaf) {
      return { isLeaf: true, value: leafVal };
    }

    importances[bestFeat] += bestGain;

    return {
      isLeaf: false,
      value: leafVal,
      featureIdx: bestFeat,
      threshold: bestThresh,
      left: build(leftIdx, depth + 1),
      right: build(rightIdx, depth + 1),
    };
  }

  const allIdx = Array.from({ length: n }, (_, i) => i);
  const root = build(allIdx, 0);
  return { root, importances };
}

function predictTree(node: TreeNode, x: number[]): number {
  let curr = node;
  while (!curr.isLeaf) {
    if (x[curr.featureIdx!] <= curr.threshold!) curr = curr.left!;
    else curr = curr.right!;
  }
  return curr.value;
}

function fitDecisionTreeModel(X: number[][], y: number[], maxDepth: number, minSamplesLeaf: number): RegressionModel {
  const { root, importances } = fitDecisionTree(X, y, { maxDepth, minSamplesLeaf });
  const sum = importances.reduce((a, b) => a + b, 0) || 1;
  return {
    id: 'decision_tree',
    predictOne: (x) => Math.max(0, predictTree(root, x)),
    getImportances: () => importances.map((v) => v / sum),
  };
}

/* ---------------- 3. Random Forest Regressor (Bagged CART Ensemble) ---------------- */

function fitRandomForestModel(
  X: number[][],
  y: number[],
  options: { nEstimators: number; maxDepth: number; minSamplesLeaf: number; seed?: number }
): RegressionModel {
  const n = X.length;
  const p = X[0]?.length ?? 0;
  const rand = mulberry32(options.seed ?? 1337);
  const maxFeatures = Math.max(2, Math.round(p * 0.65));

  const trees: TreeNode[] = [];
  const totalImp = new Array(p).fill(0);

  for (let t = 0; t < options.nEstimators; t++) {
    const bootX: number[][] = [];
    const bootY: number[] = [];
    for (let i = 0; i < n; i++) {
      const idx = Math.floor(rand() * n);
      bootX.push(X[idx]);
      bootY.push(y[idx]);
    }
    const { root, importances } = fitDecisionTree(bootX, bootY, {
      maxDepth: options.maxDepth,
      minSamplesLeaf: options.minSamplesLeaf,
      maxFeatures,
      rand,
    });
    trees.push(root);
    for (let j = 0; j < p; j++) totalImp[j] += importances[j];
  }

  const sum = totalImp.reduce((a, b) => a + b, 0) || 1;

  return {
    id: 'random_forest',
    predictOne(x: number[]) {
      let sumPred = 0;
      for (const tree of trees) sumPred += predictTree(tree, x);
      return Math.max(0, sumPred / Math.max(1, trees.length));
    },
    getImportances: () => totalImp.map((v) => v / sum),
  };
}

/* ---------------- 4. Gradient Boosting Regressor (XGBoost-style sequential trees) ---------------- */

function fitGradientBoostingModel(
  X: number[][],
  y: number[],
  options: { nEstimators: number; learningRate: number; maxDepth: number; minSamplesLeaf: number }
): RegressionModel {
  const n = X.length;
  const p = X[0]?.length ?? 0;
  const basePred = y.reduce((a, b) => a + b, 0) / Math.max(1, n);
  const currentPreds = new Array(n).fill(basePred);
  const trees: TreeNode[] = [];
  const totalImp = new Array(p).fill(0);
  const rand = mulberry32(9001);

  for (let t = 0; t < options.nEstimators; t++) {
    const residuals = y.map((yi, i) => yi - currentPreds[i]);
    const { root, importances } = fitDecisionTree(X, residuals, {
      maxDepth: options.maxDepth,
      minSamplesLeaf: options.minSamplesLeaf,
      maxFeatures: Math.max(3, Math.round(p * 0.85)),
      rand,
    });
    trees.push(root);
    for (let j = 0; j < p; j++) totalImp[j] += importances[j];
    for (let i = 0; i < n; i++) {
      currentPreds[i] += options.learningRate * predictTree(root, X[i]);
    }
  }

  const sum = totalImp.reduce((a, b) => a + b, 0) || 1;

  return {
    id: 'gradient_boosting',
    predictOne(x: number[]) {
      let pred = basePred;
      for (const tree of trees) pred += options.learningRate * predictTree(tree, x);
      return Math.max(0, pred);
    },
    getImportances: () => totalImp.map((v) => v / sum),
  };
}

/* ---------------- Orchestrator with strict chronological train-test split ---------------- */

function normalizeImportances(raw: number[], specs: FeatureSpec[]): FeatureImportance[] {
  return specs
    .map((s, idx) => ({
      key: s.key,
      label: s.label,
      group: s.group,
      importance: Number((raw[idx] ?? 0).toFixed(4)),
    }))
    .sort((a, b) => b.importance - a.importance);
}

export interface FullTrainingOutput {
  bundle: TrainingBundle;
  fittedModels: Record<ModelId, RegressionModel>;
  monthlyLookup: Map<string, number>;
}

export function trainAllModels(
  series: TimeSeriesPoint[],
  frequency: Frequency,
  splitRatio: number,
  scopeLabel: string
): FullTrainingOutput {
  const { rows, specs, monthlyLookup } = engineerFeatures(series, frequency);

  const clampedRatio = Math.max(0.6, Math.min(0.9, splitRatio));
  const rawSplitIdx = Math.floor(rows.length * clampedRatio);
  const splitIdx = Math.max(Math.min(6, rows.length - 1), Math.min(rows.length - 2, rawSplitIdx));

  const trainRows = rows.slice(0, splitIdx);
  const testRows = rows.slice(splitIdx);

  const XTrain = trainRows.map((r) => r.features);
  const yTrain = trainRows.map((r) => r.target);
  const XTest = testRows.map((r) => r.features);
  const yTest = testRows.map((r) => r.target);

  const isSmall = trainRows.length < 60;

  const modelConfigs: {
    id: ModelId;
    name: string;
    family: string;
    shortDesc: string;
    hyperparameters: Record<string, string | number>;
    train: () => RegressionModel;
  }[] = [
    {
      id: 'linear',
      name: 'Linear Regression',
      family: 'Parametric (OLS + Ridge)',
      shortDesc: 'Fits a weighted linear combination across calendar, cyclical, lag, and rolling features.',
      hyperparameters: { standardization: 'z-score', regularization: 'L2 (λ=0.2)' },
      train: () => fitLinearRegression(XTrain, yTrain, 0.2),
    },
    {
      id: 'decision_tree',
      name: 'Decision Tree Regressor',
      family: 'Non-parametric CART',
      shortDesc: 'Partitions feature space into piecewise-constant sales regimes minimizing MSE.',
      hyperparameters: { max_depth: isSmall ? 4 : 6, min_samples_leaf: isSmall ? 2 : 5 },
      train: () => fitDecisionTreeModel(XTrain, yTrain, isSmall ? 4 : 6, isSmall ? 2 : 5),
    },
    {
      id: 'random_forest',
      name: 'Random Forest Regressor',
      family: 'Bagged Tree Ensemble',
      shortDesc: 'Averages bootstrap-sampled CART trees with random feature subsets to cut variance.',
      hyperparameters: { n_estimators: isSmall ? 30 : 36, max_depth: isSmall ? 5 : 8, min_samples_leaf: isSmall ? 2 : 3 },
      train: () =>
        fitRandomForestModel(XTrain, yTrain, {
          nEstimators: isSmall ? 30 : 36,
          maxDepth: isSmall ? 5 : 8,
          minSamplesLeaf: isSmall ? 2 : 3,
          seed: 1337,
        }),
    },
    {
      id: 'gradient_boosting',
      name: 'Gradient Boosting',
      family: 'Sequential Boosted Trees',
      shortDesc: 'XGBoost-style sequential trees correcting residual forecast errors with shrinkage.',
      hyperparameters: {
        n_estimators: isSmall ? 32 : 42,
        learning_rate: 0.08,
        max_depth: isSmall ? 2 : 3,
      },
      train: () =>
        fitGradientBoostingModel(XTrain, yTrain, {
          nEstimators: isSmall ? 32 : 42,
          learningRate: 0.08,
          maxDepth: isSmall ? 2 : 3,
          minSamplesLeaf: isSmall ? 2 : 4,
        }),
    },
  ];

  const fittedModels = {} as Record<ModelId, RegressionModel>;
  const results: TrainedModelResult[] = [];

  for (const cfg of modelConfigs) {
    const t0 = performance.now();
    const model = cfg.train();
    const elapsed = Number((performance.now() - t0).toFixed(1));
    fittedModels[cfg.id] = model;

    const trainPreds = XTrain.map((x) => model.predictOne(x));
    const testPreds = XTest.map((x) => model.predictOne(x));

    const metrics = computeMetrics(yTest, testPreds);
    const trainMetrics = computeMetrics(yTrain, trainPreds);
    const residualStd = computeResidualStd(yTest, testPreds);

    results.push({
      id: cfg.id,
      name: cfg.name,
      family: cfg.family,
      shortDesc: cfg.shortDesc,
      metrics,
      trainMetrics,
      predictions: buildPredictionPoints(testRows, yTest, testPreds),
      trainPredictions: buildPredictionPoints(trainRows, yTrain, trainPreds),
      featureImportances: normalizeImportances(model.getImportances(), specs),
      residualStd: Number(residualStd.toFixed(2)),
      trainingTimeMs: elapsed,
      hyperparameters: cfg.hyperparameters,
    });
  }

  // Select best model by lowest holdout RMSE
  const best = [...results].sort((a, b) => a.metrics.rmse - b.metrics.rmse)[0];

  return {
    bundle: {
      frequency,
      scopeLabel,
      splitRatio: clampedRatio,
      trainSize: trainRows.length,
      testSize: testRows.length,
      trainStart: trainRows[0]?.date ?? '—',
      trainEnd: trainRows[trainRows.length - 1]?.date ?? '—',
      testStart: testRows[0]?.date ?? '—',
      testEnd: testRows[testRows.length - 1]?.date ?? '—',
      featureSpecs: specs,
      sampleEngineeredRows: rows.slice(-12),
      models: results,
      bestModelId: best?.id ?? 'random_forest',
      series,
    },
    fittedModels,
    monthlyLookup,
  };
}
