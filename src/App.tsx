import { useMemo, useState } from 'react';
import Papa from 'papaparse';
import { Menu } from 'lucide-react';
import { NAV_ITEMS, Sidebar } from './components/Sidebar';
import { trainAllModels } from './ml/models';
import { generateForecast } from './ml/forecasting';
import {
  aggregateTimeSeries,
  computeProductSummaries,
  computeRegionSummaries,
  preprocessSalesRows,
} from './ml/preprocessing';
import { generateSampleRawRows } from './ml/sampleDataset';
import { Frequency, ModelId, NavSection, PreprocessingReport, SalesRecord } from './ml/types';
import { DatasetView } from './views/DatasetView';
import { ExportReportView } from './views/ExportReportView';
import { ForecastView } from './views/ForecastView';
import { HistoricalView } from './views/HistoricalView';
import { HomeView } from './views/HomeView';
import { ModelsView } from './views/ModelsView';
import { ProductsView } from './views/ProductsView';
import { RegionsView } from './views/RegionsView';
import { TrendsView } from './views/TrendsView';

function loadInitialSample(): { records: SalesRecord[]; report: PreprocessingReport } {
  const raw = generateSampleRawRows() as unknown as Record<string, unknown>[];
  return preprocessSalesRows(raw, 'sales_data.csv (3-Year Retail Sample)');
}

