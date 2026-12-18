// Day and voting house rules: trial ballots, ghost votes, the Game Master breaking ties, the ballot clock,
// the Doctor's no-repeat rule, and the Mafia's last stand.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect } from "vitest";
import Engine from "@/lib/engine/engine";
import { publicView } from "@/lib/client/online";

const E: any = Engine;
const NAMES = ["Aman", "Riya", "Kabir", "Dev", "Isha", "Neha", "Arjun"];
/** Seven players, Night 1 passes quietly, Day 1 begins. Roles in seat order. */
function dayOne(roles: string[], cfg: Record<string, any> = {}) {
  let s = E.newGame(); Object.assign(s.config, cfg);
  roles.forEach((_, i) => E.addPlayer(s, NAMES[i]));
  s.players.forEach((p: any, i: number) => E.setRole(s, p, roles[i]));
  s.initialRoles = s.players.map((p: any) => ({ id: p.id, roleId: p.roleId, team: p.team }));
  E.startGame(s); s = E.resolveNight(s); E.startDay(s); return s;
}
const ROLES = ["mafia", "godfather", "doctor", "police", "villager", "villager", "villager"];
const P = (s: any, n: string) => s.players.find((p: any) => p.name === n);

describe("trial ballot", () => {
  test("guilty: the accused is executed, and only the guilty voters count as their voters", () => {
    const s = dayOne(ROLES, { voteMode: "trial" });
    E.openTrial(s, P(s, "Aman").id);
    for (const n of ["Kabir", "Dev", "Isha", "Neha"]) E.castVote(s, P(s, n).id, "guilty");
    for (const n of ["Riya", "Arjun"]) E.castVote(s, P(s, n).id, "innocent");
    expect(E.tally(s).totals).toEqual({ guilty: 4, innocent: 2 });
    E.confirmVote(s);
    expect(P(s, "Aman").alive).toBe(false);
    expect(s.dayState.done).toBe(true);
    expect(s.votes[s.votes.length - 1].trial).toBe(P(s, "Aman").id);
  });
  test("innocent: the accused walks free and the town can put someone else on trial the same day", () => {
    const s = dayOne(ROLES, { voteMode: "trial" });
    E.openTrial(s, P(s, "Isha").id);
    for (const n of ["Aman", "Riya"]) E.castVote(s, P(s, n).id, "guilty");
    for (const n of ["Kabir", "Dev", "Neha", "Arjun"]) E.castVote(s, P(s, n).id, "innocent");
    E.confirmVote(s);
    expect(P(s, "Isha").alive).toBe(true);
    expect(s.dayState.done).toBe(false);
    expect(s.dayState.lastVerdict).toMatchObject({ accused: P(s, "Isha").id, guilty: 2, innocent: 4 });
    E.openTrial(s, P(s, "Aman").id);
    for (const n of ["Kabir", "Dev", "Isha", "Neha"]) E.castVote(s, P(s, n).id, "guilty");
    E.confirmVote(s);
    expect(P(s, "Aman").alive).toBe(false);
    expect(s.dayState.trials).toBe(2);
  });
  test("the accused cannot vote on their own trial, and only guilty/innocent are accepted", () => {
    const s = dayOne(ROLES, { voteMode: "trial" });
    const acc = P(s, "Dev"); E.openTrial(s, acc.id);
    E.castVote(s, acc.id, "innocent"); E.castVote(s, P(s, "Aman").id, P(s, "Riya").id);
    expect(s.dayState.votes).toEqual({});
    expect(E.tally(s).eligible).not.toContain(acc.id);
    expect(E.mayVote(s, acc)).toBe(false);
  });
  test("a majority threshold applies to the guilty count", () => {
    const s = dayOne(ROLES, { voteMode: "trial", voteThreshold: "majority" });
    E.openTrial(s, P(s, "Aman").id);
    for (const n of ["Kabir", "Dev", "Isha"]) E.castVote(s, P(s, n).id, "guilty"); // 3 of 6 is not more than half
    E.castVote(s, P(s, "Riya").id, "innocent");
    const r = E.tally(s).result;
    expect(r.type).toBe("none"); expect(r.acquit).toBe(true);
  });
  test("a tied verdict: the Game Master decides when that rule is on", () => {
    const s = dayOne(ROLES, { voteMode: "trial", voteTie: "host" });
    E.openTrial(s, P(s, "Aman").id);
    E.castVote(s, P(s, "Kabir").id, "guilty"); E.castVote(s, P(s, "Dev").id, "innocent");
    expect(E.tally(s).result.type).toBe("host");
    E.confirmVote(s); // no choice yet: nothing happens
    expect(s.dayState.open).toBe(true);
    E.confirmVote(s, "guilty");
    expect(P(s, "Aman").alive).toBe(false);
  });
});

