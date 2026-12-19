// A made-up 20-player game for building and reviewing the night of the game on the TV and phones (feature 2).
// tests/fixtures/scene-20.json is an ended game, saved from the engine; load it in the Game Master's app with Import save.
//   Night 1: the Mafia kill Sara.
//   Night 2, the night of the game: the Doctor saves Dev from the Mafia, the Consort blocks the Vigilante's shot, the
//     Bodyguard dies saving Vik and takes the Serial Killer down too, and the Veteran shoots the Lookout who watched them.
//   Night 3: the Mafia kill Ann Lee and the Vigilante shoots Bo. Then the Game Master ends the game.
// The tests below also hold the scene's shape steady: a change here is a change for every screen that draws it.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect } from "vitest";
import { readFileSync } from "node:fs";
import E from "@/lib/engine/engine";
import { publicView } from "@/lib/client/online";
import { A } from "@/lib/client/store";
import * as host from "@/lib/client/actions";

const text = readFileSync("tests/fixtures/scene-20.json", "utf8");
const load = () => JSON.parse(text);
const keys = (o: any) => Object.keys(o).sort();

describe("the 20-player test game", () => {
  test("is an ended game of 20 players whose night of the game is Night 2", () => {
    const s = load();
    expect(s.players).toHaveLength(20);
    expect(s.phase).toBe("ended");
    expect(E.sceneNights(s)).toEqual([1, 2, 3]);
    expect(E.bestNight(s)).toBe(2);
  });

  test("its night of the game has a blocked action, saves and several deaths", () => {
    const s = load(), sc = E.nightScene(s, 2)!;
    const outcomes = sc.beats.flatMap((b: any) => b.effects.map((e: any) => e.outcome));
    expect(outcomes).toContain("blocked");
    expect(outcomes.filter((o: string) => o === "saved").length).toBeGreaterThanOrEqual(2);
    expect(sc.dawn).toHaveLength(3);
    expect(sc.seats.filter((x: any) => !x.alive).map((x: any) => x.name)).toEqual(["Sara"]);
    expect(sc.seats.filter((x: any) => x.name.startsWith("Ann")).map((x: any) => x.short)).toEqual(["Ann L", "Ann R"]);
  });

  test("the scene keeps its shape: the fields every screen reads, and nothing else", () => {
    const s = load(), sc = E.nightScene(s, 2)!, small = E.compactScene(sc);
    const ids = new Set(s.players.map((p: any) => p.id));
    for (const x of [sc, small]) {
      expect(keys(x)).toEqual(x === small ? ["beats", "compact", "dawn", "night", "seats"] : ["beats", "dawn", "night", "seats"]);
      for (const seat of x.seats) expect(keys(seat)).toEqual(["alive", "id", "name", "roleId", "short"]);
      for (const b of x.beats) {
        expect(keys(b)).toEqual(["caption", "effects", "from", "kind", "to"]);
        for (const e of b.effects) {
          expect(keys(e)).toEqual(["id", "outcome"]);
          expect(["done", "blocked", "saved", "died", "failed"]).toContain(e.outcome);
        }
      }
      for (const d of x.dawn) expect(keys(d)).toEqual(["caption", "id", "outcome"]);
      // captions name players only by id, in braces
      for (const c of [...x.beats.map((b: any) => b.caption), ...x.dawn.map((d: any) => d.caption)]) {
        for (const [, pid] of c.matchAll(/\{([^}]+)\}/g)) expect(ids.has(pid)).toBe(true);
        for (const p of s.players) expect(c).not.toMatch(new RegExp(`\\b${p.name}\\b`));
      }
    }
  });

  test("reaches the room whole, and still does after Import save", () => {
    const s = load();
    expect(publicView(s).result.scene).toEqual(E.nightScene(s, 2));
    expect(host.importSave(text)).toBe(true);
    expect(publicView(A.s).result.scene).toEqual(E.nightScene(load(), 2));
  });
});
