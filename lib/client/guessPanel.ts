// The afterlife panel's state on a player's phone. Each tap saves at once, one request at a time, each with a higher
// revision, so a late answer never undoes a newer choice. "Saved." shows only after the room has accepted the latest
// change. The state lives outside the component, so an announcement that covers the screen loses nothing. It belongs to
// one seat on this phone (the room, the seat and its token): another seat, or the same seat claimed again after a reset,
// starts afresh from the room's read-back, and every save goes with the seat that made it.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Choice = { id: string; name: string };
export type AfterlifeView = { game: string; life: number; open: boolean; mafia: boolean; choices: Choice[]; score?: number | null };
/** The room's read-back of this seat's own guesses: missing (undefined), empty (saved: null) or failed. */
export type AfterlifeBack = { saved?: { mafia: string[]; winner: string | null; rev: number } | null; closed?: boolean; failed?: boolean } | undefined;
export type Pick = { mafia: string[]; winner: string | null };
/** The seat this phone holds, as the room knows it. */
export type Who = { code: string; seat: string; token: string };
export type Send = (body: Who & { game: string; life: number; rev: number } & Pick) => Promise<unknown>;
export type Hooks = { send: Send; reload: () => void; toast: (m: string) => void };

export const GAME_OVER = "The game is over. Your last saved guesses count.";
const RETRY_MS = 3000;

export type Ctl = {
  key: string; who: Who; game: string; life: number; known: boolean;
  want: Pick; rev: number;  // what this phone shows, and its revision
  ok: Pick; acked: number;  // what the room last accepted
  busy: boolean; state: "" | "saving" | "saved" | "retry" | "closed"; timer?: ReturnType<typeof setTimeout>;
};
let C: Ctl | null = null; let ver = 0;
const subs = new Set<() => void>();
const bump = () => { ver++; subs.forEach(f => f()); };
const copy = (p: Pick): Pick => ({ mafia: p.mafia.slice(), winner: p.winner });
export const subscribe = (cb: () => void) => { subs.add(cb); return () => { subs.delete(cb); }; };
export const version = () => ver;

/** Line this phone up with the view and the room's read-back. Another seat, a new token, a new game or a new life starts
 *  afresh. */
export function line(a: AfterlifeView, back: AfterlifeBack, who: Who): Ctl {
  const key = `${who.code}|${who.seat}|${who.token}|${a.game}:${a.life}`, ok = !!back && !back.failed, saved = (back && back.saved) || null;
  const from = (c: Ctl) => { const p: Pick = saved ? { mafia: saved.mafia.slice(), winner: saved.winner } : { mafia: [], winner: null }; c.want = p; c.ok = copy(p); c.rev = c.acked = saved ? saved.rev : 0; c.state = saved ? "saved" : ""; c.known = true; };
  if (!C || C.key !== key) {
    if (C && C.timer) clearTimeout(C.timer);
    C = { key, who: { code: who.code, seat: who.seat, token: who.token }, game: a.game, life: a.life, known: false, want: { mafia: [], winner: null }, rev: 0, ok: { mafia: [], winner: null }, acked: 0, busy: false, state: "" };
    if (ok) from(C);
  } else if (ok && !C.busy && C.rev === C.acked && (!C.known || (saved && saved.rev > C.acked))) from(C); // first good read, or a newer save from a rejoin
  if (ok && back!.closed === false && C.state === "closed") C.state = C.acked ? "saved" : ""; // the Game Master undid the end
  return C;
}
/** The player left, or this phone now holds another seat: drop the panel and any retry waiting to be sent. */
export function forget() {
  if (C && C.timer) clearTimeout(C.timer);
  C = null; bump();
}
export function change(next: Pick, h: Hooks) {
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
    await h.send({ ...c.who, game: c.game, life: c.life, rev, ...sent });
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
