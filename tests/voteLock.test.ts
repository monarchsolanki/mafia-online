// Locking the vote at the reveal: once the Game Master locks in a result, the reveal, the last words, the execution
// and the vote record all come from the same ballots. A phone can't change its vote after that, and a vote from a
// cancelled ballot never counts in the next one.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, describe, expect, test, vi } from "vitest";
import Engine from "@/lib/engine/engine";
import { A, undo, migrate } from "@/lib/client/store";
import { Online, publicView, voteKey } from "@/lib/client/online";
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
    inFlight: async (key: string, target: string) => { await new Promise(ok => setTimeout(ok, 3)); return store.upsertVote(code, seat, key, target); },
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

/* ---------- Codex's review of #65 ---------- */

/** Holds every room status reply until `release` is called, as a slow network would. */
function holdStatus() {
  const real = vi.mocked(Online.api).getMockImplementation()!;
  let release!: () => void; const gate = new Promise<void>(ok => { release = ok; });
  vi.spyOn(Online, "api").mockImplementation(async (action: string, body: any) => { const res = await real(action, body); if (action === "status") await gate; return res; });
  return () => { release(); vi.spyOn(Online, "api").mockImplementation(real); };
}
/** The Game Master's phone reloads: the saved game comes back, and nothing on screen or in memory survives. */
/** A real reload: the saved game comes back through `migrate`, as `boot` does, with no overlay or sheet open. */
function reload() { A.s = JSON.parse(JSON.stringify(A.s)); migrate(A.s); A.ui.overlay = null; A.ui.sheet = null; Online.applied = {}; }

describe("a slow host poll", () => {
  test("a reply that lands after voting was closed and reopened changes nothing", async () => {
    const r = await connect();
    act.voteOpen(); await r.sync();
    await r.riya.vote(P("Dev").id);
    const release = holdStatus(); const late = Online.refresh();
    act.voteClose(); act.voteOpen();
    release(); await late;
    expect(A.s.dayState!.votes).toEqual({});
  });
  test("a reply that lands after a revote began changes nothing", async () => {
    const r = await connect({ voteTie: "revote" });
    act.voteOpen(); await r.sync();
    act.voteManual(P("Asha").id, P("Dev").id);
    act.voteManual(P("Dev").id, P("Asha").id);
    await r.riya.vote(P("Dev").id);
    const release = holdStatus(); const late = Online.refresh();
    lockIn(); act.finishVotes();
    expect(A.s.dayState!.round).toBe(2);
    release(); await late;
    expect(A.s.dayState!.votes).toEqual({});
  });
  test("a guilty vote on one trial never lands on the next one", async () => {
    const r = await connect({ voteMode: "trial" });
    act.trialOpen(P("Asha").id); await r.sync();
    await r.riya.vote("guilty");
    const release = holdStatus(); const late = Online.refresh();
    act.voteClose(); act.trialOpen(P("Dev").id);
    release(); await late;
    expect(A.s.dayState!.votes).toEqual({});
  });
});

