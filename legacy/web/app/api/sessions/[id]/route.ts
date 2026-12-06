import { respond, type RouteContext } from "@/lib/api";
import { getDatabase } from "@/lib/db";
import { createSessionRepository } from "@/lib/session-repository";
import { loadSessionDetail } from "@/lib/session-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: RouteContext<{ id: string }>) {
  const { id } = await context.params;
  return respond(() => loadSessionDetail(createSessionRepository(getDatabase()), id));
}
