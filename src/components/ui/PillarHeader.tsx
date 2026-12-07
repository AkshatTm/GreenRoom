type PillarHeaderProps = {
  icon: string;
  label: string;
  rated: number;
  total: number;
};

export function PillarHeader({ icon, label, rated, total }: PillarHeaderProps) {
  return (
    <div className="flex h-8 items-center justify-between border-b border-border bg-surface-2 px-4 text-[12px] font-medium text-text-muted">
      <span className="flex items-center gap-1.5">
        <span aria-hidden="true">{icon}</span>
        <span>{label}</span>
      </span>
      <span className="tabular-nums">
        {rated}/{total} rated
      </span>
    </div>
  );
}
