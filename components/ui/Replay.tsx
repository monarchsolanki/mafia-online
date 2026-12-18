"use client";
// "What really happened": after the game, every night and day in plain sentences, one step at a time. Used on the Game
// Master's end screen (from the engine, so it works offline) and on every player's phone (from the room).
import { useState, type ReactNode } from "react";
import type { ReplayLine, ReplayStep } from "@/lib/engine/engine";
import { Icon } from "@/components/ui/Icon";

export const TONE_ICON: Record<ReplayLine["tone"], string> = {
  attack: "dagger", protect: "shield", act: "spiral", check: "search", block: "ban",
  change: "refresh", death: "skull", save: "heart", quiet: "candle", vote: "gavel",
};

function Step({ step }: { step: ReplayStep }) {
  return (
    <div className="replay-step">
      <h3 className="subtitle">{step.label}</h3>
      <ul className="replay-lines">
        {step.lines.map((l, i) => (
          <li key={i} className={`replay-line t-${l.tone}${l.detail ? " detail" : ""}`}>
            {l.detail ? <span /> : <Icon name={TONE_ICON[l.tone] || "info"} size="sm" />}
            <span>{l.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ReplaySteps({ steps, short, children }: { steps?: ReplayStep[]; short?: boolean; children?: ReactNode }) {
  const [at, setAt] = useState(0); const [all, setAll] = useState(false);
  if (!steps?.length) return null;
  const i = Math.min(at, steps.length - 1);
  return (
    <section className="section replay">
      <h2 className="title">What really happened</h2>
      {short && <p className="small muted" style={{ marginTop: 6 }}>Shortened to fit on phones. The Game Master’s phone has every detail.</p>}
      {all ? steps.map(st => <Step key={st.key} step={st} />) : (
        <>
          <Step step={steps[i]} />
          <div className="row nowrap replay-nav">
            <button className="btn sm" onClick={() => setAt(i - 1)} disabled={i === 0}><Icon name="back" size="sm" />Back</button>
            <span className="small muted grow" aria-live="polite">{i + 1} of {steps.length}</span>
            <button className="btn sm" onClick={() => setAt(i + 1)} disabled={i === steps.length - 1}>Next<Icon name="chev" size="sm" /></button>
          </div>
        </>
      )}
      <button className="btn sm ghost replay-all" onClick={() => setAll(!all)}>{all ? "Show one step at a time" : "Show every step"}</button>
      {children}
    </section>
  );
}

/** The Game Master's remote for the replay on the TV. Shown only while a room is open. */
export function ReplayTvRemote({ playing, done, onPlay, onStep, onSkip }: {
  playing: boolean; done: boolean; onPlay: (playing: boolean) => void; onStep: (d: 1 | -1) => void; onSkip: () => void;
}) {
  return (
    <div className="well tight replay-remote">
      <h3 className="subtitle">On the TV</h3>
      {done ? <p className="small muted" style={{ marginTop: 4 }}>The TV is showing the final cards.</p> : (
        <div className="row" style={{ marginTop: 10, gap: 8 }}>
          <button className="btn sm" onClick={() => onStep(-1)} aria-label="Back one step on the TV"><Icon name="back" size="sm" />Back</button>
          <button className="btn sm" onClick={() => onPlay(!playing)}><Icon name={playing ? "pause" : "play"} size="sm" />{playing ? "Pause" : "Play"}</button>
          <button className="btn sm" onClick={() => onStep(1)} aria-label="Next step on the TV">Next<Icon name="chev" size="sm" /></button>
          <button className="btn sm ghost" onClick={onSkip}>Skip to the end</button>
        </div>
      )}
    </div>
  );
}
