import { respond } from "@/lib/api";
import { getDatabase } from "@/lib/db";
import { createSessionRepository } from "@/lib/session-repository";
import { createSessionFromUpload } from "@/lib/session-upload";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return respond(() => createSessionRepository(getDatabase()).listSessions());
}

export async function POST(request: Request) {
  return respond(async () => {
    const formData = await request.formData();
    return createSessionFromUpload(createSessionRepository(getDatabase()), formData);
  }, 201);
}
