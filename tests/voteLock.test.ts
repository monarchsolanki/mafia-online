// Locking the vote at the reveal: once the Game Master locks in a result, the reveal, the last words, the execution
// and the vote record all come from the same ballots. A phone can't change its vote after that, and a vote from a
// cancelled ballot never counts in the next one.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, describe, expect, test, vi } from "vitest";
import Engine from "@/lib/engine/engine";
import { A, undo } from "@/lib/client/store";
import { Online, publicView } from "@/lib/client/online";
import * as act from "@/lib/client/actions";
import { memoryStore } from "@/lib/server/store";
import { handleRoom } from "@/lib/server/rooms";

const E: any = Engine;
const NAMES = ["Asha", "Dev", "Riya", "Kabir", "Isha", "Neha"];
const ROLES = ["villager", "villager", "villager", "godfather", "doctor", "villager"];

/** Six players, a quiet first night, Day 1. Nobody dies on a vote, so the game goes on. */
function dayOne(cfg: Record<string, any> = {}) {
  let s = E.newGame(); Object.assign(s.config, cfg);
  NAMES.forEach(n => E.addPlayer(s, n));
  s.players.forEach((p: any, i: number) => E.setRole(s, p, ROLES[i]));
  E.startGame(s); s = E.resolveNight(s); E.startDay(s); return s;
}
const P = (n: string) => A.s.players.find((p: any) => p.name === n)!;

/** The Game Master's phone, connected to an in-memory room, with Riya on her own phone. */
async function connect(cfg: Record<string, any> = {}) {
  A.s = dayOne(cfg); A.hist = []; A.ui.overlay = null; A.ui.sheet = null;
  const store = memoryStore();
  const post = (action: string, body = {}) => handleRoom(store, "POST", { action }, body);
  const { code, hostSecret } = await post("create");
  vi.spyOn(Online, "api").mockImplementation(post);
  Online.room = { code, hostSecret }; Online.cfg = { features: {} }; Online.lastSent = ""; Online.err = ""; Online.applied = {};
  await Online.push(true);
  const seat = P("Riya").id;
  const { token } = await post("claim", { code, seatId: seat });
  const stage = async () => (await handleRoom(store, "GET", { action: "stage", code }, {})).publicView;
  const riya = {
    // The room stamps each vote with the time; a real phone never votes twice in the same millisecond.
    vote: async (target: string | null, key?: string) => { await new Promise(ok => setTimeout(ok, 3)); return post("vote", { code, seat, token, voteKey: key ?? (await stage()).vote.key, target }); },
    /** A vote that passed the room's check just before the Game Master's phone locked the ballot. */
    inFlight: (key: string, target: string) => store.upsertVote(code, seat, key, target),
  };
  return { riya, stage, sync: async () => { await Online.push(); await Online.refresh(); } };
}

/** Asha and Dev vote by hand on the Game Master's phone; Riya votes for Dev on her phone. */
async function voteDev(r: Awaited<ReturnType<typeof connect>>) {
  act.voteOpen(); await r.sync();
  act.voteManual(P("Asha").id, P("Dev").id);
  act.voteManual(P("Dev").id, P("Asha").id);
  await r.riya.vote(P("Dev").id); await r.sync();
  expect(A.s.dayState!.votes[P("Riya").id]).toBe(P("Dev").id);
}

/** Taps "Lock in the result", then the confirmation. */
function lockIn() { act.voteConfirm(); const sheet: any = A.ui.sheet; expect(sheet && sheet.onOk).toBeTruthy(); A.ui.sheet = null; sheet.onOk(); }
const lastRecord = () => A.s.votes[A.s.votes.length - 1];

afterEach(() => {
  if (Online.retryT) clearTimeout(Online.retryT);
  if (Online.pushT) clearTimeout(Online.pushT);
  Online.room = null; Online.cfg = null; A.ui.overlay = null; A.ui.sheet = null;
  vi.restoreAllMocks(); vi.useRealTimers();
});

