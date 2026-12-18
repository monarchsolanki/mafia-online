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
