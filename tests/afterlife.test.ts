// The afterlife: once a player's death has been announced, their phone lets them guess who the Mafia are and who wins.
// The room holds the guesses; when the game ends the Game Master's phone closes them and the engine scores them:
// +1 for each Mafia member named, -1 for each wrong name, +2 for the right winner. The best score earns "Sixth sense".
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, test } from "vitest";
import E from "@/lib/engine/engine";
import type { AfterlifeGuess } from "@/lib/engine/engine";
import { migrate } from "@/lib/client/store";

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
const ids = (s: any, ...names: string[]) => names.map(n => id(s, n));
const kill = (s: any, name: string) => E.manualKill(s, id(s, name));
const win = (s: any, faction: string) => E.endGame(s, { status: "over", faction, reason: "Test", winners: [] });
const guess = (s: any, name: string, mafia: string[], winner: AfterlifeGuess["winner"], at = 1000, life = 1): AfterlifeGuess =>
  ({ seat: id(s, name), life, mafia: mafia.map(n => id(s, n)), winner, rev: 1, at });

// Aman and Riya are the Mafia; Kabir is the Serial Killer; the rest are Town.
const TEN = ["godfather", "mafia", "serialkiller", "doctor", "police", "villager", "villager", "villager", "villager", "villager"];

describe("lives", () => {
  test("a player's life counts their deaths, so a revival and a second death start a new life", () => {
    const s = game(TEN);
    expect(E.afterlifeLife(s, id(s, "Omar"))).toBe(0);
    kill(s, "Omar");
    expect(E.afterlifeLife(s, id(s, "Omar"))).toBe(1);
    E.manualRevive(s, id(s, "Omar"));
    expect(E.afterlifeLife(s, id(s, "Omar"))).toBe(1);
    kill(s, "Omar");
    expect(E.afterlifeLife(s, id(s, "Omar"))).toBe(2);
  });
});

describe("who has been shown the Mafia team", () => {
  test("a Mafia role dealt knowing the team, but not Town, the Silent Mafia or a sleeping Sleeper", () => {
    const s = game(["godfather", "mafia", "silentmafia", "sleeper", "villager", "doctor", "police", "villager", "villager", "villager"]);
    expect(ids(s, "Aman", "Riya", "Kabir", "Dev", "Isha").map(x => E.knewMafia(s, x))).toEqual([true, true, false, false, false]);
  });

  test("a Sleeper who woke up has been shown the team once the night's results are out", () => {
    const s = game(["godfather", "mafia", "sleeper", "villager", "doctor", "police", "villager", "villager", "villager", "villager"]);
    s.actions.push({ key: id(s, "Kabir"), actor: id(s, "Kabir"), ab: "seek", targets: [id(s, "Aman")], opts: {} });
    const t = E.resolveNight(s);
    expect(t.players.find((p: any) => p.name === "Kabir")!.meta.awake).toBe(1);
    expect(E.knewMafia(t, id(t, "Kabir"))).toBe(false); // dawn: the result hasn't reached the phone
    E.startDay(t);
    expect(E.knewMafia(t, id(t, "Kabir"))).toBe(true);
  });

  test("a role changed into a Mafia role counts, and still counts after changing away", () => {
    const s = game(TEN);
    expect(E.knewMafia(s, id(s, "Omar"))).toBe(false);
    E.startDay(s);
    E.manualSetRole(s, id(s, "Omar"), "mafia");
    expect(E.knewMafia(s, id(s, "Omar"))).toBe(true);
    E.manualSetRole(s, id(s, "Omar"), "villager");
    expect(E.knewMafia(s, id(s, "Omar"))).toBe(true);
  });

  test("a night's role change counts only once it has reached the phone, even after an earlier change", () => {
    const s = game(TEN);
    E.startDay(s);
    E.manualSetRole(s, id(s, "Omar"), "amnesiac"); // told at once
    kill(s, "Riya"); // a dead Mafia member to remember
    E.endDay(s);
    s.actions.push({ key: id(s, "Omar"), actor: id(s, "Omar"), ab: "remember", targets: [id(s, "Riya")], opts: {} });
    const t = E.resolveNight(s);
    expect(t.players.find((p: any) => p.name === "Omar")!.team).toBe("mafia");
    expect(E.knewMafia(t, id(t, "Omar"))).toBe(false); // dawn: the new card hasn't reached the phone
    E.startDay(t);
    expect(E.knewMafia(t, id(t, "Omar"))).toBe(true);
  });

  test("a Mafia player changed into a Town role still knew the team", () => {
    const s = game(TEN);
    E.startDay(s);
    E.manualSetRole(s, id(s, "Riya"), "villager");
    expect(E.knewMafia(s, id(s, "Riya"))).toBe(true);
  });
});

