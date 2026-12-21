"use client";
import { useEffect, useEffectEvent, type ReactNode } from "react";
import { showdownLine, townSpoken } from "@/lib/client/showdown";
import { Voice } from "@/lib/client/voice";

interface Seat { id: string; name: string; alive: boolean }
interface Ballot { trial?: { id: string; name: string }; round: number; allowSkip: boolean; nominees: { id: string }[] }

/** Keep public seat numbers even if only a few people are still in. */
export function TvShowdown({ count, players, vote, clock }: {
  count: number; players: Seat[]; vote: Ballot; clock: ReactNode;
}) {
  return (
    <section className="tv-showdown">
      <h1 className="tv-mega phase-title">Final showdown.</h1>
      <p className="tv-lead">{showdownLine(count)}</p>
      <ol className="final-seats">
        {players.map((p, i) => p.alive && (
          <li key={p.id} className={p.id === vote.trial?.id ? "accused" : undefined}>
            <span className="num">{i + 1}</span><b>{p.name}</b>
          </li>
        ))}
      </ol>
      <p className="tv-lead">
        {vote.round > 1 && <>Round {vote.round}. </>}
        {vote.trial ? <>{vote.trial.name} is on trial. Guilty or innocent?</> :
          <>Vote for {players.filter(p => vote.nominees.some(n => n.id === p.id)).map(p => p.name).join(", ")}{vote.allowSkip ? " or no one" : ""}.</>}
      </p>
      {clock}
    </section>
  );
}

/** The winner is already public. Hold the cards until the line is visible and has finished playing. */
export function TvVerdict({ voice, onDone }: { voice: boolean; onDone: () => void }) {
  const finish = useEffectEvent(onDone);
  useEffect(() => {
    let live = true, read = !voice, shown = false;
    const advance = () => { if (live && shown && read) finish(); };
    if (voice) Voice.say(townSpoken, () => { read = true; advance(); });
    const hold = setTimeout(() => { shown = true; advance(); }, 2000);
    return () => { live = false; clearTimeout(hold); };
  }, [voice]);
  return <section className="tv-verdict"><h1 className="tv-mega phase-title">{townSpoken}</h1></section>;
}
