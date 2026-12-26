import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight } from 'lucide-react';
import { ChartCard } from '../components/ChartCard';
import { KpiCard } from '../components/KpiCard';
import { formatCurrency } from '../ml/preprocessing';
import { ProductSummary, SalesRecord } from '../ml/types';

interface ProductsViewProps {
  records: SalesRecord[];
  products: ProductSummary[];
  onForecastProduct: (productName: string) => void;
}

const CAT_COLORS = ['#1d4ed8', '#0f766e', '#d97706', '#64748b', '#7c3aed', '#dc2626'];

export function ProductsView({ records, products, onForecastProduct }: ProductsViewProps) {
  const categorySummary = useMemo(() => {
    const map = new Map<string, { category: string; sales: number; qty: number }>();
    for (const p of products) {
      const prev = map.get(p.category) ?? { category: p.category, sales: 0, qty: 0 };
      prev.sales += p.totalSales;
      prev.qty += p.totalQuantity;
      map.set(p.category, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.sales - a.sales);
  }, [products]);

  const quarterlyTrend = useMemo(() => {
    const catNames = categorySummary.map((c) => c.category);
    const map = new Map<string, Record<string, string | number>>();
    for (const r of records) {
      const y = r.date.slice(0, 4);
      const m = Number(r.date.slice(5, 7));
      const qKey = `${y} Q${Math.ceil(m / 3)}`;
      const entry = map.get(qKey) ?? { quarter: qKey };
      entry[r.category] = (Number(entry[r.category] ?? 0)) + r.sales;
      map.set(qKey, entry);
    }
    const rows = Array.from(map.values()).sort((a, b) =>
      String(a.quarter).localeCompare(String(b.quarter))
    );
    return { rows, catNames };
  }, [records, categorySummary]);

  const topProd = products[0];
  const fastestGrowing = [...products].sort((a, b) => b.growthPct - a.growthPct)[0];
  const totalUnits = products.reduce((s, p) => s + p.totalQuantity, 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard label="Active Products" value={String(products.length)} meta={`Across ${categorySummary.length} categories`} />
        <KpiCard label="Top Revenue Product" value={topProd?.product ?? '—'} meta={topProd ? `${formatCurrency(topProd.totalSales, true)} (${topProd.sharePct}% share)` : '—'} />
        <KpiCard
          label="Fastest Growth"
          value={fastestGrowing?.product ?? '—'}
          meta={fastestGrowing ? `${fastestGrowing.growthPct >= 0 ? '+' : ''}${fastestGrowing.growthPct.toFixed(1)}% half-split trend` : '—'}
          tone="positive"
        />
        <KpiCard label="Total Units Sold" value={totalUnits.toLocaleString()} meta="All categories combined" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <ChartCard title="Revenue by Product" subtitle="Cumulative sales ranked highest to lowest">
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={products} layout="vertical" margin={{ top: 4, right: 18, left: 10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" tickFormatter={(v) => formatCurrency(Number(v), true)} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="product" tick={{ fontSize: 11.5, fill: '#334155' }} axisLine={false} tickLine={false} width={132} />
                <Tooltip formatter={(v: unknown) => [formatCurrency(Number(v)), 'Revenue']} contentStyle={{ backgroundColor: '#fff', borderColor: '#cbd5e1', borderRadius: '8px', fontSize: '12px' }} />
                <Bar dataKey="totalSales" radius={[0, 4, 4, 0]} barSize={20}>
                  {products.map((_, idx) => (
                    <Cell key={idx} fill={idx === 0 ? '#1d4ed8' : '#334155'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard title="Quarterly Category Trajectory" subtitle="Reveals seasonal shifts and category momentum">
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={quarterlyTrend.rows} margin={{ top: 8, right: 16, left: 6, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="quarter" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} />
                <YAxis tickFormatter={(v) => formatCurrency(Number(v), true)} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={62} />
                <Tooltip formatter={(v: unknown) => formatCurrency(Number(v))} contentStyle={{ backgroundColor: '#fff', borderColor: '#cbd5e1', borderRadius: '8px', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                {quarterlyTrend.catNames.map((cat, idx) => (
                  <Line
                    key={cat}
                    type="monotone"
                    dataKey={cat}
                    stroke={CAT_COLORS[idx % CAT_COLORS.length]}
                    strokeWidth={2}
                    dot={{ r: 2.5 }}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <ChartCard title="Product Performance Table" subtitle="Select any product to launch a dedicated product-level ML forecast">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2.5 pr-4 font-medium">Product</th>
                <th className="py-2.5 px-3 font-medium">Category</th>
                <th className="py-2.5 px-3 font-medium text-right">Avg Unit Price</th>
                <th className="py-2.5 px-3 font-medium text-right">Units Sold</th>
                <th className="py-2.5 px-3 font-medium text-right">Total Sales</th>
                <th className="py-2.5 px-3 font-medium text-right">Share</th>
                <th className="py-2.5 px-3 font-medium text-right">Half-Split Trend</th>
                <th className="py-2.5 pl-3 font-medium text-right">Forecast</th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.product} className="border-b border-slate-100 last:border-none hover:bg-slate-50/70">
                  <td className="py-3 pr-4 font-medium text-slate-900 whitespace-nowrap">{p.product}</td>
                  <td className="py-3 px-3 text-slate-600 whitespace-nowrap">{p.category}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">{formatCurrency(p.avgUnitPrice)}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">{p.totalQuantity.toLocaleString()}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900">{formatCurrency(p.totalSales)}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">{p.sharePct.toFixed(1)}%</td>
                  <td className={`py-3 px-3 text-right font-mono tabular-nums font-medium ${p.growthPct >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {p.growthPct >= 0 ? '+' : ''}
                    {p.growthPct.toFixed(1)}%
                  </td>
                  <td className="py-3 pl-3 text-right">
                    <button
                      onClick={() => onForecastProduct(p.product)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer whitespace-nowrap"
                    >
                      Forecast
                      <ArrowRight className="w-3 h-3" />
                    </button>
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
