"use client";
// A player who is out guesses who the Mafia are and who wins, on their own phone. Each tap saves at once, one request at a
// time, each with a higher revision, so a late answer never undoes a newer choice. "Saved." shows only after the room has
// accepted the latest change. The state lives outside the component, so an announcement that covers the screen loses nothing.
import { useSyncExternalStore } from "react";
import { Icon } from "@/components/ui/Icon";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Choice = { id: string; name: string };
export type AfterlifeView = { game: string; life: number; open: boolean; mafia: boolean; choices: Choice[]; score?: number | null };
/** The room's read-back of this seat's own guesses: missing (undefined), empty (saved: null) or failed. */
export type AfterlifeBack = { saved?: { mafia: string[]; winner: string | null; rev: number } | null; closed?: boolean; failed?: boolean } | undefined;
type Pick = { mafia: string[]; winner: string | null };
type Send = (body: { game: string; life: number; rev: number } & Pick) => Promise<unknown>;
type Hooks = { send: Send; reload: () => void; toast: (m: string) => void };

const WINNERS: [string, string][] = [["town", "Town"], ["mafia", "Mafia"], ["other", "Someone else"]];
const GAME_OVER = "The game is over. Your last saved guesses count.";
const RETRY_MS = 3000;

type Ctl = {
  key: string; game: string; life: number; known: boolean;
  want: Pick; rev: number;  // what this phone shows, and its revision
  ok: Pick; acked: number;  // what the room last accepted
  busy: boolean; state: "" | "saving" | "saved" | "retry" | "closed"; timer?: ReturnType<typeof setTimeout>;
};
let C: Ctl | null = null; let ver = 0;
const subs = new Set<() => void>();
const bump = () => { ver++; subs.forEach(f => f()); };
const copy = (p: Pick): Pick => ({ mafia: p.mafia.slice(), winner: p.winner });

/** Line this phone up with the view and the room's read-back. A new game or a new life starts afresh. */
function line(a: AfterlifeView, back: AfterlifeBack): Ctl {
  const key = `${a.game}:${a.life}`, ok = !!back && !back.failed, saved = (back && back.saved) || null;
  const from = (c: Ctl) => { const p: Pick = saved ? { mafia: saved.mafia.slice(), winner: saved.winner } : { mafia: [], winner: null }; c.want = p; c.ok = copy(p); c.rev = c.acked = saved ? saved.rev : 0; c.state = saved ? "saved" : ""; c.known = true; };
  if (!C || C.key !== key) {
    if (C && C.timer) clearTimeout(C.timer);
    C = { key, game: a.game, life: a.life, known: false, want: { mafia: [], winner: null }, rev: 0, ok: { mafia: [], winner: null }, acked: 0, busy: false, state: "" };
    if (ok) from(C);
  } else if (ok && !C.busy && C.rev === C.acked && (!C.known || (saved && saved.rev > C.acked))) from(C); // first good read, or a newer save from a rejoin
  if (ok && back!.closed === false && C.state === "closed") C.state = C.acked ? "saved" : ""; // the Game Master undid the end
  return C;
}
function change(next: Pick, h: Hooks) {
  const c = C; if (!c) return;
  c.want = next; c.rev = Math.max(c.rev, c.acked) + 1; c.state = "saving"; bump();
  flush(h);
}
async function flush(h: Hooks) {
  const c = C; if (!c || c.busy || c.rev <= c.acked) return;
  if (c.timer) { clearTimeout(c.timer); c.timer = undefined; }
  c.busy = true;
  const rev = c.rev, sent = copy(c.want);
  try {
    await h.send({ game: c.game, life: c.life, rev, ...sent });
    if (C === c) { c.acked = rev; c.ok = sent; c.state = c.rev > rev ? "saving" : "saved"; }
  } catch (e: any) {
    if (C === c) {
      const msg = String((e && e.message) || ""), st = e && e.status;
      if (st === 409 && msg === GAME_OVER) { c.state = "closed"; c.want = copy(c.ok); c.rev = c.acked; h.reload(); }
      else if (st === 400 || st === 403 || st === 404 || st === 409) { // refused: show what the room has, and catch up
        c.want = copy(c.ok); c.rev = c.acked; c.state = c.acked ? "saved" : "";
        if (msg && msg !== "seat-reset" && msg !== "seat-gone") h.toast(msg);
        h.reload();
      } else { c.state = "retry"; c.timer = setTimeout(() => { if (C === c) { c.timer = undefined; flush(h); } }, RETRY_MS); }
    }
  }
  if (C === c) c.busy = false;
  bump();
  if (C === c && c.state === "saving" && c.rev > c.acked) flush(h);
}

export function Afterlife({ a, back, people, send, reload, toast }: { a: AfterlifeView; back: AfterlifeBack; people: Choice[] } & Hooks) {
  useSyncExternalStore(cb => { subs.add(cb); return () => { subs.delete(cb); }; }, () => ver, () => ver);
  const c = line(a, back), h = { send, reload, toast };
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
