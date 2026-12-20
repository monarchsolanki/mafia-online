import { expect, test } from "vitest";
import E, { type Game } from "@/lib/engine/engine";

function night(role = "villager") {
  const s = E.newGame();
  s.config.wills = true;
  ["godfather", "janitor", role, "villager", "villager", "villager", "villager", "villager"]
    .forEach((r, i) => E.setRole(s, E.addPlayer(s, "Player " + i), r));
  E.startGame(s);
  return s;
}

function attack(s: Game, clean = false) {
  const [killer, janitor, victim] = s.players;
  E.setAction(s, { key: "mafia", actor: killer.id, ab: "factionKill", targets: [victim.id], opts: {} });
  if (clean) E.setAction(s, { key: janitor.id, actor: janitor.id, ab: "clean", targets: [victim.id], opts: {} });
  return E.resolveNight(s);
}

test("wills are off by default and absent from older games and setup", () => {
  const s = E.newGame();
  expect(s.config.wills).toBe(false);
  const p = E.addPlayer(s, "Omar");
  s.config.wills = true;
  expect(E.willView(s, p.id)).toBeNull();
  const old = night();
  delete old.config.wills;
  expect(E.willView(old, old.players[2].id)).toBeNull();
  expect(E.pendingWills(E.startDay(attack(old)))).toEqual([]);
});

test("the victim can still edit through dawn. Only Show attaches text to the announced death", () => {
  const s = night();
  const seat = s.players[2].id;
  const key = { game: s.id, seat, life: 0 };
  const view = E.willView(s, seat);
  expect(view).toEqual({ game: s.id, life: 0, open: true, max: 300 });
  const dawn = attack(s);
  expect(dawn.players[2].alive).toBe(false);
  expect(E.willView(dawn, seat)).toEqual(view);
  expect(E.pendingWills(dawn)).toEqual([]);
  expect(E.decideWill(dawn, key, "premature")).toBe(false);
  E.startDay(dawn);
  expect(E.willView(dawn, seat)).toBeNull();
  expect(E.pendingWills(dawn)).toEqual([key]);
  expect(E.shownWills(dawn)).toEqual([]);
  expect(E.decideWill(dawn, { ...key, game: "old" }, "stale")).toBe(false);
  expect(E.decideWill(dawn, { ...key, life: 1 }, "stale")).toBe(false);
  expect(JSON.stringify(dawn)).not.toMatch(/premature|"stale"/);
  const body = "  Asha\n<look here> 🎭  ";
  expect(E.decideWill(dawn, key, body)).toBe(true);
  expect(E.shownWills(dawn)).toEqual([{ seat, life: 0, ph: "N1", body }]);
  expect(E.decideWill(dawn, key, "replacement")).toBe(false);
  expect(E.pendingWills(dawn)).toEqual([]);
  expect(JSON.stringify(dawn.reports)).not.toContain("Asha");
  expect(E.shownWills(E.restartGame(dawn, "setup"))).toEqual([]);
});

test("a Janitor's victim stays editable until day, then never produces a host request or a public will", () => {
  const game = night();
  const seat = game.players[2].id;
  const s = attack(game, true);
  expect(s.deaths[0]).toMatchObject({ id: seat, cleaned: true });
  expect(E.willView(s, seat)).toEqual(E.willView(game, seat));
  E.startDay(s);
  for (const phase of ["day", "ended"]) {
    if (phase === "ended") E.endGame(s);
    expect(E.pendingWills(s)).toEqual([]);
    expect(E.decideWill(s, { game: s.id, seat, life: 0 }, "private")).toBe(false);
    expect(E.shownWills(s)).toEqual([]);
    expect(JSON.stringify(s)).not.toContain("private");
  }
});

