"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import type { PassDefinition } from "@/lib/config";
import { isTypingTarget } from "@/lib/media";
import { ratingLabels, type Ratings } from "@/lib/scoring";

type ChecklistProps = {
  definition: PassDefinition;
  ratings: Ratings;
  highlightedIds: string[];
  onRate: (itemId: string, rating: number) => void;
};

export function Checklist({ definition, ratings, highlightedIds, onRate }: ChecklistProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const rowRefs = useRef<(HTMLLIElement | null)[]>([]);
  const items = definition.items;

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (isTypingTarget(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setSelectedIndex((index) => Math.min(items.length - 1, index + 1));
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setSelectedIndex((index) => Math.max(0, index - 1));
      } else if (event.key === "0" || event.key === "1" || event.key === "2") {
        onRate(items[selectedIndex].id, Number(event.key));
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [items, selectedIndex, onRate]);

  useEffect(() => {
    rowRefs.current[selectedIndex]?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex]);

  return (
    <ul className="space-y-2" aria-label={`${definition.title} checklist`}>
      {items.map((item, index) => {
        const isSelected = index === selectedIndex;
        const isHighlighted = highlightedIds.includes(item.id);
        return (
          <li
            key={item.id}
            ref={(element) => {
              rowRefs.current[index] = element;
            }}
            data-testid={`item-${item.id}`}
            data-unrated-highlight={isHighlighted}
            onClick={() => setSelectedIndex(index)}
            className={cn(
              "flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2",
              isSelected ? "border-sky-500 bg-slate-900" : "border-slate-800",
              isHighlighted && "border-red-500 bg-red-950/40",
            )}
          >
            <span className="text-sm">
              <span className="mr-2 font-mono text-xs text-slate-500">{item.id}</span>
              {item.label}
            </span>
            <div role="radiogroup" aria-label={item.label} className="flex overflow-hidden rounded-lg border border-slate-700">
              {ratingLabels.map((label, rating) => (
                <button
                  key={label}
                  type="button"
                  role="radio"
                  tabIndex={-1}
                  aria-checked={ratings[item.id] === rating}
                  data-testid={`rating-${item.id}-${rating}`}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    setSelectedIndex(index);
                    onRate(item.id, rating);
                  }}
                  className={cn(
                    "px-3 py-1 text-xs",
                    ratings[item.id] === rating ? "bg-sky-500 text-slate-950" : "bg-slate-950 text-slate-300 hover:bg-slate-800",
                  )}
                >
                  {rating} {label}
                </button>
              ))}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
