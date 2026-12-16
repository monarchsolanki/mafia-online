// Who voted for whom, every ballot of the game. During play it is a plain record of public votes; once the game is over
// each vote is also marked as landing on a threat or not, with a hit rate per player — the post-mortem every table argues about.
import E from "@/lib/engine/engine";
import type { Game } from "@/lib/engine/engine";

export interface VoteMatrix {
  cols: { key: string; label: string; outcome: string }[];
  rows: { name: string; alive: boolean; evil: boolean | null; cells: ({ text: string; hit: boolean | null } | null)[]; hits: number; votes: number }[];
}

export function voteMatrix(s: Game, reveal: boolean): VoteMatrix {
  const name = (id: string) => E.pname(s, id);
  const evil = (id: string) => { const p = E.getP(s, id); return !!p && E.isEvil(s, p); };
  const ballots = (s.votes || []).filter(v => v.votes && Object.keys(v.votes).length);
  const cols = ballots.map((v, i) => {
    let r = v.result || {}; const acc = v.trial;
    if (r.type === "random") { // saved before the record kept the coin's outcome: read it from who was executed that day
      const ex = E.executedOn(s, v.day); const won = ex && (acc ? ex.id === acc : (r.tied || []).includes(ex.id));
      r = won ? { type: "execute", target: ex!.id, random: true } : acc ? { type: "none", acquit: true, random: true } : { type: "none", random: true };
    }
    const label = `Day ${v.day}${v.round > 1 ? ` · ${v.round}` : ""}${acc ? ` · ${name(acc)} on trial` : ""}`;
    const outcome = (r.type === "execute" ? (r.spared ? `${name(r.target)} survived` : `${name(r.target)} out`) : r.acquit ? `${name(acc!)} freed` : r.type === "revote" ? "Tied" : "No execution") + (r.random ? " · coin toss" : "");
    return { key: `${v.day}-${v.round}-${i}`, label, outcome };
  });
  const rows = s.players.map(p => {
    let hits = 0, votes = 0;
    const cells = ballots.map(v => {
      const t = v.votes[p.id]; if (t === undefined) return null;
      const acc = v.trial;
      const text = t === "skip" ? "No one" : t === "guilty" ? "Guilty" : t === "innocent" ? "Innocent" : name(t);
      // a good vote: against a threat, or for sparing someone who was not one
      const hit = !reveal ? null : acc ? (t === "guilty" ? evil(acc) : t === "innocent" ? !evil(acc) : null) : t === "skip" ? null : evil(t);
      if (hit !== null) { votes++; if (hit) hits++; }
      return { text, hit };
    });
    return { name: p.name, alive: p.alive, evil: reveal ? E.isEvil(s, p) : null, cells, hits, votes };
  }).filter(r => r.cells.some(Boolean));
  return { cols, rows };
}
