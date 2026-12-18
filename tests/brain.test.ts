// The game brain: tips for the Game Master. Lines to read aloud and table activities must never give a secret away;
// notes for the host's eyes may use the secrets.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect, vi } from "vitest";
import Engine from "@/lib/engine/engine";
import { brainTips, activityFor } from "@/lib/client/brain";
import { A } from "@/lib/client/store";
import * as act from "@/lib/client/actions";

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
/** Resolve the night and start the day, read out the way the Game Master picked at dawn (the app records it the same way). */
const toDay = (s: any, format = "full") => { const t = E.resolveNight(s); E.startDay(t); t.lastAnnounce = { n: t.day, format }; return t; };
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

describe("the brain only says what the table has actually heard", () => {
  const killDoctor = (s: any) => E.setAction(s, { key: "mafia", actor: P(s, "Aman").id, ab: "factionKill", targets: [P(s, "Kabir").id], opts: {} });
  test("a role the Game Master kept back at dawn is never read aloud", () => {
    for (const format of ["name", "cause", "custom"]) {
      const s = game(); killDoctor(s); const t = brainTips(toDay(s, format));
      expect(t.find(x => x.id === "one-death")!.text).toContain("took their secrets with them");
      expect(t.filter(x => x.kind !== "you").map(x => x.text).join(" ")).not.toContain("Doctor");
    }
    for (const format of ["role", "full"]) {
      const s = game(); killDoctor(s);
      expect(brainTips(toDay(s, format)).find(x => x.id === "one-death")!.text).toContain("Doctor");
    }
  });
  test("a show of hands records no ballots, so nobody is called 'never voted against' or 'always together'", () => {
    let s = toDay(game()); E.quickExecute(s, P(s, "Isha").id); E.startNight(s); s = toDay(s);
    E.quickExecute(s, P(s, "Neha").id); E.startNight(s); s = toDay(s);
    expect(ids(s)).not.toContain("quiet-player"); expect(ids(s)).not.toContain("pair");
    // one phone ballot after a show of hands still doesn't make "all game" true
    vote(s, "Arjun", ["Aman", "Riya", "Kabir", "Dev"]); E.startNight(s); s = toDay(s);
    expect(ids(s)).not.toContain("quiet-player");
  });
  test("an execution decided by a coin toss is told as an execution, and as a tie", () => {
    const spy = vi.spyOn(Math, "random").mockReturnValue(0);
    try {
      let s = toDay(game(ROLES, { voteTie: "random" }));
      E.openVote(s, s.players.filter((p: any) => p.alive).map((p: any) => p.id));
      E.castVote(s, P(s, "Dev").id, P(s, "Isha").id); E.castVote(s, P(s, "Arjun").id, P(s, "Neha").id); E.confirmVote(s);
      const gone = s.players.find((p: any) => !p.alive && s.deaths.some((d: any) => d.id === p.id && d.execution));
      expect(gone).toBeTruthy();
      E.startNight(s); s = toDay(s);
      const y = brainTips(s).find(t => t.id === "yesterday")!;
      expect(y.text).toContain(`executed ${gone.name}`); expect(y.text).not.toContain("nobody");
      expect(ids(s)).toContain("tie");
    } finally { spy.mockRestore(); }
  });
  test("a tie the Game Master broke counts as a tie", () => {
    let s = toDay(game(ROLES, { voteTie: "host" }));
    E.openVote(s, s.players.filter((p: any) => p.alive).map((p: any) => p.id));
    E.castVote(s, P(s, "Dev").id, P(s, "Isha").id); E.castVote(s, P(s, "Arjun").id, P(s, "Neha").id); E.confirmVote(s, P(s, "Isha").id);
    E.startNight(s); s = toDay(s);
    expect(ids(s)).toContain("tie");
  });
  test("a trial counts the guilty votes, not the trial itself", () => {
    let s = toDay(game(ROLES, { voteMode: "trial" }));
    for (let i = 0; i < 2; i++) { // Isha is tried twice and acquitted twice, without one guilty vote
      E.openTrial(s, P(s, "Isha").id);
      for (const v of ["Aman", "Riya", "Kabir", "Dev", "Neha"]) E.castVote(s, P(s, v).id, "innocent");
      E.confirmVote(s);
    }
    E.skipVote(s); E.startNight(s); s = toDay(s);
    expect(brainTips(s).filter(t => t.id === "hot-player")).toEqual([]);
    expect(brainTips(s).find(t => t.id === "quiet-player")?.text || "").not.toContain("Isha"); // accused, so not "untouched"
  });
  test("someone saved from two attacks in one night is named once", () => {
    let s = game(["mafia", "godfather", "doctor", "serialkiller", "villager", "villager", "villager"]);
    E.setAction(s, { key: "mafia", actor: P(s, "Aman").id, ab: "factionKill", targets: [P(s, "Isha").id], opts: {} });
    E.setAction(s, { key: P(s, "Kabir").id, actor: P(s, "Kabir").id, ab: "heal", targets: [P(s, "Isha").id], opts: {} });
    E.setAction(s, { key: P(s, "Dev").id, actor: P(s, "Dev").id, ab: E.getRole(s, "serialkiller").abilities[0].id, targets: [P(s, "Isha").id], opts: {} });
    s = toDay(s);
    expect(P(s, "Isha").alive).toBe(true);
    const saved = brainTips(s).find(t => t.id === "saved")!;
    expect(saved.text).toMatch(/^Isha was attacked/);
  });
});

