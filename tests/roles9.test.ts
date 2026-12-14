// The nine roles added in the second batch: Marshal, Nosy Neighbour, Mortician, Black Sheep, Tipster, Accuser, Saint,
// Sleeper and Sawbones.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect } from "vitest";
import Engine from "@/lib/engine/engine";

const E: any = Engine;
const NAMES = ["Aman", "Riya", "Kabir", "Dev", "Isha", "Neha", "Arjun", "Tara"];
const P = (s: any, n: string) => s.players.find((p: any) => p.name === n);
/** Players in seat order with these roles; the game is at Night 1. */
function game(roles: string[], cfg: Record<string, any> = {}) {
  const s = E.newGame(); Object.assign(s.config, cfg);
  roles.forEach((_, i) => E.addPlayer(s, NAMES[i]));
  s.players.forEach((p: any, i: number) => E.setRole(s, p, roles[i]));
  s.initialRoles = s.players.map((p: any) => ({ id: p.id, roleId: p.roleId, team: p.team }));
  E.startGame(s); return s;
}
const abOf = (s: any, p: any, kind?: string) => { const r = E.getRole(s, p.roleId); return (kind ? r.abilities.find((a: any) => a.kind === kind) : r.abilities[0]).id; };
/** Record actions as [actor, targets] (or ["mafia", carrier, target]) and resolve the night. */
function night(s: any, acts: [string, string[], string?][]) {
  for (const [who, ts, carrier] of acts) {
    if (who === "mafia") { E.setAction(s, { key: "mafia", actor: P(s, carrier!).id, ab: "factionKill", targets: ts.map(n => P(s, n).id), opts: {} }); continue; }
    const p = P(s, who); E.setAction(s, { key: p.id, actor: p.id, ab: abOf(s, p), targets: ts.map(n => P(s, n).id), opts: {} });
  }
  return E.resolveNight(s);
}
const said = (s: any, who: string) => (s.reports[s.night] || { messages: [] }).messages.filter((m: any) => m.to === P(s, who).id).map((m: any) => m.text).join(" | ");

describe("Marshal", () => {
  test("a thumbs up for any killer, a thumbs down for the Town", () => {
    for (const [target, up] of [["Aman", true], ["Riya", true], ["Dev", false]] as [string, boolean][]) {
      let s = game(["mafia", "serialkiller", "marshal", "villager", "villager", "villager"]);
      s = night(s, [["Kabir", [target]]]);
      expect(said(s, "Kabir")).toContain(up ? "Thumbs up" : "Thumbs down");
    }
  });
  test("the Black Sheep looks like a killer, the Sleeper does not", () => {
    let s = game(["mafia", "blacksheep", "marshal", "sleeper", "villager", "villager"]);
    s = night(s, [["Kabir", ["Riya"]]]); expect(said(s, "Kabir")).toContain("Thumbs up — Riya is a killer");
    s = game(["mafia", "blacksheep", "marshal", "sleeper", "villager", "villager"]);
    s = night(s, [["Kabir", ["Dev"]]]); expect(said(s, "Kabir")).toContain("Thumbs down — Dev is not a killer");
  });
  test("counts for the Mafia's last stand", () => {
    const s = game(["mafia", "marshal", "villager", "villager", "villager"]);
    expect(E.isInvestigator(s, P(s, "Riya"))).toBe(true);
  });
});

describe("Black Sheep", () => {
  test("the Police see Mafia and the Investigator's list carries an evil role", () => {
    let s = game(["mafia", "blacksheep", "police", "investigator", "villager", "villager"]);
    s = night(s, [["Kabir", ["Riya"]], ["Dev", ["Riya"]]]);
    expect(said(s, "Kabir")).toContain("Thumbs up — Riya is Mafia");
    const list = s.reports[1].messages.find((m: any) => m.to === P(s, "Dev").id).roles.map((r: any) => r.id);
    expect(list).not.toContain("blacksheep");
    expect(list.some((id: string) => ["mafia"].includes(id))).toBe(true);
  });
});

