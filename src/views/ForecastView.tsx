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
import { Download } from 'lucide-react';
import { ChartCard } from '../components/ChartCard';
import { KpiCard } from '../components/KpiCard';
import { formatCurrency } from '../ml/preprocessing';
import { downloadTextFile, forecastToCsv } from '../ml/pythonBundle';
import { ForecastPoint, Frequency, ModelId, TrainingBundle } from '../ml/types';

interface ForecastViewProps {
  frequency: Frequency;
  onChangeFrequency: (f: Frequency) => void;
  scopeProduct: string;
  productOptions: string[];
  onChangeScopeProduct: (p: string) => void;
  selectedModelId: ModelId;
  onChangeModelId: (m: ModelId) => void;
  horizon: number;
  onChangeHorizon: (h: number) => void;
  bandMode: '80' | '95' | 'off';
  onChangeBandMode: (b: '80' | '95' | 'off') => void;
  bundle: TrainingBundle;
  forecast: ForecastPoint[];
}

export function ForecastView({
  frequency,
  onChangeFrequency,
  scopeProduct,
  productOptions,
  onChangeScopeProduct,
  selectedModelId,
  onChangeModelId,
  horizon,
  onChangeHorizon,
  bandMode,
  onChangeBandMode,
  bundle,
  forecast,
}: ForecastViewProps) {
  const activeModel =
    bundle.models.find((m) => m.id === selectedModelId) ?? bundle.models[0];

  const totalForecast = forecast.reduce((s, f) => s + f.predicted, 0);
  const avgForecast = forecast.length > 0 ? totalForecast / forecast.length : 0;
  const peakForecast = forecast.reduce(
    (best, cur) => (cur.predicted > best.predicted ? cur : best),
    forecast[0] ?? { label: '—', predicted: 0 }
  );

  // Recent history tail + future forecast combined cleanly
  const tailCount = frequency === 'daily' ? 45 : 15;
  const recent = bundle.series.slice(-tailCount).map((pt) => ({
    label: pt.label,
    actual: pt.sales as number | null,
    predicted: null as number | null,
    bandBase: null as number | null,
    bandWidth: null as number | null,
  }));

  const lastActual = recent[recent.length - 1];
  const combined = [
    ...recent.slice(0, -1),
    ...(lastActual
      ? [
          {
            ...lastActual,
            predicted: lastActual.actual,
            bandBase: lastActual.actual,
            bandWidth: 0,
          },
        ]
      : []),
    ...forecast.map((f) => {
      const low = bandMode === '95' ? f.lower95 : f.lower80;
      const high = bandMode === '95' ? f.upper95 : f.upper80;
      return {
        label: f.label,
        actual: null as number | null,
        predicted: f.predicted,
        bandBase: bandMode === 'off' ? null : low,
        bandWidth: bandMode === 'off' ? null : Math.max(0, high - low),
      };
    }),
  ];

  const maxHorizon = frequency === 'daily' ? 90 : 24;
  const minHorizon = frequency === 'daily' ? 7 : 3;

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200/90 rounded-xl p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 items-end">
        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-medium text-slate-500">Cadence</label>
          <div className="flex p-1 bg-slate-100 rounded-lg">
            <button
              onClick={() => onChangeFrequency('monthly')}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                frequency === 'monthly' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Monthly
            </button>
            <button
              onClick={() => onChangeFrequency('daily')}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                frequency === 'daily' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Daily
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-medium text-slate-500">Forecast Scope</label>
          <select
            value={scopeProduct}
            onChange={(e) => onChangeScopeProduct(e.target.value)}
            className="text-xs px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-slate-900 focus:outline-none focus:border-blue-600"
          >
            <option value="ALL">All Products (Total)</option>
            {productOptions.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-medium text-slate-500">ML Model</label>
          <select
            value={selectedModelId}
            onChange={(e) => onChangeModelId(e.target.value as ModelId)}
            className="text-xs px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-slate-900 focus:outline-none focus:border-blue-600"
          >
            {bundle.models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} {m.id === bundle.bestModelId ? '(Best RMSE)' : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between text-[11px] font-medium text-slate-500">
            <span>Horizon</span>
            <span className="font-mono tabular-nums text-slate-900">
              {horizon} {frequency === 'daily' ? 'days' : 'months'}
            </span>
          </div>
          <input
            type="range"
            min={minHorizon}
            max={maxHorizon}
            value={horizon}
            onChange={(e) => onChangeHorizon(Number(e.target.value))}
            className="w-full accent-blue-700 my-1.5"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-medium text-slate-500">Estimated Uncertainty</label>
          <div className="flex p-1 bg-slate-100 rounded-lg">
            {(['80', '95', 'off'] as const).map((mode) => (
              <button
                key={mode}
                onClick={() => onChangeBandMode(mode)}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  bandMode === mode ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {mode === 'off' ? 'Off' : `±${mode}%`}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          label="Projected Total"
          value={formatCurrency(totalForecast, true)}
          meta={`${forecast.length} ${frequency === 'daily' ? 'days' : 'months'} · ${bundle.scopeLabel}`}
          tone="accent"
        />
        <KpiCard
          label={`Avg Projected ${frequency === 'daily' ? 'Day' : 'Month'}`}
          value={formatCurrency(avgForecast)}
          meta={activeModel.name}
        />
        <KpiCard
          label="Peak Forecast Period"
          value={formatCurrency(peakForecast.predicted)}
          meta={peakForecast.label}
        />
        <KpiCard
          label="Holdout Residual Std (σ)"
          value={formatCurrency(activeModel.residualStd)}
          meta={`Basis for estimated uncertainty band`}
        />
      </div>

      <ChartCard
        title="Recursive Multi-Step Sales Forecast"
        subtitle="Each future step feeds its own prediction back into lag and rolling-average features. Shaded band shows heuristic residual uncertainty, not a statistically validated parametric confidence interval."
        actions={
          <button
            onClick={() =>
              downloadTextFile(
                forecastToCsv(forecast, activeModel.name, bundle.scopeLabel),
                `forecast_${scopeProduct === 'ALL' ? 'total' : scopeProduct.replace(/\s+/g, '_')}.csv`
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Download Forecast CSV
          </button>
        }
      >
        <div className="h-[340px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={combined} margin={{ top: 10, right: 16, left: 6, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} minTickGap={22} />
              <YAxis tickFormatter={(v) => formatCurrency(Number(v), true)} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={66} />
              <Tooltip
                contentStyle={{ backgroundColor: '#fff', borderColor: '#cbd5e1', borderRadius: '8px', fontSize: '12px' }}
                formatter={(value: unknown, name: unknown) => {
                  if (name === 'bandBase' || name === 'bandWidth') return [null, null];
                  return [formatCurrency(Number(value)), name === 'actual' ? 'Historical Actual' : 'Forecasted Sales'];
                }}
              />
              {bandMode !== 'off' && (
                <>
                  <Area type="monotone" dataKey="bandBase" stackId="band" stroke="none" fill="transparent" isAnimationActive={false} />
                  <Area type="monotone" dataKey="bandWidth" stackId="band" stroke="none" fill="#dbeafe" fillOpacity={0.75} isAnimationActive={false} />
                </>
              )}
              <Line type="monotone" dataKey="actual" stroke="#0f172a" strokeWidth={2} dot={false} connectNulls={false} />
              <Line type="monotone" dataKey="predicted" stroke="#1d4ed8" strokeWidth={2.25} strokeDasharray="5 4" dot={false} connectNulls={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-3 text-xs text-slate-500">
          Uncertainty note: Bands are calculated as <span className="font-mono">ŷ ± z · σ · √(1 + k·(h−1))</span> using empirical holdout residual standard deviation σ. They serve as planning guides rather than exact probability guarantees.
        </div>
      </ChartCard>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <ChartCard
          title="Feature Importance"
          subtitle={`Learned relative contributions for ${activeModel.name}`}
        >
          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={activeModel.featureImportances.slice(0, 10)}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis
                  type="number"
                  tickFormatter={(v) => `${(Number(v) * 100).toFixed(0)}%`}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  tick={{ fontSize: 11.5, fill: '#334155' }}
                  axisLine={false}
                  tickLine={false}
                  width={126}
                />
                <Tooltip
                  formatter={(v: unknown) => [`${(Number(v) * 100).toFixed(1)}%`, 'Relative Weight']}
                  contentStyle={{ backgroundColor: '#fff', borderColor: '#cbd5e1', borderRadius: '8px', fontSize: '12px' }}
                />
                <Bar dataKey="importance" fill="#1d4ed8" radius={[0, 4, 4, 0]} barSize={16} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          title="Forecast Schedule Table"
          subtitle={`Step-by-step predicted sales for next ${forecast.length} ${frequency === 'daily' ? 'days' : 'months'}`}
        >
          <div className="max-h-[290px] overflow-y-auto">
            <table className="w-full text-[12.5px]">
              <thead className="sticky top-0 bg-white border-b border-slate-200 text-left text-slate-500">
                <tr>
                  <th className="py-2 pr-2 font-medium">#</th>
                  <th className="py-2 px-2 font-medium">Date</th>
                  <th className="py-2 px-2 font-medium text-right">Predicted</th>
                  <th className="py-2 pl-2 font-medium text-right">
                    Est. {bandMode === '95' ? '95%' : '80%'} Range
                  </th>
                </tr>
              </thead>
              <tbody>
                {forecast.map((f) => (
                  <tr key={f.date} className="border-b border-slate-100 last:border-none">
                    <td className="py-2 pr-2 font-mono tabular-nums text-slate-400">{f.step}</td>
                    <td className="py-2 px-2 font-mono tabular-nums text-slate-800 whitespace-nowrap">{f.date}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums font-medium text-blue-700">
                      {formatCurrency(f.predicted)}
                    </td>
                    <td className="py-2 pl-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {bandMode === '95'
                        ? `${formatCurrency(f.lower95)} – ${formatCurrency(f.upper95)}`
                        : `${formatCurrency(f.lower80)} – ${formatCurrency(f.upper80)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ChartCard>
      </div>
    </div>
  );
}
