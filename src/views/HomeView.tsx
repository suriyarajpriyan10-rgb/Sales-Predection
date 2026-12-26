import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight } from 'lucide-react';
import { ChartCard } from '../components/ChartCard';
import { KpiCard } from '../components/KpiCard';
import { formatCurrency } from '../ml/preprocessing';
import {
  ForecastPoint,
  Frequency,
  NavSection,
  PreprocessingReport,
  ProductSummary,
  RegionSummary,
  TimeSeriesPoint,
  TrainingBundle,
} from '../ml/types';

interface HomeViewProps {
  series: TimeSeriesPoint[];
  frequency: Frequency;
  bundle: TrainingBundle;
  forecast: ForecastPoint[];
  selectedModelName: string;
  products: ProductSummary[];
  regions: RegionSummary[];
  report: PreprocessingReport;
  onNavigate: (section: NavSection) => void;
}

export function HomeView({
  series,
  frequency,
  bundle,
  forecast,
  selectedModelName,
  products,
  regions,
  report,
  onNavigate,
}: HomeViewProps) {
  const totalSales = series.reduce((s, p) => s + p.sales, 0);
  const avgSales = series.length > 0 ? totalSales / series.length : 0;
  const peakPoint = series.reduce(
    (best, cur) => (cur.sales > best.sales ? cur : best),
    series[0] ?? { label: '—', sales: 0 }
  );
  const forecastTotal = forecast.reduce((s, f) => s + f.predicted, 0);
  const bestModel = bundle.models.find((m) => m.id === bundle.bestModelId) ?? bundle.models[0];

  // Combine last 60 daily or last 18 monthly actuals with forecast points
  const tailCount = frequency === 'daily' ? 60 : 18;
  const recentActuals = series.slice(-tailCount).map((pt) => ({
    label: pt.label,
    date: pt.date,
    actual: pt.sales,
    predicted: null as number | null,
    lower80: null as number | null,
    band80Width: null as number | null,
  }));

  const lastActual = recentActuals[recentActuals.length - 1];
  const forecastRows = forecast.map((f, idx) => ({
    label: f.label,
    date: f.date,
    actual: idx === 0 && lastActual ? null : null,
    predicted: f.predicted,
    lower80: f.lower80,
    band80Width: Math.max(0, f.upper80 - f.lower80),
  }));

  // Connect forecast line smoothly from last actual point
  const chartData = [
    ...recentActuals.slice(0, -1),
    ...(lastActual
      ? [
          {
            ...lastActual,
            predicted: lastActual.actual,
            lower80: lastActual.actual,
            band80Width: 0,
          },
        ]
      : []),
    ...forecastRows,
  ];

  const sortedModels = [...bundle.models].sort((a, b) => a.metrics.rmse - b.metrics.rmse);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          label="Total Historical Sales"
          value={formatCurrency(totalSales, true)}
          meta={`${report.dateRangeStart} to ${report.dateRangeEnd}`}
        />
        <KpiCard
          label={`Average ${frequency === 'daily' ? 'Daily' : 'Monthly'} Sales`}
          value={formatCurrency(avgSales)}
          meta={`Peak: ${formatCurrency(peakPoint.sales)} (${peakPoint.label})`}
        />
        <KpiCard
          label="Best Model (Holdout RMSE)"
          value={formatCurrency(bestModel?.metrics.rmse ?? 0)}
          meta={`${bestModel?.name ?? '—'} · R² ${bestModel?.metrics.r2.toFixed(3) ?? '0'}`}
          tone="accent"
        />
        <KpiCard
          label={`Forecasted (${forecast.length} ${frequency === 'daily' ? 'days' : 'mo'})`}
          value={formatCurrency(forecastTotal, true)}
          meta={`Generated via ${selectedModelName}`}
          tone="positive"
        />
      </div>

      <ChartCard
        title="Actual Sales & Active Forecast Horizon"
        subtitle={`Recent ${frequency} actuals seamlessly linked to ${forecast.length}-step recursive predictions with heuristic ±80% residual uncertainty band.`}
        actions={
          <button
            onClick={() => onNavigate('forecast')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer whitespace-nowrap"
          >
            Open Forecasting Studio
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        }
      >
        <div className="h-[340px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 10, right: 16, left: 6, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={{ stroke: '#cbd5e1' }}
                minTickGap={28}
              />
              <YAxis
                tickFormatter={(v) => formatCurrency(Number(v), true)}
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={false}
                width={66}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#ffffff',
                  borderColor: '#cbd5e1',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
                formatter={(value: unknown, name: unknown) => {
                  if (name === 'lower80' || name === 'band80Width') return [null, null];
                  const num = Number(value);
                  if (!Number.isFinite(num)) return ['—', String(name)];
                  return [formatCurrency(num), name === 'actual' ? 'Actual Sales' : 'Forecasted Sales'];
                }}
              />
              <Area
                type="monotone"
                dataKey="lower80"
                stackId="est80"
                stroke="none"
                fill="transparent"
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="band80Width"
                stackId="est80"
                stroke="none"
                fill="#dbeafe"
                fillOpacity={0.75}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="actual"
                stroke="#0f172a"
                strokeWidth={2}
                dot={false}
                connectNulls={false}
              />
              <Line
                type="monotone"
                dataKey="predicted"
                stroke="#1d4ed8"
                strokeWidth={2.25}
                strokeDasharray="5 4"
                dot={false}
                connectNulls={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-0.5 bg-slate-900 inline-block" /> Historical Actual
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-0.5 border-t-2 border-dashed border-blue-700 inline-block" /> Forecast ({selectedModelName})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-2.5 bg-blue-100 border border-blue-200 inline-block" /> Estimated ±80% Residual Band (Heuristic)
          </span>
        </div>
      </ChartCard>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <ChartCard
          title="Model Leaderboard"
          subtitle={`Chronological ${Math.round(bundle.splitRatio * 100)}/${Math.round((1 - bundle.splitRatio) * 100)} split · Ranked by RMSE`}
          actions={
            <button
              onClick={() => onNavigate('models')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer whitespace-nowrap"
            >
              Compare All
            </button>
          }
          className="xl:col-span-2"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Model</th>
                  <th className="py-2.5 px-3 font-medium text-right">MAE</th>
                  <th className="py-2.5 px-3 font-medium text-right">RMSE</th>
                  <th className="py-2.5 px-3 font-medium text-right">MAPE</th>
                  <th className="py-2.5 pl-3 font-medium text-right">R²</th>
                </tr>
              </thead>
              <tbody>
                {sortedModels.map((m, idx) => (
                  <tr
                    key={m.id}
                    className={`border-b border-slate-100 last:border-none ${
                      idx === 0 ? 'bg-blue-50/40' : ''
                    }`}
                  >
                    <td className="py-3 pr-4">
                      <div className="font-medium text-slate-900">
                        {m.name}
                        {idx === 0 && (
                          <span className="ml-2 text-[11px] font-medium text-blue-700">
                            · Best
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">{m.family}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatCurrency(m.metrics.mae)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                      {formatCurrency(m.metrics.rmse)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {m.metrics.mape !== null ? `${m.metrics.mape.toFixed(1)}%` : 'N/A'}
                    </td>
                    <td className="py-3 pl-3 text-right font-mono tabular-nums text-slate-700">
                      {m.metrics.r2.toFixed(3)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ChartCard>

        <ChartCard
          title="Revenue by Region"
          subtitle="Cumulative sales share"
          actions={
            <button
              onClick={() => onNavigate('regions')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer whitespace-nowrap"
            >
              Details
            </button>
          }
        >
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={regions}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis
                  type="number"
                  tickFormatter={(v) => formatCurrency(Number(v), true)}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="region"
                  tick={{ fontSize: 12, fill: '#334155' }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                />
                <Tooltip
                  formatter={(v: unknown) => [formatCurrency(Number(v)), 'Total Sales']}
                  contentStyle={{
                    backgroundColor: '#fff',
                    borderColor: '#cbd5e1',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="totalSales" fill="#0f766e" radius={[0, 4, 4, 0]} barSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <ChartCard
        title="Top Performing Products"
        subtitle="Ranked by total historical revenue across all regions"
        actions={
          <button
            onClick={() => onNavigate('products')}
            className="text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer whitespace-nowrap"
          >
            View All Products
          </button>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2.5 pr-4 font-medium">Product</th>
                <th className="py-2.5 px-3 font-medium">Category</th>
                <th className="py-2.5 px-3 font-medium text-right">Units Sold</th>
                <th className="py-2.5 px-3 font-medium text-right">Revenue</th>
                <th className="py-2.5 px-3 font-medium text-right">Share</th>
                <th className="py-2.5 pl-3 font-medium text-right">Half-Split Trend</th>
              </tr>
            </thead>
            <tbody>
              {products.slice(0, 6).map((p) => (
                <tr key={p.product} className="border-b border-slate-100 last:border-none hover:bg-slate-50/70">
                  <td className="py-2.5 pr-4 font-medium text-slate-900">{p.product}</td>
                  <td className="py-2.5 px-3 text-slate-600">{p.category}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    {p.totalQuantity.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                    {formatCurrency(p.totalSales)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                    {p.sharePct.toFixed(1)}%
                  </td>
                  <td
                    className={`py-2.5 pl-3 text-right font-mono tabular-nums font-medium ${
                      p.growthPct >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {p.growthPct >= 0 ? '+' : ''}
                    {p.growthPct.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ChartCard>
    </div>
  );
}