describe("the engine", () => {
  test("a locked ballot refuses votes, and opening a ballot unlocks it with a new number", () => {
    const s = dayOne(); const [asha, dev, riya] = s.players;
    E.openVote(s, s.players.map((p: any) => p.id));
    const first = s.dayState.ballot;
    E.castVote(s, asha.id, dev.id);
    E.lockVote(s);
    E.castVote(s, riya.id, asha.id);
    expect(s.dayState.votes).toEqual({ [asha.id]: dev.id });
    E.unlockVote(s);
    E.castVote(s, riya.id, asha.id);
    expect(s.dayState.votes[riya.id]).toBe(asha.id);
    E.lockVote(s); E.cancelVote(s); E.openVote(s, s.players.map((p: any) => p.id));
    expect(s.dayState.locked).toBeFalsy();
    expect(s.dayState.ballot).toBe(first + 1);
    E.openTrial(s, dev.id);
    expect(s.dayState.ballot).toBe(first + 2);
  });

  test("locking a closed ballot does nothing", () => {
    const s = dayOne();
    E.lockVote(s);
    expect(s.dayState.locked).toBeFalsy();
  });

  test("a locked ballot isn't open to the phones", () => {
    const s = dayOne(); E.openVote(s, s.players.map((p: any) => p.id));
    expect(publicView(s).vote).toBeTruthy();
    E.lockVote(s);
    expect(publicView(s).vote).toBeUndefined();
  });
});

describe("with phones", () => {
  test("a change during the reveal is refused, and the announced player is the one executed", async () => {
    const r = await connect();
    await voteDev(r);
    const key = (await r.stage()).vote.key;
    lockIn();
    expect(A.ui.overlay?.type).toBe("votes");
    expect(A.s.dayState!.reveal!.outcome).toBe("Dev is to be executed.");
    await Online.push();
    await expect(r.riya.vote(P("Asha").id, key)).rejects.toMatchObject({ status: 409 });
    await r.riya.inFlight(key, P("Asha").id);
    await Online.refresh();
    expect(A.s.dayState!.votes[P("Riya").id]).toBe(P("Dev").id);
    act.finishVotes();
    expect(A.ui.overlay?.type).toBe("lastwords");
    act.finishLastWords();
    expect(P("Dev").alive).toBe(false);
    expect(P("Asha").alive).toBe(true);
    expect(lastRecord().votes[P("Riya").id]).toBe(P("Dev").id);
    expect(lastRecord().result).toMatchObject({ type: "execute", target: P("Dev").id });
  });

  test("a change during the last words is refused too", async () => {
    const r = await connect();
    await voteDev(r);
    const key = (await r.stage()).vote.key;
    lockIn(); act.finishVotes();
    expect(A.ui.overlay?.type).toBe("lastwords");
    await Online.push();
    await expect(r.riya.vote(P("Asha").id, key)).rejects.toMatchObject({ status: 409 });
    await r.riya.inFlight(key, P("Asha").id);
    await Online.refresh();
    act.finishLastWords();
    expect(P("Dev").alive).toBe(false);
    expect(P("Asha").alive).toBe(true);
  });

  test("cancelling the execution reopens the vote, and the next reveal and execution agree", async () => {
    const r = await connect();
    await voteDev(r);
    lockIn(); act.finishVotes(); act.cancelLastWords();
    expect(A.s.dayState!.locked).toBeFalsy();
    await Online.push();
    expect((await r.stage()).vote).toBeTruthy();
    await r.riya.vote(P("Asha").id); await r.sync();
    expect(A.s.dayState!.votes[P("Riya").id]).toBe(P("Asha").id);
    lockIn();
    expect(A.s.dayState!.reveal!.outcome).toBe("Asha is to be executed.");
    act.finishVotes(); act.finishLastWords();
    expect(P("Asha").alive).toBe(false);
    expect(P("Dev").alive).toBe(true);
    expect(lastRecord().votes[P("Riya").id]).toBe(P("Asha").id);
  });

  test("undoing the execution goes back to an open vote with the same ballots", async () => {
    const r = await connect();
    await voteDev(r);
    const before = { ...A.s.dayState!.votes };
    lockIn(); act.finishVotes(); act.finishLastWords();
    expect(P("Dev").alive).toBe(false);
    undo();
    expect(P("Dev").alive).toBe(true);
    expect(A.s.dayState!.open).toBe(true);
    expect(A.s.dayState!.locked).toBeFalsy();
    expect(A.s.dayState!.votes).toEqual(before);
    await Online.push();
    expect((await r.stage()).vote).toBeTruthy();
  });

  test("a revote starts from fresh ballots, and a late vote from the first round doesn't count", async () => {
    const r = await connect({ voteTie: "revote" });
    act.voteOpen(); await r.sync();
    const first = (await r.stage()).vote.key;
    act.voteManual(P("Asha").id, P("Dev").id);
    act.voteManual(P("Dev").id, P("Asha").id);
    lockIn(); act.finishVotes();
    expect(A.s.dayState!.round).toBe(2);
    expect(A.s.dayState!.open).toBe(true);
    expect(A.s.dayState!.locked).toBeFalsy();
    await Online.push();
    const second = (await r.stage()).vote.key;
    expect(second).not.toBe(first);
    await r.riya.inFlight(first, P("Dev").id);
    await Online.refresh();
    expect(A.s.dayState!.votes).toEqual({});
  });

  test("a vote from a cancelled ballot never counts when voting reopens the same day and round", async () => {
    const r = await connect();
    act.voteOpen(); await r.sync();
    const first = (await r.stage()).vote.key;
    await r.riya.vote(P("Dev").id); await r.sync();
    act.voteClose(); await r.sync();
    act.voteOpen(); await r.sync();
    const second = (await r.stage()).vote.key;
    expect(second).not.toBe(first);
    expect(A.s.dayState!.votes).toEqual({});
    await expect(r.riya.vote(P("Asha").id, first)).rejects.toMatchObject({ status: 409 });
    Online.applied = {}; // the Game Master's phone reloads
    await Online.refresh();
    expect(A.s.dayState!.votes).toEqual({});
  });
});

