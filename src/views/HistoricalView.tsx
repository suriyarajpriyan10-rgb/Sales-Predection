import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChartCard } from '../components/ChartCard';
import { KpiCard } from '../components/KpiCard';
import { aggregateTimeSeries, formatCurrency } from '../ml/preprocessing';
import { SalesRecord } from '../ml/types';

interface HistoricalViewProps {
  records: SalesRecord[];
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function HistoricalView({ records }: HistoricalViewProps) {
  const products = useMemo(
    () => ['ALL', ...Array.from(new Set(records.map((r) => r.product))).sort()],
    [records]
  );
  const regions = useMemo(
    () => ['ALL', ...Array.from(new Set(records.map((r) => r.region))).sort()],
    [records]
  );

  const minDate = records[0]?.date ?? '2023-01-01';
  const maxDate = records[records.length - 1]?.date ?? '2025-12-31';

  const [selectedProduct, setSelectedProduct] = useState('ALL');
  const [selectedRegion, setSelectedRegion] = useState('ALL');
  const [startDate, setStartDate] = useState(minDate);
  const [endDate, setEndDate] = useState(maxDate);

  const monthlySeries = useMemo(
    () =>
      aggregateTimeSeries(records, 'monthly', {
        product: selectedProduct,
        region: selectedRegion,
        startDate,
        endDate,
      }),
    [records, selectedProduct, selectedRegion, startDate, endDate]
  );

  const dailySeries = useMemo(
    () =>
      aggregateTimeSeries(records, 'daily', {
        product: selectedProduct,
        region: selectedRegion,
        startDate,
        endDate,
      }),
    [records, selectedProduct, selectedRegion, startDate, endDate]
  );

  const yearlySummary = useMemo(() => {
    const map = new Map<number, { sales: number; qty: number; orders: number; months: number }>();
    for (const pt of monthlySeries) {
      const prev = map.get(pt.year) ?? { sales: 0, qty: 0, orders: 0, months: 0 };
      prev.sales += pt.sales;
      prev.qty += pt.quantity;
      prev.orders += pt.orders;
      prev.months += 1;
      map.set(pt.year, prev);
    }
    const years = Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([year, v]) => ({
        year: String(year),
        sales: Number(v.sales.toFixed(2)),
        qty: v.qty,
        orders: v.orders,
        avgMonthly: Number((v.sales / Math.max(1, v.months)).toFixed(2)),
        yoyPct: null as number | null,
      }));
    for (let i = 1; i < years.length; i++) {
      const prev = years[i - 1].sales;
      years[i].yoyPct = prev > 0 ? Number((((years[i].sales - prev) / prev) * 100).toFixed(1)) : null;
    }
    return years;
  }, [monthlySeries]);

  const calendarMonthAvg = useMemo(() => {
    const map = Array.from({ length: 12 }, (_, idx) => ({
      month: MONTH_NAMES[idx],
      sum: 0,
      count: 0,
    }));
    for (const pt of monthlySeries) {
      map[pt.month - 1].sum += pt.sales;
      map[pt.month - 1].count += 1;
    }
    return map.map((m) => ({
      month: m.month,
      avgSales: m.count > 0 ? Number((m.sum / m.count).toFixed(2)) : 0,
    }));
  }, [monthlySeries]);

  const dowAvg = useMemo(() => {
    const map = Array.from({ length: 7 }, (_, idx) => ({
      day: DOW_NAMES[idx],
      sum: 0,
      count: 0,
    }));
    for (const pt of dailySeries) {
      map[pt.dayOfWeek].sum += pt.sales;
      map[pt.dayOfWeek].count += 1;
    }
    return map.map((d) => ({
      day: d.day,
      avgSales: d.count > 0 ? Number((d.sum / d.count).toFixed(2)) : 0,
    }));
  }, [dailySeries]);

