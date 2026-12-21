import { expect, test, vi } from "vitest";
import E, { type WillKey } from "@/lib/engine/engine";
import { createWillReader } from "@/lib/client/willReader";

function setup(enabled = true) {
  const s = E.newGame();
  s.config.wills = enabled;
  ["godfather", "janitor", "doctor", "villager", "villager", "villager", "villager", "villager"]
    .forEach((role, i) => E.setRole(s, E.addPlayer(s, "Player " + i), role));
  E.startGame(s);
  const state = { game: E.startDay(s), room: "ROOMA" };
  const reader = createWillReader(() => state);
  const seat = s.players[3].id;
  const key: WillKey = { game: s.id, seat, life: 0 };
  return { state, reader, key, s: state.game };
}

test("enabling wills after an execution settles an empty answer exactly once", async () => {
  const { s, key, reader } = setup(false);
  E.quickExecute(s, key.seat);
  const fetch = vi.fn(async () => ({ body: null }));
  expect(await reader.read(key, fetch)).toBe("skipped");
  s.config.wills = true;
  expect(E.pendingWills(s)).toEqual([key]);
  expect(await reader.read(key, fetch)).toBe("empty");
  expect(reader.current()).toBeNull();
  expect(E.pendingWills(s)).toEqual([]);
  expect(E.shownWills(s)).toEqual([]);
  expect(await reader.read(key, fetch)).toBe("skipped");
  expect(fetch).toHaveBeenCalledTimes(1);
});

test("a failed or malformed reply leaves the decision pending for retry", async () => {
  const { s, key, reader } = setup();
  E.manualKill(s, key.seat);
  await expect(reader.read(key, async () => { throw Error("offline"); })).rejects.toThrow("offline");
  for (const answer of [{}, { body: 3 }, { body: "🎭".repeat(301) }]) {
    await expect(reader.read(key, async () => answer)).rejects.toThrow();
  }
  expect(reader.current()).toBeNull();
  expect(E.pendingWills(s)).toEqual([key]);
  expect(await reader.read(key, async () => ({ body: "  \n " }))).toBe("empty");
  expect(E.pendingWills(s)).toEqual([]);
});

test("only one private reply at a time, and only Show copies the text into the game", async () => {
  const { s, key, reader } = setup();
  E.manualKill(s, key.seat);
  E.manualKill(s, s.players[4].id);
  const second = E.pendingWills(s)[1];
  const fetch = vi.fn(async () => ({ body: "Secret first will" }));
  const pending = reader.read(key, fetch);
  expect(await reader.read(key, fetch)).toBe("skipped");
  expect(await pending).toBe("ready");
  expect(await reader.read(second, fetch)).toBe("skipped");
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(reader.current()?.body).toBe("Secret first will");
  expect(JSON.stringify(s)).not.toContain("Secret first will");
  expect(reader.decide(key, "Different text")).toBe(false);
  expect(reader.decide(key, null)).toBe(true);
  expect(reader.current()).toBeNull();
  expect(JSON.stringify(s)).not.toContain("Secret first will");
  const body = "  Second 🎭\nline  ";
  expect(await reader.read(second, async () => ({ body }))).toBe("ready");
  expect(reader.decide(key, null)).toBe(false);
  expect(reader.decide(second, body)).toBe(true);
  expect(reader.current()).toBeNull();
  expect(E.shownWills(s)).toEqual([{ seat: second.seat, life: 0, ph: "D1", body }]);
});

test("no read for a living or cleaned player, and stale replies cannot affect a new decision", async () => {
  const { state, s, key, reader } = setup();
  const fetch = vi.fn(async () => ({ body: "Old reply" }));
  await reader.read(key, fetch);
  E.manualKill(s, key.seat);
  s.deaths[0].cleaned = true;
  await reader.read(key, fetch);
  expect(fetch).not.toHaveBeenCalled();
  s.deaths[0].cleaned = false;
  const late = reader.read(key, fetch);
  // Undo and repeat the execution. Even the same game, seat and life can now refer to a new decision.
  state.game = E.clone(s);
  const next = reader.read({ ...key }, async () => ({ body: "New reply" }));
  expect(await late).toBe("skipped");
  expect(await next).toBe("ready");
  expect(reader.current()?.body).toBe("New reply");
  state.room = "ROOMB";
  expect(reader.current()).toBeNull();
  expect(reader.decide(key, null)).toBe(false);
  expect(E.pendingWills(state.game)).toEqual([key]);
});

test("a held dawn victim is never fetched, and leaving the room cancels a late failure", async () => {
  const { state, reader, key, s } = setup();
  E.endDay(s);
  E.setAction(s, { key: "mafia", actor: s.players[0].id, ab: "factionKill", targets: [key.seat], opts: {} });
  state.game = E.resolveNight(s);
  const fetch = vi.fn(async () => { throw Error("old connection"); });
  expect(state.game.players[3].alive).toBe(false);
  expect(await reader.read(key, fetch)).toBe("skipped");
  expect(fetch).not.toHaveBeenCalled();
  E.startDay(state.game);
  const reply = reader.read(key, fetch);
  reader.clear();
  expect(await reply).toBe("skipped");
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(E.pendingWills(state.game)).toEqual([key]);
});
