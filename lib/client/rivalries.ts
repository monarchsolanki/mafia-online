import E, { type Game } from "@/lib/engine/engine";
import { resultOf, type GameResult, type PairCount } from "./results";

const key = (name: string) => name.trim().toLowerCase();
const games = (n: number) => n === 1 ? "1 game" : n + " games";
const times = (n: number) => n === 1 ? "once" : n + " times";
type Kind = "together" | "duo" | "eliminations" | "votes";
interface Fact { kind: Kind; label: string; text: string; count: number; games: number }
type Entry = { id?: string; result?: GameResult };

// A duplicated name cannot identify either person reliably in that game.
function unique(names: string[]) {
  const seen = new Set<string>(), valid = new Set<string>();
  for (const name of names.map(key)) {
    if (seen.has(name)) valid.delete(name);
    else if (name) valid.add(name);
    seen.add(name);
  }
  return valid;
}

export function rivalries(history: Entry[], roster?: string[]): Fact[] {
  const allowed = roster && unique(roster);
  const names = new Map<string, string>();
  const pairs = new Map<string, { a: string; b: string; played: number; won: number; kills: number; votes: number }>();
  const events = new Map<string, { from: string; to: string; pair: string; eliminations: number; votes: number }>();
  const pairKey = (a: string, b: string) => JSON.stringify([a,b].sort());
  for (const {result} of history) {
    if (!result?.players?.length) continue;
    const valid = unique(result.players.map(row => row[0]));
    const ids = result.players.map(([name]) => {
      const id = key(name);
      if (!valid.has(id) || (allowed && !allowed.has(id))) return "";
      if (!names.has(id)) names.set(id, name.trim());
      return id;
    });
    // Older results have only starting roles. Don't group independent winners together.
    const winners = new Set(result.winningTeam ?? result.players.flatMap(([,role,won], i) =>
      won && E.getRole(null, role)?.team === result.faction ? [i] : []));
    for (let i = 0; i < ids.length; i++) {
      if (!ids[i]) continue;
      for (let j = i + 1; j < ids.length; j++) {
        if (!ids[j]) continue;
        const a = ids[i], b = ids[j], k = pairKey(a,b);
        const pair = pairs.get(k) || { a, b, played: 0, won: 0, kills: 0, votes: 0 };
        pair.played++;
        if (winners.has(i) && winners.has(j)) pair.won++;
        if (result.eliminations) pair.kills++;
        if (result.votesAgainst) pair.votes++;
        pairs.set(k, pair);
      }
    }
    function tally(rows: PairCount[] | undefined, kind: "eliminations" | "votes") {
      for (const [i,j,count] of rows || []) {
        const from = ids[i], to = ids[j];
        if (!from || !to || from === to) continue;
        const k = JSON.stringify([from,to]);
        const event = events.get(k) || { from, to, pair: pairKey(from,to), eliminations: 0, votes: 0 };
        event[kind] += count;
        events.set(k, event);
      }
    }
    tally(result.eliminations, "eliminations");
    tally(result.votesAgainst, "votes");
  }

  const leaders = new Map<Kind, Fact>();
  function consider(kind: Kind, label: string, count: number, sample: number, text: string) {
    const prev = leaders.get(kind);
    // Equal totals favor the higher rate per shared game.
    if (!count || (prev && (prev.count > count || (prev.count === count && prev.games <= sample)))) return;
    leaders.set(kind, { kind, label, count, games: sample, text });
  }
  for (const p of pairs.values()) {
    const who = names.get(p.a) + " and " + names.get(p.b);
    consider("together", "Most games together", p.played, p.played, who + " played " + games(p.played) + " together.");
    consider("duo", "Best duo", p.won, p.played, who + " won on the same side in " + p.won + " of " + games(p.played) + ".");
  }
  for (const e of events.values()) {
    const p = pairs.get(e.pair)!;
    const a = names.get(e.from), b = names.get(e.to);
    consider("eliminations", "Most eliminations", e.eliminations, p.kills, a + " eliminated " + b + " " + times(e.eliminations) + " in " + games(p.kills) + ".");
    consider("votes", "Most votes against", e.votes, p.votes, a + " voted against " + b + " " + times(e.votes) + " in " + games(p.votes) + ".");
  }
  return Array.from(leaders.values());
}

export function endRivalry(s: Game, history: Entry[]) {
  if (s.phase !== "ended" || !s.result || s.result.forced) return;
  const result = history.find(h => h.id === s.id)?.result ?? resultOf(s);
  const rows = rivalries([{result}, ...history.filter(h => h.id !== s.id)], s.players.map(p => p.name));
  for (const kind of ["eliminations", "votes", "duo", "together"]) {
    const fact = rows.find(row => row.kind === kind);
    if (fact) return fact.text;
  }
}
