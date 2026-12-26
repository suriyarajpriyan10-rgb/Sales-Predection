import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChartCard } from '../components/ChartCard';
import { KpiCard } from '../components/KpiCard';
import { decomposeSeries } from '../ml/decomposition';
import { aggregateTimeSeries, formatCurrency } from '../ml/preprocessing';
import { SalesRecord } from '../ml/types';

interface TrendsViewProps {
  records: SalesRecord[];
}

export function TrendsView({ records }: TrendsViewProps) {
  const [decompMode, setDecompMode] = useState<'monthly' | 'daily'>('monthly');
  const [zThreshold, setZThreshold] = useState(2.2);

  const series = useMemo(
    () => aggregateTimeSeries(records, decompMode),
    [records, decompMode]
  );

  const period = decompMode === 'monthly' ? 12 : 7;

  const decomp = useMemo(
    () => decomposeSeries(series, period, zThreshold),
    [series, period, zThreshold]
  );

  const anomalyRows = useMemo(
    () =>
      decomp.points
        .filter((p) => p.isAnomaly)
        .sort((a, b) => Math.abs(b.zScore) - Math.abs(a.zScore)),
    [decomp]
  );

  // Downsample only visual scatter display if daily series is very long
  const chartPoints = useMemo(() => {
    const pts = decomp.points;
    if (decompMode === 'monthly' || pts.length <= 260) {
      return pts.map((p) => ({
        ...p,
        anomalyValue: p.isAnomaly ? p.observed : null,
      }));
    }
    return pts.slice(-260).map((p) => ({
      ...p,
      anomalyValue: p.isAnomaly ? p.observed : null,
    }));
  }, [decomp, decompMode]);

  const seasonalCycle = useMemo(() => {
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return decomp.points.slice(0, decomp.periodUsed).map((p, idx) => {
      const sample = series[idx];
      return {
        phase:
          decompMode === 'monthly'
            ? p.label.split(' ')[0]
            : sample
            ? dayNames[sample.dayOfWeek]
            : `P${idx + 1}`,
        seasonal: p.seasonal,
      };
    });
  }, [decomp, decompMode, series]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200/90 rounded-xl p-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            onClick={() => setDecompMode('monthly')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              decompMode === 'monthly'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Monthly Annual Cycle (Period 12)
          </button>
          <button
            onClick={() => setDecompMode('daily')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              decompMode === 'daily'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Daily Weekly Cycle (Period 7)
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <label className="text-slate-600 font-medium whitespace-nowrap">
            Anomaly Z-Score Cutoff: <span className="font-mono tabular-nums text-slate-900">±{zThreshold.toFixed(1)}</span>
          </label>
          <input
            type="range"
            min={1.6}
            max={3.5}
            step={0.1}
            value={zThreshold}
            onChange={(e) => setZThreshold(Number(e.target.value))}
            className="w-32 accent-blue-700"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          label="Trend Change"
          value={`${decomp.trendSlopePct >= 0 ? '+' : ''}${decomp.trendSlopePct.toFixed(1)}%`}
          meta="Start-to-end smoothed trend"
          tone={decomp.trendSlopePct >= 0 ? 'positive' : 'negative'}
        />
        <KpiCard
          label="Seasonal Strength"
          value={`${(decomp.seasonalStrength * 100).toFixed(0)}%`}
          meta={`1 − Var(R) / Var(S + R)`}
        />
        <KpiCard
          label="Peak / Trough Cycle"
          value={decomp.peakSeasonLabel}
          meta={`Lowest: ${decomp.lowSeasonLabel}`}
        />
        <KpiCard
          label="Flagged Anomalies"
          value={String(decomp.anomalyCount)}
          meta={`|Residual Z| ≥ ${zThreshold.toFixed(1)}`}
          tone={decomp.anomalyCount > 0 ? 'negative' : 'neutral'}
        />
      </div>

      <ChartCard
        title="Observed Sales vs. Extracted Trend & Detected Anomalies"
        subtitle={
          decompMode === 'daily'
            ? 'Showing the most recent 260 days for visual legibility; anomaly table covers full history.'
            : 'Centered moving average trend isolates multi-year momentum from seasonal peaks and random shocks.'
        }
      >
        <div className="h-[310px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartPoints} margin={{ top: 10, right: 16, left: 6, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} minTickGap={24} />
              <YAxis tickFormatter={(v) => formatCurrency(Number(v), true)} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={64} />
              <Tooltip
                contentStyle={{ backgroundColor: '#fff', borderColor: '#cbd5e1', borderRadius: '8px', fontSize: '12px' }}
                formatter={(v: unknown, name: unknown) => [
                  formatCurrency(Number(v)),
                  name === 'observed' ? 'Observed' : name === 'trend' ? 'Trend' : 'Anomaly',
                ]}
              />
              <Line type="monotone" dataKey="observed" stroke="#64748b" strokeWidth={1.5} dot={false} />
              <Line type="monotone" dataKey="trend" stroke="#0f766e" strokeWidth={2.5} dot={false} connectNulls />
              <Scatter dataKey="anomalyValue" fill="#dc2626" name="anomaly" />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </ChartCard>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <ChartCard
          title="Seasonal Component Indices"
          subtitle={`Zero-centered additive seasonal lift per ${decompMode === 'monthly' ? 'month' : 'day of cycle'}`}
        >
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={seasonalCycle} margin={{ top: 8, right: 12, left: 6, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="phase" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} />
                <YAxis tickFormatter={(v) => formatCurrency(Number(v), true)} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={64} />
                <ReferenceLine y={0} stroke="#94a3b8" />
                <Tooltip formatter={(v: unknown) => [formatCurrency(Number(v)), 'Seasonal Effect']} contentStyle={{ backgroundColor: '#fff', borderColor: '#cbd5e1', borderRadius: '8px', fontSize: '12px' }} />
                <Bar dataKey="seasonal" radius={[3, 3, 3, 3]}>
                  {seasonalCycle.map((entry, i) => (
                    <Cell key={i} fill={entry.seasonal >= 0 ? '#d97706' : '#64748b'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          title="Residual Component"
          subtitle="Unexplained variance after removing trend and seasonal components"
        >
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartPoints.filter((p) => p.residual !== null)} margin={{ top: 8, right: 12, left: 6, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} minTickGap={26} />
                <YAxis tickFormatter={(v) => formatCurrency(Number(v), true)} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={64} />
                <ReferenceLine y={0} stroke="#94a3b8" />
                <Tooltip formatter={(v: unknown) => [formatCurrency(Number(v)), 'Residual']} contentStyle={{ backgroundColor: '#fff', borderColor: '#cbd5e1', borderRadius: '8px', fontSize: '12px' }} />
                <Bar dataKey="residual">
                  {chartPoints
                    .filter((p) => p.residual !== null)
                    .map((entry, i) => (
                      <Cell key={i} fill={entry.isAnomaly ? '#dc2626' : '#94a3b8'} />
                    ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <ChartCard
        title="Detected Sales Anomalies"
        subtitle={`Periods where |Residual Z-score| ≥ ${zThreshold.toFixed(1)} (promotional spikes or operational dips).`}
      >
        {anomalyRows.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">
            No anomalies exceed ±{zThreshold.toFixed(1)} standard deviations. Lower the Z-score cutoff slider to inspect milder deviations.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Date</th>
                  <th className="py-2.5 px-3 font-medium">Type</th>
                  <th className="py-2.5 px-3 font-medium text-right">Observed Sales</th>
                  <th className="py-2.5 px-3 font-medium text-right">Trend Baseline</th>
                  <th className="py-2.5 px-3 font-medium text-right">Residual</th>
                  <th className="py-2.5 pl-3 font-medium text-right">Z-Score</th>
                </tr>
              </thead>
              <tbody>
                {anomalyRows.slice(0, 15).map((row) => (
                  <tr key={row.date} className="border-b border-slate-100 last:border-none">
                    <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-900">{row.date}</td>
                    <td className="py-2.5 px-3 font-medium">
                      <span className={row.anomalyDirection === 'spike' ? 'text-emerald-700' : 'text-rose-700'}>
                        {row.anomalyDirection === 'spike' ? 'Unusual Spike' : 'Unusual Dip'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                      {formatCurrency(row.observed)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                      {row.trend !== null ? formatCurrency(row.trend) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {row.residual !== null ? `${row.residual >= 0 ? '+' : ''}${formatCurrency(row.residual)}` : '—'}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums font-semibold text-rose-700">
                      {row.zScore >= 0 ? '+' : ''}
                      {row.zScore.toFixed(2)}σ
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ChartCard>
    </div>
  );
}
