import { expect, test } from "vitest";
import { applyControl, introMs, revealEnds, startClock, stepMs, tick, type TvControl } from "@/lib/client/replayClock";

interface ReplayLine { text: string; tone: "attack" | "protect" | "act" | "check" | "block" | "change" | "death" | "save" | "quiet" | "vote"; detail?: boolean }
interface ReplayStep { key: string; label: string; lines: ReplayLine[] }

const line: ReplayLine = { text: "Nobody died.", tone: "quiet" };
const steps: ReplayStep[] = [1, 2, 3, 4].map(n => ({ key: "N" + n, label: "Night " + n, lines: [line] }));
const control = (rev: number, shift: number, playing = true, done = false): TvControl => ({ rev, shift, playing, done });
const started = () => tick(startClock(undefined, 0, 0), steps, 0);

test("flip duration follows the card stagger, with a separate awards interval", () => {
  expect(revealEnds(1, false)).toBe(1700);
  expect(revealEnds(16, false)).toBe(6500);
  expect(revealEnds(16, true)).toBe(0);
  expect(introMs(16, 5, false)).toBe(14500);
  expect(introMs(16, 5, true)).toBe(8000);
  expect(introMs(16, 0, false)).toBe(6500);
  expect(introMs(16, 0, true)).toBe(0);
});

test("weight detail lines at half time and cap long steps", () => {
  expect(stepMs({ ...steps[0], lines: [] })).toBe(3500);
  expect(stepMs(steps[0])).toBe(5300);
  expect(stepMs({ ...steps[0], lines: [line, { ...line, detail: true }] })).toBe(6200);
  expect(stepMs({ ...steps[0], lines: Array(20).fill(line) })).toBe(15000);
});

test("each step gets its duration, and the last one finishes permanently", () => {
  let clock = startClock(undefined, 100, 8000);
  expect(tick(clock, steps, 8099).stage).toBe("intro");
  clock = tick(clock, steps, 8100);
  for (let i = 0; i < steps.length; i++) {
    const end = 8100 + 5300 * (i + 1);
    expect(tick(clock, steps, end - 1)).toMatchObject({ stage: "replay", pos: i });
    clock = tick(clock, steps, end);
  }
  expect(clock).toMatchObject({ stage: "final", pos: 3 });
  expect(tick(clock, steps, 99999)).toBe(clock);
  expect(applyControl(clock, control(4, -2), steps, 99999)).toBe(clock);
});

test("pause preserves elapsed time across repeated pauses and resumes", () => {
  const paused = applyControl(started(), control(1, 0, false), steps, 1700);
  expect(paused.heldMs).toBe(1700);
  expect(tick(paused, steps, 10000)).toBe(paused);
  const playing = applyControl(paused, control(2, 0), steps, 10000);
  const again = applyControl(playing, control(3, 0, false), steps, 11000);
  expect(again.heldMs).toBe(2700);
  const resumed = applyControl(again, control(4, 0), steps, 20000);
  expect(tick(resumed, steps, 22599).pos).toBe(0);
  expect(tick(resumed, steps, 22600).pos).toBe(1);
});

test("a batch of taps moves once, rejects late and repeated revisions and restarts timing", () => {
  const old = started();
  const last = applyControl(old, control(3, 3), steps, 5100);
  expect(old.pos).toBe(0);
  expect(last).toMatchObject({ pos: 3, rev: 3, stepAt: 5100 });
  expect(applyControl(last, control(2, 2, false, true), steps, 5150)).toBe(last);
  expect(applyControl(last, control(3, 3), steps, 5200)).toBe(last);
  expect(tick(last, steps, 5300).stage).toBe("replay");
  const back = applyControl(last, control(4, 2), steps, 5500);
  expect(back.pos).toBe(2);
  expect(tick(back, steps, 10800).pos).toBe(3);
});

test("clamped Back consumes the full shift and Next past the end stays final", () => {
  let clock = started();
  for (const [rev, shift, pos] of [[2,-2,0], [3,-1,1], [5,1,3], [6,0,2], [7,1,3]]) {
    clock = applyControl(clock, control(rev, shift), steps, rev * 50);
    expect(clock).toMatchObject({ pos, stage: "replay" });
  }
  const final = applyControl(clock, control(9, 3), steps, 500);
  expect(final).toMatchObject({ pos: 3, stage: "final" });
  expect(applyControl(final, control(10, 2), steps, 510)).toBe(final);
});

test("a TV joining while paused ignores past taps, then accepts new moves while paused", () => {
  const intro = startClock(control(7, 5, false), 100, 1000);
  const paused = tick(intro, steps, 1100);
  expect(paused).toMatchObject({ stage: "replay", pos: 0, baseShift: 5, rev: 7, playing: false });
  expect(tick(paused, steps, 30000)).toBe(paused);
  const next = applyControl(paused, control(8, 6, false), steps, 31000);
  expect(next).toMatchObject({ pos: 1, heldMs: 0, playing: false });
  const playing = applyControl(next, control(9, 6), steps, 32000);
  expect(tick(playing, steps, 37299).pos).toBe(1);
  expect(tick(playing, steps, 37300).pos).toBe(2);
});

test("Skip works during opening cards, during playback and before a reconnect", () => {
  const skip = control(1, 0, false, true);
  const intro = startClock(undefined, 0, 2000);
  for (const clock of [intro, started()]) {
    const final = applyControl(clock, skip, steps, 400);
    expect(final.stage).toBe("final");
    expect(tick(final, steps, 2000)).toBe(final);
    expect(applyControl(final, control(2, -1), steps, 2100)).toBe(final);
  }
  expect(startClock(skip, 100, 500).stage).toBe("final");
});

test("rematch starts clean, and a game without steps finishes after the intro", () => {
  const fresh = startClock(undefined, 400, 1000);
  expect(fresh).toMatchObject({ stage: "intro", pos: 0, rev: 0, baseShift: 0, playing: true, introEndsAt: 1400, heldMs: 0 });
  expect(tick(fresh, [], 1399)).toBe(fresh);
  expect(tick(fresh, [], 1400).stage).toBe("final");
});

test("a move while paused replaces the old timer, even after automatic advancement", () => {
  const second = tick(started(), steps, 5300);
  const paused = applyControl(second, control(1, 0, false), steps, 8100);
  expect(paused).toMatchObject({ pos: 1, heldMs: 2800 });
  const next = applyControl(paused, control(2, 1, false), steps, 9100);
  expect(next).toMatchObject({ pos: 2, heldMs: 0, playing: false });
  const resumed = applyControl(next, control(3, 1), steps, 10000);
  expect(tick(resumed, steps, 15299).pos).toBe(2);
  expect(tick(resumed, steps, 15300).pos).toBe(3);
});

test("net movements during the intro do not cut short the card reveal", () => {
  const intro = startClock(control(3, -1), 0, 8000);
  // Next, Next, Back arrived together. The host sent a net shift of +1.
  const moved = applyControl(intro, control(6, 0), steps, 1000);
  expect(tick(moved, steps, 7999).stage).toBe("intro");
  const replay = tick(moved, steps, 8000);
  expect(replay).toMatchObject({ stage: "replay", pos: 1, stepAt: 8000 });
  expect(tick(replay, steps, 13299).pos).toBe(1);
});
