// Every role that learns another player's role gets that role as a card, not just a sentence: the Investigator's four
// possible roles, the Consigliere's check, the Medium's and the Mortician's bodies, the Witch's victim, the Janitor's
// cleaned body. A Sleeper who wakes sees their card with the family. The answer carries what a card needs to draw it.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect } from "vitest";
import Engine from "@/lib/engine/engine";
import { playerView } from "@/lib/client/online";

const E: any = Engine;
const NAMES = ["Aman", "Riya", "Kabir", "Dev", "Isha", "Neha", "Arjun", "Tara"];
const P = (s: any, n: string) => s.players.find((p: any) => p.name === n);
function game(roles: string[], cfg: Record<string, any> = {}) {
  const s: any = E.newGame(); Object.assign(s.config, cfg);
  roles.forEach((_, i) => E.addPlayer(s, NAMES[i]));
  s.players.forEach((p: any, i: number) => E.setRole(s, p, roles[i]));
  s.setup.pool = {}; roles.forEach(r => { s.setup.pool[r] = (s.setup.pool[r] || 0) + 1; }); s.setup.dealt = true;
  s.initialRoles = s.players.map((p: any) => ({ id: p.id, roleId: p.roleId, team: p.team }));
  E.startGame(s); return s;
}
const act = (s: any, who: string, ab: string, targets: string[]) => E.setAction(s, { key: P(s, who).id, actor: P(s, who).id, ab, targets: targets.map(t => P(s, t).id), opts: {} });
const answer = (s: any, who: string) => s.reports[s.night].messages.find((m: any) => m.to === P(s, who).id && m.tag === "result");
const ref = (s: any, id: string) => { const r = E.getRole(s, id); return { id, name: r.name, team: r.team, icon: r.icon }; };

describe("answers that name a role carry the role's card", () => {
  test("Consigliere: the checked player's role, as a card", () => {
    let s = game(["godfather", "consigliere", "doctor", "police", "villager", "villager"]);
    act(s, "Riya", "inv", ["Kabir"]); s = E.resolveNight(s);
    expect(answer(s, "Riya")).toMatchObject({ text: "Kabir is the Doctor.", subject: "Kabir", exact: "is", roles: [ref(s, "doctor")] });
  });
  test("Consigliere: a disguised player shows as the Villager card, matching the words", () => {
    let s = game(["godfather", "consigliere", "doctor", "disguiser", "villager", "villager"]);
    act(s, "Dev", E.getRole(s, "disguiser").abilities[0].id, ["Kabir"]); act(s, "Riya", "inv", ["Kabir"]); s = E.resolveNight(s);
    const a = answer(s, "Riya"); expect(a.text).toBe("Kabir is the Villager."); expect(a.roles).toEqual([ref(s, "villager")]);
  });
  test("Medium: a dead player's role, told as 'was'", () => {
    let s = game(["godfather", "mafia", "medium", "police", "villager", "villager"]);
    E.manualKill(s, P(s, "Dev").id, "killed");
    act(s, "Kabir", "seance", ["Dev"]); s = E.resolveNight(s);
    expect(answer(s, "Kabir")).toMatchObject({ subject: "Dev", exact: "was", roles: [ref(s, "police")] });
  });
  test("Mortician: yesterday's executed player, told as 'was'", () => {
    let s = game(["godfather", "mafia", "mortician", "police", "villager", "villager"]);
    s = E.resolveNight(s); E.startDay(s); E.quickExecute(s, P(s, "Dev").id); E.endDay(s);
    act(s, "Kabir", "autopsy", []); s = E.resolveNight(s);
    expect(answer(s, "Kabir")).toMatchObject({ text: "Dev was the Police.", subject: "Dev", exact: "was", roles: [ref(s, "police")] });
  });
  test("Witch: the controlled player's role, with what the Witch made them do", () => {
    let s = game(["godfather", "mafia", "witch", "doctor", "villager", "villager"]);
    act(s, "Kabir", "control", ["Dev", "Isha"]); s = E.resolveNight(s);
    expect(answer(s, "Kabir")).toMatchObject({ subject: "Dev", exact: "is", roles: [ref(s, "doctor")], note: "You forced them to target Isha." });
  });
  test("Janitor: the cleaned body's role, told as 'was'", () => {
    let s = game(["godfather", "janitor", "doctor", "police", "villager", "villager"]);
    E.setAction(s, { key: "mafia", actor: P(s, "Aman").id, ab: "factionKill", targets: [P(s, "Dev").id], opts: {} });
    act(s, "Riya", "clean", ["Dev"]); s = E.resolveNight(s);
    expect(answer(s, "Riya")).toMatchObject({ subject: "Dev", exact: "was", roles: [ref(s, "police")], note: "You cleaned the body. The town won’t see this role." });
  });
  test("Investigator: each of the four possible roles carries its team and icon", () => {
    let s = game(["godfather", "mafia", "investigator", "doctor", "police", "villager", "villager"]);
    act(s, "Kabir", "inv", ["Dev"]); s = E.resolveNight(s);
    const a = answer(s, "Kabir"); expect(a.exact).toBeUndefined();
    expect(a.roles.length).toBeGreaterThan(1);
    for (const r of a.roles) expect(r).toEqual(ref(s, r.id));
    expect(a.roles.map((r: any) => r.id)).toContain("doctor");
  });
  test("a Sleeper who wakes is shown their card, which now lists the family", () => {
    let s = game(["godfather", "mafia", "sleeper", "doctor", "villager", "villager"]);
    act(s, "Kabir", "seek", ["Aman"]); s = E.resolveNight(s);
    expect(answer(s, "Kabir").card).toBe("family");
    expect(E.playerCard(s, P(s, "Kabir").id).teammates.map((t: any) => t.name)).toEqual(["Aman", "Riya"]);
  });
  test("the night's live answer (shown on the host's phone) carries the same card", () => {
    const s = game(["godfather", "consigliere", "doctor", "witch", "villager", "villager"]);
    const pv = E.previewResult(s, { key: P(s, "Riya").id, actor: P(s, "Riya").id, ab: "inv", targets: [P(s, "Kabir").id], opts: {} });
    expect(pv).toMatchObject({ subject: "Kabir", exact: "is", roles: [ref(s, "doctor")] });
    const w = E.previewResult(s, { key: P(s, "Dev").id, actor: P(s, "Dev").id, ab: "control", targets: [P(s, "Kabir").id, P(s, "Isha").id], opts: {} });
    expect(w).toMatchObject({ subject: "Kabir", exact: "is", roles: [ref(s, "doctor")], note: "You forced them to target Isha." });
  });
  test("a player's phone gets the card, and fills in older answers that kept only id and name", () => {
    let s = game(["godfather", "consigliere", "doctor", "police", "villager", "villager"]);
    act(s, "Riya", "inv", ["Kabir"]); s = E.resolveNight(s); E.startDay(s);
    const r = playerView(s, P(s, "Riya")).results[0].roles;
    expect(r).toMatchObject({ subject: "Kabir", exact: "is", list: [ref(s, "doctor")], text: "Kabir is the Doctor." });
    answer(s, "Riya").roles = [{ id: "doctor", name: "Doctor" }]; // how an older save kept it
    expect(playerView(s, P(s, "Riya")).results[0].roles.list).toEqual([ref(s, "doctor")]);
  });
});