describe("the host's own notes follow the rules in play", () => {
  const SMALL = ["mafia", "godfather", "doctor", "villager", "villager"];
  test("no 'the Mafia win if their kill lands tonight' on a no-kill Night 1", () => {
    expect(ids(game(SMALL))).toContain("parity");
    expect(ids(game(SMALL, { noKillN1: true }))).not.toContain("parity");
  });
  test("a revealed Mayor's extra votes are counted before warning that the Mafia are one step from winning", () => {
    const s = toDay(game(["mafia", "godfather", "mayor", "villager", "villager", "villager"]));
    E.manualKill(s, s.players[5].id); expect(ids(s)).toContain("parity"); // 2 Mafia votes against 3
    E.mayorReveal(s, s.players[2].id); expect(ids(s)).not.toContain("parity"); // 2 against 4: two more deaths needed
  });
  test("no parity warning when parity wins are off, or another killer is still in the game", () => {
    expect(ids(toDay(game(SMALL, { parity: false })))).not.toContain("parity");
    expect(ids(toDay(game(["mafia", "godfather", "serialkiller", "villager", "villager"])))).not.toContain("parity");
  });
});

describe("ghost votes at a table without phones", () => {
  test("the Game Master marks a ghost's vote used, and can give it back", () => {
    let s = toDay(game(ROLES, { ghostVotes: true })); E.manualKill(s, P(s, "Isha").id, "killed"); E.manualKill(s, P(s, "Neha").id, "killed");
    E.ghostSet(s, P(s, "Isha").id, true);
    expect(E.ghostsLeft(s).map((p: any) => p.name)).toEqual(["Neha"]);
    expect(brainTips(s).find(t => t.id === "ghosts")!.text).toContain("Neha still holds one ghost vote");
    E.ghostSet(s, P(s, "Isha").id, false);
    expect(E.ghostsLeft(s).map((p: any) => p.name)).toEqual(["Isha", "Neha"]);
    E.ghostSet(s, P(s, "Aman").id, true); // the living have no ghost vote to mark
    expect(P(s, "Aman").meta.ghostUsed).toBeUndefined();
  });
});

describe("the game-brain switch", () => {
  test("an imported save from before the game brain gets it on, like a save on this device", () => {
    const old = toDay(game()); delete old.config.brain;
    expect(act.importSave(JSON.stringify(old))).toBe(true);
    expect(A.s.config.brain).toBe(true);
  });
});

describe("no secret in any line to say, across ways of playing", () => {
  // each script plays the same public game; B swaps the hidden roles of two living players (the Mafia actor and a Villager)
  const scripts: [string, Record<string, any>, (s: any, mafia: string) => any][] = [
    ["show of hands", {}, (s, m) => { E.setAction(s, { key: "mafia", actor: P(s, m).id, ab: "factionKill", targets: [P(s, "Kabir").id], opts: {} }); s = toDay(s, "name"); E.quickExecute(s, P(s, "Isha").id); E.startNight(s); return toDay(s, "name"); }],
    ["trial ballots", { voteMode: "trial" }, (s, m) => { E.setAction(s, { key: "mafia", actor: P(s, m).id, ab: "factionKill", targets: [P(s, "Kabir").id], opts: {} }); s = toDay(s);
      E.openTrial(s, P(s, "Isha").id); for (const v of ["Dev", "Arjun", "Riya"]) E.castVote(s, P(s, v).id, "guilty"); E.castVote(s, P(s, "Aman").id, "innocent"); E.confirmVote(s); E.startNight(s); return toDay(s); }],
    ["ghost votes", { ghostVotes: true }, (s, m) => { E.setAction(s, { key: "mafia", actor: P(s, m).id, ab: "factionKill", targets: [P(s, "Kabir").id], opts: {} }); s = toDay(s, "role");
      E.openVote(s, s.players.filter((p: any) => p.alive).map((p: any) => p.id)); for (const v of ["Dev", "Arjun", "Kabir"]) E.castVote(s, P(s, v).id, P(s, "Isha").id); E.confirmVote(s); E.startNight(s); return toDay(s, "cause"); }],
  ];
  for (const [name, cfg, play] of scripts) test(name, () => {
    const swapped = ROLES.slice(); swapped[0] = "villager"; swapped[5] = "mafia";
    const a = play(game(ROLES, cfg), "Aman"), b = play(game(swapped, cfg), "Neha");
    expect(pub(a).length).toBeGreaterThan(1);
    expect(pub(b)).toEqual(pub(a));
  });
});
