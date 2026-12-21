import { expect, test } from "vitest";
import { startDraft, updateDraft, willEdit } from "@/lib/client/willDraft";

const view = { game: "g1", life: 0, open: true, max: 300 };
const empty = startDraft({ saved: null });
const remote = { rev: 5, body: "First line\n第二行" };

test("failed reads cannot overwrite an existing will with an empty draft", () => {
  const failed = startDraft({ failed: true });
  expect(failed.state).toBe("loading");
  expect(willEdit(failed, view)).toBeNull();
  const restored = updateDraft(failed, { type: "read", result: { saved: remote } });
  expect(restored).toEqual(startDraft({ saved: remote }));
  expect(restored.body).toBe(remote.body);
  expect(willEdit(restored, view)).toBeNull();
  expect(updateDraft(restored, { type: "read", result: { failed: true } })).toEqual(restored);
});

test("late polls, acknowledgements and errors cannot replace more recent typing", () => {
  const first = updateDraft(startDraft({ saved: remote }), { type: "edit", body: "A" });
  const next = updateDraft(first, { type: "edit", body: "AB" });
  expect(willEdit(next, view)).toEqual({ game: "g1", life: 0, rev: 7, body: "AB" });
  expect(updateDraft(next, { type: "ack", rev: 6 })).toBe(next);
  expect(updateDraft(next, { type: "error", rev: 6, status: 409 })).toBe(next);
  expect(updateDraft(next, { type: "read", result: { saved: remote } })).toBe(next);
  expect(updateDraft(next, { type: "read", result: { saved: null } })).toBe(next);
  const saved = updateDraft(next, { type: "ack", rev: 7 });
  expect(saved.state).toBe("ready");
  expect(willEdit(saved, view)).toBeNull();
});

test("a lost reply retries the identical revision until the room confirms it", () => {
  const edit = updateDraft(empty, { type: "edit", body: "A" });
  const retry = updateDraft(edit, { type: "error", rev: 1, status: 503 });
  expect(retry.state).toBe("retry");
  expect(willEdit(retry, view)).toEqual(willEdit(edit, view));
  expect(updateDraft(retry, { type: "read", result: { saved: { rev: 1, body: "A" } } }).state).toBe("ready");
  expect(willEdit(retry, { ...view, open: false })).toBeNull();
  expect(willEdit(updateDraft(edit, { type: "error", rev: 1, status: 403 }), view)).toBeNull();
});

test("two different edits at the same revision wait for an explicit choice", () => {
  const local = updateDraft(startDraft({ saved: { ...remote, rev: 4 } }), { type: "edit", body: "my draft" });
  const checking = updateDraft(local, { type: "error", status: 409, rev: 5 });
  expect(willEdit(checking, view)).toBeNull();
  const conflict = updateDraft(checking, { type: "read", result: { saved: remote } });
  expect(conflict.state).toBe("conflict");
  expect(conflict.body).toBe("my draft");
  expect(willEdit(conflict, view)).toBeNull();
  expect(updateDraft(conflict, { type: "load" })).toEqual(startDraft({ saved: remote }));
  const keep = updateDraft(conflict, { type: "keep" });
  expect(willEdit(keep, view)).toEqual({ game: "g1", life: 0, rev: 6, body: "my draft" });
});

test("edits count code points, never cut text and keep the revision when clearing", () => {
  const body = "हिंदी" + "🎭".repeat(295);
  expect([...body]).toHaveLength(300);
  const edit = updateDraft(empty, { type: "edit", body });
  expect(willEdit(edit, view)?.body).toBe(body);
  const over = updateDraft(edit, { type: "edit", body: body + "文" });
  expect(over.body).toBe(body + "文");
  expect(willEdit(over, view)).toBeNull();
  const clear = updateDraft(startDraft({ saved: remote }), { type: "edit", body: "" });
  expect(willEdit(clear, view)).toEqual({ game: "g1", life: 0, rev: 6, body: "" });
});

test("a conflicting poll before the write response keeps both copies until the writer chooses", () => {
  const edit = updateDraft(empty, { type: "edit", body: "From this phone" });
  const conflict = updateDraft(edit, { type: "read", result: { saved: remote } });
  expect(conflict.state).toBe("conflict");
  expect(updateDraft(conflict, { type: "ack", rev: edit.rev })).toBe(conflict);
  expect(updateDraft(conflict, { type: "error", rev: edit.rev, status: 409 })).toBe(conflict);
  expect(updateDraft(conflict, { type: "load" }).body).toBe(remote.body);
});
