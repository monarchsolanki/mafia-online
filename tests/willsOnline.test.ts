import { afterEach, expect, test, vi } from "vitest";
import E, { type Game } from "@/lib/engine/engine";
import { A, cmd, LS, undo } from "@/lib/client/store";
import { Online, onlinePayload, willReader } from "@/lib/client/online";
import { decideWill } from "@/lib/client/actions";
import { memoryStore } from "@/lib/server/store";
import { handleRoom } from "@/lib/server/rooms";

function game() {
  const s = E.newGame();
  s.config.wills = true;
  ["godfather", "janitor", "villager", "jester", "villager", "villager", "villager", "villager"]
    .forEach((r, i) => E.setRole(s, E.addPlayer(s, "Player " + i), r));
  return E.startGame(s);
}

function attack(s: Game, clean = false) {
  const [killer, janitor, victim] = s.players;
  E.setAction(s, { key: "mafia", actor: killer.id, ab: "factionKill", targets: [victim.id], opts: {} });
  if (clean) E.setAction(s, { key: janitor.id, actor: janitor.id, ab: "clean", targets: [victim.id], opts: {} });
  return E.resolveNight(s);
}

// Exercise the actual host sync and seat permissions together, including the order of requests.
async function connect() {
  A.s = game(); A.hist = [];
  const store = memoryStore();
  const post = (action: string, body = {}) => handleRoom(store, "POST", { action }, body);
  const { code, hostSecret } = await post("create");
  const api = vi.spyOn(Online, "api").mockImplementation(post);
  Online.room = { code, hostSecret }; Online.cfg = { features: { afterlife: true, wills: true } };
  Online.lastSent = ""; Online.err = "";
  await Online.push(true);
  async function phone(i: number) {
    const seat = A.s.players[i].id;
    const { token } = await post("claim", { code, seatId: seat });
    return {
      seat,
      write: (body: string, rev = 1) => post("will", { code, seat, token, game: A.s.id, life: 0, body, rev }),
      view: () => handleRoom(store, "GET", { action: "view", code, seat, token }, {}),
    };
  }
  const stage = async () => (await handleRoom(store, "GET", { action: "stage", code }, {})).publicView;
  return { api, phone, stage, store, reads: () => api.mock.calls.filter(([a]) => a === "readWill").map(([, b]) => b?.seat) };
}

afterEach(() => {
  if (Online.retryT) clearTimeout(Online.retryT);
  if (Online.pushT) clearTimeout(Online.pushT);
  Online.room = null; Online.cfg = null;
  vi.restoreAllMocks(); vi.useRealTimers();
});

test("no table or rule means no editor, permission or host request", () => {
  const s = game(), id = s.players[2].id;
  expect(onlinePayload(s).views[id].will).toBeUndefined();
  expect(onlinePayload(s, { wills: true }).views[id].will).toEqual(E.willView(s, id));
  s.config.wills = false;
  expect(onlinePayload(s, { wills: true }).views[id].will).toBeUndefined();
  s.config.wills = true;
  E.manualKill(s, id);
  expect(onlinePayload(s).willDeaths).toBeUndefined();
});

test("room versions survive a reload, undo and rematch even if the host clock goes backwards", async () => {
  vi.spyOn(Date, "now").mockReturnValue(20_000);
  const saved = vi.spyOn(LS, "set");
  const r = await connect(), p = await r.phone(2);
  A.s.initialRoles = A.s.players.map(p => ({ id: p.id, roleId: p.roleId!, team: p.team! }));
  cmd("Dawn", s => attack(s)); await Online.push();
  cmd("Announce", E.startDay); await Online.push();
  expect((await p.view()).view.alive).toBe(false);
  const persisted = saved.mock.calls.findLast(([key]) => key === "omerta.online.v1");
  expect(persisted).toBeDefined();
  Online.room = structuredClone(persisted![1]) as typeof Online.room;
  Online.lastSent = "";
  vi.mocked(Date.now).mockReturnValue(19_000);
  await Online.push(true);
  undo(); await Online.push();
  expect((await p.view()).view.alive).toBe(true);
  const old = A.s.id;
  A.s = E.restartGame(A.s, "reshuffle");
  await Online.push();
  expect(A.s.id).not.toBe(old);
  expect((await r.stage()).game).toBe(A.s.id);
  expect(r.api.mock.calls.filter(([a]) => a === "sync").map(([, b]) => b?.version))
    .toEqual([20_000, 20_001, 20_002, 20_003, 20_004, 20_005]);
});

