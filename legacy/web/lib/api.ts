import { HttpError } from "./session-service";

export type RouteContext<Params> = { params: Promise<Params> };

export async function respond(action: () => Promise<unknown> | unknown, status = 200): Promise<Response> {
  try {
    const result = await action();
    return Response.json(result, { status });
  } catch (error) {
    if (error instanceof HttpError) {
      return Response.json({ error: error.message, details: error.details }, { status: error.status });
    }
    console.error(error);
    return Response.json({ error: "Internal error" }, { status: 500 });
  }
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, "Body must be JSON");
  }
}
