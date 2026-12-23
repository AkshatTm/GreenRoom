import { useEffect, useRef } from "react";
import { cn } from "@/lib/format";

type StageDoorProps = {
  /** 0 is shut, 1 is wide open. Changes are eased. */
  open: number;
  /** Seat the door right of centre on wide screens, leaving the left for copy. */
  aside?: boolean;
  className?: string;
};

/** The brand arch as a real door. Decorative: without WebGL it simply stays black. */
export function StageDoor({ open, aside = false, className }: StageDoorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const openRef = useRef(open);
  const sceneRef = useRef<{ setOpen(value: number): void; dispose(): void } | null>(null);

  useEffect(() => {
    openRef.current = open;
    sceneRef.current?.setOpen(open);
  }, [open]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    void import("./stage-door-scene")
      .then(({ createStageDoor }) => {
        if (cancelled) return;
        sceneRef.current = createStageDoor(host, openRef.current, aside);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [aside]);

  return (
    <div ref={hostRef} aria-hidden="true" className={cn("pointer-events-none overflow-hidden", className)} />
  );
}