describe("the Game Master breaks a plurality tie", () => {
  test("choosing one of the tied players executes them; choosing no one executes nobody", () => {
    let s = dayOne(ROLES, { voteTie: "host" });
    E.openVote(s, s.players.map((p: any) => p.id));
    E.castVote(s, P(s, "Kabir").id, P(s, "Aman").id); E.castVote(s, P(s, "Dev").id, P(s, "Riya").id);
    expect(E.tally(s).result).toMatchObject({ type: "host" });
    E.confirmVote(s, P(s, "Riya").id);
    expect(P(s, "Riya").alive).toBe(false); expect(P(s, "Aman").alive).toBe(true);
    s = dayOne(ROLES, { voteTie: "host" });
    E.openVote(s, s.players.map((p: any) => p.id));
    E.castVote(s, P(s, "Kabir").id, P(s, "Aman").id); E.castVote(s, P(s, "Dev").id, P(s, "Riya").id);
    E.confirmVote(s, "skip");
    expect(s.players.every((p: any) => p.alive)).toBe(true); expect(s.dayState.done).toBe(true);
  });
});

describe("ghost votes", () => {
  test("off by default: the dead cannot vote", () => {
    const s = dayOne(ROLES); E.manualKill(s, P(s, "Isha").id, "killed");
    expect(E.canVote(s, P(s, "Isha"))).toBe(false);
  });
  test("on: a dead player votes once, and it is spent when the vote is locked", () => {
    const s = dayOne(ROLES, { ghostVotes: true }); const ghost = P(s, "Isha");
    E.manualKill(s, ghost.id, "killed");
    expect(E.canVote(s, ghost)).toBe(true);
    E.openVote(s, s.players.filter((p: any) => p.alive).map((p: any) => p.id));
    E.castVote(s, ghost.id, P(s, "Aman").id); E.castVote(s, P(s, "Kabir").id, P(s, "Aman").id);
    expect(E.tally(s).totals[P(s, "Aman").id]).toBe(2);
    E.confirmVote(s);
    expect(ghost.meta.ghostUsed).toBe(true);
    expect(E.canVote(s, ghost)).toBe(false);
  });
  test("an unused ghost vote does not raise the bar for a majority", () => {
    const s = dayOne(ROLES, { ghostVotes: true, voteThreshold: "majority" });
    E.manualKill(s, P(s, "Isha").id, "killed"); E.manualKill(s, P(s, "Neha").id, "killed");
    E.openVote(s, s.players.filter((p: any) => p.alive).map((p: any) => p.id));
    expect(E.tally(s).totalW).toBe(5); // the five living, not the two silent ghosts
  });
  test("a ghost who sits a vote out keeps it for a later day", () => {
    let s = dayOne(ROLES, { ghostVotes: true }); const id = P(s, "Isha").id;
    E.manualKill(s, id, "killed");
    E.openVote(s, s.players.filter((p: any) => p.alive).map((p: any) => p.id));
    for (const n of ["Kabir", "Dev", "Neha", "Arjun"]) E.castVote(s, P(s, n).id, P(s, "Aman").id);
    E.confirmVote(s);
    expect(P(s, "Isha").meta.ghostUsed).toBeFalsy();
    expect(E.ghostsLeft(s).map((p: any) => p.name)).toEqual(["Aman", "Isha"]); // Aman was just executed: a fresh ghost
    E.startNight(s); s = E.resolveNight(s); E.startDay(s);
    E.openVote(s, s.players.filter((p: any) => p.alive).map((p: any) => p.id));
    expect(E.canVote(s, P(s, "Isha"))).toBe(true);
    E.castVote(s, id, "skip"); E.confirmVote(s); // her vote alone: no execution
    expect(P(s, "Isha").meta.ghostUsed).toBe(true);
    expect(E.ghostsLeft(s).map((p: any) => p.name)).toEqual(["Aman"]);
  });
  test("the host can switch it on mid-game: the dead get their vote from then on", () => {
    const s = dayOne(ROLES); E.manualKill(s, P(s, "Isha").id, "killed");
    expect(E.ghostsLeft(s)).toEqual([]); expect(E.canVote(s, P(s, "Isha"))).toBe(false);
    s.config.ghostVotes = true;
    expect(E.ghostsLeft(s).map((p: any) => p.name)).toEqual(["Isha"]); expect(E.canVote(s, P(s, "Isha"))).toBe(true);
  });
  test("phones: a ghost is on the ballot; once spent, their phone says so", () => {
    const s = dayOne(ROLES, { ghostVotes: true }); const ghost = P(s, "Isha");
    E.manualKill(s, ghost.id, "killed");
    E.openVote(s, s.players.filter((p: any) => p.alive).map((p: any) => p.id));
    let v = publicView(s).vote;
    expect(v.ghosts).toBe(true); expect(v.eligible).toContain(ghost.id);
    E.castVote(s, ghost.id, P(s, "Aman").id); E.confirmVote(s);
    E.startNight(s); const t = E.resolveNight(s); E.startDay(t);
    E.openVote(t, t.players.filter((p: any) => p.alive).map((p: any) => p.id));
    v = publicView(t).vote;
    expect(v.ghosts).toBe(true); expect(v.eligible).not.toContain(ghost.id);
  });
});

