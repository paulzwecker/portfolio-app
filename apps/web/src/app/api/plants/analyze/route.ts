import { isAnalysis } from "@/components/features/plants/types";
import { workspaceAccess } from "@/lib/server-access";

export const maxDuration = 75;
const headers = { "Cache-Control": "no-store" };

function failure(status: number) {
  return Response.json(
    { detail: "Das Foto konnte nicht ausgewertet werden." },
    { status, headers },
  );
}

// Also bound chunked uploads and responses that omit or misstate their size.
async function boundedJSON(
  message: Request | Response,
  limit: number,
): Promise<unknown> {
  const reader = message.body?.getReader();
  if (!reader) throw new Error("Missing body");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return JSON.parse(text + decoder.decode());
    limit -= value.byteLength;
    if (limit < 0) {
      await reader.cancel();
      throw new RangeError("Payload too large");
    }
    text += decoder.decode(value, { stream: true });
  }
}

export async function POST(request: Request) {
  const access = await workspaceAccess(request);
  if (access instanceof Response) return access;

  // Next can use an internal hostname in request.url. Host includes the public port.
  const source = new URL(request.url);
  const host = request.headers.get("host") ?? source.host;
  if (request.headers.get("origin") !== `${source.protocol}//${host}`)
    return failure(403);
  if (
    request.headers
      .get("content-type")
      ?.split(";", 1)[0]
      .trim()
      .toLowerCase() !== "application/json"
  )
    return failure(415);

  let body: string;
  try {
    body = JSON.stringify(await boundedJSON(request, 2_100_000));
  } catch (error) {
    return failure(error instanceof RangeError ? 413 : 400);
  }

  const base = process.env.API_BASE_URL;
  const token = process.env.API_ACCESS_TOKEN;
  if (!base) return failure(503);
  try {
    const url = new URL("v1/plants/analyze", `${base.replace(/\/$/, "")}/`);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      (process.env.NODE_ENV === "production" &&
        (url.protocol !== "https:" || !token))
    )
      return failure(503);

    const upstream = await fetch(url, {
      method: "POST",
      body,
      headers: {
        "Content-Type": "application/json",
        ...(access.authorization
          ? { Authorization: access.authorization }
          : {}),
        ...(token ? { "X-API-Access-Token": token } : {}),
      },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(60_000)]),
    });
    if (!upstream.ok) {
      return failure(
        [413, 422, 429, 503, 504].includes(upstream.status)
          ? upstream.status
          : 502,
      );
    }
    const result = await boundedJSON(upstream, 16_384);
    if (!isAnalysis(result)) return failure(502);
    return Response.json(result, { headers });
  } catch {
    return failure(502);
  }
}
