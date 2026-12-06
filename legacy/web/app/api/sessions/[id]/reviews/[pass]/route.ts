import { readJson, respond, type RouteContext } from "@/lib/api";
import { getDatabase } from "@/lib/db";
import { createSessionRepository } from "@/lib/session-repository";
import { saveReviewForSession } from "@/lib/session-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PUT(request: Request, context: RouteContext<{ id: string; pass: string }>) {
  const { id, pass } = await context.params;
  return respond(async () =>
    saveReviewForSession(createSessionRepository(getDatabase()), id, pass, await readJson(request)),
  );
}
