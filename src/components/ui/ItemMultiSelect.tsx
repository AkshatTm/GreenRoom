import { useId, useMemo, useState } from "react";
import { X } from "lucide-react";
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
  const [active, setActive] = useState(0);
  const listId = useId();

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
    setActive(0);
  };

  const removeItem = (id: string) => {
    if (disabled) return;
    onChange(selected.filter((x) => x !== id));
  };

  const listOpen = open && !disabled && selected.length < max && filtered.length > 0;
  const activeIndex = Math.min(active, filtered.length - 1);

  return (
    <div
      className="relative flex flex-col gap-1.5"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {selected.map((id) => {
          const item = byId.get(id);
          return (
            <span
              key={id}
              className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-control bg-surface-2 pl-2.5 text-[13px] text-text md:min-h-8"
            >
              <span className="tabular-nums text-[12px] text-text-muted">{id}</span>
              <span>{item?.label ?? id}</span>
              {!disabled && (
                <button
                  type="button"
                  aria-label={`Remove ${id}`}
                  onClick={() => removeItem(id)}
                  className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-control border-0 bg-transparent p-0 text-text-muted hover:text-text md:h-8 md:w-8"
                >
                  <X aria-hidden="true" size={16} strokeWidth={1.8} />
                </button>
              )}
            </span>
          );
        })}
        {selected.length < max && !disabled && (
          <input
            type="text"
            role="combobox"
            aria-label="Target items"
            aria-expanded={listOpen}
            aria-controls={listId}
            aria-activedescendant={
              listOpen ? `${listId}-${filtered[activeIndex].id}` : undefined
            }
            value={query}
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
              setOpen(true);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                const step = event.key === "ArrowDown" ? 1 : -1;
                const next = listOpen
                  ? Math.max(0, Math.min(filtered.length - 1, activeIndex + step))
                  : 0;
                setActive(next);
                setOpen(true);
                const nextItem = filtered[next];
                if (nextItem) {
                  document
                    .getElementById(`${listId}-${nextItem.id}`)
                    ?.scrollIntoView({ block: "nearest" });
                }
              } else if (event.key === "Enter") {
                event.preventDefault();
                if (listOpen) addItem(filtered[activeIndex].id);
              } else if (event.key === "Escape") {
                setOpen(false);
              }
            }}
            placeholder={
              selected.length === 0 ? "Target items (up to 3, e.g. A6)" : "Add item"
            }
            className="h-10 w-full min-w-0 rounded-control border border-border bg-bg px-3 text-[14px] text-text placeholder:text-text-faint"
          />
        )}
      </div>

      {listOpen && (
        <div
          id={listId}
          role="listbox"
          aria-label="Checklist items"
          className="absolute top-full left-0 z-20 mt-1 max-h-[240px] w-full overflow-y-auto rounded-control border border-border-strong bg-surface-1 p-1"
        >
          {filtered.map((item, index) => {
            const picked = selectedSet.has(item.id);
            return (
              <div
                key={item.id}
                id={`${listId}-${item.id}`}
                role="option"
                aria-selected={picked}
                aria-disabled={picked}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => addItem(item.id)}
                className={cn(
                  "flex min-h-10 items-center gap-2 rounded-control px-2.5 py-1.5 text-[13px] md:min-h-0",
                  picked ? "cursor-default text-text-faint" : "cursor-pointer text-text hover:bg-surface-2",
                  index === activeIndex && "bg-surface-3",
                )}
              >
                <span className="tabular-nums w-8 shrink-0 text-[12px] font-medium text-text-faint">
                  {item.id}
                </span>
                <span className="min-w-0 break-words">{item.label}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
