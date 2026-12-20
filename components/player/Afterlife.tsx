"use client";
// A player who is out guesses who the Mafia are and who wins, on their own phone. The state, and how each tap is saved,
// lives in lib/client/guessPanel.ts.
import { useSyncExternalStore } from "react";
import { Icon } from "@/components/ui/Icon";
import { line, change, subscribe, version, GAME_OVER, type AfterlifeView, type AfterlifeBack, type Hooks, type Who } from "@/lib/client/guessPanel";
export type { AfterlifeView, AfterlifeBack } from "@/lib/client/guessPanel";

type Choice = { id: string; name: string };
const WINNERS: [string, string][] = [["town", "Town"], ["mafia", "Mafia"], ["other", "Someone else"]];

export function Afterlife({ a, back, who, people, send, reload, toast }: { a: AfterlifeView; back: AfterlifeBack; who: Who; people: Choice[] } & Hooks) {
  useSyncExternalStore(subscribe, version, version);
  const c = line(a, back, who), h = { send, reload, toast };
  const closed = c.state === "closed" || !!(back && back.closed);
  const can = c.known && !closed;
  const named = (id: string) => (a.choices.find(x => x.id === id) || people.find(x => x.id === id) || { name: "Someone" }).name;
  const gone = c.want.mafia.filter(id => !a.choices.some(x => x.id === id)); // picked while alive, out now: still removable
  const toggle = (id: string) => change({ mafia: c.want.mafia.includes(id) ? c.want.mafia.filter(x => x !== id) : c.want.mafia.concat(id), winner: c.want.winner }, h);
  const status = !c.known ? "Not loaded yet. Trying again." : closed ? GAME_OVER
    : c.state === "saving" ? "Saving…" : c.state === "retry" ? "Not saved yet. Trying again."
    : c.state === "saved" ? "Saved. You can change it until the game ends." : "Your guesses save as you tap.";
  const pick = (id: string, name: string, why?: string) => (
    <button key={id} type="button" className="tgt" aria-pressed={c.want.mafia.includes(id)} disabled={!can} onClick={() => toggle(id)}>
      <span className="nm">{name}{why && <span className="why">{why}</span>}</span>
    </button>);
  return (
    <section className="section well" aria-labelledby="afterlife-title">
      <h2 className="title" id="afterlife-title">From the afterlife</h2>
      <p className="small muted" style={{ marginTop: 4 }}>{a.mafia
        ? "Each right Mafia name scores 1 and each wrong one loses 1. The right winner scores 2. The best score wins Sixth sense."
        : "You’ve seen who the Mafia are, so just guess who wins. The right winner scores 2, and the best score wins Sixth sense."}</p>
      {a.mafia && <>
        <h3 className="label" style={{ marginTop: 16, marginBottom: 8 }}>Who are the Mafia?</h3>
        <div className="targets">{a.choices.map(x => pick(x.id, x.name))}{gone.map(id => pick(id, named(id), "Out"))}</div>
      </>}
      <h3 className="label" id="afterlife-winner" style={{ marginTop: 16, marginBottom: 8 }}>Who wins?</h3>
      <div className="seg" role="group" aria-labelledby="afterlife-winner">
        {WINNERS.map(([w, label]) => <button key={w} type="button" aria-pressed={c.want.winner === w} disabled={!can}
          onClick={() => change({ mafia: c.want.mafia, winner: c.want.winner === w ? null : w }, h)}>{label}</button>)}
      </div>
      <p className="note" role="status" style={{ marginTop: 14 }}>
        <Icon name={c.state === "saved" && !closed ? "check" : c.state === "retry" || !c.known ? "refresh" : closed ? "clock" : "info"} size="sm" /><span>{status}</span>
      </p>
    </section>
  );
}

/** At the end, on this player's phone only: their own score. */
export function AfterlifeScore({ a }: { a?: AfterlifeView }) {
  if (!a || typeof a.score !== "number") return null;
  return (
    <section className="section">
      <h2 className="title">From the afterlife</h2>
      <p className="lead" style={{ marginTop: 6 }}>Your guesses scored {a.score} {Math.abs(a.score) === 1 ? "point" : "points"}.</p>
    </section>
  );
}
