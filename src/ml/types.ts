export type Frequency = 'daily' | 'monthly';

export type ModelId = 'linear' | 'decision_tree' | 'random_forest' | 'gradient_boosting';

export type NavSection =
  | 'home'
  | 'dataset'
  | 'historical'
  | 'trends'
  | 'forecast'
  | 'models'
  | 'products'
  | 'regions'
  | 'export';

export interface SalesRecord {
  id: number;
  date: string; // YYYY-MM-DD
  timestamp: number;
  product: string;
  category: string;
  region: string;
  quantity: number;
  unitPrice: number;
  sales: number;
}

export interface ColumnMapping {
  date: string;
  product: string | null;
  category: string | null;
  region: string | null;
  quantity: string | null;
  unitPrice: string | null;
  sales: string;
}

export interface PreprocessingReport {
  sourceName: string;
  rawRowCount: number;
  cleanRowCount: number;
  duplicatesRemoved: number;
  missingValuesImputed: number;
  invalidDatesDropped: number;
  zeroOrNegativeSalesAdjusted: number;
  detectedFrequency: Frequency;
  dateRangeStart: string;
  dateRangeEnd: string;
  uniqueProducts: number;
  uniqueCategories: number;
  uniqueRegions: number;
  columnMapping: ColumnMapping;
  cleaningNotes: string[];
}

export interface TimeSeriesPoint {
  date: string; // YYYY-MM-DD for daily, YYYY-MM for monthly
  label: string;
  sales: number;
  quantity: number;
  orders: number;
  isWeekend: boolean;
  year: number;
  month: number; // 1-12
  quarter: number; // 1-4
  day: number; // 1-31
  dayOfWeek: number; // 0 (Sun) - 6 (Sat)
}

export interface EngineeredRow {
  date: string;
  label: string;
  target: number;
  features: number[];
  featureMap: Record<string, number>;
}

export interface FeatureSpec {
  key: string;
  label: string;
  group: 'Calendar' | 'Cyclical' | 'Lag' | 'Rolling';
  description: string;
  howItHelps: string;
}

export interface ModelMetrics {
  mae: number;
  mse: number;
  rmse: number;
  mape: number | null; // null if all actuals are zero
  mapeValidCount: number;
  mapeExcludedZeroCount: number;
  r2: number;
}

export interface ModelPredictionPoint {
  date: string;
  label: string;
  actual: number;
  predicted: number;
  residual: number;
}

export interface FeatureImportance {
  key: string;
  label: string;
  group: string;
  importance: number; // normalized 0-1
}

export interface TrainedModelResult {
  id: ModelId;
  name: string;
  family: string;
  shortDesc: string;
  metrics: ModelMetrics;
  trainMetrics: ModelMetrics;
  predictions: ModelPredictionPoint[];
  trainPredictions: ModelPredictionPoint[];
  featureImportances: FeatureImportance[];
  residualStd: number;
  trainingTimeMs: number;
  hyperparameters: Record<string, string | number>;
}

export interface ForecastPoint {
  date: string;
  label: string;
  predicted: number;
  lower80: number;
  upper80: number;
  lower95: number;
  upper95: number;
  step: number;
}

export interface DecompositionPoint {
  date: string;
  label: string;
  observed: number;
  trend: number | null;
  seasonal: number;
  residual: number | null;
  zScore: number;
  isAnomaly: boolean;
  anomalyDirection: 'spike' | 'dip' | null;
}

export interface ProductSummary {
  product: string;
  category: string;
  totalSales: number;
  totalQuantity: number;
  avgUnitPrice: number;
  orderCount: number;
  sharePct: number;
  firstHalfSales: number;
  secondHalfSales: number;
  growthPct: number;
}

export interface RegionSummary {
  region: string;
  totalSales: number;
  totalQuantity: number;
  orderCount: number;
  sharePct: number;
  topCategory: string;
  growthPct: number;
  categoryBreakdown: Record<string, number>;
}

export interface TrainingBundle {
  frequency: Frequency;
  scopeLabel: string;
  splitRatio: number;
  trainSize: number;
  testSize: number;
  trainStart: string;
  trainEnd: string;
  testStart: string;
  testEnd: string;
  featureSpecs: FeatureSpec[];
  sampleEngineeredRows: EngineeredRow[];
  models: TrainedModelResult[];
  bestModelId: ModelId;
  series: TimeSeriesPoint[];
}