describe("scoring", () => {
  test("+1 for each Mafia member named, -1 for each wrong name, +2 for the right winner", () => {
    const s = game(TEN);
    kill(s, "Omar"); kill(s, "Pia");
    win(s, "town");
    expect(E.afterlifeScores(s, [guess(s, "Omar", ["Aman", "Dev"], "town", 10), guess(s, "Pia", ["Aman", "Riya"], "mafia", 20)])).toEqual({
      [id(s, "Omar")]: { score: 2, at: 10 },
      [id(s, "Pia")]: { score: 2, at: 20 },
    });
  });

  test("a score can be below zero", () => {
    const s = game(TEN);
    kill(s, "Omar"); win(s, "mafia");
    expect(E.afterlifeScores(s, [guess(s, "Omar", ["Dev", "Isha"], "town")])[id(s, "Omar")].score).toBe(-2);
  });

  test("a draw, a solo win and a Cult win all count as Someone else", () => {
    for (const faction of ["draw", "solo:serialkiller", "cult", "vampire"]) {
      const s = game(TEN);
      kill(s, "Omar"); win(s, faction);
      expect(E.afterlifeScores(s, [guess(s, "Omar", [], "other")])[id(s, "Omar")].score).toBe(2);
      expect(E.afterlifeScores(s, [guess(s, "Omar", [], "town")])[id(s, "Omar")].score).toBe(0);
    }
  });

  test("a game the Game Master ends before anyone wins has no scores", () => {
    const s = game(TEN);
    kill(s, "Omar");
    E.endGame(s);
    expect(s.result.forced).toBe(true);
    expect(E.afterlifeScores(s, [guess(s, "Omar", ["Aman"], "other")])).toEqual({});
  });

  test("no scores before the end, or with the rule off", () => {
    const s = game(TEN);
    kill(s, "Omar");
    expect(E.afterlifeScores(s, [guess(s, "Omar", ["Aman"], "town")])).toEqual({});
    win(s, "town");
    s.config.afterlife = false;
    expect(E.afterlifeScores(s, [guess(s, "Omar", ["Aman"], "town")])).toEqual({});
  });

  test("a player who guessed nothing has no score", () => {
    const s = game(TEN);
    kill(s, "Omar"); win(s, "town");
    expect(E.afterlifeScores(s, [guess(s, "Omar", [], null)])).toEqual({});
  });

  test("the Mafia means the team when the game ended", () => {
    const s = game(TEN);
    kill(s, "Omar");
    E.startDay(s);
    E.manualSetRole(s, id(s, "Dev"), "mafia"); // the Doctor joins the Mafia
    win(s, "mafia");
    expect(E.afterlifeScores(s, [guess(s, "Omar", ["Dev"], null)])[id(s, "Omar")].score).toBe(1);
  });

  test("only the last life counts, and a living player has no score", () => {
    const s = game(TEN);
    kill(s, "Omar");
    const first = guess(s, "Omar", ["Aman", "Riya"], "town", 10, 1);
    E.manualRevive(s, id(s, "Omar"));
    win(s, "town");
    expect(E.afterlifeScores(s, [first])).toEqual({}); // alive at the end
    s.phase = "day"; s.result = null;
    kill(s, "Omar");
    win(s, "town");
    const second = guess(s, "Omar", ["Dev"], null, 30, 2);
    expect(E.afterlifeScores(s, [first, second])).toEqual({ [id(s, "Omar")]: { score: -1, at: 30 } });
  });

  test("a player who knew the Mafia only scores the winner, and names that aren't players are ignored", () => {
    const s = game(TEN);
    kill(s, "Riya"); kill(s, "Omar");
    win(s, "town");
    const g = guess(s, "Omar", ["Aman"], "town");
    g.mafia.push("nobody", id(s, "Omar"), id(s, "Aman"));
    expect(E.afterlifeScores(s, [guess(s, "Riya", ["Aman"], "town"), g])).toEqual({
      [id(s, "Riya")]: { score: 2, at: 1000 },
      [id(s, "Omar")]: { score: 3, at: 1000 },
    });
  });

  test("guesses from seats that aren't in the game are ignored", () => {
    const s = game(TEN);
    kill(s, "Omar"); win(s, "town");
    expect(E.afterlifeScores(s, [{ seat: "gone", life: 1, mafia: [], winner: "town", rev: 1, at: 1 }])).toEqual({});
  });
});

