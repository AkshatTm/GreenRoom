import { readJson, respond, type RouteContext } from "@/lib/api";
import { getDatabase } from "@/lib/db";
import { createSessionRepository } from "@/lib/session-repository";
import { saveFocusForSession } from "@/lib/session-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PUT(request: Request, context: RouteContext<{ id: string }>) {
  const { id } = await context.params;
  return respond(async () =>
    saveFocusForSession(createSessionRepository(getDatabase()), id, await readJson(request)),
  );
}
