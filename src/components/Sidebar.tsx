import {
  BarChart3,
  Database,
  Download,
  GitCompare,
  Home,
  LineChart,
  MapPin,
  Package,
  TrendingUp,
  X,
} from 'lucide-react';
import { NavSection } from '../ml/types';

export const NAV_ITEMS: { id: NavSection; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home Dashboard', icon: Home },
  { id: 'dataset', label: 'Dataset Overview', icon: Database },
  { id: 'historical', label: 'Historical Analysis', icon: BarChart3 },
  { id: 'trends', label: 'Trend & Seasonality', icon: TrendingUp },
  { id: 'forecast', label: 'Sales Forecasting', icon: LineChart },
  { id: 'models', label: 'Model Comparison', icon: GitCompare },
  { id: 'products', label: 'Product Analysis', icon: Package },
  { id: 'regions', label: 'Region Analysis', icon: MapPin },
  { id: 'export', label: 'Export & Report', icon: Download },
];

interface SidebarProps {
  active: NavSection;
  onSelect: (id: NavSection) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({ active, onSelect, mobileOpen, onCloseMobile }: SidebarProps) {
  const navContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200/90">
      <div className="px-5 h-16 flex items-center justify-between border-b border-slate-200/80 shrink-0">
        <span className="font-display text-[15px] font-bold tracking-tight text-slate-900 whitespace-nowrap">
          AI Sales Prediction
        </span>
        <button
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-0.5" aria-label="Dashboard sections">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[13.5px] font-medium transition-colors whitespace-nowrap text-left cursor-pointer ${
                isActive
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  isActive ? 'text-blue-700' : 'text-slate-400'
                }`}
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200/80 text-xs text-slate-500 space-y-1 shrink-0">
        <div className="font-semibold text-slate-700">Suriya Priyan · DAS017656</div>
        <div>Data Alcott Systems</div>
        <div className="font-mono tabular-nums text-[11px] text-slate-400">Task AI-DS-005</div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[248px] shrink-0 h-screen sticky top-0 no-print">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/35"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-[264px] max-w-[82vw] h-full shadow-xl">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