test("heartbreak and a Hunter's shot each have a separate decision, including when a will is absent or hidden", () => {
  const game = night("hunter");
  const [, , hunter, lover, target] = game.players;
  hunter.fx.lover = lover.id;
  const s = attack(game);
  E.resolvePrompt(s, s.pending[0].id, target.id);
  expect(E.pendingWills(s)).toEqual([]);
  expect(E.willView(s, target.id)?.life).toBe(0);
  E.startDay(s);
  const pending = E.pendingWills(s);
  expect(pending.map(k => k.seat)).toEqual([hunter.id, lover.id, target.id]);
  expect(E.decideWill(s, pending[0], null)).toBe(true);
  expect(E.decideWill(s, pending[1], null)).toBe(true);
  expect(E.decideWill(s, pending[0], "reopened")).toBe(false);
  expect(E.pendingWills(E.clone(s))).toEqual([pending[2]]);
  expect(E.decideWill(s, pending[2], "Only this one")).toBe(true);
  expect(E.shownWills(s)).toEqual([{ seat: target.id, life: 0, ph: "D1", body: "Only this one" }]);
});

test("a cleaned first death counts toward the next life without releasing that first will", () => {
  const s = E.startDay(attack(night(), true));
  const seat = s.players[2].id;
  E.manualRevive(s, seat);
  expect(E.willView(s, seat)?.life).toBe(1);
  E.quickExecute(s, seat);
  expect(E.pendingWills(s)).toEqual([{ game: s.id, seat, life: 1 }]);
  expect(E.decideWill(s, { game: s.id, seat, life: 0 }, "First")).toBe(false);
  expect(E.decideWill(s, { game: s.id, seat, life: 1 }, "Second")).toBe(true);
  expect(E.shownWills(s)).toEqual([{ seat, life: 1, ph: "D1", body: "Second" }]);
});

test("a spared Prince has no will. A winning Jester still gets one, and living players never do", () => {
  for (const role of ["prince", "jester"]) {
    const s = E.startDay(night(role));
    const seat = s.players[2].id;
    E.quickExecute(s, seat);
    if (role === "prince") {
      expect(s.dayState?.result.spared).toBe(true);
      expect(E.pendingWills(s)).toEqual([]);
      expect(E.willView(s, seat)?.open).toBe(true);
    } else {
      expect(s.phase).toBe("ended");
      const key = { game: s.id, seat, life: 0 };
      expect(E.pendingWills(s)).toEqual([key]);
      expect(E.decideWill(s, key, "Surprise")).toBe(true);
      const living = s.players[3].id;
      expect(E.willView(s, living)).toBeNull();
      expect(E.decideWill(s, { ...key, seat: living }, "alive")).toBe(false);
      expect(E.shownWills(s)).toHaveLength(1);
    }
  }
});

test("undo restores the editor, revival starts a fresh life and earlier decisions stay with their deaths", () => {
  const s = E.startDay(night());
  const seat = s.players[2].id;
  const before = JSON.stringify(s);
  E.quickExecute(s, seat);
  const key = E.pendingWills(s)[0];
  E.decideWill(s, key, "First");
  const undone = JSON.parse(before);
  expect(E.shownWills(undone)).toEqual([]);
  expect(E.willView(undone, seat)?.life).toBe(0);
  expect(E.decideWill(undone, key, "late")).toBe(false);
  E.manualRevive(s, seat);
  expect(E.willView(s, seat)?.life).toBe(1);
  E.manualKill(s, seat);
  expect(E.pendingWills(s)).toEqual([{ ...key, life: 1 }]);
  expect(E.decideWill(s, key, "late")).toBe(false);
  expect(E.decideWill(s, { ...key, life: 1 }, "Second")).toBe(true);
  expect(E.shownWills(s).map(w => [w.life, w.body])).toEqual([[0, "First"], [1, "Second"]]);
});

test("a host can show up to 300 Unicode code points, preserving whitespace and line breaks", () => {
  const s = E.startDay(attack(night()));
  const key = E.pendingWills(s)[0];
  const body = "  रात\n" + "🎭".repeat(294);
  expect([...body]).toHaveLength(300);
  expect(E.decideWill(s, key, body + "日")).toBe(false);
  expect(E.decideWill(s, key, "   ")).toBe(false);
  expect(E.decideWill(s, key, body)).toBe(true);
  expect(E.shownWills(s)[0].body).toBe(body);
});
