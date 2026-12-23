import { PersonStanding, Mic, Users } from "lucide-react";

type PillarHeaderProps = {
  icon: string;
  label: string;
  rated: number;
  total: number;
};

export function PillarHeader({ label, rated, total }: PillarHeaderProps) {
  const [name, area] = label.split(/\s+\u2014\s+/);
  const Icon = name === "Queen" ? Mic : name === "Prince" ? PersonStanding : Users;
  return (
    <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-border bg-surface-1 px-4 pt-5 pb-2">
      <h3 className="m-0 flex min-w-0 items-center gap-2 text-[14px] font-semibold text-text">
        <Icon aria-hidden="true" size={16} strokeWidth={1.8} className="shrink-0" />
        <span>{name}</span>
        {area && <span className="truncate font-normal text-text-muted">{area}</span>}
      </h3>
      <span className="tabular-nums shrink-0 text-[12px] text-text-muted">
        {rated}/{total} rated
      </span>
    </div>
  );
}
