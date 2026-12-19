export const progressMedia = "application/x-ndjson";
const stages = ["generating", "finished_one", "checking", "waiting"] as const;
export type AgentStage = (typeof stages)[number];

export function isAgentStream(response: Response) {
  return (
    response.ok &&
    response.headers.get("content-type")?.split(";")[0] === progressMedia
  );
}

// Old servers and errors before the discussion starts still return normal JSON.
export async function readAgentReply(
  response: Response,
  notify: (stage: AgentStage) => void,
): Promise<Response> {
  if (!isAgentStream(response)) return response;
  if (!response.body) throw Error("No response stream");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let result: Response | undefined;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      const lines = buffer.split("\n");
      buffer = lines.pop()!;
      if (buffer.length > 8_000_000) throw Error("Frame too large");
      for (const line of lines) {
        if (result || line.length > 8_000_000) throw Error("Invalid frame");
        const frame = JSON.parse(line);
        if (stages.includes(frame.event)) notify(frame.event);
        else if (
          frame.event === "result" &&
          [200, 401, 403, 404, 409, 422, 503, 504].includes(frame.status) &&
          frame.data
        ) {
          result = Response.json(frame.data, { status: frame.status });
        } else throw Error("Unexpected agent event");
      }
    }
    if (!result || buffer) throw Error("Incomplete reply");
    return result;
  } finally {
    await reader.cancel().catch(() => {});
  }
}

// Re-encode only known stage names. Run the same proxy checks as a JSON response
// before sending the final payload, even when the upstream has already sent headers.
export function relayAgentReply(
  upstream: Response,
  verify: (response: Response, data: unknown) => Response,
) {
  const encoder = new TextEncoder();
  let cancelled = false;
  return new Response(
    new ReadableStream({
      async start(controller) {
        function send(frame: object) {
          if (!cancelled)
            controller.enqueue(encoder.encode(JSON.stringify(frame) + "\n"));
        }
        try {
          const response = await readAgentReply(upstream, (event) =>
            send({ event }),
          );
          const verified = verify(response, await response.json());
          send({
            event: "result",
            status: verified.status,
            data: await verified.json(),
          });
        } catch (error) {
          const status =
            error instanceof Error && error.name === "TimeoutError" ? 504 : 503;
          send({
            event: "result",
            status,
            data: { detail: "Agent unavailable." },
          });
        } finally {
          if (!cancelled) controller.close();
        }
      },
      cancel() {
        cancelled = true;
      },
    }),
    {
      headers: {
        "Content-Type": progressMedia,
        "Cache-Control": "no-store, no-transform",
        "X-Accel-Buffering": "no",
      },
    },
  );
}
