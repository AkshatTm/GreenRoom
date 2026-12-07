import { useMemo, useState } from "react";
import type { ChecklistItem } from "@/lib/config";
import { cn } from "@/lib/format";

type ItemMultiSelectProps = {
  items: ChecklistItem[];
  selected: string[];
  max?: number;
  disabled?: boolean;
  onChange: (next: string[]) => void;
};

export function ItemMultiSelect({
  items,
  selected,
  max = 3,
  disabled = false,
  onChange,
}: ItemMultiSelectProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 12);
    return items
      .filter((i) => i.id.toLowerCase().includes(q) || i.label.toLowerCase().includes(q))
      .slice(0, 12);
  }, [items, query]);

  const addItem = (id: string) => {
    if (disabled || selectedSet.has(id) || selected.length >= max) return;
    onChange([...selected, id]);
    setQuery("");
  };

  const removeItem = (id: string) => {
    if (disabled) return;
    onChange(selected.filter((x) => x !== id));
  };

  return (
    <div className="relative flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {selected.map((id) => {
          const item = byId.get(id);
          return (
            <span
              key={id}
              className="inline-flex h-7 items-center gap-1.5 rounded-pill border border-cue/60 bg-cue/16 px-2.5 text-[12px] font-medium text-text"
            >
              <span className="tabular-nums text-cue">{id}</span>
              <span>{item?.label ?? id}</span>
              {!disabled && (
                <button
                  type="button"
                  aria-label={`Remove ${id}`}
                  onClick={() => removeItem(id)}
                  className="cursor-pointer bg-transparent p-0 text-text-muted hover:text-text"
                >
                  ×
                </button>
              )}
            </span>
          );
        })}
        {selected.length < max && !disabled && (
          <input
            type="text"
            aria-label="Target items"
            value={query}
            onFocus={() => setOpen(true)}
            onBlur={() => window.setTimeout(() => setOpen(false), 160)}
            onChange={(event) => {
              setQuery(event.target.value);
              setOpen(true);
            }}
            placeholder={
              selected.length === 0 ? "Target items (up to 3, e.g. A6)" : "Add item…"
            }
            className="h-8 min-w-[180px] rounded-control border border-border bg-bg px-2.5 text-[13px] text-text placeholder:text-text-faint"
          />
        )}
      </div>

      {open && !disabled && selected.length < max && filtered.length > 0 && (
        <div className="absolute bottom-full left-0 z-20 mb-1 max-h-[220px] w-[320px] overflow-y-auto rounded-panel border border-border-strong bg-surface-1 p-1">
          {filtered.map((item) => {
            const picked = selectedSet.has(item.id);
            return (
              <button
                key={item.id}
                type="button"
                disabled={picked}
                onMouseDown={(event) => {
                  event.preventDefault();
                  addItem(item.id);
                }}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2 rounded-control px-2.5 py-1.5 text-left text-[13px]",
                  picked
                    ? "cursor-not-allowed text-text-faint opacity-50"
                    : "text-text hover:bg-surface-2",
                )}
              >
                <span className="tabular-nums w-8 shrink-0 text-[12px] font-medium text-text-faint">
                  {item.id}
                </span>
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
