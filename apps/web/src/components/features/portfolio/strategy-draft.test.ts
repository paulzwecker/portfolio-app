import { expect, it } from "vitest";
import { checkpoint, restore } from "./strategy-draft";

it("checkpoints actual changes, invalidates suggestions and restores as a new version", () => {
  const draft = checkpoint({
    markdown: "First",
    horizon: "10",
    cap: "",
    requiredReturn: "12",
    reason: "",
    base: 1,
  });
  expect(checkpoint({ ...draft, reason: "Why" }).versions).toHaveLength(1);
  const second = checkpoint({ ...draft, markdown: "Second" }, "Agent");
  const third = checkpoint({
    ...second,
    cap: "5",
    pending: { version: 2, edits: [{ before: "Second", after: "Other" }] },
  });
  expect(third.pending).toBeUndefined();
  let restored = restore(third, draft.versions![0]);
  expect(restored).toMatchObject({ base: 1, markdown: "First", cap: "" });
  expect(restored.versions?.at(-1)).toMatchObject({
    author: "Restore",
    number: 4,
    restoredFrom: 1,
  });
  for (let i = 0; i < 20; i++)
    restored = checkpoint({ ...restored, markdown: String(i) });
  expect(restored.versions).toHaveLength(20);
  expect(restored.versions?.at(-1)?.number).toBe(24);
});