describe("the Sixth sense award", () => {
  function scored(scores: Record<string, [number, number]>) {
    const s = game(TEN);
    for (const name of Object.keys(scores)) kill(s, name);
    win(s, "town");
    s.afterlife = { scores: Object.fromEntries(Object.entries(scores).map(([n, [score, at]]) => [id(s, n), { score, at }])) };
    return s;
  }
  const sixth = (s: any) => E.awards(s).find((a: any) => a.id === "sixth");

  test("goes to the best score, right after the MVP", () => {
    const s = scored({ Omar: [3, 50], Pia: [2, 10] });
    const list = E.awards(s);
    expect(list[0].id).toBe("mvp");
    expect(list[1]).toEqual({ id: "sixth", title: "Sixth sense", ids: [id(s, "Omar")], names: ["Omar"], why: "3 points from the afterlife" });
  });

  test("needs a score of 1 or more", () => {
    expect(sixth(scored({ Omar: [0, 10], Pia: [-2, 5] }))).toBeUndefined();
    expect(sixth(scored({ Omar: [1, 10] }))!.why).toBe("1 point from the afterlife");
  });

  test("a tie goes to whoever settled their guesses first, then is shared up to three names", () => {
    expect(sixth(scored({ Omar: [3, 50], Pia: [3, 20], Ravi: [3, 90] }))!.names).toEqual(["Pia"]);
    expect(sixth(scored({ Omar: [3, 20], Pia: [3, 20], Ravi: [3, 90] }))!.names).toEqual(["Omar", "Pia"]);
    expect(sixth(scored({ Omar: [2, 5], Pia: [2, 5], Ravi: [2, 5], Sara: [2, 5] }))).toBeUndefined();
  });

  test("like the MVP, it doesn't stop its winner getting another award, and the list still holds five", () => {
    const s = scored({ Omar: [4, 10] });
    const [a, b, c, d, , , omar] = s.players.map((p: any) => p.id);
    s.reports[1] = { visits: [], messages: [], saves: [{ target: omar, by: d }, { target: b, by: c }] };
    for (let i = 0; i < 3; i++) s.votes.push({ day: 1, votes: { [d]: a, [c]: a, [omar]: b } });
    const list = E.awards(s);
    expect(list).toHaveLength(5);
    expect(list.map((x: any) => x.id).slice(0, 2)).toEqual(["mvp", "sixth"]);
    expect(list.filter((x: any) => x.ids.includes(omar)).map((x: any) => x.id)).toContain("survived");
  });

  test("no award in a forced end, and none without closed guesses", () => {
    const s = scored({ Omar: [3, 10] });
    s.result.forced = true;
    expect(E.awards(s)).toEqual([]);
    const t = game(TEN); kill(t, "Omar"); win(t, "town");
    expect(sixth(t)).toBeUndefined();
  });
});

describe("the rule", () => {
  test("Afterlife guesses is on in new games and in games saved before it, and stays off once turned off", () => {
    expect(E.newGame().config.afterlife).toBe(true);
    const s: any = E.newGame();
    delete s.config.afterlife;
    migrate(s);
    expect(s.config.afterlife).toBe(true);
    s.config.afterlife = false;
    migrate(s);
    expect(s.config.afterlife).toBe(false);
  });
});

describe("a rematch", () => {
  test("starts with a new game id and none of the last game's scores", () => {
    const s = game(TEN);
    kill(s, "Omar"); win(s, "town");
    s.afterlife = { scores: E.afterlifeScores(s, [guess(s, "Omar", ["Aman"], "town")]) };
    expect(E.awards(s).map((a: any) => a.id)).toContain("sixth");
    for (const mode of ["same", "reshuffle", "setup"] as const) {
      const next: any = E.restartGame(s, mode);
      expect(next.id).not.toBe(s.id);
      expect(next.afterlife).toBeUndefined();
    }
  });
});
