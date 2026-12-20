"use client";
// The Players list on a player's phone, with private notes: a mark to tap and one line for each other player. It is
// told nothing about the player's role, so it looks the same on every phone. The notes stay on this phone.
import { useSyncExternalStore } from "react";
import { notes as phoneNotes, MARK_LABEL, type Notes as NotesStore } from "@/lib/client/notes";

interface Seat { id: string; name: string; alive: boolean; role?: string | null }

export function Notes({ players, self, store = phoneNotes }: { players: Seat[]; self: string; store?: NotesStore }) {
  useSyncExternalStore(store.subscribe, store.version, store.version);
  const order = [...players.filter(p => p.alive), ...players.filter(p => !p.alive)];
  return (
    <>
      <p className="small muted">Tap a mark or add a note. They stay on this phone.</p>
      {!store.kept() && <p className="small muted" role="status">This phone can’t keep notes after you close the page.</p>}
      <div className="list notes">
        {order.map(p => {
          const name = p.name + (p.role ? ` · ${p.role}` : "");
          if (p.id === self) return <div className="li" key={p.id}><span className="grow"><b className={p.alive ? "who" : "who out"}>{name}</b><span>You</span></span></div>;
          const n = store.get(p.id);
          return (
            <div className="li" key={p.id}>
              <span className="grow">
                <b className={p.alive ? "who" : "who out"}>{name}</b>
                <input className="note-line" type="text" value={n.text || ""} placeholder="Add a note" aria-label={`Note about ${p.name}`}
                  autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="done" dir="auto"
                  onChange={e => store.write(p.id, e.currentTarget.value)}
                  onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} />
              </span>
              <button type="button" className="mark" data-mark={n.mark} onClick={() => store.cycle(p.id)}
                aria-label={`${p.name}: ${n.mark ? MARK_LABEL[n.mark].toLowerCase() : "no mark"}. Tap to change.`}>
                {n.mark ? MARK_LABEL[n.mark] : "Mark"}
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}
