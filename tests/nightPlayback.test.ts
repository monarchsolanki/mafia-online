import { readFileSync } from "node:fs";
import { publicView } from "@/lib/client/online";
import E, { type Game, type NightScene } from "@/lib/engine/engine";
import { expect, test } from "vitest";
import { applyControl, startClock, tick } from "@/lib/client/replayClock";
import { captionFor, frameAt, nightMs, ring } from "@/lib/client/nightPlayback";

const fixture: Game = JSON.parse(readFileSync("tests/fixtures/scene-20.json", "utf8"));
const scene: NightScene = {
  night: 2,
  seats: ["Ann", "Anna", "Ann", "{p0}", "Isha"].map((name, i) =>
    ({ id: "p" + i, name, short: "S" + i, roleId: "doctor", alive: i !== 4 })),
  beats: [
    { kind: "rampage", from: ["p0"], to: ["p1"], effects: [{ id: "p1", outcome: "saved" }, { id: "p2", outcome: "died" }], caption: "{p0} rampaged at {p1}’s house" },
    { kind: "ignite", from: ["p3"], to: [], effects: [{ id: "p3", outcome: "done" }], caption: "{p3} ignited the town" },
  ],
  dawn: [{ id: "p2", outcome: "died", caption: "{p2} died" }],
};
const steps = [{ key: "N1", label: "Night 1", lines: [] }];
const command = (rev: number, playing = true, done = false, shift = 0) => ({ rev, playing, done, shift });
const start = () => startClock(command(0), 0, 1200, scene);

test("captions use exact seat IDs, once, including names containing braces", () => {
  const text = "{p0}, {p1}, {p2}, {p3} and {missing}";
  expect(captionFor(scene, text)).toBe("Ann, Anna, Ann, {p0} and someone");
  expect(captionFor(scene, text, true)).toBe("Seat 1, Seat 2, Seat 3, Seat 4 and someone");
});

test("the night lasts 20–40 seconds, and the final still includes the last death", () => {
  expect(nightMs(scene)).toBe(20_000);
  expect(nightMs({ ...scene, beats: Array(50).fill(scene.beats[0]) })).toBe(40_000);
  expect(frameAt(scene, 0).dead).toEqual(new Set(["p4"]));
  const end = frameAt(scene, nightMs(scene));
  expect(end.caption).toBe("Ann died");
  expect(end.dead).toEqual(new Set(["p2", "p4"]));
  expect(frameAt({ ...scene, dawn: [], beats: [] }, 40_000).caption).toBe("Everyone survived.");
});

test("a rampage can save one and kill another, and a blocked action never kills", () => {
  const atImpact = frameAt(scene, 8000);
  expect(atImpact.beat?.kind).toBe("rampage");
  expect(atImpact.dead).toEqual(new Set(["p2", "p4"]));
  expect(frameAt(scene, 12_000).beat?.kind).toBe("ignite");
  expect(frameAt(scene, 12_000).dead.has("p2")).toBe(true);
  const blocked = { ...scene.beats[0], effects: [{ id: "p1", outcome: "blocked" as const }] };
  expect(frameAt({ ...scene, beats: [blocked] }, 10_000).dead).toEqual(new Set(["p4"]));
});

test("reduced motion uses a complete still for each beat, without interpolating", () => {
  const still = frameAt(scene, 3300, true);
  expect(still.beat?.kind).toBe("rampage");
  expect(still).toEqual(frameAt(scene, 4800, true));
  expect(still.dead.has("p2")).toBe(true);
});

test("cards and awards finish before the night, then replay or final if trimmed", () => {
  expect(tick(start(), steps, 1199).stage).toBe("intro");
  const playing = tick(start(), steps, 1200);
  expect(playing.stage).toBe("scene");
  expect(tick(playing, steps, 21_199)).toBe(playing);
  expect(tick(playing, steps, 21_200)).toMatchObject({ stage: "replay", pos: 0, stepAt: 21_200 });
  expect(tick(playing, [], 21_200).stage).toBe("final");
  expect(tick(startClock(undefined, 0, 0, null), steps, 0).stage).toBe("replay");
});

