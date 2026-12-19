import { expect, it, vi } from "vitest";
import {
  progressMedia,
  readAgentReply,
  relayAgentReply,
} from "./agent-progress";

const headers = { "Content-Type": progressMedia };
it("delivers real stages before the reply, even across chunks", async () => {
  const codec = new TextEncoder();
  const stream = new TransformStream<Uint8Array, Uint8Array>();
  const writer = stream.writable.getWriter();
  const verify = vi.fn((_: Response, data: unknown) => Response.json(data));
  const relay = relayAgentReply(
    new Response(stream.readable, { headers }),
    verify,
  );
  const update = vi.fn();
  const result = readAgentReply(relay, update);
  await writer.write(codec.encode('{"event":"finished_'));
  await writer.write(codec.encode('one"}\n{"event":"waiting"}\n'));
  await vi.waitFor(() => expect(update).toHaveBeenCalledWith("finished_one"));
  expect(verify).not.toHaveBeenCalled();
  await writer.write(
    codec.encode('{"event":"result","status":200,"data":{"text":"€"}}\n'),
  );
  await writer.close();
  expect(await (await result).json()).toEqual({ text: "€" });
  expect(verify).toHaveBeenCalledOnce();
});

it.each([
  '{"event":"generating"}\n',
  '{"event":"private"}\n',
  '{"event":"result","status":200,"data":',
  '{"event":"result","status":200,"data":{}}\n{"event":"waiting"}\n',
])("rejects incomplete or unexpected events (%s)", async (text) => {
  await expect(
    readAgentReply(new Response(text, { headers }), vi.fn()),
  ).rejects.toThrow();
});
