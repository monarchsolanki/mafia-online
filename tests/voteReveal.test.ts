import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { revealedTally, revealStep, tvRevealKey } from "@/lib/client/voteReveal";
import { VoteReveal } from "@/components/fx/VoteDrama";
import { A } from "@/lib/client/store";
import { finishVotes, voteConfirm, voteManual, voteOpen, trialOpen } from "@/lib/client/actions";
import { publicView } from "@/lib/client/online";
import E from "@/lib/engine/engine";

function ballot(trial = false, acquit = false) {
  const s = A.s = E.newGame();
  for (const name of ["Asha", "Dev", "No execution", "Riya", "Omar", "Bela"])
    E.setRole(s, E.addPlayer(s, name), name === "Omar" ? "mafia" : "villager");
  E.startGame(s); E.startDay(s);
  s.config.allowSkip = true;
  const [a, b, c, d] = s.players.map(p => p.id);
  if (trial) trialOpen(c); else voteOpen();
  voteManual(a, trial ? (acquit ? "innocent" : "guilty") : c);
  voteManual(b, trial ? "innocent" : "skip");
  voteManual(d, trial ? "guilty" : c);
  voteConfirm();
  (A.ui.sheet!.onOk as () => void)();
  return { a, b, c, d, reveal: publicView(s).voteReveal };
}

test("before ballot one the initial rows and seat hook reveal nothing", () => {
  const { reveal } = ballot();
  const seats: unknown[] = [];
  const html = renderToStaticMarkup(createElement(VoteReveal, {
    ...reveal, onDone: () => {}, renderSeats: (visible: unknown[], phase: string) => { seats.push([visible, phase]); return null; },
  }));
  expect(html).toContain("Counting…");
  expect(html).not.toContain("No execution");
  expect(html).not.toContain("tally-row");
  expect(seats).toEqual([[[], "counting"]]);
});

test("the room distinguishes a real seat from a skip even if the labels match", () => {
  const { a, b, c, reveal } = ballot();
  expect(reveal.ballots[0]).toMatchObject({ fromId: a, toId: c, kind: "player" });
  expect(reveal.ballots[1]).toMatchObject({ fromId: b, kind: "skip" });
  expect(reveal.ballots[1]).not.toHaveProperty("toId");
});

test("verdict ballots never invent a destination seat", () => {
  const { reveal } = ballot(true);
  expect(reveal.ballots.map((b: { kind: string }) => b.kind)).toEqual(["guilty", "innocent", "guilty"]);
  for (const b of reveal.ballots) expect(b).not.toHaveProperty("toId");
});

test("bar scale and count depend only on the visible prefix, with weights and legacy labels", () => {
  const { reveal } = ballot();
  const [first, skip, other] = reveal.ballots;
  expect(revealedTally([first])).toEqual({ rows: [{ id: "player:" + first.toId, name: "No execution (player)", total: 1 }], max: 1 });
  const full = revealedTally([first, skip, { ...other, w: 2 }]);
  expect(full.max).toBe(3);
  expect(full.rows.map(r => r.total)).toEqual([3, 1]);
  const legacy = { from: "Riya (ghost)", to: "Asha" };
  expect(revealedTally([legacy, legacy]).rows).toEqual([{ id: "legacy:Asha", name: "Asha", total: 2 }]);
});

test("identical polls keep the TV clock key, a correction or a different game starts fresh", () => {
  const pv = { game: "g", phase: "day", voteReveal: { key: "one", round: 1 } };
  const key = tvRevealKey(pv);
  expect(key).toBeTruthy();
  for (let i = 0; i < 10; i++) expect(tvRevealKey(structuredClone(pv))).toBe(key);
  expect(tvRevealKey({ ...pv, voteReveal: { key: "two", round: 1 } })).not.toBe(key);
  expect(tvRevealKey({ ...pv, game: "rematch" })).not.toBe(key);
  expect(tvRevealKey({ ...pv, vote: { round: 2 } })).toBeNull();
  expect(tvRevealKey({ ...pv, phase: "night" })).toBeNull();
  expect(tvRevealKey({ ...pv, voteReveal: undefined })).toBeNull();
});

test("normal and showdown use one sequence, with a pause only before the showdown result", () => {
  const normal = [0, 1, 2, 3].map(i => revealStep(3, i, "normal", true));
  expect(normal.map(s => s.delay)).toEqual([900, 750, 750, 8000]);
  expect(normal.map(s => s.shown)).toEqual([0, 1, 2, 3]);
  const slow = [0, 1, 2, 3, 4].map(i => revealStep(3, i, "showdown", true));
  expect(slow.map(s => s.phase)).toEqual(["counting", "counting", "counting", "pause", "result"]);
  expect(slow[0].delay!).toBeGreaterThan(normal[0].delay!);
  expect(slow[3].shown).toBe(3);
  expect(revealStep(3, 4, "showdown", false)).toEqual({ shown: 3, phase: "result", delay: null });
  expect(revealStep(0, 0, "showdown", true).phase).toBe("result");
});

test("reduced motion skips counting and the pause and gives the seat hook the visible ballots", () => {
  const { reveal } = ballot();
  vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });
  try {
    const draw = vi.fn(() => null);
    const html = renderToStaticMarkup(createElement(VoteReveal, { ...reveal, pace: "showdown", renderSeats: draw, onDone: () => {} }));
    expect(html).toContain(reveal.outcome);
    expect(html).not.toContain("Show all");
    expect(draw).toHaveBeenCalledWith(reveal.ballots, "result");
  } finally { vi.unstubAllGlobals(); }
});

test("after an acquittal the next trial or direct execution cannot replay that verdict", () => {
  const { c, d } = ballot(true, true);
  finishVotes();
  const s = A.s;
  expect(s.dayState!.lastVerdict?.accused).toBe(c);
  const direct = E.clone(s);
  E.quickExecute(direct, d);
  expect(publicView(direct).voteReveal).toBeUndefined();
  E.openTrial(s, d);
  expect(publicView(s).voteReveal).toBeUndefined();
});