test("Back or Next during the reveal can't skip the scene when the replay was trimmed away", () => {
  for (const shift of [-1, 1]) {
    const moved = applyControl(start(), command(1, true, false, shift), [], 400);
    expect(moved.stage).toBe("intro");
    const night = tick(moved, [], 1200);
    expect(night.stage).toBe("scene");
    expect(tick(night, [], 21_200).stage).toBe("final");
  }
});

test("the accessible caption includes saves and collateral deaths without a check's private answer", () => {
  const night = E.nightScene(fixture, 2)!;
  const guard = frameAt(night, 13_000);
  expect(guard.announcement).toBe("Pia guarded Vik. Vik was saved.");
  expect(frameAt(night, 22_500).announcement).toBe("Omar attacked Vik. Vik was saved. Pia died. Omar died.");
  expect(frameAt(night, 13_000, true, true).announcement).not.toMatch(/Pia|Vik|Omar/);
  const check = frameAt(night, 27_000);
  expect(check.announcement).toBe("Dev checked Neha");
});

test("Omar and Wen finish their actions before the counterattacks kill them", () => {
  const sc = E.nightScene(fixture, 2)!;
  const original = structuredClone(sc);
  const id = (name: string) => sc.seats.find(s => s.name === name)!.id;
  for (const [name, before, during, after] of [
    ["Omar", 13_900, 20_500, 22_500], ["Wen", 5200, 23_000, 25_000],
  ] as const) {
    expect(frameAt(sc, before).dead.has(id(name))).toBe(false);
    expect(frameAt(sc, before, true).announcement).not.toContain(name + " died");
    expect(frameAt(sc, during).beat.from).toContain(id(name));
    expect(frameAt(sc, during).dead.has(id(name))).toBe(false);
    expect(frameAt(sc, after).dead.has(id(name))).toBe(true);
    expect(frameAt(sc, after, true).announcement).toContain(name + " died");
  }
  expect(sc).toEqual(original);
});

test("pause preserves the elapsed scene time, skip is sticky, and a new night plays once after final", () => {
  const running = tick(start(), steps, 1200);
  const paused = applyControl(running, command(1, false), steps, 3500, scene);
  expect(paused.heldMs).toBe(2300);
  expect(tick(paused, steps, 31_000)).toBe(paused);
  const resumed = applyControl(paused, command(2), steps, 31_000, scene);
  expect(resumed.stepAt).toBe(28_700);
  const final = applyControl(resumed, command(3, true, true), steps, 32_000, scene);
  expect(final.stage).toBe("final");
  const other = { ...scene, night: 1, compact: true as const };
  const again = applyControl(final, command(4), steps, 33_000, other);
  expect(again).toMatchObject({ stage: "scene", stepAt: 33_000, scene: other });
  expect(applyControl(again, command(4), steps, 34_000, other)).toBe(again);
  expect(applyControl(again, command(3), steps, 34_000, scene)).toBe(again);
  const ended = tick(again, steps, 53_000);
  expect(ended.stage).toBe("final");
  expect(applyControl(ended, command(5), steps, 53_001, other).stage).toBe("final");
});

test("night selection during the intro keeps the flips, and reconnect ignores old taps", () => {
  const other = { ...scene, night: 3 };
  const selected = applyControl(start(), command(1), steps, 600, other);
  expect(selected.stage).toBe("intro");
  expect(tick(selected, [], 1200)).toMatchObject({ stage: "scene", scene: other });
  const rejoin = startClock(command(7, false, false, 5), 0, 0, scene);
  const held = tick(rejoin, steps, 0);
  expect(held).toMatchObject({ stage: "scene", playing: false, heldMs: 0 });
  expect(applyControl(held, command(8, false, false, 6), steps, 100, scene)).toMatchObject({ stage: "replay", pos: 0 });
  expect(startClock(command(9, true, true), 0, 0, scene).stage).toBe("final");
});

