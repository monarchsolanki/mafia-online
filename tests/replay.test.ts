// "What really happened": after a game ends, every screen can step through what each player did, night by night and
// day by day. The engine keeps each night's actions in its report, and `replay(s)` turns the saved game into sentences.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect } from "vitest";
import E from "@/lib/engine/engine";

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
