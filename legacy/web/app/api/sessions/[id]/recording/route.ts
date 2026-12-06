import fs from "node:fs";
import { Readable } from "node:stream";
import { getDatabase } from "@/lib/db";
import { parseByteRange } from "@/lib/byte-range";
import { recordingFile } from "@/lib/paths";
import { createSessionRepository } from "@/lib/session-repository";
import type { RouteContext } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const contentType = "video/webm";

export async function GET(request: Request, context: RouteContext<{ id: string }>) {
  const { id } = await context.params;
  const session = createSessionRepository(getDatabase()).getSession(id);
  if (!session) return Response.json({ error: "Session not found" }, { status: 404 });
  const filePath = recordingFile(id);
  const stats = await fs.promises.stat(filePath).catch(() => null);
  if (!stats) return Response.json({ error: "Recording not found" }, { status: 404 });

  const range = parseByteRange(request.headers.get("range"), stats.size);
  if (range === "invalid") {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${stats.size}` } });
  }
  if (range === null) {
    return new Response(streamFile(filePath), {
      headers: { "Content-Type": contentType, "Content-Length": String(stats.size), "Accept-Ranges": "bytes" },
    });
  }
  return new Response(streamFile(filePath, range.start, range.end), {
    status: 206,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(range.end - range.start + 1),
      "Content-Range": `bytes ${range.start}-${range.end}/${stats.size}`,
      "Accept-Ranges": "bytes",
    },
  });
}

function streamFile(filePath: string, start?: number, end?: number): ReadableStream {
  const nodeStream = fs.createReadStream(filePath, { start, end });
  return Readable.toWeb(nodeStream) as ReadableStream;
}