test("the phone table keeps all seats inside the circle without overlapping", () => {
  for (const count of [5, 15, 20, 40]) {
    const { radius, points } = ring(count);
    expect(points).toHaveLength(count);
    for (const p of points) {
      expect(Math.hypot(p.x, p.y) + radius).toBeLessThan(360);
      for (const q of points) if (q !== p) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(2 * radius);
    }
  }
});

test("the frame can present dawn without any playable actions, including multiple deaths", () => {
  const quiet: NightScene = { ...scene, beats: [], dawn: [...scene.dawn, { id: "p1", outcome: "died", caption: "{p1} died" }] };
  expect(frameAt(quiet, 4000).caption).toBe("Ann died");
  expect(frameAt(quiet, 20_000).caption).toBe("Anna died");
});

test("all later beats see a revived player as alive", () => {
  const revive: NightScene["beats"][number] = { kind: "revive", from: ["p0"], to: ["p4"], caption: "{p0} revived {p4}", effects: [{ id: "p4", outcome: "done" }] };
  const night = { ...scene, beats: [revive, scene.beats[0]] };
  expect(frameAt(night, 0).dead.has("p4")).toBe(true);
  expect(frameAt(night, 12_000).dead.has("p4")).toBe(false);
});

test("a death stays in the first life when the player acts after a revival", () => {
  const night: NightScene = { ...scene, dawn: [], beats: [
    scene.beats[0],
    { kind: "revive", from: ["p0"], to: ["p2"], caption: "{p0} revived {p2}", effects: [{ id: "p2", outcome: "done" }] },
    { ...scene.beats[1], from: ["p2"] },
  ] };
  expect(frameAt(night, 4000, true).dead.has("p2")).toBe(true);
  expect(frameAt(night, 9000, true).dead.has("p2")).toBe(false);
  expect(frameAt(night, 14_000, true).dead.has("p2")).toBe(false);
});

test("a new selection interrupts a replay then resumes it, and a missing scene can’t trap the TV", () => {
  const replay = tick(tick(start(), steps, 1200), steps, 21_200);
  const other = { ...scene, night: 1 };
  const selected = applyControl(replay, command(1), steps, 22_000, other);
  expect(selected.stage).toBe("scene");
  expect(tick(selected, steps, 42_000)).toMatchObject({ stage: "replay", pos: 0 });
  expect(applyControl(selected, command(2), [], 23_000, null).stage).toBe("final");
});

test("the 20-seat fixture plays every beat in order, then all three dawn outcomes", () => {
  const sc = E.nightScene(fixture, 2)!;
  const seen = new Set<number>(), dawn = new Set<string>();
  const compact = E.compactScene(sc);
  for (let t = 0; t <= nightMs(sc); t += 200) {
    const frame = frameAt(sc, t);
    expect(frame.dead).toEqual(frameAt(compact, t).dead);
    if (frame.beat) seen.add(frame.index);
    if (frame.dawn && frame.victim) dawn.add(frame.victim);
  }
  expect([...seen]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect([...dawn]).toEqual(sc.dawn.map(d => d.id));
  expect(dawn.size).toBe(3);
  const last = frameAt(sc, nightMs(sc));
  for (const id of dawn) expect(last.dead.has(id)).toBe(true);
  for (const name of ["Dev", "Vik"]) expect(last.dead.has(sc.seats.find(s => s.name === name)!.id)).toBe(false);
});

test("control changes, a compact scene and a missing replay work with the real host payload", () => {
  const s = structuredClone(fixture);
  const result = publicView(s).result;
  const c = startClock(result.replayTv, 0, 0, result.scene);
  const final = applyControl(tick(c, [], 0), command(1, true, true), [], 1200, result.scene);
  s.sceneNight = 3;
  s.replayTv = command(2);
  const next = publicView(s).result;
  const picked = applyControl(final, next.replayTv, [], 1700, E.compactScene(next.scene));
  expect(picked).toMatchObject({ stage: "scene", scene: { night: 3 }, returnToFinal: true });
  expect(tick(picked, [], 50000).stage).toBe("final");
});
