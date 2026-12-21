// Only the number of players at the opening of this vote is needed for these lines.
export const showdownLabel = (n: number) => `Final showdown · ${n} ${n === 1 ? "player" : "players"} left`;
export function showdownLine(n: number) {
  const word = ["", "One", "Two", "Three", "Four"][n] || String(n);
  return `${word} ${n === 1 ? "player" : "players"} left. This vote could decide everything.`;
}
export const townSpoken = "The town has spoken.";
