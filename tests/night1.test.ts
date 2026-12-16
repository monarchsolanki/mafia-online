// House rule for small games: no Mafia kill on Night 1. The Mafia still wake up and see each other; their kill starts on Night 2.
// The engine enforces it, and the host's console, the narrator, the phones and the role-cards page all say the same thing.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect } from "vitest";
import Engine from "@/lib/engine/engine";
import { A } from "@/lib/client/store";
import * as act from "@/lib/client/actions";
import { wakeLine } from "@/lib/client/script";
import { playerView, publicView, nightKeyOf } from "@/lib/client/online";
import { sheetHash, readSheet } from "@/lib/client/rolesheet";
import { handleRoom } from "@/lib/server/rooms";
import { memoryStore } from "@/lib/server/store";

const E: any = Engine;
const NAMES = ["Aman", "Riya", "Kabir", "Dev", "Isha", "Neha"];
const ROLES = ["godfather", "mafia", "doctor", "police", "villager", "villager"];
const P = (s: any, n: string) => s.players.find((p: any) => p.name === n);
function game(cfg: Record<string, any> = {}, roles = ROLES) {
  const s: any = E.newGame(); Object.assign(s.config, cfg);
  roles.forEach((_, i) => E.addPlayer(s, NAMES[i]));
  s.players.forEach((p: any, i: number) => E.setRole(s, p, roles[i]));
  s.setup.pool = {}; roles.forEach(r => { s.setup.pool[r] = (s.setup.pool[r] || 0) + 1; }); s.setup.dealt = true;
  s.initialRoles = s.players.map((p: any) => ({ id: p.id, roleId: p.roleId, team: p.team }));
  E.startGame(s); return s;
}
const kill = (s: any, victim: string) => E.setAction(s, { key: "mafia", actor: P(s, "Riya").id, ab: "factionKill", targets: [P(s, victim).id], opts: {} });
const mafiaStep = (s: any) => E.nightSteps(s).find((x: any) => x.key === "mafia");

describe("no Mafia kill on Night 1", () => {
  test("off by default: the Night 1 kill lands as before", () => {
    expect(E.DEFAULT_CONFIG.noKillN1).toBe(false);
    let s = game(); expect(mafiaStep(s).rest).toBeUndefined();
    kill(s, "Isha"); s = E.resolveNight(s);
    expect(s.deaths.map((d: any) => d.id)).toEqual([P(s, "Isha").id]);
  });

  test("on: the Mafia wake with nothing to choose, and a kill recorded anyway does nothing", () => {
    let s = game({ noKillN1: true });
    const st = mafiaStep(s);
    expect(st).toMatchObject({ type: "faction", rest: true, title: "The Mafia" });
    expect(st.actors.sort()).toEqual([P(s, "Aman").id, P(s, "Riya").id].sort()); // they still meet each other
    kill(s, "Isha"); s = E.resolveNight(s);
    expect(s.deaths).toHaveLength(0);
    expect(P(s, "Isha").alive).toBe(true);
    expect(s.reports[1].lines.join(" ")).toContain("No Mafia kill on Night 1");
  });

  test("on: the kill is back from Night 2", () => {
    let s = game({ noKillN1: true });
    s = E.resolveNight(s); E.startDay(s); E.startNight(s);
    expect(s.night).toBe(2); expect(mafiaStep(s).rest).toBeUndefined();
    kill(s, "Isha"); s = E.resolveNight(s);
    expect(s.deaths.map((d: any) => d.id)).toEqual([P(s, "Isha").id]);
  });

  test("other night roles still act on Night 1", () => {
    let s = game({ noKillN1: true }, ["godfather", "mafia", "doctor", "serialkiller", "villager", "villager"]);
    const sk = P(s, "Dev"); const ab = E.getRole(s, sk.roleId).abilities[0].id;
    E.setAction(s, { key: sk.id, actor: sk.id, ab, targets: [P(s, "Neha").id], opts: {} });
    kill(s, "Isha"); s = E.resolveNight(s);
    expect(s.deaths.map((d: any) => d.id)).toEqual([P(s, "Neha").id]);
  });

  test("the narrator calls the Mafia, says there is no kill, and moves on by itself", () => {
    const s = game({ noKillN1: true }); A.s = s;
    const st = mafiaStep(s);
    expect(wakeLine(s, st)).toBe("Mafia, wake up. See who is with you. There is no kill tonight.");
    expect(act.quietStep(st)).toBe(true);
    expect(act.quietStep(mafiaStep(game()))).toBe(false);
  });
});

