import type { RevealedBallot } from "@/lib/engine/engine";

export type RevealPace = "normal" | "showdown";
export type RevealPhase = "counting" | "pause" | "result";

type TvVote = {
  phase: string; game?: string; showdown?: number; voteReveal?: { key: string; round: number };
  vote?: { round: number }; lastWords?: unknown;
};

/** Only a different game or reveal restarts the TV clock. Old votes can linger into a revote. */
export function tvRevealKey(pv: TvVote): string | null {
  const r = pv.voteReveal;
  if (!r || (pv.phase !== "day" && !(pv.phase === "ended" && pv.showdown)) || (pv.vote && pv.vote.round !== r.round)) return null;
  return JSON.stringify([pv.game, r.key]);
}

/** One step per ballot, then an optional pause. The TV's hold starts when the result actually appears. */
export function revealStep(count: number, step: number, pace: RevealPace, autoAdvance: boolean) {
  const shown = Math.min(count, step);
  const showdown = pace === "showdown";
  const phase: RevealPhase = shown < count ? "counting" : showdown && count && step === count ? "pause" : "result";
  const delay = phase === "result" ? (autoAdvance ? 8000 : null) : phase === "pause" ? 1400
    : showdown ? 1200 : shown ? 750 : 900;
  return { shown, phase, delay };
}

export function targetLabel(b: RevealedBallot): string {
  return b.kind === "player" && ["Guilty", "Innocent", "No execution"].includes(b.to) ? b.to + " (player)" : b.to;
}

/** Accept only the ballots on screen, so even the scale of the bars can't give away a later vote. */
export function revealedTally(visible: RevealedBallot[]) {
  const rows = new Map<string, { id: string; name: string; total: number }>();
  let max = 1;
  for (const b of visible) {
    const id = b.toId ? "player:" + b.toId : b.kind || "legacy:" + b.to;
    const row = rows.get(id) ?? { id, name: targetLabel(b), total: 0 };
    row.total += b.w || 1;
    rows.set(id, row);
    max = Math.max(max, row.total);
  }
  return { rows: [...rows.values()], max };
}
