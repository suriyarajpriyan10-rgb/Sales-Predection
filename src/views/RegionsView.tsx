import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChartCard } from '../components/ChartCard';
import { KpiCard } from '../components/KpiCard';
import { formatCurrency } from '../ml/preprocessing';
import { RegionSummary, SalesRecord } from '../ml/types';

interface RegionsViewProps {
  records: SalesRecord[];
  regions: RegionSummary[];
}

const REGION_COLORS = ['#1d4ed8', '#0f766e', '#d97706', '#475569', '#7c3aed', '#dc2626'];

export function RegionsView({ records, regions }: RegionsViewProps) {
  const categories = useMemo(
    () => Array.from(new Set(records.map((r) => r.category))).sort(),
    [records]
  );

  const products = useMemo(
    () => Array.from(new Set(records.map((r) => r.product))).sort(),
    [records]
  );

  const stackedCategoryData = useMemo(() => {
    return regions.map((r) => {
      const row: Record<string, string | number> = { region: r.region };
      for (const c of categories) {
        row[c] = Number((r.categoryBreakdown[c] ?? 0).toFixed(2));
      }
      return row;
    });
  }, [regions, categories]);

  const quarterlyRegionalTrend = useMemo(() => {
    const map = new Map<string, Record<string, string | number>>();
    for (const r of records) {
      const y = r.date.slice(0, 4);
      const m = Number(r.date.slice(5, 7));
      const qKey = `${y} Q${Math.ceil(m / 3)}`;
      const entry = map.get(qKey) ?? { quarter: qKey };
      entry[r.region] = Number(entry[r.region] ?? 0) + r.sales;
      map.set(qKey, entry);
    }
    return Array.from(map.values()).sort((a, b) =>
      String(a.quarter).localeCompare(String(b.quarter))
    );
  }, [records]);

  const matrix = useMemo(() => {
    const lookup = new Map<string, number>();
    let maxVal = 1;
    for (const r of records) {
      const key = `${r.product}||${r.region}`;
      const val = (lookup.get(key) ?? 0) + r.sales;
      lookup.set(key, val);
      if (val > maxVal) maxVal = val;
    }
    return { lookup, maxVal };
  }, [records]);

  const topRegion = regions[0];
  const fastestRegion = [...regions].sort((a, b) => b.growthPct - a.growthPct)[0];
  const totalSales = regions.reduce((s, r) => s + r.totalSales, 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard label="Active Regions" value={String(regions.length)} meta="Geographic sales territories" />
        <KpiCard
          label="Top Region"
          value={topRegion?.region ?? '—'}
          meta={topRegion ? `${formatCurrency(topRegion.totalSales, true)} (${topRegion.sharePct}% share)` : '—'}
        />
        <KpiCard
          label="Fastest Regional Growth"
          value={fastestRegion?.region ?? '—'}
          meta={fastestRegion ? `${fastestRegion.growthPct >= 0 ? '+' : ''}${fastestRegion.growthPct.toFixed(1)}% half-split trend` : '—'}
          tone="positive"
        />
        <KpiCard
          label="Avg Region Revenue"
          value={formatCurrency(regions.length > 0 ? totalSales / regions.length : 0, true)}
          meta="Mean cumulative sales"
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <ChartCard title="Category Mix by Region" subtitle="Stacked revenue contribution per sales territory">
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stackedCategoryData} margin={{ top: 8, right: 16, left: 6, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="region" tick={{ fontSize: 12, fill: '#334155' }} tickLine={false} />
                <YAxis tickFormatter={(v) => formatCurrency(Number(v), true)} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={64} />
                <Tooltip formatter={(v: unknown) => formatCurrency(Number(v))} contentStyle={{ backgroundColor: '#fff', borderColor: '#cbd5e1', borderRadius: '8px', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                {categories.map((cat, idx) => (
                  <Bar
                    key={cat}
                    dataKey={cat}
                    stackId="mix"
                    fill={REGION_COLORS[idx % REGION_COLORS.length]}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard title="Quarterly Regional Sales Trend" subtitle="Compare territory momentum across time">
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={quarterlyRegionalTrend} margin={{ top: 8, right: 16, left: 6, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="quarter" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} />
                <YAxis tickFormatter={(v) => formatCurrency(Number(v), true)} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={64} />
                <Tooltip formatter={(v: unknown) => formatCurrency(Number(v))} contentStyle={{ backgroundColor: '#fff', borderColor: '#cbd5e1', borderRadius: '8px', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                {regions.map((reg, idx) => (
                  <Line
                    key={reg.region}
                    type="monotone"
                    dataKey={reg.region}
                    stroke={REGION_COLORS[idx % REGION_COLORS.length]}
                    strokeWidth={2}
                    dot={{ r: 2.5 }}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <ChartCard
        title="Product × Region Revenue Matrix"
        subtitle="Cell shading intensity scales proportionally to sales revenue"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] border-separate border-spacing-1">
            <thead>
              <tr className="text-left text-slate-500">
                <th className="py-2 pr-3 font-medium">Product</th>
                {regions.map((r) => (
                  <th key={r.region} className="py-2 px-3 font-medium text-right">
                    {r.region}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {products.map((prod) => (
                <tr key={prod}>
                  <td className="py-2 pr-3 font-medium text-slate-900 whitespace-nowrap">{prod}</td>
                  {regions.map((reg) => {
                    const val = matrix.lookup.get(`${prod}||${reg.region}`) ?? 0;
                    const intensity = val / matrix.maxVal;
                    const bgClass =
                      intensity > 0.72
                        ? 'bg-blue-700 text-white'
                        : intensity > 0.48
                        ? 'bg-blue-200 text-slate-900'
                        : intensity > 0.25
                        ? 'bg-blue-100 text-slate-900'
                        : 'bg-slate-50 text-slate-700';
                    return (
                      <td
                        key={reg.region}
                        className={`py-2.5 px-3 text-right font-mono tabular-nums rounded-md ${bgClass}`}
                      >
                        {formatCurrency(val, true)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ChartCard>
    </div>
  );
}
