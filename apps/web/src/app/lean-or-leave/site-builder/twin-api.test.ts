import { beforeEach, expect, it, vi } from "vitest";
import { referenceWeek } from "./baseline-v7";
import { emptySite } from "./example";
import { compatible } from "./project-model";
import { loadTwin, publishTwin, saveTwin, type TwinRecord } from "./twin-api";

const endpoint = "/api/lean-or-leave/factory-twin";
const request = vi.fn<typeof fetch>();
const id = "77777777-7777-5777-8777-777777777777";
const record: TwinRecord = {
  id,
  work_id: id,
  parent_id: null,
  kind: "work",
  name: "The Plant",
  revision: 1,
  updated_at: "2026-12-20T14:00:00Z",
  shared: false,
  published_revision: null,
};

beforeEach(() => {
  vi.stubGlobal("fetch", request.mockReset());
});

function load(owner: boolean, connected = true) {
  return loadTwin(owner, connected, new AbortController().signal);
}

it("starts from an independent English reference plant before the first publication", async () => {
  const local = await load(false, false);
  local.document.site.name = "Guest edits";
  expect(request).not.toHaveBeenCalled();
  request.mockResolvedValueOnce(new Response(null, { status: 404 }));
  const guest = await load(false);
  expect(guest.offline).toBeUndefined();
  expect(guest.record).toBeUndefined();
  expect(guest.document.site.name).toBe("The Plant");
  expect(guest.document.site.workflows?.[0].graph.groups).toContainEqual(
    expect.objectContaining({ id: "resin", name: "Resin production" }),
  );
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(
    endpoint + "/public",
    expect.objectContaining({
      method: "GET",
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
    }),
  );
});

it("saves the full simulation by operator code and publishes only the confirmed revision", async () => {
  request.mockResolvedValueOnce(new Response(null, { status: 404 }));
  const { document, record: initial } = await load(true);
  expect(initial).toBeUndefined();
  expect(request).toHaveBeenCalledWith(
    endpoint,
    expect.objectContaining({ method: "GET", credentials: "same-origin" }),
  );
  const first = document.site.people[0];
  first.id = "private-identifier";
  first.name = "Private name";
  request.mockResolvedValueOnce(Response.json(record));
  const saved = await saveTwin(0, document);
  expect(saved).toEqual(record);
  expect(request).toHaveBeenCalledTimes(2);
  const [url, init] = request.mock.calls[1];
  expect(url).toBe(endpoint);
  expect(init).toMatchObject({
    method: "PUT",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
  });
  const body = JSON.parse(String(init?.body));
  expect(body.revision).toBe(0);
  expect(init?.body).not.toContain("private-identifier");
  expect(init?.body).not.toContain("Private name");
  expect(first.name).toBe("Private name");
  request.mockResolvedValueOnce(
    Response.json({ ...record, document: body.document }),
  );
  const draft = (await load(true)).document;
  expect(
    draft.site.people.every((p) => /^P\d{3,8}$/.test(p.id) && p.name === p.id),
  ).toBe(true);
  expect(draft.site.workflows).toEqual(body.document.site.workflows);
  expect(compatible(draft.site, draft.study!)).toBe(true);
  expect(referenceWeek({ site: draft.site, ...draft.study! })).toMatchObject({
    orders: 25,
    onTime: 21,
    otif: 84,
  });

  request.mockResolvedValueOnce(Response.json({ revision: 1 }));
  await publishTwin(saved.revision);
  expect(request).toHaveBeenLastCalledWith(
    endpoint + "/publish",
    expect.objectContaining({
      method: "POST",
      credentials: "same-origin",
      body: JSON.stringify({ revision: 1 }),
    }),
  );
});

it("loads the public and newer private revisions independently", async () => {
  const published = { site: { ...emptySite(), name: "Published layout" } };
  const document = { site: { ...emptySite(), name: "Unpublished layout" } };
  const latest = {
    ...record,
    revision: 3,
    published_revision: 2,
    shared: true,
  };
  request.mockResolvedValueOnce(Response.json({ ...latest, document }));
  request.mockResolvedValueOnce(Response.json(published));
  const owner = await load(true);
  expect(owner.record).toMatchObject(latest);
  expect(owner.document.site.name).toBe("Unpublished layout");
  const guest = await load(false);
  expect(guest.record).toBeUndefined();
  expect(guest.document.site.name).toBe("Published layout");
  expect(request.mock.calls.map(([url]) => url)).toEqual([
    endpoint,
    endpoint + "/public",
  ]);
});

it("never silently replaces an inaccessible owner draft with a fresh plant", async () => {
  for (const status of [401, 403, 503]) {
    request.mockResolvedValueOnce(new Response(null, { status }));
    await expect(load(true)).rejects.toMatchObject({ status });
  }
  request.mockRejectedValueOnce(new Error("Connection failed"));
  await expect(load(true)).rejects.toThrow("Connection failed");
  const document = { site: emptySite() };
  for (const published_revision of [undefined, 0, 2]) {
    request.mockResolvedValueOnce(
      Response.json({ ...record, document, published_revision }),
    );
    await expect(load(true)).rejects.toMatchObject({ status: 502 });
  }
});

it("marks unavailable or invalid public data as offline and respects cancellation", async () => {
  request.mockResolvedValueOnce(new Response(null, { status: 503 }));
  request.mockResolvedValueOnce(Response.json({ site: {} }));
  for (let i = 0; i < 2; i++) {
    const guest = await load(false);
    expect(guest.offline).toBe(true);
    expect(guest.document.site.name).toBe("The Plant");
  }
  const controller = new AbortController();
  controller.abort();
  request.mockRejectedValueOnce(controller.signal.reason);
  await expect(loadTwin(false, true, controller.signal)).rejects.toBe(
    controller.signal.reason,
  );
});

it("rejects stale drafts and inconsistent save or publish acknowledgements", async () => {
  const document = { site: emptySite() };
  const save = () => saveTwin(1, document);
  const publish = () => publishTwin(1);
  for (const action of [save, publish]) {
    request.mockResolvedValueOnce(new Response(null, { status: 409 }));
    await expect(action()).rejects.toMatchObject({ status: 409 });
    request.mockResolvedValueOnce(Response.json({ ...record, revision: 3 }));
    await expect(action()).rejects.toMatchObject({ status: 502 });
  }
  expect(request).toHaveBeenCalledTimes(4);
});

it("round-trips an owner's private six-week plan with a distinct pinned reference", async () => {
  request.mockResolvedValueOnce(new Response(null, { status: 404 }));
  const base = (await load(true)).document;
  const pinned = {
    site: base.site,
    plan: base.study!.plan,
    options: base.study!.options,
  };
  const period = { weeks: 6, week: 4, demand: "repeat" as const };
  const document = {
    site: base.site,
    study: {
      plan: pinned.plan,
      options: { ...pinned.options, lab24: !pinned.options.lab24 },
      pinned,
      period,
    },
  };
  request.mockResolvedValueOnce(Response.json(record));
  await saveTwin(0, document);
  const sent = JSON.parse(
    String(request.mock.calls.at(-1)?.[1]?.body),
  ).document;
  request.mockResolvedValueOnce(Response.json({ ...record, document: sent }));
  const draft = (await load(true)).document.study!;
  expect(draft.period).toEqual(period);
  expect(draft.pinned?.options.lab24).toBe(pinned.options.lab24);
  expect(draft.options.lab24).toBe(!pinned.options.lab24);
});
