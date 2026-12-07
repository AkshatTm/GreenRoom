type CoverageRowProps = {
  category: string;
  done: number;
  total: number;
};

export function CoverageRow({ category, done, total }: CoverageRowProps) {
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  return (
    <div className="grid grid-cols-[170px_1fr_56px] items-center gap-3 py-1.5">
      <span className="truncate text-[13px] text-text">{category}</span>
      <div className="h-1.5 overflow-hidden rounded-pill bg-surface-2">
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
