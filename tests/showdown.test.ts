import { describe, expect, test } from "vitest";
import E, { type Game } from "@/lib/engine/engine";
import { playerView, publicView } from "@/lib/client/online";
import { showdownLabel, showdownLine, verdictKey } from "@/lib/client/showdown";
import { tvRevealKey } from "@/lib/client/voteReveal";

function day(roles = ["mafia", "villager", "villager", "villager"]) {
  const s = E.newGame();
  for (const role of roles) E.setRole(s, E.addPlayer(s, "Seat " + (s.players.length + 1)), role);
  s.initialRoles = s.players.map(p => ({ id: p.id, roleId: p.roleId!, team: p.team! }));
  s.config.voteThreshold = "plurality";
  return E.startDay(E.resolveNight(E.startGame(s)));
}
const open = (s: Game) => E.openVote(s, s.players.map(p => p.id));
function count(s: Game, n?: number) {
  expect(publicView(s).showdown).toBe(n);
  for (const p of s.players) expect(playerView(s, p).showdown).toBe(n);
}
function voteOut(s: Game, i: number) {
  open(s);
  for (const p of s.players) if (p !== s.players[i]) E.castVote(s, p.id, s.players[i].id);
  E.confirmVote(s);
}

describe("Final showdown", () => {
  test.each([[1, "One"], [2, "Two"], [3, "Three"], [4, "Four"]] as const)("the voice and phones both use %i living", (n, word) => {
    const left = n === 1 ? "player left" : "players left";
    expect(showdownLine(n)).toBe(`${word} ${left}. This vote could decide everything.`);
    expect(showdownLabel(n)).toBe(`Final showdown · ${n} ${left}`);
  });

  test("a Jester win holds the same locked reveal through the public result", () => {
    const s = day(["mafia", "jester", "villager", "villager"]);
    open(s);
    const [a, b] = s.players;
    E.castVote(s, a.id, b.id);
    E.lockVote(s);
    s.dayState!.reveal = { key: "j", round: 1, ballots: [{ from: a.name, to: b.name, w: 1 }], outcome: "Executed" };
    const key = tvRevealKey(publicView(s));
    expect(key).toBeTruthy();
    E.unlockVote(s); E.confirmVote(s);
    expect(s.phase).toBe("ended");
    expect(tvRevealKey(publicView(s))).toBe(key);
  });

  test("on by default, frozen when the ballot opens, and a fresh decision next day", () => {
    const s = day(["mafia", "villager", "villager", "villager", "villager"]);
    expect(s.config.showdown).toBe(true);
    voteOut(s, 1); count(s);
    expect(s.players.filter(p => p.alive)).toHaveLength(4);
    E.startNight(s); count(s);
    const dawn = E.resolveNight(s); count(dawn);
    E.startDay(dawn); open(dawn); count(dawn, 4);
    E.cancelVote(dawn); count(dawn);
    dawn.config.showdown = false;
    open(dawn); count(dawn);
    E.cancelVote(dawn); E.quickExecute(dawn, dawn.players[2].id); count(dawn);
  });

  test("the same public vote looks alike across role swaps even when the eligible count differs", () => {
    const a = day(["mafia", "police", "villager", "villager"]);
    const b = E.clone(a);
    E.setRole(b, b.players[0], "police"); E.setRole(b, b.players[1], "mafia");
    b.players[2].fx.silenced = b.day;
    for (const s of [a, b]) { count(s); open(s); count(s, 4); }
    expect(publicView(a).vote.eligible.length).not.toBe(publicView(b).vote.eligible.length);
  });

  test("trials count the accused, exclude ghosts, and decide again on the next trial", () => {
    const s = day(["mafia", "villager", "villager", "villager", "villager"]);
    s.config.ghostVotes = true;
    E.openTrial(s, s.players[1].id); count(s);
    E.verdict(s, "innocent");
    E.manualKill(s, s.players[4].id);
    open(s); expect(publicView(s).vote.eligible).toHaveLength(5); count(s, 4);
    E.cancelVote(s);
    E.openTrial(s, s.players[1].id); count(s, 4);
    E.verdict(s, "innocent"); count(s);
    E.manualKill(s, s.players[3].id);
    E.openTrial(s, s.players[2].id); count(s, 3);
    E.verdict(s, "guilty"); count(s, 3);
  });

  test("a tie that opens a new round takes a new public count", () => {
    const s = day(); s.config.voteTie = "revote";
    open(s); count(s, 4);
    E.castVote(s, s.players[1].id, s.players[2].id);
    E.castVote(s, s.players[2].id, s.players[1].id);
    E.manualKill(s, s.players[3].id); count(s, 4);
    E.confirmVote(s);
    expect(s.dayState!.round).toBe(2);
    count(s, 3);
  });

  test("a direct execution uses the count before death and invents no ballot", () => {
    const s = day(); E.quickExecute(s, s.players[1].id); count(s, 4);
    expect(publicView(s).voteReveal).toBeUndefined();
    const five = day(["mafia", "villager", "villager", "villager", "villager"]);
    E.quickExecute(five, five.players[1].id); count(five);
  });

  test("a spared Prince, a rematch and an early end do not keep the showdown", () => {
    const prince = day(["mafia", "prince", "villager", "villager"]);
    voteOut(prince, 1); expect(prince.players[1].alive).toBe(true); count(prince);
    const s = day(); open(s); count(s, 4);
    count(E.restartGame(s, "reshuffle"));
    E.endGame(s); count(s);
  });

  test("the public winner follows a Jester execution or a completed last stand", () => {
    const s = day(["mafia", "jester", "villager", "villager"]);
    voteOut(s, 1); count(s, 4); expect(publicView(s).result.faction).toMatch(/^solo:/);
    const t = day(["mafia", "police", "villager", "villager"]); t.config.lastStand = true;
    voteOut(t, 0); count(t, 4);
    expect(publicView(t).result).toBeUndefined();
    expect(t.pending[0].type).toBe("laststand");
    const shown = verdictKey(publicView(t));
    expect(shown).toBeTruthy();
    E.resolvePrompt(t, t.pending[0].id, t.players[1].id);
    expect(publicView(t).result.faction).toBe("mafia"); count(t, 4);
    expect(verdictKey(publicView(t))).toBe(shown);
    expect(verdictKey({ ...publicView(t), game: "rematch" })).not.toBe(shown);
  });

  test("an unannounced death and an end at night never start a showdown", () => {
    const s = day(["mafia", "villager", "villager", "villager", "villager"]);
    E.startNight(s);
    E.setAction(s, { key: "mafia", actor: s.players[0].id, ab: "factionKill", targets: [s.players[1].id], opts: {} });
    const dawn = E.resolveNight(s);
    expect(dawn.players[1].alive).toBe(false);
    expect(publicView(dawn).players[1].alive).toBe(true); count(dawn);
    E.endGame(dawn); count(dawn);
  });
});