test("an announcement closes edits, Show reaches even phones that saw it, undo reopens the draft", async () => {
  const r = await connect(), p = await r.phone(2), other = await r.phone(4);
  const body = "  <look here> 🌙  ";
  await p.write("first");
  const before = await p.view();
  cmd("Dawn", s => attack(s)); await Online.push();
  const dawn = await p.view();
  expect(dawn.view.will).toEqual(before.view.will);
  expect(dawn.will).toEqual(before.will);
  expect(dawn.view.alive).toBe(true);
  await p.write(body, 2);
  expect(r.reads()).toEqual([]);
  cmd("Announce", E.startDay);
  r.api.mockClear();
  await Online.push();
  expect(r.api.mock.calls.map(([a]) => a)).toEqual(["sync", "readWill"]);
  await expect(p.write("late", 3)).rejects.toMatchObject({ status: 403 });
  await Online.refresh();
  const review = willReader.current()!;
  expect(review.body).toBe(body);
  expect((await p.view()).will).toBeUndefined();
  expect(JSON.stringify([await r.stage(), await other.view(), Online.status, A.s, A.hist, Online.lastSent])).not.toContain(body);
  await Online.push(true);
  expect(r.reads()).toEqual([p.seat]);
  decideWill(review.key, review.body); await Online.push();
  const shown = [{ seat: p.seat, life: 0, ph: "N1", body }];
  expect((await r.stage()).wills).toEqual(shown);
  expect((await other.view()).publicView.wills).toEqual(shown);
  expect((await p.view()).publicView.wills).toEqual(shown);
  undo(); await Online.push();
  expect((await r.stage()).wills).toBeUndefined();
  expect((await p.view()).will.saved).toEqual({ body, rev: 2 });
  await p.write("rewritten", 3);
});

test("a cleaned will never reaches the host, including at the end", async () => {
  const r = await connect(), p = await r.phone(2);
  await p.write("stay secret");
  cmd("Dawn", s => attack(s, true)); await Online.push();
  expect((await p.view()).view.will.open).toBe(true);
  cmd("Announce", E.startDay); await Online.push();
  E.endGame(A.s); await Online.push();
  expect(r.reads()).toEqual([]);
  expect(JSON.stringify([A.s, A.hist, await r.stage(), await p.view()])).not.toContain("stay secret");
});

test.each(["slow", "lost"])("a %s announcement reply cannot leave the room closed to edits after undo", async mode => {
  const r = await connect(), p = await r.phone(2);
  await p.write("still alive");
  cmd("Dawn", s => attack(s)); await Online.push();
  const api = r.api.getMockImplementation()!;
  let release!: () => void, started!: () => void;
  const waiting = new Promise<void>(ok => { release = ok; });
  const inFlight = new Promise<void>(ok => { started = ok; });
  r.api.mockImplementationOnce(async (action, data) => {
    expect(action).toBe("sync");
    started();
    if (mode === "slow") await waiting;
    const answer = await api(action, data);
    if (mode === "lost") throw Error("lost acknowledgement");
    return answer;
  });
  cmd("Announce", E.startDay);
  const pushed = Online.push(); await inFlight;
  if (mode === "lost") await pushed;
  undo();
  const reopened = Online.push();
  release();
  await Promise.all([pushed, reopened]);
  expect((await r.stage()).phase).toBe("night");
  expect(r.reads()).toEqual([]);
  await p.write("still editing", 2);
});

test.each([false, true])("a stuck sync cannot freeze later changes on phones and TV (wills %s)", async enabled => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const r = await connect(), p = await r.phone(5);
  A.s.config.wills = enabled;
  if (!enabled) Online.cfg = { features: { afterlife: true } };
  const [first, second] = A.s.players.slice(2, 4);
  // A transport may not respond even to cancellation. Release it in cleanup
  // so a failed assertion can't leave the queue stuck for another test.
  let release!: () => void;
  const stalled = new Promise<void>(ok => { release = ok; });
  r.api.mockImplementationOnce(() => stalled);
  cmd("First death", s => E.manualKill(s, first.id));
  const earlier = Online.push();
  await vi.advanceTimersByTimeAsync(100);
  cmd("Second death", s => E.manualKill(s, second.id));
  const later = Online.push();
  try {
    await vi.advanceTimersByTimeAsync(14_800);
    expect(r.api.mock.calls.filter(([a]) => a === "sync")).toHaveLength(2); // initial and stalled
    await vi.advanceTimersByTimeAsync(200);
    for (const view of [await r.stage(), (await p.view()).publicView]) {
      expect(view.players.slice(2, 4).map((q: { alive: boolean }) => q.alive)).toEqual([false, false]);
    }
    expect(Online.err).toBe("");
  } finally {
    release();
    await Promise.all([earlier, later]);
  }
});