describe("ballot clock", () => {
  test("opening a vote or a trial starts the clock when a ballot timer is set", () => {
    const s = dayOne(ROLES, { ballotTimer: 45 }); const t0 = Date.now();
    E.openVote(s, s.players.map((p: any) => p.id));
    expect(s.dayState.ballotTotal).toBe(45);
    expect(s.dayState.ballotEndsAt).toBeGreaterThanOrEqual(t0 + 45000 - 50);
    const t = dayOne(ROLES); E.openVote(t, t.players.map((p: any) => p.id));
    expect(t.dayState.ballotEndsAt).toBeNull();
  });
});

describe("the Doctor cannot heal the same player two nights running (when that rule is on)", () => {
  const night = (s: any, healTarget: string, killTarget: string) => {
    const doc = P(s, "Kabir"); const ab = E.nightAbilities(s, doc)[0];
    E.setAction(s, { key: doc.id, actor: doc.id, ab: ab.id, targets: [P(s, healTarget).id], opts: {} });
    E.setAction(s, { key: "mafia", actor: P(s, "Aman").id, ab: "factionKill", targets: [P(s, killTarget).id], opts: {} });
    return E.resolveNight(s);
  };
  test("night 2 on the same target is refused and the attack lands; night 3 is allowed again", () => {
    let s = dayOne(["mafia", "villager", "doctor", "police", "villager", "villager", "villager"], { healRepeat: false });
    E.startNight(s); s = night(s, "Isha", "Isha"); E.startDay(s);
    expect(P(s, "Isha").alive).toBe(true); // saved on night 2
    E.startNight(s);
    const opt = E.legalTargets(s, P(s, "Kabir").id, E.nightAbilities(s, P(s, "Kabir"))[0].id).find((o: any) => o.id === P(s, "Isha").id);
    expect(opt).toMatchObject({ ok: false, why: "Healed last night" });
    s = night(s, "Isha", "Isha"); E.startDay(s);
    expect(P(s, "Isha").alive).toBe(false); // the repeat heal did nothing
    expect(s.reports[s.night].why.join(" ")).toMatch(/cannot heal Isha two nights in a row/);
  });
  test("the default still allows it", () => {
    let s = dayOne(["mafia", "villager", "doctor", "police", "villager", "villager", "villager"]);
    E.startNight(s); s = night(s, "Isha", "Isha"); E.startDay(s); E.startNight(s); s = night(s, "Isha", "Isha"); E.startDay(s);
    expect(P(s, "Isha").alive).toBe(true);
  });
});

