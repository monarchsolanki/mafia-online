// The vote lines on the TV's seating map (v2.4 plan, feature 1, part 2). As the reveal shows each ballot, a line runs
// from the voter's seat to the seat they voted for. Only ballots the reveal has shown draw a line, and only ballots
// naming two seated players by id: skips, verdicts and older ballots without ids draw none.
import { describe, expect, test } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { voteLines } from "@/lib/client/seats";
import { SeatLines } from "@/components/stage/TvSeats";
import type { RevealedBallot } from "@/lib/engine/engine";

const players = ["asha", "dev", "riya", "omar"].map(id => ({ id }));
const vote = (fromId: string, toId: string, extra: Partial<RevealedBallot> = {}): RevealedBallot =>
  ({ from: fromId, to: toId, fromId, toId, kind: "player", ...extra });

describe("Vote lines on the seating map", () => {
  test("a line runs from each revealed voter's seat to the seat they voted for, the newest marked", () => {
    expect(voteLines(players, [vote("asha", "riya"), vote("omar", "dev")])).toEqual([
      { n: 0, from: 0, to: 2, w: 1, last: false },
      { n: 1, from: 3, to: 1, w: 1, last: true },
    ]);
  });

  test("nothing is drawn before the first ballot is shown", () => {
    expect(voteLines(players, [])).toEqual([]);
  });

  test("a ghost votes from their own seat", () => {
    const withGhost = [{ id: "asha", alive: false }, { id: "dev", alive: true }, { id: "riya", alive: true }];
    expect(voteLines(withGhost, [vote("asha", "dev")])).toEqual([{ n: 0, from: 0, to: 1, w: 1, last: true }]);
  });

  test("a weighted vote draws one line, marked with its weight", () => {
    expect(voteLines(players, [vote("dev", "omar", { w: 2 })])).toEqual([{ n: 0, from: 1, to: 3, w: 2, last: true }]);
  });

  test("skips, verdicts and older ballots without ids draw no line", () => {
    const none: RevealedBallot[] = [
      { from: "Asha", to: "No execution", fromId: "asha", kind: "skip" },
      { from: "Dev", to: "Guilty", fromId: "dev", kind: "guilty" },
      { from: "Riya", to: "Innocent", fromId: "riya", kind: "innocent" },
      { from: "Omar", to: "Asha" },
    ];
    expect(voteLines(players, none)).toEqual([]);
  });

  test("the newest line is only marked when the newest ballot drew it", () => {
    const lines = voteLines(players, [vote("asha", "riya"), { from: "Dev", to: "No execution", fromId: "dev", kind: "skip" }]);
    expect(lines).toEqual([{ n: 0, from: 0, to: 2, w: 1, last: false }]);
  });

  test("a player named like a skip still gets their line, because kinds decide, not names", () => {
    const named = [{ id: "asha" }, { id: "noexec" }];
    expect(voteLines(named, [{ from: "Asha", to: "No execution", fromId: "asha", toId: "noexec", kind: "player" }]))
      .toEqual([{ n: 0, from: 0, to: 1, w: 1, last: true }]);
  });

  test("a ballot naming someone who isn't seated, or the voter's own seat, draws no line", () => {
    expect(voteLines(players, [vote("asha", "zed"), vote("zed", "asha"), vote("dev", "dev")])).toEqual([]);
  });

  test("the drawing has one line per vote, the newest lit, and a weight only where a vote counts more than once", () => {
    const pts = [{ x: 0.5, y: 0.1 }, { x: 0.9, y: 0.5 }, { x: 0.5, y: 0.9 }, { x: 0.1, y: 0.5 }];
    const html = renderToStaticMarkup(createElement(SeatLines, {
      lines: [{ n: 0, from: 0, to: 2, w: 1, last: false }, { n: 1, from: 3, to: 1, w: 2, last: true }], pts, width: 400, height: 300,
    }));
    expect(html.match(/<line/g)).toHaveLength(2);
    expect(html.match(/class="vote-line last"/g)).toHaveLength(1);
    expect(html).toContain("×2");
    expect(html).toContain('aria-hidden="true"');
    expect(renderToStaticMarkup(createElement(SeatLines, { lines: [], pts, width: 400, height: 300 }))).toBe("");
  });
});
