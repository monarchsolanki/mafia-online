// Only the number of players at the opening of this vote is needed for these lines.
export const showdownLabel = (n: number) => `Final showdown · ${n} ${n === 1 ? "player" : "players"} left`;
export function showdownLine(n: number) {
  const word = ["", "One", "Two", "Three", "Four"][n] || String(n);
  return `${word} ${n === 1 ? "player" : "players"} left. This vote could decide everything.`;
}
export const townSpoken = "The town has spoken.";

/** A last stand can delay the winner. The execution and the eventual win still share one verdict. */
export function verdictKey(pv: { game?: string; day: number; showdown?: number; execution?: { key: string; name: string } }) {
  return pv.showdown && pv.execution ? JSON.stringify(["verdict", pv.game, pv.day, pv.execution.key, pv.execution.name]) : null;
}