describe("the Mafia's last stand", () => {
  const killMafia = (s: any) => { for (const m of s.players.filter((p: any) => p.team === "mafia" && p.alive)) E.manualKill(s, m.id, "executed"); };
  test("naming the investigator steals the win", () => {
    const s = dayOne(ROLES, { lastStand: true }); killMafia(s);
    expect(s.winPrompt).toBeNull();
    const q = s.pending.find((x: any) => x.type === "laststand"); expect(q).toBeTruthy();
    expect(E.promptChoices(s, q)).not.toContain(P(s, "Aman").id); // no Mafia in the list
    E.resolvePrompt(s, q.id, P(s, "Dev").id); // Dev is the Police
    expect(s.phase).toBe("ended"); expect(s.result.faction).toBe("mafia");
  });
  test("a wrong name, or no name, and the Town wins as usual", () => {
    let s = dayOne(ROLES, { lastStand: true }); killMafia(s);
    E.resolvePrompt(s, s.pending[0].id, P(s, "Isha").id);
    expect(s.phase).not.toBe("ended"); expect(s.winPrompt.faction).toBe("town"); expect(s.pending).toHaveLength(0);
    s = dayOne(ROLES, { lastStand: true }); killMafia(s);
    E.resolvePrompt(s, s.pending[0].id, null);
    expect(s.winPrompt.faction).toBe("town");
  });
  test("no investigator in the game, or the rule off: no last stand", () => {
    let s = dayOne(["mafia", "godfather", "doctor", "villager", "villager", "villager", "villager"], { lastStand: true }); killMafia(s);
    expect(s.pending).toHaveLength(0); expect(s.winPrompt.faction).toBe("town");
    s = dayOne(ROLES); killMafia(s);
    expect(s.pending).toHaveLength(0); expect(s.winPrompt.faction).toBe("town");
  });
});

describe("vote matrix", () => {
  test("one column per locked ballot; at the end, votes on a threat count as right", async () => {
    const { voteMatrix } = await import("@/lib/client/matrix");
    const s = dayOne(ROLES, { voteMode: "trial" });
    E.openTrial(s, P(s, "Isha").id); // a villager: innocent is the right call
    E.castVote(s, P(s, "Aman").id, "guilty"); E.castVote(s, P(s, "Kabir").id, "innocent"); E.castVote(s, P(s, "Dev").id, "innocent");
    E.confirmVote(s);
    E.openTrial(s, P(s, "Aman").id); // the Mafia: guilty is the right call
    E.castVote(s, P(s, "Kabir").id, "guilty"); E.castVote(s, P(s, "Dev").id, "guilty"); E.castVote(s, P(s, "Riya").id, "innocent");
    E.confirmVote(s);
    const live = voteMatrix(s, false);
    expect(live.cols.map((c: any) => c.label)).toEqual(["Day 1 · Isha on trial", "Day 1 · Aman on trial"]);
    expect(live.cols.map((c: any) => c.outcome)).toEqual(["Isha freed", "Aman out"]);
    expect(live.rows.every((r: any) => r.cells.every((c: any) => !c || c.hit === null))).toBe(true); // nothing judged during play
    const end = voteMatrix(s, true); const row = (n: string) => end.rows.find((r: any) => r.name === n)!;
    expect([row("Kabir").hits, row("Kabir").votes]).toEqual([2, 2]);
    expect([row("Aman").hits, row("Aman").votes]).toEqual([0, 1]);
    expect(row("Riya").cells[1]).toEqual({ text: "Innocent", hit: false });
  });
});

