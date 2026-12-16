// The game brain: tips for the Game Master. Lines to read aloud and table activities must never give a secret away;
// notes for the host's eyes may use the secrets.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect } from "vitest";
import Engine from "@/lib/engine/engine";
import { brainTips, activityFor } from "@/lib/client/brain";

const E: any = Engine;
const NAMES = ["Aman", "Riya", "Kabir", "Dev", "Isha", "Neha", "Arjun"];
const ROLES = ["mafia", "godfather", "doctor", "police", "villager", "villager", "villager"];
const P = (s: any, n: string) => s.players.find((p: any) => p.name === n);
/** Seven players at Night 1; `id` pins the game's id so two games pick the same wording. */
function game(roles = ROLES, cfg: Record<string, any> = {}, id = "g-test") {
  const s = E.newGame(); s.id = id; Object.assign(s.config, cfg);
  roles.forEach((_, i) => E.addPlayer(s, NAMES[i]));
  s.players.forEach((p: any, i: number) => E.setRole(s, p, roles[i]));
  s.initialRoles = s.players.map((p: any) => ({ id: p.id, roleId: p.roleId, team: p.team }));
  E.startGame(s); return s;
}
const toDay = (s: any) => { const t = E.resolveNight(s); E.startDay(t); return t; };
const vote = (s: any, target: string, voters: string[]) => {
  E.openVote(s, s.players.filter((p: any) => p.alive).map((p: any) => p.id));
  for (const v of voters) E.castVote(s, P(s, v).id, P(s, target).id);
  E.confirmVote(s);
};
const pub = (s: any) => brainTips(s).filter(t => t.kind !== "you").map(t => `${t.kind}|${t.id}|${t.text}`);
const ids = (s: any) => brainTips(s).map(t => t.id);

describe("the game brain never reads a secret aloud", () => {
  test("two games the table can't tell apart get the same lines to say and the same activities", () => {
    // B swaps the hidden roles of two living players (Aman the Mafia and Neha a Villager); everything public is the same
    const swapped = ROLES.slice(); swapped[0] = "villager"; swapped[5] = "mafia";
    const play = (roles: string[]) => {
      let s = game(roles); E.setAction(s, { key: "mafia", actor: P(s, roles[0] === "mafia" ? "Aman" : "Neha").id, ab: "factionKill", targets: [P(s, "Kabir").id], opts: {} });
      s = toDay(s); vote(s, "Isha", ["Dev", "Arjun", "Riya"]);
      E.startNight(s); s = toDay(s); return s;
    };
    const a = play(ROLES), b = play(swapped);
    expect(pub(a).length).toBeGreaterThan(2);
    expect(pub(b)).toEqual(pub(a));
    // the host's own notes may differ: they know who the Mafia are
    expect(brainTips(a).some(t => t.kind === "you")).toBe(true);
  });
  test("no role of a living player is ever named in a line to say", () => {
    let s = game(); s = toDay(s); vote(s, "Isha", ["Dev", "Arjun"]); E.startNight(s); s = toDay(s);
    const say = brainTips(s).filter(t => t.kind === "say").map(t => t.text).join(" ");
    for (const p of s.players.filter((x: any) => x.alive)) expect(say).not.toContain(`${p.name} the`);
  });
});

