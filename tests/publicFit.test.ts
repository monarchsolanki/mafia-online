import { expect, test } from "vitest";
import E, { type ReplayStep } from "@/lib/engine/engine";
import { voteMatrix } from "@/lib/client/matrix";
import { publicView } from "@/lib/client/online";
import { fitPublicView, jsonBytes, PUBLIC_VIEW_LIMIT } from "@/lib/client/publicFit";
import { startClock, stepMs, tick } from "@/lib/client/replayClock";

const bytes = (x: unknown) => Buffer.byteLength(JSON.stringify(x), "utf8");

function longGame(prefix: string, rounds: number) {
  let s = E.newGame();
  for (let i = 0; i < 40; i++) {
    E.addPlayer(s, prefix + String(i).padStart(2, "0"));
    E.setRole(s, s.players[i], i < 8 ? "mafia" : "villager");
  }
  E.startGame(s);
  const ids = s.players.map(p => p.id);
  for (let day = 1; day <= 10; day++) {
    s = E.resolveNight(s);
    E.startDay(s);
    E.openVote(s, ids);
    for (let round = 1; round <= rounds; round++) {
      s.config.voteTie = round < rounds ? "revote" : "none";
      ids.forEach((id, i) => E.castVote(s, id, ids[(i + round) % ids.length]));
      E.confirmVote(s);
    }
    if (day < 10) E.endDay(s);
  }
  E.endGame(s);
  expect(s.votes).toHaveLength(10 * rounds);
  const pv = publicView(s);
  // Rebuild the untrimmed input even once publicView itself calls fitPublicView.
  const { factionName, faction, reason, winners, roles, awards } = pv.result;
  const essentials = { factionName, faction, reason, winners, roles, awards };
  return { ...pv, result: { ...essentials, story: E.story(s), matrix: voteMatrix(s, true) } };
}

test("a saved player appears in the finished replay even if the vote matrix cannot fit", () => {
  let s = E.newGame();
  ["mafia", "doctor", "villager", "villager", "villager", "villager"].forEach((role, i) => {
    E.addPlayer(s, "Player " + i);
    E.setRole(s, s.players[i], role);
  });
  s.config.noKillN1 = false;
  E.startGame(s);
  const [killer, doctor, target] = s.players.map(p => p.id);
  s.actions.push(
    { key: "mafia", actor: killer, ab: "kill", targets: [target], opts: {} },
    { key: doctor, actor: doctor, ab: "heal", targets: [target], opts: {} },
  );
  s = E.resolveNight(s);
  expect(E.replay(s)).toEqual([]);
  E.endGame(s);
  const replay = E.replay(s);
  expect(replay[0].lines).toContainEqual(expect.objectContaining({ tone: "save" }));
  const pv = publicView(s);
  const raw = { ...pv, result: { ...pv.result, replay, matrix: { rows: ["x".repeat(PUBLIC_VIEW_LIMIT)] } } };
  const { result } = fitPublicView(raw);
  expect(result.matrixOmitted).toBe(true);
  expect(result.replayShort).toBeUndefined();
  expect(result.replay).toEqual(replay);

  const clock = tick(startClock(undefined, 0, 0), result.replay, 0);
  expect(clock).toMatchObject({ stage: "replay", pos: 0 });
  expect(tick(clock, result.replay, stepMs(replay[0])).stage).toBe("final");
});

test("count UTF-8 bytes of the serialized view, including escaping", () => {
  const value = { name: '李 "नमस्ते" 🌙\n' };
  expect(jsonBytes(value)).toBe(bytes(value));
  expect(jsonBytes(value)).toBeGreaterThan(JSON.stringify(value).length);
  expect(PUBLIC_VIEW_LIMIT).toBe(80_000);
  const live = { phase: "night", players: [value], result: undefined };
  expect(fitPublicView(live, bytes(live))).toBe(live);
});

test("oversized live views pass through without adding a result", () => {
  const live = { phase: "night", players: [{ name: "Riya" }] };
  const limit = bytes(live) - 1;
  expect(fitPublicView(live, limit)).toBe(live);
  expect(live).not.toHaveProperty("result");
  const pending = { ...live, result: undefined };
  expect(fitPublicView(pending, limit)).toBe(pending);
});

