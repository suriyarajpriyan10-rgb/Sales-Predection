import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChartCard } from '../components/ChartCard';
import { KpiCard } from '../components/KpiCard';
import { formatCurrency } from '../ml/preprocessing';
import { ModelId, TrainingBundle } from '../ml/types';

interface ModelsViewProps {
  bundle: TrainingBundle;
  splitRatio: number;
  onChangeSplitRatio: (ratio: number) => void;
  onSelectForForecast: (id: ModelId) => void;
}

const MODEL_COLORS: Record<ModelId, string> = {
  linear: '#64748b',
  decision_tree: '#d97706',
  random_forest: '#1d4ed8',
  gradient_boosting: '#0f766e',
};

export function ModelsView({
  bundle,
  splitRatio,
  onChangeSplitRatio,
  onSelectForForecast,
}: ModelsViewProps) {
  const [visibleModels, setVisibleModels] = useState<Record<ModelId, boolean>>({
    linear: true,
    decision_tree: false,
    random_forest: true,
    gradient_boosting: true,
  });

  const bestModel = bundle.models.find((m) => m.id === bundle.bestModelId) ?? bundle.models[0];
  const totalZeroExcluded = bestModel?.metrics.mapeExcludedZeroCount ?? 0;

  const sortedModels = useMemo(
    () => [...bundle.models].sort((a, b) => a.metrics.rmse - b.metrics.rmse),
    [bundle.models]
  );

  // Merge actual vs predicted curves on the chronological holdout test set
  const comparisonSeries = useMemo(() => {
    const base = bundle.models[0]?.predictions ?? [];
    return base.map((pt, idx) => {
      const row: Record<string, string | number> = {
        label: pt.label,
        date: pt.date,
        actual: pt.actual,
      };
      for (const m of bundle.models) {
        row[m.id] = m.predictions[idx]?.predicted ?? 0;
      }
      return row;
    });
  }, [bundle.models]);

  const errorBarData = sortedModels.map((m) => ({
    name: m.name.replace(' Regressor', ''),
    rmse: m.metrics.rmse,
    mae: m.metrics.mae,
    id: m.id,
  }));

  const residualData = useMemo(() => {
    return bestModel.predictions.map((p) => ({
      label: p.label,
      residual: p.residual,
    }));
  }, [bestModel]);

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200/90 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <div className="text-sm font-semibold text-slate-900">
            Chronological Train–Test Split (Leakage-Free)
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            Train: {bundle.trainSize} periods ({bundle.trainStart} → {bundle.trainEnd}) · Test: {bundle.testSize} periods ({bundle.testStart} → {bundle.testEnd})
          </div>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span className="font-medium text-slate-600 whitespace-nowrap">
            Train Share: <span className="font-mono tabular-nums text-slate-900">{Math.round(splitRatio * 100)}%</span>
          </span>
          <input
            type="range"
            min={0.65}
            max={0.9}
            step={0.05}
            value={splitRatio}
            onChange={(e) => onChangeSplitRatio(Number(e.target.value))}
            className="w-36 accent-blue-700"
          />
        </div>
      </section>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard label="Winning Model" value={bestModel.name.replace(' Regressor', '')} meta="Lowest holdout RMSE" tone="accent" />
        <KpiCard label="Best RMSE" value={formatCurrency(bestModel.metrics.rmse)} meta={`MAE: ${formatCurrency(bestModel.metrics.mae)}`} />
        <KpiCard
          label="Best MAPE (Zero-Safe)"
          value={bestModel.metrics.mape !== null ? `${bestModel.metrics.mape.toFixed(2)}%` : 'N/A'}
          meta={`${totalZeroExcluded} zero-actual rows excluded`}
        />
        <KpiCard label="Best Holdout R²" value={bestModel.metrics.r2.toFixed(4)} meta={`Train R²: ${bestModel.trainMetrics.r2.toFixed(4)}`} />
      </div>

      <ChartCard
        title="Full Evaluation Matrix (Holdout Test Set)"
        subtitle="MAE, MSE, RMSE, Zero-Safe MAPE, and R² computed strictly on unseen future periods."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2.5 pr-4 font-medium">Model</th>
                <th className="py-2.5 px-3 font-medium text-right">MAE</th>
                <th className="py-2.5 px-3 font-medium text-right">MSE</th>
                <th className="py-2.5 px-3 font-medium text-right">RMSE</th>
                <th className="py-2.5 px-3 font-medium text-right">MAPE</th>
                <th className="py-2.5 px-3 font-medium text-right">R²</th>
                <th className="py-2.5 px-3 font-medium text-right">Fit Time</th>
                <th className="py-2.5 pl-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {sortedModels.map((m, idx) => (
                <tr key={m.id} className={`border-b border-slate-100 last:border-none ${idx === 0 ? 'bg-blue-50/40' : ''}`}>
                  <td className="py-3 pr-4">
                    <div className="font-medium text-slate-900">
                      {m.name}
                      {idx === 0 && <span className="ml-2 text-[11px] font-medium text-blue-700">· Best</span>}
                    </div>
                    <div className="text-xs text-slate-500">{m.shortDesc}</div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">{formatCurrency(m.metrics.mae)}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">{Math.round(m.metrics.mse).toLocaleString()}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">{formatCurrency(m.metrics.rmse)}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                    {m.metrics.mape !== null ? `${m.metrics.mape.toFixed(2)}%` : 'N/A'}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">{m.metrics.r2.toFixed(4)}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-500">{m.trainingTimeMs.toFixed(1)} ms</td>
                  <td className="py-3 pl-3 text-right">
                    <button
                      onClick={() => onSelectForForecast(m.id)}
                      className="text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer whitespace-nowrap"
                    >
                      Use Model
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3 text-xs text-slate-500">
          Zero-safe MAPE policy: any holdout period with Actual Sales = $0 is excluded from the percentage-error denominator to prevent division-by-zero distortion. ({totalZeroExcluded} excluded in this split.)
        </div>
      </ChartCard>

      <ChartCard
        title="Holdout Actual vs. Predicted Overlay"
        subtitle="Toggle individual models to inspect tracking accuracy on the unseen test window."
        actions={
          <div className="flex flex-wrap gap-1.5">
            {bundle.models.map((m) => (
              <button
                key={m.id}
                onClick={() =>
                  setVisibleModels((prev) => ({ ...prev, [m.id]: !prev[m.id] }))
                }
                className={`px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer transition-colors whitespace-nowrap ${
                  visibleModels[m.id]
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {m.name.replace(' Regressor', '')}
              </button>
            ))}
          </div>
        }
      >
        <div className="h-[320px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={comparisonSeries} margin={{ top: 10, right: 16, left: 6, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} minTickGap={24} />
              <YAxis tickFormatter={(v) => formatCurrency(Number(v), true)} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={64} />
              <Tooltip
                contentStyle={{ backgroundColor: '#fff', borderColor: '#cbd5e1', borderRadius: '8px', fontSize: '12px' }}
                formatter={(v: unknown, name: unknown) => [
                  formatCurrency(Number(v)),
                  name === 'actual'
                    ? 'Actual Sales'
                    : bundle.models.find((m) => m.id === String(name))?.name ?? String(name),
                ]}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Line type="monotone" dataKey="actual" name="Actual Sales" stroke="#0f172a" strokeWidth={2.2} dot={false} />
              {bundle.models
                .filter((m) => visibleModels[m.id])
                .map((m) => (
                  <Line
                    key={m.id}
                    type="monotone"
                    dataKey={m.id}
                    name={m.name}
                    stroke={MODEL_COLORS[m.id]}
                    strokeWidth={1.75}
                    strokeDasharray="4 3"
                    dot={false}
                  />
                ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </ChartCard>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <ChartCard title="RMSE vs. MAE Comparison" subtitle="Lower error bars indicate superior generalization">
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={errorBarData} margin={{ top: 8, right: 12, left: 6, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} tickLine={false} />
                <YAxis tickFormatter={(v) => formatCurrency(Number(v), true)} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={60} />
                <Tooltip formatter={(v: unknown) => formatCurrency(Number(v))} contentStyle={{ backgroundColor: '#fff', borderColor: '#cbd5e1', borderRadius: '8px', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="rmse" name="RMSE" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="mae" name="MAE" fill="#64748b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          title={`Holdout Residuals (${bestModel.name})`}
          subtitle="Actual minus predicted — ideally centered around $0 with no systematic drift"
        >
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={residualData} margin={{ top: 8, right: 12, left: 6, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} minTickGap={26} />
                <YAxis tickFormatter={(v) => formatCurrency(Number(v), true)} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={60} />
                <ReferenceLine y={0} stroke="#64748b" />
                <Tooltip formatter={(v: unknown) => [formatCurrency(Number(v)), 'Residual']} contentStyle={{ backgroundColor: '#fff', borderColor: '#cbd5e1', borderRadius: '8px', fontSize: '12px' }} />
                <Bar dataKey="residual">
                  {residualData.map((r, i) => (
                    <Cell key={i} fill={r.residual >= 0 ? '#0f766e' : '#dc2626'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <ChartCard
        title="Engineered Feature Reference (Module 3)"
        subtitle="All lag and rolling features are strictly causal (shifted backward) to eliminate future data leakage."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2.5 pr-4 font-medium">Feature</th>
                <th className="py-2.5 px-3 font-medium">Group</th>
                <th className="py-2.5 px-3 font-medium">Definition</th>
                <th className="py-2.5 pl-3 font-medium">Forecasting Benefit</th>
              </tr>
            </thead>
            <tbody>
              {bundle.featureSpecs.map((f) => (
                <tr key={f.key} className="border-b border-slate-100 last:border-none">
                  <td className="py-2.5 pr-4 font-medium text-slate-900 whitespace-nowrap">{f.label}</td>
                  <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">{f.group}</td>
                  <td className="py-2.5 px-3 text-slate-600">{f.description}</td>
                  <td className="py-2.5 pl-3 text-slate-700">{f.howItHelps}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ChartCard>
    </div>
  );
}
