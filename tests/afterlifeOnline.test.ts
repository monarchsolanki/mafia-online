// The afterlife on the Game Master's phone: what each seat's view offers a player who is out, and closing the guesses
// before the result reaches any screen. Online.push runs for real here, wired to the room handler and a memory store.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import E from "@/lib/engine/engine";
import { A, cmd, undo } from "@/lib/client/store";
import { Online, afterlifeView, announcedLife, onlinePayload, playerView, publicView } from "@/lib/client/online";
import { handleRoom } from "@/lib/server/rooms";
import { memoryStore, type Store } from "@/lib/server/store";

// Rahul and Priya are the Mafia; Kabir is the Doctor, Dev the Detective, the rest are Town.
function game() {
  const roles = ["godfather", "mafia", "doctor", "police", "villager", "villager", "villager"];
  const s: any = E.newGame();
  ["Rahul", "Priya", "Kabir", "Dev", "Isha", "Neha", "Omar"].forEach(n => E.addPlayer(s, n));
  s.players.forEach((p: any, i: number) => E.setRole(s, p, roles[i]));
  s.setup.pool = {}; roles.forEach(r => { s.setup.pool[r] = (s.setup.pool[r] || 0) + 1; }); s.setup.dealt = true;
  s.initialRoles = s.players.map((p: any) => ({ id: p.id, roleId: p.roleId, team: p.team }));
  s.config.noKillN1 = false;
  E.startGame(s);
  return s;
}
const id = (s: any, n: string) => s.players.find((p: any) => p.name === n).id;
const P = (s: any, n: string) => s.players.find((p: any) => p.name === n);
const nightKill = (s: any, n: string) => { E.setAction(s, { key: "mafia", actor: id(s, "Priya"), ab: "factionKill", targets: [id(s, n)], opts: {} }); return E.resolveNight(s); };
const names = (list: any[]) => list.map(c => c.name);

describe("what a player who is out may guess", () => {
  test("nothing at dawn; once the day starts, the game, the life and the living players", () => {
    let s = game();
    s = nightKill(s, "Isha");
    expect(s.phase).toBe("dawn");
    expect(afterlifeView(s, P(s, "Isha"))).toBeNull(); // the phones haven't been told
    expect(announcedLife(s, id(s, "Isha"))).toBe(0);
    E.startDay(s);
    expect(announcedLife(s, id(s, "Isha"))).toBe(1);
    expect(afterlifeView(s, P(s, "Isha"))).toEqual({ game: s.id, life: 1, open: true, mafia: true,
      choices: ["Rahul", "Priya", "Kabir", "Dev", "Neha", "Omar"].map(n => ({ id: id(s, n), name: n })) });
    expect(afterlifeView(s, P(s, "Neha"))).toBeNull(); // alive
  });

  test("at dawn a victim not yet announced is still a choice, and still has no afterlife", () => {
    let s = game();
    s = nightKill(s, "Isha"); E.startDay(s); E.endDay(s);
    s = nightKill(s, "Neha");
    expect(s.phase).toBe("dawn");
    expect(names(afterlifeView(s, P(s, "Isha")).choices)).toContain("Neha");
    expect(afterlifeView(s, P(s, "Neha"))).toBeNull();
    expect(playerView(s, P(s, "Neha")).alive).toBe(true);
  });

  test("a player who was shown the Mafia only guesses the winner", () => {
    const s = game();
    E.manualKill(s, id(s, "Priya"));
    expect(afterlifeView(s, P(s, "Priya")).mafia).toBe(false);
    E.manualKill(s, id(s, "Omar"));
    expect(afterlifeView(s, P(s, "Omar")).mafia).toBe(true);
  });

  test("a revival ends the afterlife; a second death starts a new life", () => {
    const s = game();
    E.manualKill(s, id(s, "Omar"));
    expect(afterlifeView(s, P(s, "Omar")).life).toBe(1);
    E.manualRevive(s, id(s, "Omar"));
    expect(afterlifeView(s, P(s, "Omar"))).toBeNull();
    E.manualKill(s, id(s, "Omar"));
    expect(afterlifeView(s, P(s, "Omar")).life).toBe(2);
  });

  test("with the rule off, or no table in the room, no view offers guesses; every view names the game", () => {
    const s = game();
    E.manualKill(s, id(s, "Omar"));
    expect(onlinePayload(s, { afterlife: true }).views[id(s, "Omar")].afterlife).toMatchObject({ open: true });
    expect(onlinePayload(s, { afterlife: false }).views[id(s, "Omar")].afterlife).toBeUndefined();
    s.config.afterlife = false;
    expect(onlinePayload(s, { afterlife: true }).views[id(s, "Omar")].afterlife).toBeUndefined();
    const pay = onlinePayload(s, { afterlife: true });
    expect(pay.publicView.game).toBe(s.id);
    for (const p of s.players) expect(pay.views[p.id].game).toBe(s.id);
    expect(publicView(s).game).toBe(s.id);
  });
});