export default function App() {
  const [dataState, setDataState] = useState(loadInitialSample);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<NavSection>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Forecasting & modeling state
  const [frequency, setFrequency] = useState<Frequency>('monthly');
  const [scopeProduct, setScopeProduct] = useState<string>('ALL');
  const [splitRatio, setSplitRatio] = useState<number>(0.8);
  const [selectedModelId, setSelectedModelId] = useState<ModelId | null>(null);
  const [horizonDaily, setHorizonDaily] = useState<number>(30);
  const [horizonMonthly, setHorizonMonthly] = useState<number>(12);
  const [bandMode, setBandMode] = useState<'80' | '95' | 'off'>('80');

  const horizon = frequency === 'daily' ? horizonDaily : horizonMonthly;
  const setHorizon = (h: number) => {
    if (frequency === 'daily') setHorizonDaily(h);
    else setHorizonMonthly(h);
  };

  const productOptions = useMemo(
    () => Array.from(new Set(dataState.records.map((r) => r.product))).sort(),
    [dataState.records]
  );

  const products = useMemo(
    () => computeProductSummaries(dataState.records),
    [dataState.records]
  );

  const regions = useMemo(
    () => computeRegionSummaries(dataState.records),
    [dataState.records]
  );

  const safeScopeProduct =
    scopeProduct !== 'ALL' && !productOptions.includes(scopeProduct) ? 'ALL' : scopeProduct;

  const modelSeries = useMemo(
    () =>
      aggregateTimeSeries(dataState.records, frequency, {
        product: safeScopeProduct,
      }),
    [dataState.records, frequency, safeScopeProduct]
  );

  const trainingOutput = useMemo(() => {
    const scopeLabel = safeScopeProduct === 'ALL' ? 'All Products' : safeScopeProduct;
    return trainAllModels(modelSeries, frequency, splitRatio, scopeLabel);
  }, [modelSeries, frequency, splitRatio, safeScopeProduct]);

  const effectiveModelId: ModelId =
    selectedModelId ?? trainingOutput.bundle.bestModelId;

  const activeModelResult =
    trainingOutput.bundle.models.find((m) => m.id === effectiveModelId) ??
    trainingOutput.bundle.models[0];

  const forecast = useMemo(() => {
    const fitted = trainingOutput.fittedModels[effectiveModelId];
    if (!fitted) return [];
    return generateForecast(
      modelSeries,
      fitted,
      trainingOutput.monthlyLookup,
      activeModelResult?.residualStd ?? 0,
      horizon,
      frequency
    );
  }, [trainingOutput, effectiveModelId, modelSeries, activeModelResult, horizon, frequency]);

  const handleUploadFile = (file: File) => {
    setUploadError(null);
    Papa.parse<Record<string, unknown>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        try {
          if (!results.data || results.data.length === 0) {
            throw new Error('The uploaded CSV file contains no data rows.');
          }
          const processed = preprocessSalesRows(results.data, file.name);
          if (processed.records.length < 10) {
            throw new Error('Dataset needs at least 10 valid sales rows for forecasting.');
          }
          setDataState(processed);
          setScopeProduct('ALL');
          setSelectedModelId(null);
          setFrequency(processed.report.detectedFrequency);
        } catch (err) {
          setUploadError(err instanceof Error ? err.message : 'Failed to parse CSV file.');
        }
      },
      error: (err) => {
        setUploadError(`CSV read error: ${err.message}`);
      },
    });
  };

  const handleResetSample = () => {
    setUploadError(null);
    setDataState(loadInitialSample());
    setScopeProduct('ALL');
    setSelectedModelId(null);
    setFrequency('monthly');
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === activeSection) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        active={activeSection}
        onSelect={setActiveSection}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200/90 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-[17px] font-semibold tracking-tight text-slate-900 truncate">
                {activeNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap">
              {dataState.report.cleanRowCount.toLocaleString()} rows · {frequency === 'daily' ? 'Daily' : 'Monthly'}
            </span>
            <button
              onClick={() => setActiveSection('export')}
              className="px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Export Report
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1380px] w-full mx-auto min-w-0">
          {activeSection === 'home' && (
            <HomeView
              series={modelSeries}
              frequency={frequency}
              bundle={trainingOutput.bundle}
              forecast={forecast}
              selectedModelName={activeModelResult.name}
              products={products}
              regions={regions}
              report={dataState.report}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === 'dataset' && (
            <DatasetView
              records={dataState.records}
              report={dataState.report}
              uploadError={uploadError}
              onUploadFile={handleUploadFile}
              onResetSample={handleResetSample}
            />
          )}

          {activeSection === 'historical' && (
            <HistoricalView records={dataState.records} />
          )}

          {activeSection === 'trends' && (
            <TrendsView records={dataState.records} />
          )}

          {activeSection === 'forecast' && (
            <ForecastView
              frequency={frequency}
              onChangeFrequency={setFrequency}
              scopeProduct={safeScopeProduct}
              productOptions={productOptions}
              onChangeScopeProduct={(p) => {
                setScopeProduct(p);
                setSelectedModelId(null);
              }}
              selectedModelId={effectiveModelId}
              onChangeModelId={setSelectedModelId}
              horizon={horizon}
              onChangeHorizon={setHorizon}
              bandMode={bandMode}
              onChangeBandMode={setBandMode}
              bundle={trainingOutput.bundle}
              forecast={forecast}
            />
          )}

          {activeSection === 'models' && (
            <ModelsView
              bundle={trainingOutput.bundle}
              splitRatio={splitRatio}
              onChangeSplitRatio={setSplitRatio}
              onSelectForForecast={(id) => {
                setSelectedModelId(id);
                setActiveSection('forecast');
              }}
            />
          )}

          {activeSection === 'products' && (
            <ProductsView
              records={dataState.records}
              products={products}
              onForecastProduct={(prodName) => {
                setScopeProduct(prodName);
                setSelectedModelId(null);
                setActiveSection('forecast');
              }}
            />
          )}

          {activeSection === 'regions' && (
            <RegionsView records={dataState.records} regions={regions} />
          )}

          {activeSection === 'export' && (
            <ExportReportView
              records={dataState.records}
              report={dataState.report}
              bundle={trainingOutput.bundle}
              forecast={forecast}
              selectedModelName={activeModelResult.name}
              products={products}
              regions={regions}
            />
          )}
        </main>
      </div>
    </div>
  );
}
