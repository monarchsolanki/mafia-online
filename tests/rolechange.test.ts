// A player whose role changes mid-game (an Amnesiac remembering, a recruit, a promotion…) must be shown their new card:
// on their own phone, and on the Game Master's phone when the table plays from one device.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect } from "vitest";
import E from "@/lib/engine/engine";
import { playerView } from "@/lib/client/online";

function game(roles: string[], names = ["Asha", "Bilal", "Chen", "Dina", "Eli", "Farah", "Gus"]) {
  const s: any = E.newGame();
  roles.forEach((_, i) => E.addPlayer(s, names[i]));
  s.players.forEach((p: any, i: number) => E.setRole(s, p, roles[i]));
  s.setup.pool = {}; roles.forEach(r => { s.setup.pool[r] = (s.setup.pool[r] || 0) + 1; }); s.setup.dealt = true;
  s.initialRoles = s.players.map((p: any) => ({ id: p.id, roleId: p.roleId, team: p.team }));
  E.startGame(s);
  const by = (n: string) => s.players.find((p: any) => p.name === n);
  return { s, by };
}
const act = (actor: any, ab: string, target: any) => ({ key: actor.id, actor: actor.id, ab, targets: [target.id], opts: {} });

describe("the Amnesiac remembers a role", () => {
  test("the night's report carries the new role; the phone keeps the old card until the day starts, then shows the change", () => {
    const g = game(["amnesiac", "doctor", "godfather", "villager", "villager"]);
    let s = g.s; const { by } = g;
    by("Bilal").alive = false; // the Doctor is already dead
    s.actions.push(act(by("Asha"), "remember", by("Bilal")));
    s = E.resolveNight(s);
    const asha = s.players.find((p: any) => p.name === "Asha");
    expect(asha.roleId).toBe("doctor");

    const news = s.roleNews.filter((r: any) => r.pid === asha.id);
    expect(news).toHaveLength(1);
    expect(news[0]).toMatchObject({ from: "amnesiac", to: "doctor", night: 1 });
    const msg = s.reports[1].messages.find((m: any) => m.to === asha.id && m.newRole);
    expect(msg).toMatchObject({ newRole: "doctor" });
    expect(msg.text).toMatch(/You are now the Doctor/);

    // dawn: the Game Master hasn't started the day yet — nothing leaks early, and an undo would leave no trace
    let v = playerView(s, asha);
    expect(s.phase).toBe("dawn");
    expect(v.card.roleId).toBe("amnesiac");
    expect(v.roleNews).toEqual([]);

    E.startDay(s);
    v = playerView(s, asha);
    expect(v.card.roleId).toBe("doctor");
    expect(v.card.roleName).toBe("Doctor");
    expect(v.roleNews).toEqual([expect.objectContaining({ from: "Amnesiac", to: "Doctor", night: 1 })]);
    expect(v.results[0].messages.join(" ")).toMatch(/You are now the Doctor/);
    // nobody else hears about it privately
    for (const p of s.players.filter((q: any) => q.id !== asha.id)) expect(playerView(s, p).roleNews).toEqual([]);
  });
});

describe("other role changes reach the player too", () => {
  test("a promotion after a daytime execution is shown at once, with no night report", () => {
    const g = game(["godfather", "mafia", "doctor", "villager", "villager", "villager"]);
    let s = g.s; const { by } = g;
    s.config.promote = true;
    s = E.resolveNight(s); E.startDay(s);
    const gf = s.players.find((p: any) => p.name === "Asha"), heir = s.players.find((p: any) => p.name === "Bilal");
    E.quickExecute(s, gf.id);
    expect(heir.roleId).toBe("godfather");
    const rec = s.roleNews.find((r: any) => r.pid === heir.id);
    expect(rec).toMatchObject({ from: "mafia", to: "godfather", night: null });
    const v = playerView(s, heir);
    expect(v.card.roleId).toBe("godfather");
    expect(v.roleNews).toEqual([expect.objectContaining({ to: "Godfather", text: "The Godfather is dead. You are the new Godfather." })]);
    expect(by).toBeTruthy();
  });

  test("an Executioner whose target dies at night becomes a Jester and is told so with the dawn", () => {
    const g = game(["executioner", "villager", "godfather", "villager", "villager"]);
    let s = g.s; const { by } = g;
    const exe = by("Asha"); exe.meta.target = by("Bilal").id;
    s.actions.push({ key: "mafia", actor: by("Chen").id, ab: "kill", targets: [by("Bilal").id], opts: {} });
    s = E.resolveNight(s);
    const e2 = s.players.find((p: any) => p.name === "Asha");
    expect(s.players.find((p: any) => p.name === "Bilal").alive).toBe(false);
    expect(e2.roleId).toBe("jester");
    expect(s.roleNews.find((r: any) => r.pid === e2.id)).toMatchObject({ from: "executioner", to: "jester", night: 1 });
    expect(playerView(s, e2).card.roleId).toBe("executioner"); // still dawn
    E.startDay(s);
    expect(playerView(s, e2).roleNews[0]).toMatchObject({ from: "Executioner", to: "Jester" });
  });

  test("a Drunk is never told they are the Drunk", () => {
    const g = game(["villager", "doctor", "godfather", "villager", "villager"]);
    let s = g.s; const { by } = g;
    s = E.resolveNight(s); E.startDay(s);
    const p = s.players.find((q: any) => q.name === "Asha");
    E.manualSetRole(s, p.id, "drunk");
    const rec = s.roleNews.find((r: any) => r.pid === p.id);
    expect(rec.text).not.toMatch(/Drunk/);
    const v = playerView(s, p);
    expect(v.roleNews[0].to).not.toBe("Drunk");
    expect(v.roleNews[0].to).toBe(E.getRole(s, p.meta.fake).name);
    expect(v.card.roleName).toBe(v.roleNews[0].to);
    expect(by).toBeTruthy();
  });

  test("older saved games without role news still work", () => {
    const g = game(["villager", "doctor", "godfather", "villager", "villager"]);
    const s = g.s; delete s.roleNews;
    expect(playerView(s, s.players[0]).roleNews).toEqual([]);
  });
});
