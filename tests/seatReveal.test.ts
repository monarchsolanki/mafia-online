// The TV's table during the vote reveal (v2.4 plan, feature 1, part 2). From the lock to the result, the table stays as
// the room saw it when the ballot was locked: an execution the Game Master has already carried out, and the role it
// makes public, can't show on the TV's seats before the reveal gets there. That holds for a TV that joins late too.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, describe, expect, test, vi } from "vitest";
import Engine from "@/lib/engine/engine";
import { A } from "@/lib/client/store";
import { Online } from "@/lib/client/online";
import * as act from "@/lib/client/actions";
import { memoryStore } from "@/lib/server/store";
import { handleRoom } from "@/lib/server/rooms";
import { tvRevealSeatsOf } from "@/components/stage/TvSeats";

const E: any = Engine;
const NAMES = ["Asha", "Dev", "Riya", "Kabir", "Isha", "Neha"];
const ROLES = ["villager", "doctor", "villager", "godfather", "villager", "villager"];
const P = (n: string) => A.s.players.find((p: any) => p.name === n)!;

/** Day 1 after the Mafia killed Neha in the night, on a Game Master's phone connected to an in-memory room. */
async function dayOne() {
  let s = E.newGame();
  NAMES.forEach(n => E.addPlayer(s, n));
  s.players.forEach((p: any, i: number) => E.setRole(s, p, ROLES[i]));
  E.startGame(s);
  const gf = s.players.find((p: any) => p.name === "Kabir"), neha = s.players.find((p: any) => p.name === "Neha");
  E.setAction(s, { key: "mafia", actor: gf.id, ab: "factionKill", targets: [neha.id], opts: {} });
  s = E.resolveNight(s); E.startDay(s);
  A.s = s; A.hist = []; A.ui.overlay = null; A.ui.sheet = null;
  const store = memoryStore();
  const post = (action: string, body = {}) => handleRoom(store, "POST", { action }, body);
  const { code, hostSecret } = await post("create");
  vi.spyOn(Online, "api").mockImplementation(post);
  Online.room = { code, hostSecret }; Online.cfg = { features: {} }; Online.lastSent = ""; Online.err = ""; Online.applied = {};
  await Online.push(true);
  return { stage: async () => (await handleRoom(store, "GET", { action: "stage", code }, {})).publicView };
}
function lockIn() { act.voteConfirm(); const sheet: any = A.ui.sheet; A.ui.sheet = null; sheet.onOk(); }

afterEach(() => {
  if (Online.retryT) clearTimeout(Online.retryT);
  if (Online.pushT) clearTimeout(Online.pushT);
  Online.room = null; Online.cfg = null; A.ui.overlay = null; A.ui.sheet = null;
  vi.restoreAllMocks();
});

describe("the TV's table during the vote reveal", () => {
  test("an execution pushed while the TV is still counting doesn't show on the seats, even on a TV that joins after it", async () => {
    const r = await dayOne();
    expect(P("Neha").alive).toBe(false);
    act.voteOpen(); await Online.push();
    for (const n of ["Asha", "Riya", "Kabir", "Isha"]) act.voteManual(P(n).id, P("Dev").id);
    act.voteManual(P("Neha").id, P("Dev").id); // a ghost, if ghosts may vote; refused otherwise
    lockIn(); await Online.push();
    const atLock = tvRevealSeatsOf(await r.stage());
    // the Game Master skips ahead: the reveal and the last words end, and Dev is executed
    act.finishVotes(); act.finishLastWords();
    expect(P("Dev").alive).toBe(false);
    await Online.push();
    const late = await r.stage(); // a TV that joins now, or reloads
    expect(late.voteReveal).toBeTruthy();
    expect(late.players.find((p: any) => p.name === "Dev")).toMatchObject({ alive: false, role: "Doctor" }); // the leak Codex found
    const seats = tvRevealSeatsOf(late);
    expect(seats).toEqual(atLock);
    expect(seats.find(p => p.name === "Dev")).toEqual({ id: P("Dev").id, name: "Dev", role: null, out: false });
    // Neha was already out before the lock, so she stays out, with the role the dawn made public
    expect(seats.find(p => p.name === "Neha")).toMatchObject({ out: true });
    expect(JSON.stringify(seats)).not.toContain("Doctor");
  });
  test("a reveal saved before the table was kept shows names only", () => {
    const pv = { phase: "day", players: [{ id: "a", name: "Asha", alive: false, role: "Doctor" }, { id: "b", name: "Dev", alive: true, role: null }], voteReveal: { key: "k", ballots: [] } };
    expect(tvRevealSeatsOf(pv)).toEqual([{ id: "a", name: "Asha" }, { id: "b", name: "Dev" }]);
  });
});