describe("trial resolution safeguards", () => {
  test.each(["host", "random", "revote"])("a tied vote falls short of a required majority even with %s", voteTie => {
    const s = dayOne(ROLES, { voteMode: "trial", voteThreshold: "majority", voteTie });
    const accused = P(s, "Aman");
    E.openTrial(s, accused.id);
    E.castVote(s, P(s, "Kabir").id, "guilty");
    E.castVote(s, P(s, "Dev").id, "innocent");
    expect(E.tally(s).result).toMatchObject({ type: "none", acquit: true });
    E.confirmVote(s, "guilty");
    expect(accused.alive).toBe(true);
    expect(s.dayState.open).toBe(false);
  });

  test("a tie with no majority rule still goes to the tie rule", () => {
    const s = dayOne(ROLES, { voteMode: "trial", voteThreshold: "plurality", voteTie: "host" });
    E.openTrial(s, P(s, "Aman").id);
    E.castVote(s, P(s, "Kabir").id, "guilty");
    E.castVote(s, P(s, "Dev").id, "innocent");
    expect(E.tally(s).result.type).toBe("host");
  });

  test("a true guilty majority still executes", () => {
    const s = dayOne(ROLES, { voteMode: "trial", voteThreshold: "majority", voteTie: "host" });
    const accused = P(s, "Aman");
    E.openTrial(s, accused.id);
    for (const n of ["Riya", "Kabir", "Dev", "Isha"]) E.castVote(s, P(s, n).id, "guilty");
    E.castVote(s, P(s, "Neha").id, "innocent");
    E.confirmVote(s);
    expect(accused.alive).toBe(false);
  });

  test("a manual acquittal spends the revealed Mayor's bonus only if they voted", () => {
    const s = dayOne(["mayor", ...ROLES.slice(1)], { voteMode: "trial", mayorOnce: true });
    const mayor = P(s, "Aman");
    mayor.fx.revealed = true;
    E.openTrial(s, P(s, "Kabir").id);
    E.verdict(s, "innocent");
    expect(E.voteWeight(s, mayor)).toBeGreaterThan(1);
    E.openTrial(s, P(s, "Dev").id);
    E.castVote(s, mayor.id, "innocent");
    E.verdict(s, "innocent");
    expect(E.voteWeight(s, mayor)).toBe(1);
  });

  test("a second confirmation cannot execute a spared Prince", () => {
    const s = dayOne(["prince", ...ROLES.slice(1)], { voteMode: "trial" });
    const prince = P(s, "Aman");
    E.openTrial(s, prince.id);
    E.castVote(s, P(s, "Kabir").id, "guilty");
    E.confirmVote(s);
    expect(s.dayState.result.spared).toBe(true);
    E.confirmVote(s);
    E.verdict(s, "guilty");
    expect(prince.alive).toBe(true);
    expect(s.votes).toHaveLength(1);
    expect(s.executions).toBe(1);
  });

  test("once the day's vote is settled, naming someone executes nobody", () => {
    const s = dayOne(["prince", ...ROLES.slice(1)], { voteMode: "trial" });
    const prince = P(s, "Aman");
    E.openTrial(s, prince.id);
    E.castVote(s, P(s, "Kabir").id, "guilty");
    E.confirmVote(s);
    E.quickExecute(s, prince.id);
    E.quickExecute(s, P(s, "Riya").id);
    expect(prince.alive).toBe(true);
    expect(P(s, "Riya").alive).toBe(true);
    expect(s.executions).toBe(1);
  });
});
