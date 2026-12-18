import type { ReplayStep } from "@/lib/engine/engine";

// The screen owns the timer. All timestamps here use its local millisecond clock.

export interface TvControl {
  rev: number;
  playing: boolean;
  shift: number;
  done: boolean;
}

export type TvStage = "intro" | "replay" | "final";
export interface TvClock {
  stage: TvStage;
  pos: number;
  stepAt: number;
  heldMs: number;
  playing: boolean;
  baseShift: number;
  applied: number;
  rev: number;
  introEndsAt: number;
}

export function revealEnds(cards: number, reducedMotion: boolean): number {
  // .tv-turn-in starts at 800ms, then staggers each 900ms flip by 320ms.
  return reducedMotion || cards < 1 ? 0 : 800 + 320 * (cards - 1) + 900;
}

export function stepMs(step: ReplayStep): number {
  return Math.min(15_000, step.lines.reduce((ms, line) => ms + (line.detail ? 900 : 1800), 3500));
}

export function introMs(cards: number, awards: number, reducedMotion: boolean): number {
  return revealEnds(cards, reducedMotion) + (awards ? 8000 : 0);
}

export function startClock(control: TvControl | undefined, now: number, introMs: number): TvClock {
  return {
    stage: control?.done ? "final" : "intro",
    pos: 0, stepAt: now, heldMs: 0, playing: control?.playing ?? true,
    baseShift: control?.shift ?? 0, applied: 0, rev: control?.rev ?? 0,
    introEndsAt: now + introMs,
  };
}

function move(clock: TvClock, pos: number, length: number, now: number): TvClock {
  if (pos >= length) return { ...clock, stage: "final", pos: Math.max(0, length - 1) };
  return { ...clock, pos: Math.max(0, pos), stepAt: now, heldMs: 0 };
}

export function applyControl(clock: TvClock, control: TvControl, steps: ReplayStep[], now: number): TvClock {
  if (clock.stage === "final" || control.rev <= clock.rev) return clock;

  // Consume the whole shift even when Back hits the start. Otherwise the
  // next forward tap would be spent undoing a movement the viewer never saw.
  const applied = control.shift - clock.baseShift;
  const delta = applied - clock.applied;
  const next = { ...clock, applied, rev: control.rev, playing: control.playing };
  if (control.done) return { ...next, stage: "final" };
  if (delta) return move(next, clock.pos + delta, steps.length, now);
  if (clock.stage !== "replay" || clock.playing === control.playing) return next;
  if (!control.playing) return { ...next, heldMs: Math.max(0, now - clock.stepAt) };
  return { ...next, stepAt: now - clock.heldMs, heldMs: 0 };
}

export function tick(clock: TvClock, steps: ReplayStep[], now: number): TvClock {
  if (clock.stage === "final") return clock;
  if (clock.stage === "intro") {
    if (now < clock.introEndsAt) return clock;
    return move({ ...clock, stage: "replay" }, clock.pos, steps.length, now);
  }
  const step = steps[clock.pos];
  if (!step) return { ...clock, stage: "final" };
  if (!clock.playing || now - clock.stepAt < stepMs(step)) return clock;
  return move(clock, clock.pos + 1, steps.length, now);
}
