import { useState } from 'react';
import { Download, FileArchive, FileSpreadsheet, Printer } from 'lucide-react';
import { ChartCard } from '../components/ChartCard';
import { ArchitectureDiagramSvg } from '../components/DataFlowSvg';
import { formatCurrency } from '../ml/preprocessing';
import {
  downloadPythonProjectZip,
  downloadTextFile,
  forecastToCsv,
  modelComparisonToCsv,
  recordsToCsv,
} from '../ml/pythonBundle';
import {
  ForecastPoint,
  PreprocessingReport,
  ProductSummary,
  RegionSummary,
  SalesRecord,
  TrainingBundle,
} from '../ml/types';

interface ExportReportViewProps {
  records: SalesRecord[];
  report: PreprocessingReport;
  bundle: TrainingBundle;
  forecast: ForecastPoint[];
  selectedModelName: string;
  products: ProductSummary[];
  regions: RegionSummary[];
}

export function ExportReportView({
  records,
  report,
  bundle,
  forecast,
  selectedModelName,
  products,
  regions,
}: ExportReportViewProps) {
  const [zipping, setZipping] = useState(false);

  const bestModel = bundle.models.find((m) => m.id === bundle.bestModelId) ?? bundle.models[0];
  const totalSales = records.reduce((s, r) => s + r.sales, 0);
  const forecastTotal = forecast.reduce((s, f) => s + f.predicted, 0);
  const sortedModels = [...bundle.models].sort((a, b) => a.metrics.rmse - b.metrics.rmse);

  const handleDownloadZip = async () => {
    setZipping(true);
    try {
      await downloadPythonProjectZip(records, bundle, forecast, selectedModelName, report);
    } finally {
      setZipping(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 no-print">
        <button
          onClick={() => downloadTextFile(forecastToCsv(forecast, selectedModelName, bundle.scopeLabel), 'forecast_results.csv')}
          className="text-left bg-white border border-slate-200/90 hover:border-blue-400 rounded-xl p-5 transition-colors cursor-pointer group"
        >
          <FileSpreadsheet className="w-5 h-5 text-blue-700 mb-3" />
          <div className="text-sm font-semibold text-slate-900 group-hover:text-blue-700">Forecast Results CSV</div>
          <div className="text-xs text-slate-500 mt-1">{forecast.length} predicted periods with estimated bands</div>
        </button>

        <button
          onClick={() => downloadTextFile(modelComparisonToCsv(bundle), 'model_comparison.csv')}
          className="text-left bg-white border border-slate-200/90 hover:border-blue-400 rounded-xl p-5 transition-colors cursor-pointer group"
        >
          <Download className="w-5 h-5 text-teal-700 mb-3" />
          <div className="text-sm font-semibold text-slate-900 group-hover:text-blue-700">Model Comparison CSV</div>
          <div className="text-xs text-slate-500 mt-1">MAE, MSE, RMSE, Zero-Safe MAPE, R²</div>
        </button>

        <button
          onClick={() => downloadTextFile(recordsToCsv(records), 'sales_data.csv')}
          className="text-left bg-white border border-slate-200/90 hover:border-blue-400 rounded-xl p-5 transition-colors cursor-pointer group"
        >
          <Download className="w-5 h-5 text-slate-700 mb-3" />
          <div className="text-sm font-semibold text-slate-900 group-hover:text-blue-700">Cleaned Sales CSV</div>
          <div className="text-xs text-slate-500 mt-1">{records.length.toLocaleString()} preprocessed rows</div>
        </button>

        <button
          onClick={handleDownloadZip}
          disabled={zipping}
          className="text-left bg-blue-700 hover:bg-blue-800 text-white rounded-xl p-5 transition-colors cursor-pointer disabled:opacity-60"
        >
          <FileArchive className="w-5 h-5 text-blue-100 mb-3" />
          <div className="text-sm font-semibold">
            {zipping ? 'Packaging ZIP...' : 'Python / Streamlit Project (.zip)'}
          </div>
          <div className="text-xs text-blue-100 mt-1">app.py, src/*.py, CSVs, README & requirements</div>
        </button>
      </section>

      <ChartCard
        title="Academic Internship Project Report (Print / PDF Ready)"
        subtitle="Dynamically populated with live experimental results from the active dataset and trained models."
        className="print-only-full"
        actions={
          <button
            onClick={() => window.print()}
            className="no-print inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / Save as PDF
          </button>
        }
      >
        <article className="space-y-8 text-[14px] leading-relaxed text-slate-800 max-w-4xl">
          {/* Cover Header */}
          <div className="pb-6 border-b border-slate-200 print-avoid-break">
            <div className="text-xs font-medium text-blue-700">
              Free Online AI &amp; Data Science Internship · Data Alcott Systems (www.dataalcott.com)
            </div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 mt-2">
              AI Sales Prediction System
            </h1>
            <p className="text-slate-600 mt-2">
              Time Series Forecasting, Seasonal Decomposition, and Machine Learning Model Comparison
            </p>
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <div className="text-slate-500">Student Name</div>
                <div className="font-semibold text-slate-900">Suriya Priyan</div>
              </div>
              <div>
                <div className="text-slate-500">Student Code</div>
                <div className="font-mono font-semibold text-slate-900">DAS017656</div>
              </div>
              <div>
                <div className="text-slate-500">Task ID</div>
                <div className="font-mono font-semibold text-slate-900">AI-DS-005</div>
              </div>
              <div>
                <div className="text-slate-500">Domain</div>
                <div className="font-semibold text-slate-900">Data Science &amp; Analytics</div>
              </div>
            </div>
          </div>

          {/* Abstract */}
          <section className="space-y-2 print-avoid-break">
            <h2 className="font-display text-lg font-semibold text-slate-900">1. Abstract</h2>
            <p>
              Accurate sales forecasting helps retail businesses plan inventory, reduce stockouts,
              and allocate marketing budgets efficiently. This project presents an end-to-end AI
              Sales Prediction System built with historical retail sales data ({report.dateRangeStart}{' '}
              to {report.dateRangeEnd}, {report.cleanRowCount.toLocaleString()} clean records,{' '}
              {formatCurrency(totalSales)} cumulative revenue). Four regression algorithms—Linear
              Regression, Decision Tree, Random Forest, and Gradient Boosting—were trained using
              strictly chronological train–test splitting and causal lag/rolling features to prevent
              data leakage. On the current {bundle.frequency} evaluation split ({bundle.testSize}{' '}
              unseen test periods), <strong>{bestModel.name}</strong> achieved the lowest RMSE of{' '}
              <strong>{formatCurrency(bestModel.metrics.rmse)}</strong> (MAE{' '}
              {formatCurrency(bestModel.metrics.mae)}, R² {bestModel.metrics.r2.toFixed(4)}).
            </p>
          </section>

          {/* Problem & Objectives */}
          <section className="space-y-2 print-avoid-break">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              2. Problem Statement &amp; Objectives
            </h2>
            <p>
              Many small and mid-sized retailers rely on manual spreadsheet averages or intuition to
              estimate next month&apos;s demand. Those heuristics struggle to capture multi-year growth
              trends, annual holiday surges, weekend demand shifts, and product-level differences.
              This system automates preprocessing, seasonal decomposition, causal feature
              engineering, multi-model evaluation, anomaly detection, and interactive forecasting
              with downloadable CSV reports.
            </p>
          </section>

          {/* System Architecture */}
          <section className="space-y-3 print-avoid-break">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              3. System Architecture &amp; Data Flow
            </h2>
            <ArchitectureDiagramSvg />
            <p className="text-xs text-slate-500">
              Figure 1: End-to-end processing pipeline from CSV ingestion through preprocessing,
              causal feature generation, chronological model training, evaluation, and recursive
              horizon forecasting.
            </p>
          </section>

          {/* Dataset & Preprocessing */}
          <section className="space-y-2 print-avoid-break">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              4. Dataset Description &amp; Preprocessing
            </h2>
            <p>
              Source file <strong>{report.sourceName}</strong> contained{' '}
              {report.rawRowCount.toLocaleString()} raw rows. Automated preprocessing converted all
              timestamps to ISO format, removed {report.duplicatesRemoved} exact duplicate record(s),
              and imputed {report.missingValuesImputed} missing cell(s) using algebraic
              relationships (Sales = Quantity × Unit Price) followed by median fallback. The cleaned
              dataset spans {report.uniqueProducts} products, {report.uniqueCategories} categories,
              and {report.uniqueRegions} regions.
            </p>
          </section>

          {/* Model Comparison Table */}
          <section className="space-y-3 print-avoid-break">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              5. Model Evaluation Results
            </h2>
            <p>
              Models were trained on {bundle.trainSize} chronological periods ({bundle.trainStart}{' '}
              to {bundle.trainEnd}) and evaluated on {bundle.testSize} unseen future periods (
              {bundle.testStart} to {bundle.testEnd}). Zero actual sales rows are excluded from the
              MAPE denominator ({bestModel.metrics.mapeExcludedZeroCount} excluded in this run).
            </p>
            <table className="w-full text-xs border border-slate-200">
              <thead className="bg-slate-50">
                <tr className="border-b border-slate-200 text-left">
                  <th className="py-2 px-3 font-semibold">Model</th>
                  <th className="py-2 px-3 font-semibold text-right">MAE</th>
                  <th className="py-2 px-3 font-semibold text-right">MSE</th>
                  <th className="py-2 px-3 font-semibold text-right">RMSE</th>
                  <th className="py-2 px-3 font-semibold text-right">MAPE</th>
                  <th className="py-2 px-3 font-semibold text-right">R²</th>
                </tr>
              </thead>
              <tbody>
                {sortedModels.map((m) => (
                  <tr key={m.id} className="border-b border-slate-100 last:border-none">
                    <td className="py-2 px-3 font-medium">
                      {m.name} {m.id === bundle.bestModelId ? '(Selected Best)' : ''}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{formatCurrency(m.metrics.mae)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{Math.round(m.metrics.mse).toLocaleString()}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">{formatCurrency(m.metrics.rmse)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{m.metrics.mape !== null ? `${m.metrics.mape.toFixed(2)}%` : 'N/A'}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{m.metrics.r2.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* Forecast & Business Insights */}
          <section className="space-y-2 print-avoid-break">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              6. Sales Forecasting &amp; Business Insights
            </h2>
            <p>
              Using <strong>{selectedModelName}</strong>, the recursive forecasting engine projected{' '}
              <strong>{formatCurrency(forecastTotal)}</strong> in total sales across the next{' '}
              {forecast.length} {bundle.frequency === 'daily' ? 'days' : 'months'} for{' '}
              <strong>{bundle.scopeLabel}</strong>. The top revenue product is{' '}
              <strong>{products[0]?.product ?? '—'}</strong> ({products[0]?.sharePct ?? 0}% share)
              and the leading territory is <strong>{regions[0]?.region ?? '—'}</strong> (
              {regions[0]?.sharePct ?? 0}% share). Uncertainty bands displayed in charts represent
              heuristic residual-based estimates scaled by forecast horizon rather than formally
              validated parametric confidence intervals.
            </p>
          </section>

          {/* Advantages, Limitations, Future Work */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-6 print-avoid-break">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 mb-1.5">
                7. Advantages &amp; Limitations
              </h2>
              <p className="text-[13px] text-slate-700">
                <strong>Advantages:</strong> Zero data leakage via chronological splitting, real
                client-side CSV processing, multi-model comparison, product-level forecasting, and
                reproducible Python/Streamlit source export.
              </p>
              <p className="text-[13px] text-slate-700 mt-2">
                <strong>Limitations:</strong> External drivers such as weather, competitor pricing,
                supply disruptions, and ad spend are not yet included. Recursive multi-step
                forecasts accumulate error over very long horizons.
              </p>
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 mb-1.5">
                8. Future Enhancements &amp; References
              </h2>
              <p className="text-[13px] text-slate-700">
                Planned extensions include SARIMAX/Prophet benchmarks, promotional calendar flags,
                conformal prediction intervals, automated inventory reorder alerts, and ERP/POS
                connectors.
              </p>
              <p className="text-[12px] text-slate-500 mt-2">
                References: Hyndman &amp; Athanasopoulos, <em>Forecasting: Principles and Practice</em>;
                Scikit-learn Documentation; Statsmodels Time Series Analysis; Streamlit Documentation.
              </p>
            </div>
          </section>
        </article>
      </ChartCard>
    </div>
  );
}
