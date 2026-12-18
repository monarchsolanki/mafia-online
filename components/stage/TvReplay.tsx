"use client";
import { Icon } from "@/components/ui/Icon";
import { TONE_ICON } from "@/components/ui/Replay";
import type { ReplayStep } from "@/lib/engine/engine";
import { stepMs } from "@/lib/client/replayClock";

interface Props {
  step: ReplayStep;
  pos: number;
  total: number;
  short?: boolean;
  playing: boolean;
}

export function TvReplay({ step, pos, total, short, playing }: Props) {
  // Keep the tally on busy days. The full voter lists are still on the host's phone.
  const summary = step.lines.filter(l => !l.detail);
  const lines = step.lines.length > 12 && summary.length ? summary : step.lines;
  const density = lines.length > 22 ? "dense" : lines.length > 8 ? "compact" : "";
  // Leave at least half the step for reading after the last line arrives.
  const stagger = Math.min(350, Math.floor((stepMs(step) / 2 - 300) / Math.max(1, lines.length)));

  return (
    <section className="tv-replay">
      <div className="tv-replay-heading">
        <p className="tv-kicker">What really happened</p>
        <p className="tv-replay-count num">{!playing && "Paused · "}{pos + 1} of {total}</p>
      </div>
      <div className="tv-replay-track" role="progressbar" aria-label="Replay step" aria-valuemin={1} aria-valuenow={pos + 1} aria-valuemax={total}>
        <span style={{ width: `${100 * (pos + 1) / total}%` }} />
      </div>
      <h1 className="tv-big">{step.label}</h1>
      <ul className={`tv-replay-lines ${density}`}>
        {lines.map((line, i) => (
          <li key={i} className={line.detail ? "detail" : undefined} style={{ animationDelay: `${i * stagger}ms` }}>
            <Icon name={TONE_ICON[line.tone] || "info"} />
            <span>{line.text}</span>
          </li>
        ))}
      </ul>
      {short && <p className="tv-note">Shortened to fit. The Game Master’s phone has every detail.</p>}
    </section>
  );
}
