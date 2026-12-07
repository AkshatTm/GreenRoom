import type { CategoryTechniqueRow, TechniqueDef } from "@/lib/config";
import { Kbd } from "./Kbd";
import { Panel } from "./Panel";

type TechniqueCardProps = {
  categoryRow: CategoryTechniqueRow | null;
  techniques: TechniqueDef[];
  collapsed: boolean;
  onToggleCollapse: () => void;
};

function renderWithTechniqueChips(text: string, byId: Map<string, TechniqueDef>) {
  const parts = text.split(/\b(KWA|SPELT|SCAMPER|POPBEANS|VAP|PEEP|STARL)\b/g);
  return parts.map((part, idx) => {
    const def = byId.get(part);
    if (!def) {
      return <span key={idx}>{part}</span>;
    }
    return (
      <span
        key={idx}
        title={`${def.stands_for} — ${def.done_right}`}
        className="mx-0.5 inline-flex h-5 items-center rounded-[4px] border border-border-strong bg-surface-3 px-1.5 text-[12px] font-medium text-cue"
      >
        {def.id}
      </span>
    );
  });
}

export function TechniqueCard({
  categoryRow,
  techniques,
  collapsed,
  onToggleCollapse,
}: TechniqueCardProps) {
  if (!categoryRow) return null;
  const byId = new Map(techniques.map((t) => [t.id, t]));

  return (
    <Panel compact className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[14px] font-semibold text-text">
          Recommended for {categoryRow.category}
        </span>
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-expanded={!collapsed}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-control bg-transparent px-2 py-1 text-[12px] font-medium text-text-muted hover:bg-surface-2 hover:text-text"
        >
          <span>{collapsed ? "Show" : "Hide"}</span>
          <Kbd>K</Kbd>
        </button>
      </div>

      {!collapsed && (
        <div className="flex flex-col gap-2 text-[13px] leading-relaxed">
          <div className="grid grid-cols-[72px_1fr] items-baseline gap-2">
            <span className="text-[12px] font-medium text-text-faint">Opening</span>
            <span className="text-text">{renderWithTechniqueChips(categoryRow.opening, byId)}</span>
          </div>
          <div className="grid grid-cols-[72px_1fr] items-baseline gap-2">
            <span className="text-[12px] font-medium text-text-faint">Body</span>
            <span className="text-text">
              {renderWithTechniqueChips(categoryRow.body_primary, byId)}
            </span>
          </div>
          <div className="grid grid-cols-[72px_1fr] items-baseline gap-2">
            <span className="text-[12px] font-medium text-text-faint">Then</span>
            <span className="text-text">
              {renderWithTechniqueChips(categoryRow.body_secondary, byId)}
            </span>
          </div>
          <div className="grid grid-cols-[72px_1fr] items-baseline gap-2">
            <span className="text-[12px] font-medium text-text-faint">Points</span>
            <span className="text-text">{renderWithTechniqueChips(categoryRow.points, byId)}</span>
          </div>
          <div className="border-t border-border pt-2 text-[12px] text-text-muted">
            {categoryRow.note}
          </div>
        </div>
      )}
    </Panel>
  );
}
