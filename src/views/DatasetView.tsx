import React, { useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, RotateCcw, Search, Upload } from 'lucide-react';
import { ChartCard } from '../components/ChartCard';
import { KpiCard } from '../components/KpiCard';
import { formatCurrency } from '../ml/preprocessing';
import { downloadTextFile, recordsToCsv } from '../ml/pythonBundle';
import { PreprocessingReport, SalesRecord } from '../ml/types';

interface DatasetViewProps {
  records: SalesRecord[];
  report: PreprocessingReport;
  uploadError: string | null;
  onUploadFile: (file: File) => void;
  onResetSample: () => void;
}

const PAGE_SIZE = 15;

export function DatasetView({
  records,
  report,
  uploadError,
  onUploadFile,
  onResetSample,
}: DatasetViewProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [dragActive, setDragActive] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      (r) =>
        r.date.toLowerCase().includes(q) ||
        r.product.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.region.toLowerCase().includes(q)
    );
  }, [records, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onUploadFile(file);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          label="Clean Records"
          value={report.cleanRowCount.toLocaleString()}
          meta={`From ${report.rawRowCount.toLocaleString()} source rows`}
        />
        <KpiCard
          label="Duplicates Removed"
          value={report.duplicatesRemoved.toLocaleString()}
          meta={report.duplicatesRemoved > 0 ? 'Exact duplicates deduplicated' : 'None detected'}
          tone={report.duplicatesRemoved > 0 ? 'accent' : 'neutral'}
        />
        <KpiCard
          label="Missing Values Imputed"
          value={report.missingValuesImputed.toLocaleString()}
          meta="Formula & median imputation"
        />
        <KpiCard
          label="Detected Frequency"
          value={report.detectedFrequency === 'daily' ? 'Daily' : 'Monthly'}
          meta={`${report.uniqueProducts} products · ${report.uniqueRegions} regions`}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <ChartCard
          title="Import Custom Sales CSV"
          subtitle="Upload any historical retail CSV with Date and Sales columns (Product, Category, Region, Quantity, Unit Price optional)."
          actions={
            <button
              onClick={onResetSample}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restore Sample Dataset
            </button>
          }
        >
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            onClick={() => fileRef.current?.click()}
            className={`border border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${
              dragActive
                ? 'border-blue-600 bg-blue-50/50'
                : 'border-slate-300 bg-slate-50/60 hover:border-slate-400 hover:bg-slate-50'
            }`}
          >
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadFile(file);
                e.target.value = '';
              }}
            />
            <Upload className="w-7 h-7 mx-auto text-slate-400 mb-3" />
            <div className="text-sm font-semibold text-slate-900">
              Drop a CSV file here, or click to browse
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Active file: {report.sourceName} · Parsed in-browser (no upload leaves your device)
            </div>
          </div>

          {uploadError && (
            <div className="mt-3 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {uploadError}
            </div>
          )}

          <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              Mapped columns: Date ({report.columnMapping.date}) · Sales ({report.columnMapping.sales})
              {report.columnMapping.product ? ` · Product (${report.columnMapping.product})` : ''}
              {report.columnMapping.region ? ` · Region (${report.columnMapping.region})` : ''}
            </span>
            <button
              onClick={() => downloadTextFile(recordsToCsv(records), 'sales_data_cleaned.csv')}
              className="inline-flex items-center gap-1 font-medium text-blue-700 hover:text-blue-800 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export Cleaned CSV
            </button>
          </div>
        </ChartCard>

        <ChartCard
          title="Preprocessing Audit Log"
          subtitle="Automated checks executed during dataset ingestion (Module 1)."
        >
          <ul className="space-y-2.5 text-[13.5px] text-slate-700">
            {report.cleaningNotes.map((note, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2.5 pb-2.5 border-b border-slate-100 last:border-none last:pb-0"
              >
                <span className="font-mono text-xs text-slate-400 mt-0.5 tabular-nums">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <span>{note}</span>
              </li>
            ))}
          </ul>
          <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-2 gap-3 text-xs">
            <div>
              <div className="text-slate-500">Date Span</div>
              <div className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                {report.dateRangeStart} → {report.dateRangeEnd}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Catalog Dimensions</div>
              <div className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                {report.uniqueProducts} products · {report.uniqueCategories} categories · {report.uniqueRegions} regions
              </div>
            </div>
          </div>
        </ChartCard>
      </div>

      <ChartCard
        title="Cleaned Dataset Explorer"
        subtitle={`Showing ${filtered.length.toLocaleString()} matching records`}
        actions={
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Filter date, product, region..."
              className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 w-56"
            />
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2.5 pr-3 font-medium">ID</th>
                <th className="py-2.5 px-3 font-medium">Date</th>
                <th className="py-2.5 px-3 font-medium">Product</th>
                <th className="py-2.5 px-3 font-medium">Category</th>
                <th className="py-2.5 px-3 font-medium">Region</th>
                <th className="py-2.5 px-3 font-medium text-right">Qty</th>
                <th className="py-2.5 px-3 font-medium text-right">Unit Price</th>
                <th className="py-2.5 pl-3 font-medium text-right">Sales</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    No records match your search filter.
                  </td>
                </tr>
              ) : (
                pageRows.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100 last:border-none hover:bg-slate-50/70">
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-xs text-slate-400">
                      {r.id}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {r.date}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap">
                      {r.product}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{r.category}</td>
                    <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{r.region}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {r.quantity}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatCurrency(r.unitPrice)}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums font-medium text-slate-900">
                      {formatCurrency(r.sales)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span className="font-mono tabular-nums">
            Page {currentPage} of {totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 text-slate-700 disabled:opacity-40 hover:bg-slate-50 cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Prev
            </button>
            <button
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 text-slate-700 disabled:opacity-40 hover:bg-slate-50 cursor-pointer disabled:cursor-not-allowed"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </ChartCard>
    </div>
  );
}