test.each([
  ["short names", "Player", 1, 25_767],
  ["24-character names", "A".repeat(22), 1, 34_137],
  ["multibyte names", "名".repeat(22), 1, 57_061],
  ["multibyte names with revotes", "名".repeat(22), 2, 94_334],
] as const)("40 players, 10 nights, %s", (_, prefix, rounds, measured) => {
  const raw = longGame(prefix, rounds);
  // The original measurements include generated IDs whose length varies.
  expect(Math.abs(bytes(raw) - measured)).toBeLessThan(512);
  const view = fitPublicView(raw);
  expect(bytes(view)).toBeLessThanOrEqual(PUBLIC_VIEW_LIMIT);
  if (measured <= PUBLIC_VIEW_LIMIT) expect(view).toBe(raw);
  else {
    expect(view.result.matrix).toBeUndefined();
    expect(view.result.matrixOmitted).toBe(true);
    expect(view.result.replayShort).toBeUndefined();
    expect(raw.result.matrix.rows).toHaveLength(40);
  }
});

function step(key: string, count: number, detail = false): ReplayStep {
  return { key, label: key, lines: Array.from({ length: count }, (_, i) => ({
    text: "名".repeat(22) + " voted for " + i, tone: "vote", detail,
  })) };
}

test("a full 20-step replay fits without changing the host's game or essential results", () => {
  const raw = longGame("名".repeat(22), 2);
  const replay = Array.from({ length: 10 }, (_, i) => [
    step("N" + (i + 1), 40), step("D" + (i + 1), 40, true),
  ]).flat();
  raw.result = { ...raw.result, replay, replayTv: { playing: true, rev: 2, shift: 1, done: false } };
  const before = JSON.stringify(raw);
  const view = fitPublicView(raw);
  expect(bytes(view)).toBeLessThanOrEqual(PUBLIC_VIEW_LIMIT);
  expect(JSON.stringify(raw)).toBe(before);
  expect(view.players).toEqual(raw.players);
  expect(view.phase).toBe(raw.phase);
  for (const field of ["factionName", "faction", "reason", "winners", "roles", "awards", "replayTv", "story"]) {
    expect(view.result[field]).toEqual(raw.result[field]);
  }
  expect(view.result).toMatchObject({ matrixOmitted: true, replayShort: true });
  expect(view.result.replay).toHaveLength(20);
  expect(fitPublicView(view)).toBe(view);
});

test("drop detail first and cap the longest step first, without reordering steps", () => {
  const short = step("N1", 9), long = step("D1", 12);
  const matrix = { rows: ["x".repeat(300)] };
  const raw = { result: { matrix, replay: [short, long, step("N2", 2, true)] } };
  const stripped = { result: { matrix, replay: [short, long, step("N2", 0)], replayShort: true } };
  expect(fitPublicView(raw, bytes(stripped))).toEqual(stripped);
  const capped = { result: { ...stripped.result, replay: [short, step("D1", 8), step("N2", 0)] } };
  expect(fitPublicView(raw, bytes(capped))).toEqual(capped);
});

test("omit the matrix before losing a short replay and account for the flags in the budget", () => {
  const replay = [step("N1", 5)];
  const raw = { result: { reason: "Town won", replay, matrix: { rows: ["x".repeat(900)] } } };
  const kept = { result: { reason: "Town won", replay, matrixOmitted: true } };
  expect(fitPublicView(raw, bytes(kept))).toEqual(kept);
  const last = { result: { reason: "Town won", replayShort: true, matrixOmitted: true } };
  expect(fitPublicView(raw, bytes(last))).toEqual(last);
});

test("an oversized story cannot block essential results, and an impossible limit is explicit", () => {
  const required = { phase: "ended", players: [], result: { reason: "Nobody survived" } };
  const raw = { ...required, result: { ...required.result, story: { chapters: ["x".repeat(500)] } } };
  expect(fitPublicView(raw, bytes(required))).toEqual(required);
  expect(() => fitPublicView(required, bytes(required) - 1)).toThrow(
    new RangeError("The results are too big to send to the phones and TV."),
  );
});
