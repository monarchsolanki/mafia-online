// "What really happened": after a game ends, every screen can step through what each player did, night by night and
// day by day. The engine keeps each night's actions in its report, and `replay(s)` turns the saved game into sentences.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect } from "vitest";
import E from "@/lib/engine/engine";
import { publicView } from "@/lib/client/online";
import { A } from "@/lib/client/store";
import * as host from "@/lib/client/actions";

const NAMES = ["Aman", "Riya", "Kabir", "Dev", "Isha", "Neha", "Omar", "Pia", "Ravi", "Sara"];

function game(roles: string[]) {
  const s: any = E.newGame();
  roles.forEach((_, i) => E.addPlayer(s, NAMES[i]));
  s.players.forEach((p: any, i: number) => E.setRole(s, p, roles[i]));
  s.setup.pool = {}; roles.forEach(r => { s.setup.pool[r] = (s.setup.pool[r] || 0) + 1; }); s.setup.dealt = true;
  s.initialRoles = s.players.map((p: any) => ({ id: p.id, roleId: p.roleId, team: p.team }));
  s.config.noKillN1 = false;
  E.startGame(s);
  return s;
}
const id = (s: any, name: string) => s.players.find((p: any) => p.name === name).id;
const act = (s: any, actor: string, ab: string, ...targets: string[]) =>
  s.actions.push({ key: id(s, actor), actor: id(s, actor), ab, targets: targets.map(t => id(s, t)), opts: {} });
const kill = (s: any, actor: string, target: string, faction = "mafia") =>
  s.actions.push({ key: faction, actor: id(s, actor), ab: "kill", targets: [id(s, target)], opts: {} });

describe("each night's report keeps every chosen action", () => {
  test("a resolved night records every chosen action, blocked ones as not live", () => {
    let s = game(["godfather", "doctor", "escort", "police", "villager", "villager"]);
    kill(s, "Aman", "Isha");
    act(s, "Riya", "heal", "Isha");
    act(s, "Kabir", "block", "Riya");
    act(s, "Dev", "inv", "Aman");
    s = E.resolveNight(s);
    const acts = s.reports[1].acts;
    expect(acts).toHaveLength(4);
    expect(acts.find((a: any) => a.actor === id(s, "Riya"))).toMatchObject({ kind: "heal", live: false, why: "roleblocked" });
    expect(acts.find((a: any) => a.faction)).toMatchObject({
      actor: id(s, "Aman"), kind: "factionKill", faction: "mafia", live: true, chosen: [id(s, "Isha")], targets: [id(s, "Isha")],
    });
    expect(acts.find((a: any) => a.actor === id(s, "Dev"))).toMatchObject({ kind: "checkSus", live: true, inert: false, drunk: false, forced: false });
  });

  test("a Transporter's swap keeps the chosen target and the target the action really reached", () => {
    let s = game(["godfather", "transporter", "doctor", "villager", "villager", "villager"]);
    kill(s, "Aman", "Dev");
    act(s, "Riya", "swap", "Dev", "Isha");
    act(s, "Kabir", "heal", "Isha");
    s = E.resolveNight(s);
    const fa = s.reports[1].acts.find((a: any) => a.faction);
    expect(fa.chosen).toEqual([id(s, "Dev")]);
    expect(fa.targets).toEqual([id(s, "Isha")]);
    const heal = s.reports[1].acts.find((a: any) => a.kind === "heal");
    expect(heal.chosen).toEqual([id(s, "Isha")]);
    expect(heal.targets).toEqual([id(s, "Dev")]);
  });

  test("a Witch's forced action is marked as forced", () => {
    let s = game(["godfather", "witch", "vigilante", "villager", "villager", "villager"]);
    s.night = 2; // the Vigilante can't shoot on Night 1
    act(s, "Riya", "control", "Kabir", "Dev");
    s = E.resolveNight(s);
    const forced = s.reports[2].acts.find((a: any) => a.actor === id(s, "Kabir"));
    expect(forced).toMatchObject({ kind: "kill", forced: true, targets: [id(s, "Dev")] });
  });

  test("a backup carrier is recorded as the player who carried out the kill", () => {
    let s = game(["godfather", "mafia", "escort", "villager", "villager", "villager"]);
    s.config.mafiaBackup = true;
    kill(s, "Aman", "Dev");
    act(s, "Kabir", "block", "Aman");
    s = E.resolveNight(s);
    const fa = s.reports[1].acts.find((a: any) => a.faction);
    expect(fa).toMatchObject({ actor: id(s, "Riya"), live: true, targets: [id(s, "Dev")] });
  });
});