  const totalSales = monthlySeries.reduce((s, p) => s + p.sales, 0);
  const totalQty = monthlySeries.reduce((s, p) => s + p.quantity, 0);
  const avgMonthly = monthlySeries.length > 0 ? totalSales / monthlySeries.length : 0;
  const peakMonth = monthlySeries.reduce(
    (best, cur) => (cur.sales > best.sales ? cur : best),
    monthlySeries[0] ?? { label: '—', sales: 0 }
  );

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200/90 rounded-xl p-4 flex flex-wrap items-end gap-4">
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-medium text-slate-500">Product</label>
          <select
            value={selectedProduct}
            onChange={(e) => setSelectedProduct(e.target.value)}
            className="text-xs px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-slate-900 focus:outline-none focus:border-blue-600"
          >
            {products.map((p) => (
              <option key={p} value={p}>
                {p === 'ALL' ? 'All Products' : p}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-medium text-slate-500">Region</label>
          <select
            value={selectedRegion}
            onChange={(e) => setSelectedRegion(e.target.value)}
            className="text-xs px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-slate-900 focus:outline-none focus:border-blue-600"
          >
            {regions.map((r) => (
              <option key={r} value={r}>
                {r === 'ALL' ? 'All Regions' : r}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-medium text-slate-500">Start Date</label>
          <input
            type="date"
            value={startDate}
            min={minDate}
            max={endDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 font-mono text-slate-900 focus:outline-none focus:border-blue-600"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-medium text-slate-500">End Date</label>
          <input
            type="date"
            value={endDate}
            min={startDate}
            max={maxDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 font-mono text-slate-900 focus:outline-none focus:border-blue-600"
          />
        </div>

        <button
          onClick={() => {
            setSelectedProduct('ALL');
            setSelectedRegion('ALL');
            setStartDate(minDate);
            setEndDate(maxDate);
          }}
          className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
        >
          Reset Filters
        </button>
      </section>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard label="Filtered Revenue" value={formatCurrency(totalSales, true)} meta={`${monthlySeries.length} monthly periods`} />
        <KpiCard label="Units Sold" value={totalQty.toLocaleString()} meta="Cumulative quantity" />
        <KpiCard label="Average Monthly Sales" value={formatCurrency(avgMonthly)} meta="Mean per calendar month" />
        <KpiCard label="Highest Month" value={formatCurrency(peakMonth.sales)} meta={peakMonth.label} tone="accent" />
      </div>

      <ChartCard
        title="Monthly Sales Trajectory"
        subtitle="Aggregated monthly revenue across the selected product, region, and date window."
      >
        <div className="h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={monthlySeries} margin={{ top: 10, right: 16, left: 6, bottom: 4 }}>
              <defs>
                <linearGradient id="histGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#1d4ed8" stopOpacity={0.2} />
                  <stop offset="95%" stopColor="#1d4ed8" stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} minTickGap={20} />
              <YAxis tickFormatter={(v) => formatCurrency(Number(v), true)} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={64} />
              <Tooltip
                formatter={(v: unknown) => [formatCurrency(Number(v)), 'Monthly Sales']}
                contentStyle={{ backgroundColor: '#fff', borderColor: '#cbd5e1', borderRadius: '8px', fontSize: '12px' }}
              />
              <Area type="monotone" dataKey="sales" stroke="#1d4ed8" strokeWidth={2} fill="url(#histGrad)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </ChartCard>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <ChartCard
          title="Average Sales by Calendar Month"
          subtitle="Highlights recurring seasonal highs and softer demand months."
        >
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={calendarMonthAvg} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} />
                <YAxis tickFormatter={(v) => formatCurrency(Number(v), true)} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={60} />
                <Tooltip formatter={(v: unknown) => [formatCurrency(Number(v)), 'Avg Sales']} contentStyle={{ backgroundColor: '#fff', borderColor: '#cbd5e1', borderRadius: '8px', fontSize: '12px' }} />
                <Bar dataKey="avgSales" fill="#0f766e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          title="Average Sales by Day of Week"
          subtitle="Captures weekday vs. weekend purchasing behavior."
        >
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dowAvg} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} />
                <YAxis tickFormatter={(v) => formatCurrency(Number(v), true)} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={60} />
                <Tooltip formatter={(v: unknown) => [formatCurrency(Number(v)), 'Avg Daily Sales']} contentStyle={{ backgroundColor: '#fff', borderColor: '#cbd5e1', borderRadius: '8px', fontSize: '12px' }} />
                <Bar dataKey="avgSales" fill="#334155" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <ChartCard title="Yearly Sales Summary" subtitle="Annual revenue, unit volume, and year-over-year growth">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2.5 pr-4 font-medium">Year</th>
                <th className="py-2.5 px-3 font-medium text-right">Total Sales</th>
                <th className="py-2.5 px-3 font-medium text-right">Avg Monthly</th>
                <th className="py-2.5 px-3 font-medium text-right">Units Sold</th>
                <th className="py-2.5 px-3 font-medium text-right">Transactions</th>
                <th className="py-2.5 pl-3 font-medium text-right">YoY Growth</th>
              </tr>
            </thead>
            <tbody>
              {yearlySummary.map((y) => (
                <tr key={y.year} className="border-b border-slate-100 last:border-none">
                  <td className="py-2.5 pr-4 font-mono tabular-nums font-semibold text-slate-900">{y.year}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900">{formatCurrency(y.sales)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">{formatCurrency(y.avgMonthly)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">{y.qty.toLocaleString()}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">{y.orders.toLocaleString()}</td>
                  <td className={`py-2.5 pl-3 text-right font-mono tabular-nums font-medium ${y.yoyPct === null ? 'text-slate-400' : y.yoyPct >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {y.yoyPct === null ? '—' : `${y.yoyPct >= 0 ? '+' : ''}${y.yoyPct.toFixed(1)}%`}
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
