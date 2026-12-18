// Seat numbers refer to names in this result's players array only. Across games we match by name.
import type { Game } from "@/lib/engine/engine";

export type PairCount = [from: number, to: number, count: number];
export interface GameResult {
  faction: string;
  players: [name: string, role: string, won: number, alive: number][];
  winningTeam?: number[];
  eliminations?: PairCount[];
  votesAgainst?: PairCount[];
}

// Store a single count per ordered pair, even for a long game with many revotes.
function pairCounts(seats: Map<string, number>) {
  const counts = new Map<number, PairCount>();
  const add = (from: string, to: string) => {
    const a = seats.get(from), b = seats.get(to);
    if (a === undefined || b === undefined || a === b) return;
    const key = a * seats.size + b;
    const pair = counts.get(key);
    if (pair) pair[2]++;
    else counts.set(key, [a, b, 1]);
  };
  return { add, values: () => Array.from(counts.values()) };
}

export function resultOf(s: Game): GameResult | undefined {
  if (s.phase !== "ended" || !s.result || s.result.forced) return undefined;
  const winners = new Set((s.result.winners || []).map(w => w.id));
  const init = (id: string) => (s.initialRoles || []).find(r => r.id === id);
  const seats = new Map(s.players.map((p,i) => [p.id, i]));
  const kills = pairCounts(seats), votes = pairCounts(seats);
  for (const death of s.deaths || []) {
    if (death.execution) continue; // the killers here are voters, already counted below
    for (const id of new Set(death.killers || [])) kills.add(id, death.id);
  }
  for (const ballot of s.votes || []) {
    for (const [id, choice] of Object.entries<string>(ballot.votes || {})) {
      if (choice === "skip" || choice === "innocent") continue;
      votes.add(id, choice === "guilty" ? ballot.trial || ballot.result?.target : choice);
    }
  }
  const faction = s.result.faction;
  return {
    faction,
    players: s.players.map(p => [p.name, init(p.id)?.roleId || p.roleId || "", winners.has(p.id) ? 1 : 0, p.alive ? 1 : 0]),
    // Initial roles feed Fair deal. Only final faction members can win together as a team.
    winningTeam: s.players.flatMap((p,i) => p.team === faction && winners.has(p.id) ? [i] : []),
    eliminations: kills.values(),
    votesAgainst: votes.values(),
  };
}