const ended = (s: any) => { E.endGame(s); return s; };
const night = (s: any, n: number): any => E.replay(s).find((x: any) => x.key === "N" + n);
const texts = (step: any) => step.lines.map((l: any) => l.text);

describe("replay: what happened each night", () => {
  test("a saved target: who attacked, who healed, who survived", () => {
    let s = game(["godfather", "villager", "doctor", "villager", "villager", "villager"]);
    kill(s, "Aman", "Riya");
    act(s, "Kabir", "heal", "Riya");
    s = ended(E.resolveNight(s));
    const n1 = night(s, 1);
    expect(n1).toMatchObject({ key: "N1", label: "Night 1" });
    expect(n1.lines).toContainEqual({ text: "The Mafia sent Aman (Godfather) after Riya.", tone: "attack" });
    expect(n1.lines).toContainEqual({ text: "Kabir (Doctor) healed Riya.", tone: "protect" });
    expect(n1.lines).toContainEqual({ text: "Riya (Villager) survived an attack: healed by Kabir (Doctor).", tone: "save" });
    expect(n1.lines.some((l: any) => l.tone === "death")).toBe(false);
  });

  test("a roleblocked Doctor's heal is shown as blocked, never as a heal", () => {
    let s = game(["godfather", "villager", "doctor", "escort", "villager", "villager"]);
    kill(s, "Aman", "Riya");
    act(s, "Kabir", "heal", "Riya");
    act(s, "Dev", "block", "Kabir");
    s = ended(E.resolveNight(s));
    const n1 = night(s, 1);
    expect(texts(n1).some((t: string) => /healed/.test(t))).toBe(false);
    expect(n1.lines.filter((l: any) => l.tone === "block" && /Kabir/.test(l.text) && /roleblocked/.test(l.text))).toHaveLength(1);
    expect(n1.lines).toContainEqual({ text: "Dev (Escort) roleblocked Kabir.", tone: "act" });
    expect(n1.lines).toContainEqual({ text: "Riya (Villager) was killed by the Mafia.", tone: "death" });
  });

  test("a check quotes what the player was told", () => {
    let s = game(["godfather", "villager", "police", "villager", "villager", "villager"]);
    act(s, "Kabir", "inv", "Riya");
    s = ended(E.resolveNight(s));
    const told = s.reports[1].messages.find((m: any) => m.to === id(s, "Kabir") && m.tag === "result").text;
    expect(night(s, 1).lines).toContainEqual({ text: `Kabir (Police) checked Riya: told "${told}"`, tone: "check" });
  });

  test("a quiet night says nobody died", () => {
    let s = game(["godfather", "villager", "doctor", "villager", "villager", "villager"]);
    s = ended(E.resolveNight(s));
    expect(night(s, 1).lines).toEqual([{ text: "Nobody died.", tone: "quiet" }]);
  });

  test("a drunk's action is not shown as done", () => {
    let s = game(["godfather", "villager", "doctor", "villager", "villager", "villager"]);
    s.config.drunkOdds = 1; E.setDrunk(s, id(s, "Kabir"), true);
    kill(s, "Aman", "Riya");
    act(s, "Kabir", "heal", "Riya");
    s = ended(E.resolveNight(s));
    const n1 = night(s, 1);
    expect(texts(n1).some((t: string) => /healed/.test(t))).toBe(false);
    expect(n1.lines.some((l: any) => l.tone === "block" && /Kabir is drunk/.test(l.text))).toBe(true);
    expect(n1.lines).toContainEqual({ text: "Riya (Villager) was killed by the Mafia.", tone: "death" });
  });

  test("a Transporter's swap shows where each action was meant to go and where it landed", () => {
    let s = game(["godfather", "transporter", "doctor", "villager", "villager", "villager"]);
    kill(s, "Aman", "Dev");
    act(s, "Riya", "swap", "Dev", "Isha");
    act(s, "Kabir", "heal", "Isha");
    s = ended(E.resolveNight(s));
    const n1 = texts(night(s, 1));
    expect(n1).toContain("Riya (Transporter) swapped Dev and Isha.");
    expect(n1).toContain("The Mafia sent Aman (Godfather) after Dev, but they reached Isha instead.");
    expect(n1).toContain("Kabir (Doctor) set out to heal Isha, but reached Dev instead.");
    expect(n1).toContain("Isha (Villager) was killed by the Mafia.");
  });

  test("a Witch's forced action says the Witch made them", () => {
    let s = game(["godfather", "witch", "vigilante", "villager", "villager", "villager"]);
    s.night = 2;
    act(s, "Riya", "control", "Kabir", "Dev");
    s = ended(E.resolveNight(s));
    const n2 = texts(night(s, 2));
    expect(n2).toContain("Riya (Witch) made Kabir target Dev.");
    expect(n2).toContain("Kabir (Vigilante) attacked Dev, forced by the Witch.");
  });

  test("a failed recruitment reads as failed", () => {
    let s = game(["godfather", "villager", "cultleader", "doctor", "villager", "villager"]);
    act(s, "Kabir", "recruit", "Dev");
    act(s, "Dev", "heal", "Dev");
    s = ended(E.resolveNight(s));
    const n1 = texts(night(s, 1));
    expect(n1).toContain("Kabir (Cult Leader) tried to recruit Dev, who resisted.");
    expect(n1).toContain("Dev (Doctor) healed themselves.");
    expect(n1.some((t: string) => /became/.test(t))).toBe(false);
  });

  test("a backup carrier is named as the one who carried out the kill", () => {
    let s = game(["godfather", "mafia", "escort", "villager", "villager", "villager"]);
    s.config.mafiaBackup = true;
    kill(s, "Aman", "Dev");
    act(s, "Kabir", "block", "Aman");
    s = ended(E.resolveNight(s));
    const n1 = night(s, 1);
    expect(n1.lines).toContainEqual({ text: "The Mafia sent Riya (Mafia) after Dev.", tone: "attack" });
    expect(n1.lines.some((l: any) => l.tone === "block" && /Riya carried out the Mafia kill instead/.test(l.text))).toBe(true);
  });

  test("a converted player is named with the role they had that night", () => {
    let s = game(["godfather", "villager", "cultleader", "doctor", "villager", "villager"]);
    act(s, "Kabir", "recruit", "Riya");
    s = E.resolveNight(s); E.startDay(s); E.startNight(s);
    kill(s, "Aman", "Riya");
    s = ended(E.resolveNight(s));
    const n1 = night(s, 1).lines, n2 = night(s, 2).lines;
    expect(n1).toContainEqual({ text: "Kabir (Cult Leader) recruited Riya.", tone: "act" });
    expect(n1).toContainEqual({ text: "Riya (Villager) became a Cultist.", tone: "change" });
    expect(n2).toContainEqual({ text: "Riya (Cultist) was killed by the Mafia.", tone: "death" });
  });

  test("an older save without acts, why or roleNews still replays from visits and cancelled", () => {
    let s = game(["godfather", "villager", "doctor", "escort", "police", "villager"]);
    kill(s, "Aman", "Riya");
    act(s, "Kabir", "heal", "Riya");
    act(s, "Dev", "block", "Kabir");
    act(s, "Isha", "inv", "Aman");
    s = E.resolveNight(s);
    delete s.reports[1].acts; delete s.reports[1].why; delete s.roleNews;
    s = ended(s);
    const n1 = night(s, 1);
    expect(texts(n1)).toContain("The Mafia sent Aman (Godfather) after Riya.");
    expect(texts(n1)).toContain("Dev (Escort) roleblocked Kabir.");
    expect(texts(n1).some((t: string) => /^Isha \(Police\) checked Aman: told "/.test(t))).toBe(true);
    expect(n1.lines).toContainEqual({ text: "Kabir (Doctor)'s heal didn't happen: they were roleblocked.", tone: "block" });
    expect(texts(n1).some((t: string) => /healed/.test(t))).toBe(false);
  });

  test("no replay before the game has a result", () => {
    let s = game(["godfather", "villager", "doctor", "villager", "villager", "villager"]);
    expect(E.replay(s)).toEqual([]); // night
    s = E.resolveNight(s);
    expect(E.replay(s)).toEqual([]); // dawn
    E.startDay(s);
    expect(E.replay(s)).toEqual([]); // day
  });

  test("every ability kind has a past-tense phrase", () => {
    const s = ended(game(["godfather", "villager", "doctor", "villager", "villager", "villager"]));
    const [a, b, c] = ["Kabir", "Dev", "Isha"].map(n => id(s, n));
    for (const kind of Object.keys(E.KINDS)) {
      s.reports = { 1: { night: 1, deaths: [], saves: [], messages: [], lines: [], publicNotes: [], visits: [], cancelled: [], why: [],
        acts: [{ actor: a, kind, chosen: [b, c], targets: [b, c], faction: kind === "factionKill" ? "mafia" : kind === "bite" ? "vampire" : null,
          live: true, inert: false, drunk: false, forced: false, why: null }] } };
      const lines = night(s, 1).lines.filter((l: any) => l.tone !== "quiet");
      expect(lines.length, kind).toBeGreaterThan(0);
      expect(lines[0].text, kind).toMatch(/Kabir/);
      expect(lines[0].text, kind).not.toMatch(/undefined|\{\d\}|null/);
    }
  });
});

const day = (s: any, n: number): any => E.replay(s).find((x: any) => x.key === "D" + n);
// a quiet Night 1, then Day 1
function toDay(roles: string[]) { let s = game(roles); s = E.resolveNight(s); E.startDay(s); return s; }
const vote = (s: any, ballots: Record<string, string>) => { for (const [v, t] of Object.entries(ballots)) E.castVote(s, id(s, v), ["guilty", "innocent", "skip"].includes(t) ? t : id(s, t)); };
const SIX = ["godfather", "villager", "doctor", "villager", "villager", "villager"];

describe("replay: each day's votes and deaths", () => {
  test("day: a vote spread over many players names the top five, and the voter lines still name everyone", () => {
    const s = toDay(["godfather", ...Array(9).fill("villager")]);
    E.openVote(s, s.players.map((p: any) => p.id));
    vote(s, Object.fromEntries(NAMES.map((v, i) => [v, NAMES[(i + 1) % 10]]))); // ten players, one vote each
    E.confirmVote(s); ended(s);
    const lines = day(s, 1).lines;
    expect(lines[0].text).toMatch(/^Vote: (\S+ 1, ){5}and 5 more\.$/);
    expect(lines.filter((l: any) => l.detail)).toHaveLength(10);
  });

  test("day: plurality vote with ballots, then the execution", () => {
    const s = toDay(SIX);
    E.openVote(s, [id(s, "Aman"), id(s, "Dev")]);
    vote(s, { Riya: "Aman", Kabir: "Aman", Dev: "Aman", Isha: "Aman", Aman: "Dev", Neha: "Dev" });
    E.confirmVote(s); ended(s);
    expect(day(s, 1)).toMatchObject({ key: "D1", label: "Day 1" });
    expect(day(s, 1).lines).toEqual([
      { text: "Vote: Aman 4, Dev 2.", tone: "vote" },
      { text: "Aman: Riya, Kabir, Dev, Isha.", tone: "vote", detail: true },
      { text: "Dev: Aman, Neha.", tone: "vote", detail: true },
      { text: "The town executed Aman (Godfather).", tone: "death" },
    ]);
  });

  test("day: trial with guilty and innocent voters", () => {
    const s = toDay(SIX);
    E.openTrial(s, id(s, "Aman"));
    vote(s, { Riya: "guilty", Kabir: "guilty", Dev: "guilty", Isha: "guilty", Neha: "innocent" });
    E.confirmVote(s); ended(s);
    expect(day(s, 1).lines).toEqual([
      { text: "Trial of Aman: guilty 4, innocent 1.", tone: "vote" },
      { text: "Guilty: Riya, Kabir, Dev, Isha. Innocent: Neha.", tone: "vote", detail: true },
      { text: "The town executed Aman (Godfather).", tone: "death" },
    ]);
  });

  test("day: show of hands with no ballots", () => {
    const s = toDay(SIX);
    E.quickExecute(s, id(s, "Dev")); ended(s);
    expect(day(s, 1).lines).toEqual([
      { text: "By show of hands: Dev.", tone: "vote" },
      { text: "The town executed Dev (Villager).", tone: "death" },
    ]);
  });

  test("day: a guilty verdict by show of hands keeps the phone ballots as ballots, not as names", () => {
    const s = toDay(SIX);
    E.openTrial(s, id(s, "Aman"));
    vote(s, { Riya: "guilty", Kabir: "innocent" });
    E.verdict(s, "guilty"); ended(s);
    const lines = day(s, 1).lines;
    expect(lines[0]).toEqual({ text: "Trial of Aman, by show of hands. Ballots on phones: guilty 1, innocent 1.", tone: "vote" });
    expect(lines).toContainEqual({ text: "Guilty: Riya. Innocent: Kabir.", tone: "vote", detail: true });
    expect(lines).toContainEqual({ text: "The town executed Aman (Godfather).", tone: "death" });
    expect(lines.some((l: any) => /undefined|^Vote|^By show of hands: |^Guilty: \d/.test(l.text))).toBe(false); // never shown as a vote for a player called "guilty"
  });

  test("day: an innocent verdict by show of hands", () => {
    const s = toDay(SIX);
    E.openTrial(s, id(s, "Dev"));
    E.verdict(s, "innocent"); ended(s);
    expect(day(s, 1).lines).toEqual([
      { text: "Trial of Dev, by show of hands.", tone: "vote" },
      { text: "Dev was found innocent.", tone: "vote" },
    ]);
  });

  test("day: the Prince survives", () => {
    const s = toDay(["godfather", "villager", "doctor", "prince", "villager", "villager"]);
    E.quickExecute(s, id(s, "Dev")); ended(s);
    expect(day(s, 1).lines).toEqual([
      { text: "By show of hands: Dev.", tone: "vote" },
      { text: "Dev was voted out, but survived as the Prince.", tone: "vote" },
    ]);
  });

  test("day: a revote round", () => {
    const s = toDay(SIX); s.config.voteTie = "revote";
    E.openVote(s, [id(s, "Aman"), id(s, "Dev")]);
    vote(s, { Riya: "Aman", Kabir: "Aman", Aman: "Dev", Neha: "Dev" });
    E.confirmVote(s);
    vote(s, { Riya: "Aman", Kabir: "Aman", Isha: "Aman", Neha: "Dev" });
    E.confirmVote(s); ended(s);
    const t = texts(day(s, 1));
    expect(t).toContain("Vote: Aman 2, Dev 2.");
    expect(t).toContain("A tie: vote again.");
    expect(t).toContain("Vote, round 2: Aman 3, Dev 1.");
    expect(t[t.length - 1]).toBe("The town executed Aman (Godfather).");
  });

  test("day: no execution reads the reason, and a skip ballot reads as no execution", () => {
    const s = toDay(SIX);
    E.openVote(s, [id(s, "Aman"), id(s, "Dev")]);
    vote(s, { Riya: "skip", Kabir: "skip", Isha: "skip", Aman: "Dev" });
    E.confirmVote(s); ended(s);
    expect(day(s, 1).lines).toEqual([
      { text: "Vote: no execution 3, Dev 1.", tone: "vote" },
      { text: "No execution: Riya, Kabir, Isha.", tone: "vote", detail: true },
      { text: "Dev: Aman.", tone: "vote", detail: true },
      { text: "The town chose not to execute anyone.", tone: "vote" },
    ]);
  });

  test("day: a quiet day", () => {
    let s = toDay(SIX);
    E.skipVote(s); E.startNight(s); s = ended(E.resolveNight(s));
    expect(day(s, 1).lines).toEqual([{ text: "The town argued, and spared everyone.", tone: "quiet" }]);
  });

  test("a game the Game Master ends during the day says it ended before the vote", () => {
    const s = ended(toDay(SIX));
    expect(day(s, 1).lines).toEqual([{ text: "The game ended before the town voted.", tone: "quiet" }]);
  });

  test("steps interleave Night 1, Day 1, Night 2, and a game that ends at night has no day after it", () => {
    let s = toDay(SIX);
    E.skipVote(s); E.startNight(s); s = ended(E.resolveNight(s));
    expect(s.day).toBe(2);
    expect(E.replay(s).map((x: any) => x.key)).toEqual(["N1", "D1", "N2"]);
  });
});

describe("replay: cases from Codex's review of #43", () => {
  test("an Executioner who becomes a Jester and is then executed: the change comes first, and the death names the Jester", () => {
    let s = game(["godfather", "doctor", "executioner", "goodguesser", "villager", "villager"]);
    s.players.find((p: any) => p.name === "Kabir").meta.target = id(s, "Riya");
    s = E.resolveNight(s); E.startDay(s);
    expect(E.guess(s, id(s, "Dev"), id(s, "Riya"), "doctor")).toEqual({ correct: true }); // Kabir's target dies: he becomes a Jester
    E.quickExecute(s, id(s, "Kabir")); ended(s);
    const t = texts(day(s, 1));
    const change = t.indexOf("Kabir (Executioner) became a Jester.");
    expect(change).toBeGreaterThanOrEqual(0);
    expect(t.indexOf("The town executed Kabir (Jester).")).toBeGreaterThan(change);
    expect(t).not.toContain("The town executed Kabir (Executioner).");
  });

  test("a game ended mid-night keeps the Game Master's kill, leaves out the unresolved check, and adds no day", () => {
    const s = game(["godfather", "doctor", "police", "villager", "villager", "villager"]);
    act(s, "Kabir", "inv", "Aman"); // still pending when the game ends
    E.manualKill(s, id(s, "Riya")); ended(s);
    expect(E.replay(s).map((x: any) => x.key)).toEqual(["N1"]);
    const t = texts(night(s, 1));
    expect(t).toContain("Riya (Doctor) was removed by the Game Master.");
    expect(t.some((x: string) => /Kabir|Nobody died/.test(x))).toBe(false);
  });

  test("a douse on another Arsonist reads as an attempt; a douse on anyone else still reads as done", () => {
    let s = game(["godfather", "arsonist", "arsonist", "villager", "villager", "villager"]);
    act(s, "Riya", "douse", "Kabir"); act(s, "Kabir", "douse", "Dev");
    s = E.resolveNight(s); ended(s);
    expect(s.players.find((p: any) => p.name === "Kabir").fx.doused).toBeFalsy(); // the rule itself is unchanged
    const t = texts(night(s, 1));
    expect(t).toContain("Riya (Arsonist) tried to douse Kabir, but an Arsonist can't be doused.");
    expect(t).toContain("Kabir (Arsonist) doused Dev.");
  });
});

describe("replay: the Game Master's changes, from Codex's re-review of #43", () => {
  test("a day with a removal, a revival, a role change and an execution tells them in the order they happened", () => {
    const s = toDay(["godfather", "doctor", "villager", "villager", "villager", "villager"]);
    E.manualKill(s, id(s, "Riya")); E.manualRevive(s, id(s, "Riya"));
    E.manualSetRole(s, id(s, "Riya"), "jester");
    E.quickExecute(s, id(s, "Riya")); ended(s);
    const t = texts(day(s, 1));
    const removed = t.indexOf("Riya (Doctor) was removed by the Game Master.");
    const change = t.indexOf("Riya (Doctor) became a Jester.");
    expect(removed).toBeGreaterThanOrEqual(0);
    expect(change).toBeGreaterThan(removed);
    expect(t.indexOf("The town executed Riya (Jester).")).toBeGreaterThan(change);
  });

  test("a douse on a player the Game Master made an Arsonist that night reads as an attempt", () => {
    let s = game(["godfather", "arsonist", "villager", "villager", "villager", "villager"]);
    E.manualSetRole(s, id(s, "Kabir"), "arsonist");
    act(s, "Riya", "douse", "Kabir");
    s = E.resolveNight(s); ended(s);
    expect(s.players.find((p: any) => p.name === "Kabir").fx.doused).toBeFalsy();
    expect(texts(night(s, 1))).toContain("Riya (Arsonist) tried to douse Kabir, but an Arsonist can't be doused.");
  });

  test("a douse on an Arsonist the Game Master changed to a Villager that night reads as done", () => {
    let s = game(["godfather", "arsonist", "arsonist", "villager", "villager", "villager"]);
    E.manualSetRole(s, id(s, "Kabir"), "villager");
    act(s, "Riya", "douse", "Kabir");
    s = E.resolveNight(s); ended(s);
    expect(s.players.find((p: any) => p.name === "Kabir").fx.doused).toBe(true);
    expect(texts(night(s, 1))).toContain("Riya (Arsonist) doused Kabir.");
  });

  test("a game saved before these fields still tells a Jester's change before the execution, and a douse on an Arsonist", () => {
    let s = game(["godfather", "doctor", "executioner", "goodguesser", "villager", "villager"]);
    s.players.find((p: any) => p.name === "Kabir").meta.target = id(s, "Riya");
    s = E.resolveNight(s); E.startDay(s);
    E.guess(s, id(s, "Dev"), id(s, "Riya"), "doctor");
    E.quickExecute(s, id(s, "Kabir")); ended(s);
    for (const e of s.roleNews) delete e.at;
    const t = texts(day(s, 1));
    expect(t.indexOf("The town executed Kabir (Jester).")).toBeGreaterThan(t.indexOf("Kabir (Executioner) became a Jester."));

    let a = game(["godfather", "arsonist", "arsonist", "villager", "villager", "villager"]);
    act(a, "Riya", "douse", "Kabir");
    a = E.resolveNight(a); ended(a);
    for (const x of a.reports[1].acts) delete x.immune;
    expect(texts(night(a, 1))).toContain("Riya (Arsonist) tried to douse Kabir, but an Arsonist can't be doused.");
  });
});

describe("the replay on phones and the TV", () => {
  test("replay and replayTv reach phones and the TV only after the game ends", () => {
    let s = game(SIX);
    kill(s, "Aman", "Riya");
    expect(publicView(s).result).toBeUndefined(); // night
    s = E.resolveNight(s);
    expect(publicView(s).result).toBeUndefined(); // dawn
    E.startDay(s);
    expect(publicView(s).result).toBeUndefined(); // day
    expect(JSON.stringify(publicView(s))).not.toMatch(/replay|sent Aman/);
    ended(s);
    const r = publicView(s).result;
    expect(r.replay).toEqual(E.replay(s));
    expect(r.replay.map((x: any) => x.key)).toEqual(["N1", "D1"]);
    expect(r.replayTv).toEqual({ rev: 0, playing: true, shift: 0, done: false });
  });

  test("TV controls add up: three Next taps and one Back give shift 2, and every tap raises the revision", () => {
    A.s = ended(game(SIX)); A.hist = [];
    const revs: number[] = [];
    const tap = (f: () => void) => { f(); revs.push(A.s.replayTv!.rev); };
    tap(() => host.replayTvStep(1)); tap(() => host.replayTvStep(1)); tap(() => host.replayTvStep(1)); tap(() => host.replayTvStep(-1));
    tap(() => host.replayTvPlay(false));
    expect(A.s.replayTv).toMatchObject({ shift: 2, playing: false, done: false });
    tap(() => host.replayTvSkip());
    expect(A.s.replayTv).toMatchObject({ shift: 2, playing: false, done: true });
    for (let i = 1; i < revs.length; i++) expect(revs[i]).toBeGreaterThan(revs[i - 1]);
    expect(publicView(A.s).result.replayTv).toEqual(A.s.replayTv);
    expect(A.hist).toEqual([]); // the TV's controls are not game moves: undo never steps through them
  });

  test("TV controls do nothing before the game ends", () => {
    A.s = game(SIX); A.hist = [];
    host.replayTvStep(1); host.replayTvPlay(false); host.replayTvSkip();
    expect(A.s.replayTv).toBeUndefined();
  });

  test("a long 40-player game is trimmed to fit the room's 80,000-byte limit, and says so", () => {
    const s: any = E.newGame();
    for (let i = 0; i < 40; i++) E.addPlayer(s, "अनन्या" + "क".repeat(16) + i); // 24 characters, about 70 bytes each
    const ids = s.players.map((p: any) => p.id);
    s.players.forEach((p: any, i: number) => E.setRole(s, p, i < 6 ? "mafioso" : "villager"));
    s.initialRoles = s.players.map((p: any) => ({ id: p.id, roleId: p.roleId, team: p.team }));
    E.startGame(s);
    // Ten days of three revotes each, with every player voting
    for (let d = 1; d <= 10; d++) for (let round = 1; round <= 3; round++) {
      const votes: Record<string, string> = {}, totals: Record<string, number> = {};
      ids.forEach((v: string, i: number) => { const t = ids[(i * 7 + d + round) % 40]; votes[v] = t; totals[t] = (totals[t] || 0) + 1; });
      s.votes.push({ day: d, round, votes, totals, result: { type: "revote", reason: "A tie." } });
    }
    s.night = s.day = 10;
    E.endGame(s);
    const pv = publicView(s);
    expect(Buffer.byteLength(JSON.stringify(pv))).toBeLessThanOrEqual(80_000);
    expect(pv.result.replayShort).toBe(true);
    expect(pv.result.winners).toBeDefined();
    expect(E.replay(s).some((st: any) => st.lines.some((l: any) => l.detail))).toBe(true); // the host keeps every detail
  });

  test("a rematch has no replay and no TV control", () => {
    A.s = ended(game(SIX)); A.hist = [];
    host.replayTvStep(1);
    const next = E.restartGame(A.s, "same");
    expect(next.replayTv).toBeUndefined();
    expect(E.replay(next)).toEqual([]);
    expect(publicView(next).result).toBeUndefined();
  });
});
