// What the table has been told. A role kept back at dawn ("Names only", "Names and causes", "Write my own") stays off the
// players' phones and the TV; a coin toss's outcome is kept in the vote record, so the vote history shows who went out.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect, vi } from "vitest";
import Engine from "@/lib/engine/engine";
import { A } from "@/lib/client/store";
import * as act from "@/lib/client/actions";
import { publicView } from "@/lib/client/online";
import { voteMatrix } from "@/lib/client/matrix";

const E: any = Engine;
const NAMES = ["Aman", "Riya", "Kabir", "Dev", "Isha", "Neha", "Arjun"];
const ROLES = ["mafia", "godfather", "doctor", "police", "villager", "villager", "villager"];
const P = (s: any, n: string) => s.players.find((p: any) => p.name === n);
function game(cfg: Record<string, any> = {}) {
  const s: any = E.newGame(); Object.assign(s.config, cfg);
  ROLES.forEach((_, i) => E.addPlayer(s, NAMES[i]));
  s.players.forEach((p: any, i: number) => E.setRole(s, p, ROLES[i]));
  s.setup.pool = {}; ROLES.forEach(r => { s.setup.pool[r] = (s.setup.pool[r] || 0) + 1; }); s.setup.dealt = true;
  s.initialRoles = s.players.map((p: any) => ({ id: p.id, roleId: p.roleId, team: p.team }));
  E.startGame(s); return s;
}
const kill = (s: any, victim: string) => E.setAction(s, { key: "mafia", actor: P(s, "Aman").id, ab: "factionKill", targets: [P(s, victim).id], opts: {} });
/** Resolve the night and start the day through the host's own button, read out in `format`. */
function dawn(s: any, format: string) { A.s = E.resolveNight(s); A.hist = []; A.ui.annFormat = format; act.startDay(); return A.s; }
const shown = (s: any, n: string) => publicView(s).players.find((p: any) => p.name === n).role;

describe("a role kept back at dawn stays off the phones and the TV", () => {
  test("names only: the dead show without a role; read with roles: the role shows", () => {
    for (const [format, role] of [["name", null], ["cause", null], ["custom", null], ["role", "Doctor"], ["full", "Doctor"]]) {
      const g = game(); kill(g, "Kabir"); const s = dawn(g, format as string);
      expect(s.dawnFormats![1]).toBe(format);
      expect(shown(s, "Kabir")).toBe(role);
    }
  });
  test("each night keeps its own format, and an execution always shows the role", () => {
    let s = game(); kill(s, "Kabir"); s = dawn(s, "name");
    E.quickExecute(s, P(s, "Isha").id);
    expect(shown(s, "Isha")).toBe("Villager");
    E.endDay(s); kill(s, "Neha"); s = dawn(s, "full");
    expect(shown(s, "Neha")).toBe("Villager");
    expect(shown(s, "Kabir")).toBe(null); // still kept back from Night 1
  });
  test("restarting a day keeps how its dawn was read", () => {
    let s = game(); kill(s, "Kabir"); s = dawn(s, "name");
    act.restartDay(); (A.ui.sheet as any).onOk();
    expect(A.s.dawnFormats![1]).toBe("name");
    expect(shown(A.s, "Kabir")).toBe(null);
  });
  test("a game saved before formats were kept shows the role as it always did", () => {
    let s = game(); kill(s, "Kabir"); s = E.resolveNight(s); E.startDay(s);
    expect(s.dawnFormats).toBeUndefined();
    expect(shown(s, "Kabir")).toBe("Doctor");
  });
});

describe("a coin toss in the vote history", () => {
  const tie = (cfg: Record<string, any>) => {
    let s = game(cfg); s = E.resolveNight(s); E.startDay(s);
    E.openVote(s, s.players.filter((p: any) => p.alive).map((p: any) => p.id));
    E.castVote(s, P(s, "Dev").id, P(s, "Isha").id); E.castVote(s, P(s, "Arjun").id, P(s, "Neha").id);
    const spy = vi.spyOn(Math, "random").mockReturnValue(0); try { E.confirmVote(s); } finally { spy.mockRestore(); }
    return s;
  };
  test("the record keeps who the coin picked, and the history shows them out", () => {
    const s = tie({ voteTie: "random" });
    const out = s.dayState.result.target; expect(out).toBeTruthy();
    expect(s.votes[0].result).toMatchObject({ type: "execute", target: out, random: true });
    expect(voteMatrix(s, false).cols[0].outcome).toBe(`${E.pname(s, out)} out · coin toss`);
  });
  test("a game saved before still reads the coin's outcome from who was executed", () => {
    const s = tie({ voteTie: "random" }); const out = s.dayState.result.target;
    s.votes[0].result = { type: "random", tied: [P(s, "Isha").id, P(s, "Neha").id] }; // how older saves stored it
    expect(voteMatrix(s, false).cols[0].outcome).toBe(`${E.pname(s, out)} out · coin toss`);
  });
  test("a trial decided by a coin toss shows guilty or freed", () => {
    let s = game({ voteTie: "random", voteMode: "trial" }); s = E.resolveNight(s); E.startDay(s);
    E.openTrial(s, P(s, "Isha").id); E.castVote(s, P(s, "Dev").id, "guilty"); E.castVote(s, P(s, "Arjun").id, "innocent");
    const spy = vi.spyOn(Math, "random").mockReturnValue(0.99); try { E.confirmVote(s); } finally { spy.mockRestore(); }
    const o = voteMatrix(s, false).cols[0].outcome;
    expect(o === "Isha out · coin toss" || o === "Isha freed · coin toss").toBe(true);
    expect(o.startsWith("Isha out")).toBe(!P(s, "Isha").alive);
  });
});
