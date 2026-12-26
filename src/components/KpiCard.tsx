interface KpiCardProps {
  label: string;
  value: string;
  meta?: string;
  tone?: 'neutral' | 'positive' | 'negative' | 'accent';
}

export function KpiCard({ label, value, meta, tone = 'neutral' }: KpiCardProps) {
  const toneClass =
    tone === 'positive'
      ? 'text-emerald-700'
      : tone === 'negative'
      ? 'text-rose-700'
      : tone === 'accent'
      ? 'text-blue-700'
      : 'text-slate-500';

  return (
    <div className="bg-white border border-slate-200/90 rounded-xl p-5 flex flex-col justify-between gap-2 min-w-0">
      <div className="text-[13px] font-medium text-slate-500 truncate">{label}</div>
      <div className="font-mono tabular-nums text-[26px] leading-tight font-semibold tracking-tight text-slate-900 truncate">
        {value}
      </div>
      {meta && (
        <div className={`text-xs font-medium truncate ${toneClass}`}>{meta}</div>
      )}
    </div>
  );
}