describe("before the lock", () => {
  test("a vote that changes while the confirmation is open stops the lock-in", async () => {
    const r = await connect();
    await voteDev(r);
    act.voteConfirm();
    const sheet: any = A.ui.sheet; A.ui.sheet = null;
    expect(sheet.title).toBe("Execute Dev?");
    await r.riya.vote(P("Asha").id); await r.sync();
    sheet.onOk();
    expect(A.ui.overlay).toBeNull();
    expect(A.s.dayState!.locked).toBeFalsy();
    expect(P("Dev").alive).toBe(true);
    expect(P("Asha").alive).toBe(true);
    lockIn();
    expect(A.s.dayState!.reveal!.outcome).toBe("Asha is to be executed.");
  });

  test("a vote that changes while the Game Master breaks a tie stops the lock-in", async () => {
    const r = await connect({ voteTie: "host" });
    act.voteOpen(); await r.sync();
    act.voteManual(P("Asha").id, P("Dev").id);
    act.voteManual(P("Dev").id, P("Asha").id);
    act.voteConfirm();
    expect(A.ui.sheet?.type).toBe("tiebreak");
    await r.riya.vote(P("Dev").id); await r.sync();
    act.tieBreak(P("Asha").id);
    expect(A.ui.overlay).toBeNull();
    expect(A.s.dayState!.locked).toBeFalsy();
    expect(P("Asha").alive).toBe(true);
    expect(P("Dev").alive).toBe(true);
  });
});

describe("on the Game Master's phone alone", () => {
  test("votes entered by hand are revealed and carried out as before", () => {
    A.s = dayOne(); A.hist = []; A.ui.overlay = null; A.ui.sheet = null; Online.room = null;
    act.voteOpen();
    act.voteManual(P("Asha").id, P("Dev").id);
    act.voteManual(P("Riya").id, P("Dev").id);
    act.voteManual(P("Dev").id, P("Asha").id);
    lockIn();
    expect(A.s.dayState!.reveal!.outcome).toBe("Dev is to be executed.");
    act.voteManual(P("Riya").id, P("Asha").id);
    expect(A.s.dayState!.votes[P("Riya").id]).toBe(P("Dev").id);
    act.finishVotes(); act.finishLastWords();
    expect(P("Dev").alive).toBe(false);
    expect(A.s.dayState!.locked).toBeFalsy();
  });
});