/* ---------- the Game Master's phone against the room ---------- */
const realFetch = globalThis.fetch;
afterAll(() => { globalThis.fetch = realFetch; Online.room = null; Online.cfg = null; });
function wire(store: Store) {
  const calls: string[] = []; let failing: string | null = null, losing: string | null = null;
  globalThis.fetch = (async (url: string, init?: any) => {
    const u = new URL(url, "http://phone.test"); const action = u.searchParams.get("action") || "";
    calls.push(action);
    if (failing === action) throw new TypeError("fetch failed");
    const run = () => handleRoom(store, init && init.method || "GET", Object.fromEntries(u.searchParams), init && init.body ? JSON.parse(init.body) : {});
    if (losing === action) { await run().catch(() => {}); throw new TypeError("fetch failed"); } // the room did it; the answer never came
    try { return new Response(JSON.stringify(await run()), { status: 200 }); }
    catch (e: any) { return new Response(JSON.stringify({ error: e.message }), { status: e.status || 500 }); }
  }) as any;
  return { calls, fail: (a: string | null) => { failing = a; }, lose: (a: string | null) => { losing = a; } };
}
async function room(features = { afterlife: true }) {
  const store = memoryStore(); const net = wire(store);
  const call = (method: string, q: any, b?: any) => handleRoom(store, method, q || {}, b || {});
  A.s = game(); A.hist = [];
  const { code, hostSecret } = await call("POST", { action: "create" });
  Online.room = { code, hostSecret }; Online.cfg = { features }; Online.lastSent = ""; Online.err = "";
  await Online.push(true);
  const s = () => A.s as any;
  cmd("Night 1", g => nightKill(g, "Isha"));
  cmd("Day 1", g => { E.startDay(g); });
  await Online.push();
  const isha = id(s(), "Isha");
  const token = (await call("POST", { action: "claim" }, { code, seatId: isha })).token;
  const guess = (b: any) => call("POST", { action: "guess" }, Object.assign({ code, seat: isha, token, game: s().id, life: 1 }, b));
  const view = async (n = "Isha") => { const seat = id(s(), n); const t = n === "Isha" ? token : (await call("POST", { action: "resetSeat" }, { code, hostSecret, seatId: seat }), (await call("POST", { action: "claim" }, { code, seatId: seat })).token); return call("GET", { action: "view", code, seat, token: t }); };
  const stage = () => call("GET", { action: "stage", code });
  return { store, net, call, s, isha, guess, view, stage, code, hostSecret };
}
const endTown = () => cmd("Town wins", g => { E.endGame(g, { status: "over", faction: "town", reason: "The Mafia are gone.", winners: [] }); });

describe("the result on every screen", () => {
  // Codex's case: the same winner with 3 points, then with 2. Only Omar's own phone may tell the two apart.
  test("never carries a score: the TV and other phones see the same award either way", () => {
    const base = game();
    E.manualKill(base, id(base, "Omar"));
    E.endGame(base, { status: "over", faction: "town", reason: "The Mafia are gone.", winners: [] });
    const ended = (mafia: string[]) => {
      const s = JSON.parse(JSON.stringify(base));
      s.afterlife = { scores: E.afterlifeScores(s, [{ seat: id(s, "Omar"), life: 1, mafia: mafia.map(n => id(s, n)), winner: "town", rev: 1, at: 1000 }]) };
      return s;
    };
    const three = ended(["Rahul"]), two = ended([]);
    expect(three.afterlife.scores[id(three, "Omar")].score).toBe(3);
    expect(two.afterlife.scores[id(two, "Omar")].score).toBe(2);
    expect(publicView(three).result.awards).toContainEqual(expect.objectContaining({ id: "sixth", names: ["Omar"] }));
    expect(publicView(three)).toEqual(publicView(two));
    expect(playerView(three, P(three, "Neha"))).toEqual(playerView(two, P(two, "Neha")));
    expect(JSON.stringify(publicView(three))).not.toMatch(/\d+ points?\b/);
    expect(afterlifeView(three, P(three, "Omar")).score).toBe(3);
    expect(afterlifeView(two, P(two, "Omar")).score).toBe(2);
  });
});