test("the timeout aborts even a stalled response body and retries the final change without another tap", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const r = await connect();
  r.api.mockRestore();
  A.s.config.wills = false;
  let aborted = false;
  const request = vi.spyOn(globalThis, "fetch")
    .mockImplementationOnce(async (_, init) => ({
      ok: true,
      json: () => new Promise((_, reject) => {
        init?.signal?.addEventListener("abort", () => { aborted = true; reject(Error("aborted")); });
      }),
    } as Response))
    .mockImplementation(async (_, init) => {
      const data = JSON.parse(String(init?.body));
      return Response.json(await handleRoom(r.store, "POST", { action: data.action }, data));
    });
  cmd("Death", s => E.manualKill(s, s.players[2].id));
  const sent = Online.push();
  await vi.advanceTimersByTimeAsync(15_100);
  expect(aborted).toBe(true);
  await sent;
  expect(Online.lastSent).toBe("");
  expect(Online.err).toBeTruthy();
  await vi.advanceTimersByTimeAsync(4000);
  expect(request).toHaveBeenCalledTimes(2);
  expect((await r.stage()).players[2].alive).toBe(false);
  expect(Online.err).toBe("");
  expect(vi.getTimerCount()).toBe(0);
});

test("skip an empty will, forget a hidden one, review one at a time and clear a reset seat", async () => {
  const r = await connect(), a = await r.phone(4), b = await r.phone(5);
  await a.write("private one"); await b.write("private two");
  E.startDay(A.s);
  const empty = A.s.players[2].id;
  E.processDeaths(A.s, [empty, a.seat, b.seat].map(id => ({ id, cause: "test", killers: [] })), "D1");
  await Online.push();
  expect(r.reads()).toEqual([empty, a.seat]);
  const review = willReader.current()!;
  expect(review.body).toBe("private one");
  decideWill(review.key, null);
  expect(willReader.current()).toBeNull();
  await Online.push();
  expect(willReader.current()?.body).toBe("private two");
  const stale = willReader.current()!;
  await Online.resetSeat(b.seat);
  expect(willReader.current()).toBeNull();
  decideWill(stale.key, stale.body);
  await Online.push();
  expect(E.pendingWills(A.s)).toEqual([]);
  expect(JSON.stringify([A.s, A.hist, await r.stage()])).not.toContain("private ");
});

test("a winning execution stays reviewable even after a failed read and afterlife settlement", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const r = await connect(), p = await r.phone(3);
  await p.write("Joke’s on you");
  E.startDay(A.s);
  E.quickExecute(A.s, p.seat);
  vi.spyOn(r.store, "getWill").mockRejectedValueOnce(new Error("offline"));
  await Online.push();
  expect((await r.stage()).phase).toBe("ended");
  expect(willReader.current()).toBeNull();
  expect(E.pendingWills(A.s)).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(5000);
  const review = willReader.current()!;
  expect(review.body).toBe("Joke’s on you");
  decideWill(review.key, review.body); await Online.push();
  expect((await r.stage()).wills).toEqual([{ seat: p.seat, life: 0, ph: "D1", body: review.body }]);
});

test("twenty full-length wills fit live and after a large replay, measured in UTF-8", () => {
  const bytes = (x: unknown) => Buffer.byteLength(JSON.stringify(x), "utf8");
  let s = E.newGame(); s.config.wills = true;
  for (let i = 0; i < 20; i++) E.setRole(s, E.addPlayer(s, "Player 🎭 " + i), i < 4 ? "mafia" : "villager");
  E.startGame(s);
  const ids = s.players.map(p => p.id);
  for (let day = 1; day <= 10; day++) {
    s = E.resolveNight(s); E.startDay(s); E.openVote(s, ids);
    for (let round = 1; round <= 3; round++) {
      s.config.voteTie = round < 3 ? "revote" : "none";
      ids.forEach((id, i) => E.castVote(s, id, ids[(i + round) % ids.length]));
      E.confirmVote(s);
    }
    if (day < 10) E.endDay(s);
  }
  E.processDeaths(s, ids.map(id => ({ id, cause: "test", killers: [] })), "D10");
  for (const k of E.pendingWills(s)) E.decideWill(s, k, "🎭".repeat(300));
  const wills = E.shownWills(s);
  expect(wills).toHaveLength(20);
  for (const ended of [false, true]) {
    if (ended) E.endGame(s);
    const { publicView: pv, views } = onlinePayload(s, { afterlife: true, wills: true });
    expect(pv.wills).toEqual(wills);
    expect(bytes(pv)).toBeLessThan(80_000);
    for (const v of Object.values(views)) expect(bytes(v)).toBeLessThan(24_000);
    if (ended) {
      expect(bytes({ ...pv, result: { ...pv.result, replay: E.replay(s) } })).toBeGreaterThan(80_000);
      expect(pv.result.replayShort).toBe(true);
    }
  }
});