describe("after a reload with the result locked in", () => {
  test("nobody else can be executed, and carrying on executes the announced player", async () => {
    const r = await connect();
    await voteDev(r);
    lockIn();
    reload();
    act.execPick(P("Asha").id);
    expect(A.ui.sheet).toBeNull();
    act.voteSkip(); act.voteClose();
    expect(A.ui.sheet).toBeNull();
    expect(A.s.dayState!.open).toBe(true);
    expect(A.ui.toast).toBe("The result is locked in. Carry it out, or cancel the lock first.");
    expect(P("Asha").alive).toBe(true);
    act.voteConfirm();
    expect(A.ui.overlay?.type).toBe("votes");
    expect(A.ui.overlay!.outcome).toBe("Dev is to be executed.");
    act.finishVotes(); act.finishLastWords();
    expect(P("Dev").alive).toBe(false);
    expect(P("Asha").alive).toBe(true);
    expect(A.s.dayState!.locked).toBeFalsy();
  });
  test("a show-of-hands verdict can't replace a locked trial result", async () => {
    const r = await connect({ voteMode: "trial" });
    act.trialOpen(P("Dev").id); await r.sync();
    act.voteManual(P("Asha").id, "innocent"); act.voteManual(P("Kabir").id, "innocent");
    lockIn();
    expect(A.s.dayState!.reveal!.outcome).toBe("Innocent — Dev walks free.");
    reload();
    act.trialVerdict("guilty");
    expect(A.ui.sheet).toBeNull();
    act.trialOpen(P("Asha").id);
    expect(A.s.dayState!.trial!.accused).toBe(P("Dev").id);
    act.voteConfirm(); act.finishVotes();
    expect(P("Dev").alive).toBe(true);
    expect(A.s.dayState!.lastVerdict!.reason).toContain("Dev");
  });
  test("the Game Master's tie-break is kept, not asked again", async () => {
    const r = await connect({ voteTie: "host" });
    act.voteOpen(); await r.sync();
    act.voteManual(P("Asha").id, P("Dev").id);
    act.voteManual(P("Dev").id, P("Asha").id);
    act.voteConfirm(); act.tieBreak(P("Dev").id);
    expect(A.ui.overlay!.outcome).toBe("A tie — the Game Master chose Dev.");
    reload();
    act.voteConfirm();
    expect(A.ui.sheet).toBeNull();
    expect(A.ui.overlay!.outcome).toBe("A tie — the Game Master chose Dev.");
    act.finishVotes(); act.finishLastWords();
    expect(P("Dev").alive).toBe(false);
    expect(P("Asha").alive).toBe(true);
  });
  test("carrying on shows the same reveal again, so the TV and the phones don't count the ballots twice", async () => {
    const r = await connect();
    await voteDev(r);
    lockIn();
    const first = A.s.dayState!.reveal!.key;
    const later = () => new Promise(ok => setTimeout(ok, 3)); // the reveal key carries the time
    await later(); reload(); act.resumeVote();
    expect((A.ui.overlay as any).type).toBe("votes");
    expect(A.s.dayState!.reveal!.key).toBe(first);
    expect(publicView(A.s).voteReveal.key).toBe(first);
    await later(); act.cancelLock(); lockIn(); // a new lock is a new count
    expect(A.s.dayState!.reveal!.key).not.toBe(first);
  });
  test("a reload during the last words picks them up where they were", async () => {
    const r = await connect();
    await voteDev(r);
    lockIn(); act.finishVotes();
    const lw = { ...A.s.dayState!.lastWords! };
    reload();
    act.voteConfirm();
    expect(A.ui.overlay).toMatchObject({ type: "lastwords", target: P("Dev").id, endsAt: lw.endsAt });
    act.finishLastWords();
    expect(P("Dev").alive).toBe(false);
  });
  test("a countdown with no locked result is still cleared by a reload, so the phones are released", async () => {
    const r = await connect();
    act.voteOpen(); await r.sync();
    act.execPick(P("Dev").id); const sheet: any = A.ui.sheet; A.ui.sheet = null; sheet.onOk();
    expect(A.s.dayState!.lastWords).toBeTruthy();
    expect(A.s.dayState!.locked).toBeFalsy();
    reload();
    expect(A.s.dayState!.lastWords).toBeUndefined();
  });
  test("cancelling the lock makes the ballot editable again, and undo still returns to an editable ballot", async () => {
    const r = await connect();
    await voteDev(r);
    lockIn(); reload();
    act.cancelLock();
    expect(A.s.dayState!.locked).toBeFalsy();
    expect(A.s.dayState!.reveal).toBeUndefined();
    act.voteManual(P("Asha").id, P("Riya").id);
    expect(A.s.dayState!.votes[P("Asha").id]).toBe(P("Riya").id);
    act.voteManual(P("Asha").id, P("Dev").id);
    lockIn(); act.finishVotes(); act.finishLastWords();
    expect(P("Dev").alive).toBe(false);
    undo();
    expect(A.s.dayState!.locked).toBeFalsy();
    act.voteManual(P("Asha").id, P("Riya").id);
    expect(A.s.dayState!.votes[P("Asha").id]).toBe(P("Riya").id);
  });
});

describe("cancelling and rematches", () => {
  test("cancelling during the last words clears the old reveal, and a change that landed meanwhile counts on the same ballot", async () => {
    const r = await connect();
    await voteDev(r);
    const key = (await r.stage()).vote.key;
    lockIn(); act.finishVotes();
    await r.riya.inFlight(key, P("Asha").id); // accepted by the room just before the lock
    act.cancelLastWords();
    expect(publicView(A.s).voteReveal).toBeUndefined();
    await r.sync();
    expect((await r.stage()).vote.key).toBe(key); // the same ballot carries on, so Riya's phone still shows her vote
    expect(A.s.dayState!.votes[P("Riya").id]).toBe(P("Asha").id);
    lockIn();
    expect(A.s.dayState!.reveal!.outcome).toBe("Asha is to be executed.");
  });
  test("a rematch in the same room never counts a vote from the last game", async () => {
    const r = await connect();
    act.voteOpen(); await r.sync();
    const first = (await r.stage()).vote.key;
    await r.riya.vote(P("Dev").id); await r.sync();
    A.s.initialRoles = A.s.players.map((p: any) => ({ id: p.id, roleId: p.roleId, team: p.team })); // as dealt
    let s = E.restartGame(A.s, "same"); s = E.resolveNight(s); E.startDay(s);
    A.s = s; Online.applied = {};
    act.voteOpen(); await r.sync();
    const second = (await r.stage()).vote.key;
    expect(second).not.toBe(first);
    expect(A.s.dayState!.votes).toEqual({});
  });
  test("a game saved mid-vote before this change keeps its ballot", () => {
    const s = dayOne(); E.openVote(s, s.players.map((p: any) => p.id));
    delete s.dayState.ballot; // saved by the old version
    expect(voteKey(s)).toBe("D1R1");
  });
});
