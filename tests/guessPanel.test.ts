// The afterlife panel's state on a player's phone belongs to one seat on that phone, from joining to leaving: another
// seat, or the same seat claimed again after a reset, never sees it, and a save always goes with the seat that made it.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, test, vi, afterEach } from "vitest";

let P: typeof import("@/lib/client/guessPanel");
beforeEach(async () => { vi.resetModules(); P = await import("@/lib/client/guessPanel"); });
afterEach(() => { vi.useRealTimers(); });

const A = { game: "g1", life: 1, open: true, mafia: true, choices: [{ id: "p3", name: "Aman" }, { id: "p4", name: "Dev" }] };
const isha = { code: "ROOMA", seat: "p1", token: "t-isha" }, neha = { code: "ROOMA", seat: "p2", token: "t-neha" };
const none = { saved: null, closed: false };
const town = { saved: { mafia: [], winner: "town", rev: 1 }, closed: false };
const empty = { mafia: [], winner: null };
function hooks(answer?: (b: any) => Promise<unknown>) {
  const sent: any[] = [];
  return { sent, send: vi.fn(async (b: any) => { sent.push(b); return answer ? answer(b) : { ok: true, rev: b.rev }; }), reload: vi.fn(), toast: vi.fn() };
}
const later = () => { let done!: (v?: unknown) => void; const p = new Promise(r => { done = r; }); return { p, done }; };
const tick = () => new Promise(r => setTimeout(r, 0));

describe("the afterlife panel on one phone", () => {
  test("a player who leaves and joins another seat sees only that seat's own guesses, never the last seat's", () => {
    const c = P.line(A, town, isha);
    expect([c.want, c.state]).toEqual([{ mafia: [], winner: "town" }, "saved"]);
    const n = P.line(A, none, neha);
    expect([n.want, n.state, n.rev, n.known]).toEqual([empty, "", 0, true]);
  });

  test("the same seat reset and claimed again on this phone starts from what the room has: nothing", () => {
    P.line(A, town, isha);
    const again = P.line(A, none, { ...isha, token: "t-isha-2" });
    expect([again.want, again.state, again.rev]).toEqual([empty, "", 0]);
  });

  test("a save sent before the seat changed goes with its own seat, and its answer never reaches the next seat", async () => {
    const d = later(), h1 = hooks(() => d.p);
    P.line(A, none, isha);
    P.change({ mafia: ["p3"], winner: "town" }, h1);
    expect(h1.sent).toEqual([{ ...isha, game: "g1", life: 1, rev: 1, mafia: ["p3"], winner: "town" }]);
    P.line(A, none, neha);
    d.done({ ok: true, rev: 1 }); await tick();
    const n = P.line(A, none, neha);
    expect([n.want, n.state, n.acked]).toEqual([empty, "", 0]);
    const h2 = hooks();
    P.change({ mafia: [], winner: "mafia" }, h2);
    expect(h2.sent).toEqual([{ ...neha, game: "g1", life: 1, rev: 1, mafia: [], winner: "mafia" }]);
    expect(h1.reload).not.toHaveBeenCalled();
  });

  test("a retry waiting when the player leaves is dropped, and one waiting when the seat changes never goes out", async () => {
    vi.useFakeTimers();
    const fails = hooks(async () => { throw new Error("fetch failed"); });
    P.line(A, none, isha);
    P.change({ mafia: [], winner: "town" }, fails);
    await vi.advanceTimersByTimeAsync(0);
    expect(P.line(A, none, isha).state).toBe("retry");
    P.forget();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fails.send).toHaveBeenCalledTimes(1);
    // the same with no leave in between: the next seat's panel takes over and the old retry never fires
    P.line(A, none, isha);
    P.change({ mafia: [], winner: "mafia" }, fails);
    await vi.advanceTimersByTimeAsync(0);
    P.line(A, none, neha);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fails.sent.map(b => [b.seat, b.winner])).toEqual([["p1", "town"], ["p1", "mafia"]]);
  });

  test("leaving clears the panel, so nothing of it shows if the same game is opened again", () => {
    P.line(A, town, isha);
    P.forget();
    const c = P.line(A, undefined, neha);
    expect([c.want, c.known, c.state]).toEqual([empty, false, ""]);
  });

  test("the same seat keeps its choices through an announcement and a poll that started before the save", async () => {
    const h = hooks();
    P.line(A, none, isha);
    P.change({ mafia: ["p4"], winner: null }, h); await tick();
    let c = P.line(A, none, isha); // the panel shown again after a scene, with a read-back from before the save
    expect([c.want, c.state]).toEqual([{ mafia: ["p4"], winner: null }, "saved"]);
    c = P.line(A, { saved: { mafia: ["p4"], winner: null, rev: 1 }, closed: false }, isha);
    expect([c.want, c.state, c.acked]).toEqual([{ mafia: ["p4"], winner: null }, "saved", 1]);
  });

  test("a PIN rejoin on this phone is the same player: the panel shows what the room saved", () => {
    P.line(A, none, isha);
    const c = P.line(A, town, { ...isha, token: "t-isha-rejoined" });
    expect([c.want, c.state]).toEqual([{ mafia: [], winner: "town" }, "saved"]);
  });

  test("a game over answer still closes the panel and keeps the last saved choice", async () => {
    const h = hooks(async () => { throw Object.assign(new Error(P.GAME_OVER), { status: 409 }); });
    P.line(A, town, isha);
    P.change({ mafia: ["p3"], winner: "town" }, h); await tick();
    const c = P.line(A, { ...town, closed: true }, isha);
    expect([c.want, c.state]).toEqual([{ mafia: [], winner: "town" }, "closed"]);
    expect(h.reload).toHaveBeenCalledTimes(1);
  });
});
