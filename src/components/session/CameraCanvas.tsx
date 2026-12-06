import { useEffect, useRef } from "react";
import { cn } from "@/lib/format";

type CameraCanvasProps = {
  frame: Uint8Array | null;
  mirrored?: boolean;
  className?: string;
};

export function CameraCanvas({ frame, mirrored = true, className }: CameraCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const busyRef = useRef(false);
  const pendingRef = useRef<Uint8Array | null>(null);

  useEffect(() => {
    if (!frame || frame.length === 0) return;

    const drawFrame = async (bytes: Uint8Array) => {
      busyRef.current = true;
      try {
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        const blob = new Blob([copy.buffer], { type: "image/jpeg" });
        const bitmap = await createImageBitmap(blob);
        const canvas = canvasRef.current;
        if (canvas) {
          if (canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
            canvas.width = bitmap.width;
            canvas.height = bitmap.height;
          }
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.save();
            if (mirrored) {
              ctx.translate(canvas.width, 0);
              ctx.scale(-1, 1);
            }
            ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            ctx.restore();
          }
        }
        bitmap.close();
      } catch {
        return;
      } finally {
        busyRef.current = false;
        const next = pendingRef.current;
        if (next) {
          pendingRef.current = null;
          void drawFrame(next);
        }
      }
    };

    if (busyRef.current) {
      pendingRef.current = frame;
    } else {
      void drawFrame(frame);
    }
  }, [frame, mirrored]);

  return (
    <canvas
      ref={canvasRef}
      className={cn("block h-full w-full object-contain", className)}
    />
  );
}