describe("the Game Master's phone closes the guesses before the result goes out", () => {
  beforeEach(() => { Online.room = null; });

  test("close, score, then send: the award everywhere, each score on its own phone only", async () => {
    const r = await room();
    expect((await r.view()).view.afterlife).toMatchObject({ open: true, life: 1 });
    expect(await r.guess({ rev: 1, mafia: [id(r.s(), "Rahul"), id(r.s(), "Priya")], winner: "town" })).toEqual({ ok: true, rev: 1 });
    endTown();
    r.net.calls.length = 0;
    await Online.push();
    expect(r.net.calls).toEqual(["closeGuesses", "sync"]);
    expect(r.s().afterlife).toEqual({ scores: { [r.isha]: { score: 4, at: expect.any(Number) } } });
    const award = { id: "sixth", title: "Sixth sense", names: ["Isha"], why: "Best predictions from the afterlife" };
    expect(E.awards(r.s())).toContainEqual(expect.objectContaining(award));
    expect((await r.stage()).publicView.result.awards).toContainEqual(expect.objectContaining(award));
    const mine = await r.view();
    expect(mine.view.afterlife).toEqual({ game: r.s().id, life: 1, open: false, mafia: true, choices: [], score: 4 });
    expect(mine.publicView.result.awards).toContainEqual(expect.objectContaining(award));
    const other = await r.view("Neha");
    expect(other.view.afterlife).toBeUndefined();
    expect(JSON.stringify(other)).not.toMatch(/"score"|"saved"/);
    expect(JSON.stringify((await r.stage()).publicView)).not.toMatch(/"score"|"afterlife"/);
    // too late now, even for a phone that hasn't heard
    await expect(r.guess({ rev: 2, mafia: [], winner: "mafia" })).rejects.toMatchObject({ status: 409, message: "The game is over. Your last saved guesses count." });
    // the game keeps the scores, never the guesses, in the save and the undo history
    expect(JSON.stringify([A.s, A.hist])).not.toMatch(/"guesses"|"winner":"town"/);
    // closing again on the next push asks nothing more of the room
    r.net.calls.length = 0; Online.lastSent = "";
    await Online.push();
    expect(r.net.calls).toEqual(["sync"]);
  });

  test("undoing the end opens the guesses again, and the scores go with it", async () => {
    const r = await room();
    await r.guess({ rev: 1, mafia: [id(r.s(), "Kabir")], winner: "mafia" });
    endTown(); await Online.push();
    expect(r.s().afterlife.scores[r.isha].score).toBe(-1);
    undo();
    expect(r.s().phase).toBe("day");
    r.net.calls.length = 0;
    await Online.push();
    expect(r.net.calls).toEqual(["openGuesses", "sync"]);
    expect(r.s().afterlife).toBeUndefined();
    expect((await r.view()).view.afterlife).toMatchObject({ open: true });
    expect(await r.guess({ rev: 2, mafia: [id(r.s(), "Priya")], winner: "town" })).toEqual({ ok: true, rev: 2 });
    endTown(); await Online.push();
    expect(r.s().afterlife.scores[r.isha].score).toBe(3);
  });

  test("if the close fails, nothing is sent, and it tries again by itself", async () => {
    const r = await room();
    await r.guess({ rev: 1, mafia: [], winner: "town" });
    endTown();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      r.net.fail("closeGuesses"); r.net.calls.length = 0;
      await Online.push();
      expect(r.net.calls).toEqual(["closeGuesses"]);
      expect(Online.err).toBeTruthy();
      expect((await r.stage()).publicView.phase).toBe("day"); // phones and the TV still see the day
      r.net.fail(null);
      await vi.advanceTimersByTimeAsync(5000);
      expect(r.net.calls.slice(1)).toEqual(["closeGuesses", "sync"]);
      expect((await r.stage()).publicView.result.awards).toContainEqual(expect.objectContaining({ id: "sixth", names: ["Isha"] }));
      expect(Online.err).toBe("");
    } finally { vi.useRealTimers(); }
  });

  // Codex's case: the close reached the room but its answer was lost, and the host undid the end before the retry
  test("a close whose answer was lost still reopens on undo, after a reload too", async () => {
    for (const reload of [false, true]) {
      const mem = new Map<string, string>();
      vi.stubGlobal("localStorage", { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } });
      try {
        const r = await room();
        await r.guess({ rev: 1, mafia: [], winner: "town" });
        endTown();
        r.net.lose("closeGuesses"); r.net.calls.length = 0;
        await Online.push();
        expect(r.net.calls).toEqual(["closeGuesses"]);
        expect(Online.err).toBeTruthy();
        expect((await r.view()).afterlife.closed).toBe(true);
        if (Online.retryT) clearTimeout(Online.retryT);
        Online.retryT = null; r.net.lose(null);
        if (reload) { Online.room = JSON.parse(mem.get("omerta.online.v1") || "null"); expect(Online.room).toMatchObject({ code: r.code }); }
        undo();
        r.net.calls.length = 0;
        await Online.push();
        expect(r.net.calls).toEqual(["openGuesses"]); // the phones never saw the end, so there is nothing new to send
        const back = await r.view();
        expect(back.view.afterlife).toMatchObject({ open: true });
        expect(back.afterlife).toEqual({ saved: { mafia: [], winner: "town", rev: 1 }, closed: false });
        expect(await r.guess({ rev: 2, mafia: [], winner: "mafia" })).toEqual({ ok: true, rev: 2 });
        expect(Online.room!.closed).toBeNull();
      } finally { vi.unstubAllGlobals(); }
    }
  });

  test("a lost close or a lost open is simply sent again: the same list, the same scores", async () => {
    const r = await room();
    await r.guess({ rev: 1, mafia: [id(r.s(), "Rahul")], winner: "town" });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      endTown();
      r.net.lose("closeGuesses"); r.net.calls.length = 0;
      await Online.push();
      r.net.lose(null);
      await vi.advanceTimersByTimeAsync(5000);
      expect(r.net.calls).toEqual(["closeGuesses", "closeGuesses", "sync"]);
      expect(r.s().afterlife.scores[r.isha].score).toBe(3);
      undo();
      r.net.lose("openGuesses"); r.net.calls.length = 0;
      await Online.push();
      expect((await r.stage()).publicView.phase).toBe("ended"); // nothing new goes out until the guesses are open again
      r.net.lose(null);
      await vi.advanceTimersByTimeAsync(5000);
      expect(r.net.calls).toEqual(["openGuesses", "openGuesses", "sync"]);
      expect((await r.stage()).publicView.phase).toBe("day");
      expect(await r.guess({ rev: 2, mafia: [], winner: "town" })).toEqual({ ok: true, rev: 2 });
      endTown(); await Online.push();
      expect(r.s().afterlife.scores[r.isha].score).toBe(2);
    } finally { vi.useRealTimers(); }
  });

  test("a game ended early has nothing to close; a room without the table sends the result without the award", async () => {
    let r = await room();
    await r.guess({ rev: 1, mafia: [], winner: "town" });
    cmd("End now", g => { E.endGame(g, null as any); });
    expect(r.s().result.forced).toBe(true);
    r.net.calls.length = 0;
    await Online.push();
    expect(r.net.calls).toEqual(["sync"]);
    expect(E.awards(r.s())).toEqual([]);

    r = await room();
    await r.guess({ rev: 1, mafia: [], winner: "town" });
    r.store.closeGuesses = async () => null;
    endTown(); await Online.push();
    expect(r.s().afterlife).toEqual({ scores: {} });
    expect((await r.stage()).publicView.result.awards.map((a: any) => a.id)).not.toContain("sixth");

    r = await room({ afterlife: false });
    expect((await r.view()).view.afterlife).toBeUndefined();
    endTown(); r.net.calls.length = 0; await Online.push();
    expect(r.net.calls).toEqual(["sync"]);
  });
});
