import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import E, { type Game, type WillKey } from "@/lib/engine/engine";
import { WillReview } from "@/components/gm/WillReview";

function day() {
  const game = E.newGame();
  game.config.wills = true;
  ["jester", "godfather", "villager", "villager", "villager"]
    .forEach((role, i) => E.setRole(game, E.addPlayer(game, i ? "Player " + i : "Isha"), role));
  E.startGame(game);
  return E.startDay(game);
}

const text = "  First line\n<script>private</script> 🎭  ";
function screen(game: Game, key: WillKey, body = text) {
  return renderToStaticMarkup(createElement(WillReview, {
    game, review: { key, body }, onDecide: () => { throw Error("No automatic decision"); },
  }));
}

test("only an announced, undecided will has buttons and its plain text stays out of the game", () => {
  const s = day();
  const seat = s.players[0].id;
  const key = { game: s.id, seat, life: 0 };
  expect(screen(s, key)).toBe("");
  E.quickExecute(s, seat);
  expect(s.phase).toBe("ended");
  expect(screen(s, key, " \n ")).toBe("");
  const html = screen(s, key);
  expect(html).toContain("Isha");
  expect(html).toContain("  First line\n&lt;script&gt;private&lt;/script&gt; 🎭  ");
  expect(html).toContain("Show the will");
  expect(html).toContain("Keep it hidden");
  expect(JSON.stringify(s)).not.toContain("First line");
  E.decideWill(s, key, null);
  expect(screen(s, key)).toBe("");
  expect(JSON.stringify(s)).not.toContain("First line");
});

test("late replies do not appear for a cleaned death, a new game, a revival or the next life", () => {
  const s = day();
  E.manualKill(s, s.players[2].id);
  const [key] = E.pendingWills(s);
  expect(screen(s, { ...key, game: "old" })).toBe("");
  s.deaths[0].cleaned = true;
  expect(screen(s, key)).toBe("");
  E.manualRevive(s, key.seat);
  expect(screen(s, key)).toBe("");
  E.manualKill(s, key.seat);
  expect(screen(s, key)).toBe("");
  const second = { ...key, life: 1 };
  expect(screen(s, second)).toContain("Show the will");
  E.decideWill(s, second, text);
  expect(screen(s, second)).toBe("");
});
