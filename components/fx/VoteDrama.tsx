"use client";
// The vote, told one ballot at a time, and the accused's last words. Shared by the Game Master's phone and every player's phone.
import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { Shrink } from "@/components/stage/TvFit";
import { Icon } from "@/components/ui/Icon";
import { haptic, Sound } from "@/lib/client/sound";
import type { RevealedBallot as Ballot } from "@/lib/engine/engine";
import { revealStep, revealedTally, targetLabel, type RevealPace, type RevealPhase } from "@/lib/client/voteReveal";

interface VoteProps {
  ballots: Ballot[]; outcome: string; round?: number; doneLabel?: string; onDone: () => void;
  autoAdvance?: boolean; pace?: RevealPace;
  renderSeats?: (visibleBallots: Ballot[], phase: RevealPhase) => ReactNode;
}
const reduced = () => typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Reveals ballots one by one while the tally grows, then says what the town decided. */
export function VoteReveal({ ballots, outcome, onDone, doneLabel = "Continue", round, autoAdvance = false, pace = "normal", renderSeats }: VoteProps) {
  const [step, setStep] = useState(() => reduced() ? ballots.length + 1 : 0);
  const { shown, phase, delay } = revealStep(ballots.length, step, pace, autoAdvance);
  const advance = useEffectEvent(() => {
    if (phase === "result") { onDone(); return; }
    if (phase === "counting") {
      if (autoAdvance && pace === "showdown") Sound.heartbeat();
      haptic(12);
    }
    setStep(n => n + 1);
  });
  // The parent keys this component by reveal. Fresh payload objects and callbacks from a poll
  // must never extend the current step, including the TV's final hold.
  useEffect(() => {
    if (delay === null) return;
    const t = setTimeout(advance, delay);
    return () => clearTimeout(t);
  }, [step, delay]);
  const done = phase === "result";
  const visible = ballots.slice(0, shown);
  const { rows, max } = revealedTally(visible);
  const last = visible[shown - 1];
  const body = (
    <div className="stage-body" style={{ justifyContent: "flex-start", paddingTop: autoAdvance ? 0 : "6vh" }}>
      <h1 className="display phase-title">{pace === "showdown" ? "Final showdown" : "The vote"}{round && round > 1 ? `, round ${round}` : ""}.</h1>
      <p className="lead" aria-live="polite" style={{ minHeight: "3em", marginTop: 6 }}>
        {last ? <span key={shown} className="settle" style={{ display: "inline-block" }}><b style={{ color: "var(--ink)" }}>{last.from}</b>{last.w && last.w > 1 ? ` (×${last.w})` : ""} votes for <b style={{ color: "var(--ink)" }}>{targetLabel(last)}</b></span> : ballots.length ? "Counting…" : "Nobody voted."}
      </p>
      {renderSeats?.(visible, phase)}
      <div className={rows.length > 6 ? "stack tally-many" : "stack"} style={{ rowGap: 12, marginTop: 10 }}>
        {rows.map(({ id, name, total }) => (
          <div key={id} className="tally-row">
            <span className="strong">{name}</span>
            <span className="tally-bar"><i style={{ width: `${(total / max) * 100}%` }} /></span>
            <b className="num">{total}</b>
          </div>
        ))}
      </div>
      {done && <p className="title settle" style={{ marginTop: 22 }}>{outcome}</p>}
    </div>
  );
  return (
    <div className="stage" role="dialog" aria-modal="true" aria-label="The vote">
      {autoAdvance ? <Shrink on origin="top center" className="vote-fit">{body}</Shrink> : body}
      <div className="stage-foot">
        {!done && <button className="btn block ghost" onClick={() => setStep(ballots.length + 1)}>Show all</button>}
        {done && <button className="btn block primary" onClick={onDone}>{doneLabel}</button>}
      </div>
    </div>
  );
}

function useCountdown(endsAt: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(i); }, []);
  return Math.max(0, Math.ceil((endsAt - now) / 1000));
}
/** Time left to vote. The vote still waits for the Game Master to lock it. */
export function BallotClock({ endsAt, onPhone }: { endsAt: number; onPhone?: boolean }) {
  const left = useCountdown(endsAt); const m = Math.floor(left / 60), sec = left % 60;
  return (
    <p className={`note${left ? "" : " warn"}`} style={{ marginTop: 10 }} aria-live="polite"><Icon name="hourglass" size="sm" />
      <span>{left ? <><b className="num">{m}:{String(sec).padStart(2, "0")}</b> left to vote.</> : <><b>Time’s up.</b> {onPhone ? "The Game Master locks the vote." : "Lock in the result when the table is ready."}</>}</span></p>
  );
}

/** The accused speaks. A ring drains with the time; at zero the town falls silent. */
export function LastWords({ name, endsAt, total, me, onDone, doneLabel, onCancel }: { name: string; endsAt: number; total: number; me?: boolean; onDone?: () => void; doneLabel?: string; onCancel?: () => void }) {
  const left = useCountdown(endsAt);
  useEffect(() => { if (left > 0 && left <= 5) haptic(20); if (left === 0) haptic([60, 40, 60]); }, [left]);
  const frac = total > 0 ? left / total : 0; const R = 54, C = 2 * Math.PI * R;
  return (
    <div className="stage" role="dialog" aria-modal="true" aria-label={`${name}'s last words`}>
      <div className="stage-body" style={{ alignItems: "center", textAlign: "center" }}>
        <p className="lead">{me ? "The town has chosen you." : "The town has chosen."}</p>
        <h1 className="mega phase-title" style={{ marginTop: 6 }}>{me ? "Your last words." : name}</h1>
        {!me && <p className="title" style={{ marginTop: 4 }}>Last words.</p>}
        <div className="lw-ring" aria-live="polite" aria-label={`${left} seconds left`}>
          <svg viewBox="0 0 128 128" aria-hidden="true"><circle cx="64" cy="64" r={R} className="track" /><circle cx="64" cy="64" r={R} className="left" style={{ strokeDasharray: C, strokeDashoffset: C * (1 - frac) }} /></svg>
          <b className="num">{left}</b>
        </div>
        <p className="small muted">{left ? (me ? "Speak now. Make it count." : "Everyone else stays silent.") : "Time is up."}</p>
      </div>
      {(onDone || onCancel) && <div className="stage-foot">
        {onDone && <button className={`btn block ${left ? "" : "primary"}`} onClick={onDone}><Icon name="gavel" />{doneLabel || (left ? "Done — continue" : "Continue")}</button>}
        {onCancel && <button className="btn block ghost" onClick={onCancel}>Cancel the execution</button>}
      </div>}
    </div>
  );
}
