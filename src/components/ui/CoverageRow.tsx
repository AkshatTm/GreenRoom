type CoverageRowProps = {
  category: string;
  done: number;
  total: number;
};

export function CoverageRow({ category, done, total }: CoverageRowProps) {
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 py-1.5 sm:grid-cols-[170px_1fr_56px]">
      <span className="truncate text-[13px] text-text">{category}</span>
      <div
        role="progressbar"
        aria-label={`${category} topics done`}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        className="order-last col-span-2 h-1.5 overflow-hidden rounded-pill bg-surface-2 sm:order-none sm:col-span-1"
      >
        <div
          className="h-full rounded-pill bg-cue transition-[width] duration-[var(--dur-base)]"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="tabular-nums text-right text-[12px] font-medium text-text-muted">
        {done}/{total}
      </span>
    </div>
  );
}