describe("what the brain suggests", () => {
  test("nothing before the game or after it", () => {
    expect(brainTips(E.newGame())).toEqual([]);
  });
  test("Day 1 after a no-kill Night 1 says so, and starts with a trust round", () => {
    const s = toDay(game(ROLES, { noKillN1: true }));
    const t = brainTips(s);
    expect(t[0].id).toBe("n1-quiet"); expect(t[0].text).toContain("Night 1 passed without blood");
    expect(ids(s)).toContain("day1");
  });
  test("a night kill of a revealed Town role is told as a story, with a question for the table", () => {
    let s = game(); E.setAction(s, { key: "mafia", actor: P(s, "Aman").id, ab: "factionKill", targets: [P(s, "Kabir").id], opts: {} });
    s = toDay(s);
    expect(brainTips(s).find(t => t.id === "one-death")!.text).toMatch(/^Kabir.*Doctor/);
  });
  test("after an innocent is executed, the next day asks the voters to explain", () => {
    let s = toDay(game()); vote(s, "Isha", ["Dev", "Arjun"]); E.startNight(s); s = toDay(s);
    const y = brainTips(s).find(t => t.id === "yesterday")!;
    expect(y.kind).toBe("say"); expect(y.text).toContain("Isha"); expect(y.text).toContain("Innocent");
  });
  test("a player nobody has voted against gets the spotlight", () => {
    let s = toDay(game()); vote(s, "Isha", ["Aman", "Riya", "Kabir", "Dev", "Neha", "Arjun"]); E.startNight(s); s = toDay(s);
    expect(brainTips(s).find(t => t.id === "quiet-player")!.text).toMatch(/^Nobody has voted against (Aman|Riya|Kabir|Dev|Neha|Arjun) all game/);
  });
  test("with two players out and no ghost vote, it offers to turn the ghost vote on in one tap", () => {
    let s = toDay(game()); E.manualKill(s, P(s, "Isha").id, "killed"); E.manualKill(s, P(s, "Neha").id, "killed");
    const g = brainTips(s).find(t => t.id === "ghost-on")!;
    expect(g.kind).toBe("do"); expect(g.action).toEqual({ label: "Turn on ghost vote", key: "ghostVotes", value: true });
    s.config.ghostVotes = true;
    expect(ids(s)).not.toContain("ghost-on");
    expect(brainTips(s).find(t => t.id === "ghosts")!.text).toContain("Isha and Neha still hold one ghost vote");
  });
  test("only the host is told when the Mafia are one step from winning", () => {
    let s = toDay(game(["mafia", "godfather", "doctor", "villager", "villager"]));
    const p = brainTips(s).find(t => t.id === "parity")!;
    expect(p.kind).toBe("you"); expect(p.text).toContain("One more innocent execution");
  });
  test("a Jester on trial moves to the top of the host's notes", () => {
    const s = toDay(game(["mafia", "godfather", "doctor", "police", "jester", "villager", "villager"], { voteMode: "trial" }));
    const before = brainTips(s).find(t => t.id.startsWith("jester:"))!.score;
    E.openTrial(s, P(s, "Isha").id);
    const after = brainTips(s).find(t => t.id.startsWith("jester:"))!;
    expect(after.kind).toBe("you"); expect(after.score).toBeGreaterThan(before); expect(after.text).toContain("Isha is the Jester");
  });
  test("the final three get the big moment", () => {
    let s = toDay(game(["mafia", "doctor", "villager", "villager", "villager"]));
    E.manualKill(s, P(s, "Dev").id, "killed"); E.manualKill(s, P(s, "Isha").id, "killed");
    expect(brainTips(s)[0].id).toBe("final3");
  });
  test("no two days in a row get the same activity, and Day 2 never repeats Day 1's trust round", () => {
    for (let g = 0; g < 300; g++) {
      const seed = "g" + g.toString(36);
      expect(activityFor(seed, 1)).toBe(1);
      for (let d = 2; d <= 12; d++) expect(activityFor(seed, d)).not.toBe(activityFor(seed, d - 1));
    }
    let s = toDay(game()); vote(s, "Isha", ["Dev", "Arjun"]); E.startNight(s); s = toDay(s);
    expect(brainTips(s).find(t => t.id === "activity")!.text).not.toMatch(/trust/);
  });
  test("the same moment always gives the same tips, best first", () => {
    let s = toDay(game()); vote(s, "Isha", ["Dev", "Arjun"]); E.startNight(s); s = toDay(s);
    const a = brainTips(s), b = brainTips(s);
    expect(b).toEqual(a);
    for (let i = 1; i < a.length; i++) expect(a[i - 1].score).toBeGreaterThanOrEqual(a[i].score);
  });
});