describe("Nosy Neighbour", () => {
  test("counts killers among the nearest living players on each side, round the table", () => {
    let s = game(["mafia", "neighbour", "villager", "villager", "villager", "serialkiller"]);
    s = night(s, [["Riya", []]]);
    expect(said(s, "Riya")).toBe("Of your neighbours Aman and Kabir: one is a killer.");
    // seat 0 wraps round to the last seat
    expect(E.neighboursOf(s, P(s, "Aman").id).map((p: any) => p.name)).toEqual(["Neha", "Riya"]);
    // when Kabir dies, the next living player on that side is the neighbour
    E.manualKill(s, P(s, "Kabir").id);
    expect(E.neighboursOf(s, P(s, "Riya").id).map((p: any) => p.name)).toEqual(["Aman", "Dev"]);
  });
  test("both sides killers", () => {
    let s = game(["mafia", "neighbour", "serialkiller", "villager", "villager", "villager"]);
    s = night(s, [["Riya", []]]);
    expect(said(s, "Riya")).toContain("both are killers");
  });
});

describe("Mortician", () => {
  test("learns the true role of yesterday's executed player, even with roles hidden", () => {
    let s = game(["mafia", "mortician", "villager", "villager", "villager", "villager", "godfather"], { revealOnDeath: false });
    s = E.resolveNight(s); E.startDay(s);
    E.quickExecute(s, P(s, "Aman").id); E.startNight(s);
    expect(E.abilityStatus(s, P(s, "Riya"), E.getRole(s, "mortician").abilities[0]).ok).toBe(true);
    s = night(s, [["Riya", []]]);
    expect(said(s, "Riya")).toBe("Aman was the Mafia.");
  });
  test("has nothing to do after a day without an execution", () => {
    let s = game(["mafia", "mortician", "villager", "villager", "villager"]);
    s = E.resolveNight(s); E.startDay(s); E.skipVote(s); E.startNight(s);
    expect(E.abilityStatus(s, P(s, "Riya"), E.getRole(s, "mortician").abilities[0])).toEqual({ ok: false, why: "Nobody was executed yesterday" });
  });
});

describe("Tipster", () => {
  test("Night 1: one Mafia and one Town name, and the preview is the real tip", () => {
    const s0 = game(["mafia", "tipster", "villager", "villager", "villager", "villager"]);
    const act = { key: P(s0, "Riya").id, actor: P(s0, "Riya").id, ab: "tip", targets: [], opts: {} };
    const preview = E.previewResult(s0, act).messages[0];
    E.setAction(s0, act); const s = E.resolveNight(s0);
    const tip = said(s, "Riya");
    expect(tip).toBe(preview);
    expect(tip).toContain("Aman");
    expect(tip).toMatch(/One of \w+ and \w+ is Mafia\. The other is Town\./);
  });
  test("only on Night 1", () => {
    let s = game(["mafia", "tipster", "villager", "villager", "villager"]);
    s = E.resolveNight(s); E.startDay(s); E.skipVote(s); E.startNight(s);
    expect(E.abilityStatus(s, P(s, "Riya"), E.getRole(s, "tipster").abilities[0]).ok).toBe(false);
  });
});

describe("Accuser", () => {
  test("right: the role is exposed and the target's ability fails that night", () => {
    let s = game(["mafia", "accuser", "police", "villager", "villager", "villager"]);
    s = E.resolveNight(s); E.startDay(s);
    expect(E.accuse(s, P(s, "Riya").id, P(s, "Kabir").id, "police")).toEqual({ correct: true });
    expect(P(s, "Kabir").fx.exposed).toBe(true);
    expect(s.publicNotes.some((n: any) => n.text.includes("was right"))).toBe(true);
    expect(E.accuseStatus(s, P(s, "Riya")).ok).toBe(false); // once per game
    E.skipVote(s); E.startNight(s);
    s = night(s, [["Kabir", ["Aman"]]]);
    expect(said(s, "Kabir")).toBe("");
    expect(s.reports[2].cancelled.some((c: any) => c.actor === P(s, "Kabir").id)).toBe(true);
  });
  test("wrong: the Accuser cannot vote today or tomorrow, then can again", () => {
    let s = game(["mafia", "accuser", "police", "villager", "villager", "villager", "villager", "villager"]);
    s = E.resolveNight(s); E.startDay(s);
    expect(E.accuse(s, P(s, "Riya").id, P(s, "Kabir").id, "doctor")).toEqual({ correct: false });
    expect(E.canVote(s, P(s, "Riya"))).toBe(false);
    E.skipVote(s); E.startNight(s); s = E.resolveNight(s); E.startDay(s);
    expect(E.canVote(s, P(s, "Riya"))).toBe(false);
    E.skipVote(s); E.startNight(s); s = E.resolveNight(s); E.startDay(s);
    expect(E.canVote(s, P(s, "Riya"))).toBe(true);
  });
});

