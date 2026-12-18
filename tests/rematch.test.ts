// "Rematch" on the end screen: same players and role list, a fresh game with a new deal, and everyone sees their new role.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect } from "vitest";
import Engine from "@/lib/engine/engine";
import { A, undo } from "@/lib/client/store";
import * as act from "@/lib/client/actions";

const E: any = Engine;
const NAMES = ["Aman", "Riya", "Kabir", "Dev", "Isha", "Neha", "Arjun"];
const POOL = { godfather: 1, mafia: 1, doctor: 1, police: 1, villager: 3 };

/** A finished game: roles dealt, a night and a day played, someone executed, the game ended. */
function finished(handPick = false) {
  let s: any = E.newGame(); NAMES.forEach(n => E.addPlayer(s, n));
  if (handPick) Object.assign(s.players[0], { roleId: "godfather", lock: true });
  s.setup.pool = { ...POOL }; E.assignRoles(s); s.setup.dealt = true; s.setup.revealed = true;
  E.startGame(s); s = E.resolveNight(s); E.startDay(s);
  E.quickExecute(s, s.players.find((p: any) => p.roleId === "villager").id);
  E.endGame(s); expect(s.phase).toBe("ended");
  return s;
}
function rematch() { act.rematch(); (A.ui.sheet as any).onOk(); }

describe("Rematch", () => {
  test("starts a fresh game: everyone alive, nothing carried over, the same players and role list", () => {
    const old = finished(); A.s = old;
    rematch();
    const s: any = A.s;
    expect(s.id).not.toBe(old.id); // its own game, so the last game's result stays in the group's history
    expect(s.players.map((p: any) => p.name)).toEqual(NAMES);
    expect(s.players.every((p: any) => p.alive)).toBe(true);
    expect(s.result).toBeFalsy();
    expect(s.deaths).toEqual([]);
    expect(s.votes).toEqual([]);
    expect(s.setup.pool).toEqual(POOL);
    expect(s.players.map((p: any) => p.roleId).sort()).toEqual(old.initialRoles.map((r: any) => r.roleId).sort());
  });

  test("deals new roles, and goes to the reveal so everyone can see their new card", () => {
    let changed = false;
    for (let i = 0; i < 25 && !changed; i++) {
      const old = finished(); A.s = old;
      rematch();
      changed = A.s.players.some((p: any, j: number) => p.roleId !== old.initialRoles[j].roleId);
      expect(A.s.phase).toBe("setup");
      expect(A.s.setup.dealt).toBe(true);
      expect(A.s.setup.revealed).toBe(false);
      expect(A.ui.setupStep).toBe(4);
    }
    expect(changed).toBe(true);
  });

  test("a publicly revealed hand-picked Godfather can draw any seat's card on rematch", () => {
    E.setRng(E.seeded(1921));
    try {
      const old = finished(true);
      expect(old.players[0]).toMatchObject({ roleId: "godfather", lock: true });
      const unlocked = E.clone(old);
      unlocked.players[0].lock = false;
      const drawn = new Set();
      const draw = (game: typeof old, seed: number) => {
        E.setRng(E.seeded(seed));
        A.s = game;
        rematch();
        return A.s.players.map(p => p.roleId);
      };
      for (let i = 0; i < 200; i++) {
        const seed = (i + 1) * 7919;
        const baseline = draw(unlocked, seed);
        const roles = draw(old, seed);
        expect(roles).toEqual(baseline);
        drawn.add(roles[0]);
      }
      expect(drawn).toEqual(new Set(Object.keys(POOL)));
      expect(A.s.players[0].lock).toBe(false);
    } finally {
      E.setRng(null);
    }
  });

  test("can be undone back to the finished game", () => {
    const old = finished(); A.s = old; A.hist = [];
    rematch(); undo();
    expect(A.s.id).toBe(old.id);
    expect(A.s.phase).toBe("ended");
  });
});