describe("phones and the role-cards page", () => {
  test("Mafia phones see 'No kill tonight' with nothing to pick, and the server refuses a kill", async () => {
    const s = game({ noKillN1: true, phoneActions: "mafia" }); A.s = s; A.hist = [];
    const v = playerView(s, P(s, "Riya"));
    expect(v.night.steps).toEqual([{ key: "mafia", type: "rest", title: "No kill tonight" }]);
    expect(JSON.stringify(v.night)).not.toMatch(/Isha|carriers/);
    expect(playerView(s, P(s, "Kabir")).night).toBeUndefined();

    const store = memoryStore();
    const call = (method: string, q: any, b?: any) => handleRoom(store, method, q || {}, b || {});
    const { code, hostSecret } = await call("POST", { action: "create" });
    const views: Record<string, any> = {}; for (const p of s.players) views[p.id] = playerView(s, p);
    await call("POST", { action: "sync" }, { code, hostSecret, version: Date.now(), seats: s.players.map((p: any) => ({ id: p.id, name: p.name })), views, publicView: publicView(s) });
    const token = (await call("POST", { action: "claim" }, { code, seatId: P(s, "Riya").id })).token;
    let status = 0;
    try { await call("POST", { action: "act" }, { code, seat: P(s, "Riya").id, token, nightKey: nightKeyOf(s), stepKey: "mafia", targets: [P(s, "Isha").id], opts: { carrier: P(s, "Riya").id } }); }
    catch (e: any) { status = e.status; }
    expect(status).toBe(400);
  });

  test("the Ambusher waits too: no ambush on Night 1, and it's back on Night 2", () => {
    const AMB = ["godfather", "ambusher", "doctor", "police", "villager", "villager"];
    const ambush = (s: any) => { // Riya waits at Isha's; Kabir the Doctor visits Isha to heal them
      E.setAction(s, { key: P(s, "Riya").id, actor: P(s, "Riya").id, ab: "ambush", targets: [P(s, "Isha").id], opts: {} });
      E.setAction(s, { key: P(s, "Kabir").id, actor: P(s, "Kabir").id, ab: "heal", targets: [P(s, "Isha").id], opts: {} });
    };
    // without the rule, the visitor dies on Night 1
    let off = game({}, AMB); ambush(off); off = E.resolveNight(off);
    expect(off.deaths.map((d: any) => d.id)).toEqual([P(off, "Kabir").id]);
    // with it, the Ambusher's step says why, a phone can't pick it, and an ambush recorded anyway does nothing
    let s = game({ noKillN1: true }, AMB);
    const st = E.nightSteps(s).find((x: any) => x.key === P(s, "Riya").id);
    expect(st.abilities[0]).toMatchObject({ kind: "ambush", ok: false, why: "No Mafia kill on Night 1" });
    expect(act.quietStep(st)).toBe(true);
    ambush(s); s = E.resolveNight(s);
    expect(s.deaths).toEqual([]);
    E.startDay(s); E.skipVote(s); E.startNight(s);
    expect(E.nightSteps(s).find((x: any) => x.key === P(s, "Riya").id).abilities[0].ok).toBe(true);
    ambush(s); s = E.resolveNight(s);
    expect(s.deaths.map((d: any) => d.id)).toEqual([P(s, "Kabir").id]);
  });

  test("the role-cards page lists the house rule when the game has a Mafia", () => {
    const line = "The Mafia don’t kill on Night 1. They only wake up and see each other.";
    expect(readSheet(sheetHash(game({ noKillN1: true })))!.rules).toContain(line);
    expect(readSheet(sheetHash(game()))!.rules).not.toContain(line);
  });
});