describe("Saint", () => {
  test("executed by the town: the Mafia win on the spot", () => {
    let s = game(["mafia", "saint", "villager", "villager", "villager", "villager", "villager"]);
    s = E.resolveNight(s); E.startDay(s);
    E.quickExecute(s, P(s, "Riya").id);
    expect(s.phase).toBe("ended");
    expect(s.result.faction).toBe("mafia");
    expect(s.result.reason).toContain("Saint");
  });
  test("killed at night: the game goes on", () => {
    let s = game(["mafia", "saint", "villager", "villager", "villager", "villager", "villager"]);
    s = night(s, [["mafia", ["Riya"], "Aman"]]);
    expect(P(s, "Riya").alive).toBe(false);
    expect(s.phase).not.toBe("ended");
  });
});

describe("Sleeper", () => {
  test("looks innocent, seeks the family, wakes up and joins the kill", () => {
    let s = game(["mafia", "sleeper", "police", "villager", "villager", "villager", "villager"]);
    // asleep: not in the Mafia's night step, and the Police see a thumbs down
    expect(E.nightSteps(s).find((x: any) => x.key === "mafia").actors).toEqual([P(s, "Aman").id]);
    s = night(s, [["Kabir", ["Riya"]], ["Riya", ["Dev"]]]);
    expect(said(s, "Kabir")).toContain("Thumbs down");
    expect(said(s, "Riya")).toBe("Dev is not one of the family.");
    expect(P(s, "Riya").meta.awake).toBeFalsy();
    E.startDay(s); E.skipVote(s); E.startNight(s);
    s = night(s, [["Riya", ["Aman"]]]);
    expect(said(s, "Riya")).toContain("Aman is one of the family");
    expect(said(s, "Aman")).toContain("Riya has woken up");
    E.startDay(s); E.skipVote(s); E.startNight(s);
    expect(E.nightSteps(s).find((x: any) => x.key === "mafia").actors.sort()).toEqual([P(s, "Aman").id, P(s, "Riya").id].sort());
    expect(E.nightSteps(s).some((x: any) => x.key === P(s, "Riya").id)).toBe(false); // nothing left to seek
    expect(E.playerCard(s, P(s, "Riya").id).teammates.map((t: any) => t.name)).toEqual(["Aman"]);
    expect(E.playerCard(s, P(s, "Aman").id).teammates.map((t: any) => t.name)).toEqual(["Riya"]);
    // still looks innocent once awake
    s = night(s, [["Kabir", ["Riya"]]]);
    expect(said(s, "Kabir")).toContain("Thumbs down");
  });
});

describe("Sawbones", () => {
  test("a patch stops a Basic attack but not a Powerful one", () => {
    let s = game(["mafia", "sawbones", "vigilante", "villager", "villager", "villager"], { vigNight1: true });
    s = night(s, [["Riya", ["Aman"]], ["Kabir", ["Aman"]]]);
    expect(P(s, "Aman").alive).toBe(true);
    // Aman carries the kill to a Veteran on alert: the Veteran's shot is Powerful, so the patch is not enough
    let t = game(["mafia", "sawbones", "veteran", "villager", "villager", "villager"]);
    t = night(t, [["Riya", ["Aman"]], ["Kabir", []], ["mafia", ["Kabir"], "Aman"]]);
    expect(P(t, "Aman").alive).toBe(false);
    // the same shot with the Doctor's full heal is survived
    let d = game(["mafia", "doctor", "veteran", "villager", "villager", "villager"]);
    d = night(d, [["Riya", ["Aman"]], ["Kabir", []], ["mafia", ["Kabir"], "Aman"]]);
    expect(P(d, "Aman").alive).toBe(true);
  });
});

describe("setup", () => {
  test("every new role has a known icon-free definition and sits in the right team", () => {
    const teams: Record<string, string> = { marshal: "town", neighbour: "town", mortician: "town", blacksheep: "town", tipster: "town", accuser: "town", saint: "town", sleeper: "mafia", sawbones: "mafia" };
    for (const [id, team] of Object.entries(teams)) expect(E.getRole(null, id).team).toBe(team);
  });
  test("warnings for a Sleeper or Saint without a Mafia", () => {
    const s = E.newGame();
    expect(E.setupWarnings(s, { sleeper: 1, villager: 4 }).join(" ")).toContain("Sleeper");
    expect(E.setupWarnings(s, { saint: 1, serialkiller: 1, villager: 4 }).join(" ")).toContain("Saint");
  });
});
