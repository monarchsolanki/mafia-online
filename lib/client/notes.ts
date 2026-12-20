// Private notes on a player's own phone: a mark and one line about each other player. They're kept only in this
// phone's localStorage, for one room, game and seat at a time, and never sent anywhere: nothing here makes a request.

export type Mark = "suspect" | "trusted" | "unsure";
export interface Note { mark?: Mark; text?: string }
export interface Scope { code: string; game: string; seat: string }
export interface Shelf { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

export const MARKS: readonly Mark[] = ["suspect", "trusted", "unsure"];
export const MARK_LABEL: Record<Mark, string> = { suspect: "Suspect", trusted: "Trusted", unsure: "Unsure" };
export const NOTE_MAX = 80;
export const NOTES_KEY = "omerta.player.notes.v1";

/** Tapping a mark: none, suspect, trusted, unsure, then none again. */
export function nextMark(m?: Mark): Mark | undefined {
  const i = m ? MARKS.indexOf(m) : -1;
  return MARKS[i + 1];
}
/** One line, at most NOTE_MAX characters, never cutting a character in half. Spaces stay as typed. */
export function oneLine(t: string): string {
  const s = String(t ?? "").replace(/[\r\n\t\v\f\u2028\u2029]/g, " ");
  const chars = [...s];
  return chars.length > NOTE_MAX ? chars.slice(0, NOTE_MAX).join("") : s;
}

type Saved = Scope & { notes: Record<string, Note> };
const same = (a: Scope, b: Scope) => a.code === b.code && a.game === b.game && a.seat === b.seat;

export interface Notes {
  /** Use this room, game and seat's notes. Anything kept for another one is dropped, here and on the phone. */
  open(scope: Scope): void;
  clear(): void;
  scope(): Scope | null;
  get(id: string): Note;
  cycle(id: string): void;
  write(id: string, text: string): void;
  /** False when this phone couldn't store the last change: the notes last until the page closes. */
  kept(): boolean;
  subscribe(f: () => void): () => void;
  version(): number;
}

export function createNotes(shelf: () => Shelf | null | undefined): Notes {
  let cur: Saved | null = null, kept = true, v = 0;
  const subs = new Set<() => void>();
  const changed = () => { v++; subs.forEach(f => f()); };
  const stored = (): Saved | null => {
    try { const t = shelf()?.getItem(NOTES_KEY); const s = t ? JSON.parse(t) : null; return s && typeof s.notes === "object" && s.notes ? s : null; }
    catch { return null; }
  };
  const save = () => {
    try {
      const s = shelf(); if (!s) throw new Error("no storage");
      if (cur) s.setItem(NOTES_KEY, JSON.stringify(cur)); else s.removeItem(NOTES_KEY);
      kept = true;
    } catch { kept = false; }
  };
  const edit = (id: string, f: (n: Note) => void) => {
    if (!cur) return;
    const n: Note = { ...(cur.notes[id] || {}) }; f(n);
    if (!n.mark) delete n.mark;
    if (!n.text) delete n.text;
    if (n.mark || n.text) cur.notes[id] = n; else delete cur.notes[id];
    save(); changed();
  };
  return {
    open(scope) {
      if (cur && same(cur, scope)) return;
      const s = stored();
      cur = s && same(s, scope) ? { code: scope.code, game: scope.game, seat: scope.seat, notes: s.notes } : { ...scope, notes: {} };
      save(); changed();
    },
    clear() {
      if (!cur && !stored()) return;
      cur = null; save(); changed();
    },
    scope: () => (cur ? { code: cur.code, game: cur.game, seat: cur.seat } : null),
    get: id => ({ ...((cur && cur.notes[id]) || {}) }),
    cycle(id) { edit(id, n => { n.mark = nextMark(n.mark); }); },
    write(id, text) { edit(id, n => { n.text = oneLine(text); }); },
    kept: () => kept,
    subscribe(f) { subs.add(f); return () => { subs.delete(f); }; },
    version: () => v,
  };
}

/** Line the notes up with what the phone knows: its seat (null once it has left or the room dropped it) and the
 *  room's latest answer. The game's end clears them, a new game id starts fresh, and without a game id there are none. */
export function follow(n: Notes, me: { code: string; seat: string } | null, data: any): void {
  if (!me) return n.clear();
  const pv = (data && data.publicView) || {}, game = data && data.view && data.view.game;
  if (pv.phase === "ended") return n.clear();
  if (typeof game === "string" && game) n.open({ code: me.code, game, seat: me.seat });
}

/** This phone's notes. */
export const notes = createNotes(() => { try { return globalThis.localStorage ?? null; } catch { return null; } });
