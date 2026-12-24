// Omertà online rooms. The Game Master's phone is the brain: it computes every player's private
// slice and uploads it. The server stores slices and gives each phone ONLY its own, by token.
/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from "node:crypto";
import { config, type Store } from "./store";
import { fail } from "./http";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // no I or O, so codes read cleanly aloud
const LIMITS = { seats: 40, name: 24, view: 24000, publicView: 80000 };
const ROOM_TTL_HOURS = 48;

const newCode = () => Array.from(crypto.randomBytes(5), b => ALPHABET[b % ALPHABET.length]).join("");
const newSecret = () => crypto.randomBytes(24).toString("base64url");
export const sha = (v: unknown) => crypto.createHash("sha256").update(String(v)).digest("hex");
function sameHash(plain: unknown, stored: unknown): boolean {
  if (!plain || !stored) return false;
  const a = Buffer.from(sha(plain)), b = Buffer.from(String(stored));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export const cleanCode = (c: unknown) => String(c || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5);
const validId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{1,48}$/.test(id);
const size = (o: unknown) => Buffer.byteLength(JSON.stringify(o || {}));
const CHAT_MAX = 280, CHAT_PAGE = 80;
const isOk = (list: any, id: unknown) => Array.isArray(list) && list.some((t: any) => t && t.id === id && t.ok);

/* A claimed seat stores "<sha of the phone's token>:<sha of its rejoin PIN>:<wrong PINs so far>" in token_hash,
   so a player can move to another phone with their PIN — no extra columns. Seats claimed before PINs hold the bare sha. */
const PIN_TRIES = 5;
const pinHash = (code: string, seatId: string, pin: string) => sha(`pin|${code}|${seatId}|${pin}`);
const newPin = () => String(crypto.randomInt(0, 10000)).padStart(4, "0");
function parseSeat(stored: unknown): { tok: string; pin: string; fails: number } {
  const [tok = "", pin = "", fails = "0"] = String(stored || "").split(":");
  return { tok, pin, fails: Number(fails) || 0 };
}
const packSeat = (tok: string, pin: string, fails: number) => `${tok}:${pin}:${fails}`;
/** The stage screen's key: derived from the host's secret hash, so only the host can hand it out, and it needs no storage. */
const stageKey = (hostHash: string) => sha(`stage|${hostHash}`).slice(0, 24);
function sameText(a: unknown, b: unknown): boolean {
  const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || ""));
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** Checks a night choice from a phone against the options the Game Master's phone computed for that player.
 *  Returns what to store, or fails. The Game Master's phone checks it again against the rules engine. */
function checkNightChoice(view: any, b: any): { step_key: string; ab: string | null; targets: string[]; opts: Record<string, unknown> } {
  const n = view && view.night;
  if (!n || typeof b.nightKey !== "string" || n.key !== b.nightKey) fail(409, "The night has moved on. Your screen will update.");
  const st = (n.steps || []).find((x: any) => x && x.key === b.stepKey);
  if (!st) fail(403, "That choice isn’t yours to make.");
  if (st.type === "rest") fail(400, "There’s no kill tonight.");
  if (b.pass === true) return { step_key: st.key, ab: null, targets: [], opts: {} };
  const t = Array.isArray(b.targets) ? b.targets.map(String) : [];
  const o = b.opts && typeof b.opts === "object" ? b.opts : {};
  if (st.type === "faction") {
    if (!(st.carriers || []).some((c: any) => c.id === o.carrier)) fail(400, "Pick who carries it out.");
    if (t.length !== 1 || !isOk(st.targets, t[0])) fail(400, "That player can’t be chosen.");
    const strong = !!o.strong && !!(st.strong && st.strong[o.carrier] > 0);
    return { step_key: st.key, ab: st.kind, targets: t, opts: { carrier: o.carrier, strong } };
  }
  const ab = (st.abilities || []).find((a: any) => a && a.id === b.ab);
  if (!ab || !ab.ok) fail(400, "That ability can’t be used tonight.");
  if (ab.target === "self" || ab.target === "none" || ab.target === "assigned") { if (t.length) fail(400, "This ability takes no target."); }
  else if (ab.target === "two") { if (t.length !== 2 || t[0] === t[1] || !isOk(ab.targets, t[0]) || !isOk(ab.targets2 || ab.targets, t[1])) fail(400, "Pick two different players."); }
  else if (t.length !== 1 || !isOk(ab.targets, t[0])) fail(400, "That player can’t be chosen.");
  const opts: Record<string, unknown> = {};
  if (ab.kind === "jail" && o.execute === true && ab.execute > 0) opts.execute = true;
  if (ab.kind === "hypnotize") { if (!(ab.msgs || []).includes(o.msg)) fail(400, "Pick a message."); opts.msg = o.msg; }
  return { step_key: st.key, ab: ab.id, targets: t, opts };
}
/* The afterlife: a player who is out guesses who the Mafia are and who wins. The Game Master's phone puts what each seat may
   guess in that seat's view, so the room checks every guess against it, as it does night choices. */
const AFTERLIFE_WINNERS = ["town", "mafia", "other"];
const GAME_OVER = "The game is over. Your last saved guesses count.";
const validGame = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(id);
const validLife = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) >= 0 && Number(n) <= 1e9;

// Only the announced death of an uncleaned player has a pending will. The will for
// death n belongs to life n - 1, while guesses after that death belong to life n.
async function willSeat(store: Store, code: string, b: any) {
  const seat = await store.getSeat(code, b.seat);
  const view = seat?.view;
  if (view?.game !== b.game || view.alive !== false || view._willLife !== b.life) fail(403, "No will is due for that player.");
  return seat!;
}
async function checkGuess(store: Store, code: string, seat: any, b: any) {
  const a = seat.view && seat.view.afterlife;
  if (!a || !validGame(a.game)) fail(403, "You can’t guess right now.");
  if (b.game !== a.game || b.life !== a.life) fail(409, "The game has moved on. Your screen will update.");
  if (a.open !== true) fail(409, GAME_OVER);
  if (!Number.isInteger(b.rev) || b.rev < 1 || b.rev > 1e9) fail(400, "Bad guess.");
  const winner = b.winner == null ? null : b.winner;
  if (winner !== null && !AFTERLIFE_WINNERS.includes(winner)) fail(400, "Pick Town, Mafia or Someone else.");
  const picks: unknown[] = Array.isArray(b.mafia) ? b.mafia : fail(400, "Bad guess.");
  if (picks.length > LIMITS.seats || !picks.every(validId) || new Set(picks).size !== picks.length) fail(400, "Bad guess.");
  if (picks.length && a.mafia !== true) fail(400, "You’ve seen the Mafia, so just guess who wins.");
  // a living player can be picked; a pick already saved stays allowed after that player dies
  const listed = (id: unknown) => (a.choices || []).some((c: any) => c && c.id === id);
  if (picks.some(id => !listed(id))) {
    const { saved } = await store.getGuess(code, a.game, seat.seat_id, a.life);
    if (picks.some(id => !listed(id) && !(saved && saved.mafia.includes(id as string)))) fail(400, "That player can’t be chosen.");
  }
  return { game_id: a.game as string, seat_id: seat.seat_id as string, life: a.life as number, rev: b.rev as number, mafia: (picks as string[]).slice().sort(), winner };
}
const chatOut = (rows: any[], me: string) => rows.map(m => ({ id: Number(m.id), name: m.name, body: m.body, at: m.created_at, mine: m.seat_id === me }));

async function hostRoom(store: Store, b: any) {
  const room = await store.getRoom(cleanCode(b.code));
  if (!room) fail(404, "This room no longer exists.");
  if (!sameHash(b.hostSecret, room!.host_hash)) fail(403, "Not the host of this room.");
  return room!;
}
async function playerSeat(store: Store, code: string, seatId: unknown, token: unknown) {
  if (!validId(seatId)) fail(400, "Bad seat.");
  const seat = await store.getSeat(code, seatId as string);
  if (!seat) fail(404, "seat-gone");
  if (!sameHash(token, parseSeat(seat!.token_hash).tok)) fail(403, "seat-reset");
  return seat!;
}

export async function handleRoom(store: Store, method: string, q: Record<string, string>, b: any): Promise<any> {
  const action = q.action || b.action;
  const isPost = method === "POST";
  switch (action) {
    case "config": {
      const c = config();
      // which newer tables exist: until the owner runs the new schema, the features that need them stay hidden
      const [afterlife, wills] = await Promise.all([store.probeAfterlife(), store.probeWills()].map(p => p.then(() => true, () => false)));
      return { realtime: c.url && c.publishableKey ? { url: c.url, key: c.publishableKey } : null, storage: store.kind, features: { afterlife, wills } };
    }
    case "create": {
      if (!isPost) fail(405, "Use POST.");
      try { await store.pruneRooms(new Date(Date.now() - ROOM_TTL_HOURS * 3600e3).toISOString()); } catch { /* housekeeping only */ }
      for (let i = 0; i < 8; i++) {
        const code = newCode(), secret = newSecret();
        if (await store.insertRoom({ code, host_hash: sha(secret), version: 0, public_view: {}, updated_at: new Date().toISOString() })) return { code, hostSecret: secret };
      }
      return fail(503, "Could not create a room. Try again.");
    }
    case "sync": {
      if (!isPost) fail(405, "Use POST.");
      const room = await hostRoom(store, b);
      // Older callers that omit a version still get a new one, even within the same millisecond.
      const version = b.version ?? Math.max(Date.now(), Number(room.version) + 1);
      if (!Number.isSafeInteger(version) || version <= 0) fail(400, "Bad room version.");
      const seats = Array.isArray(b.seats) ? b.seats : fail(400, "seats missing");
      if (seats.length > LIMITS.seats) fail(400, `At most ${LIMITS.seats} players.`);
      const views = b.views && typeof b.views === "object" ? b.views : {};
      const publicView = b.publicView && typeof b.publicView === "object" ? b.publicView : {};
      const deaths = Array.isArray(b.willDeaths) ? b.willDeaths : [];
      const rows = seats.map((s: any, i: number) => {
        if (!s || !validId(s.id) || typeof s.name !== "string") fail(400, "Bad seat data.");
        const view = { ...views[s.id] };
        delete view._willLife;
        const death = deaths.find((k: any) => k?.seat === s.id && k.game === view.game && validLife(k.life));
        if (death && view.alive === false && view.game === publicView.game) view._willLife = death.life;
        if (size(view) > LIMITS.view) fail(413, "A player view is too large.");
        return { seat_id: s.id, ord: i, name: s.name.slice(0, LIMITS.name), view };
      });
      if (size(publicView) > LIMITS.publicView) fail(413, "Public view too large.");
      // Check at the write, since a later announcement can finish while this request is waiting.
      if (!await store.syncRoom(room.code, room.host_hash, version, rows, publicView)) {
        fail(409, "This room already has a newer update.");
      }
      // Cleanup checks which seats still exist, so it can safely run after the announcement.
      await store.pruneGuesses(room.code).catch(() => { /* housekeeping only */ });
      return { ok: true };
    }
    case "status": {
      if (!isPost) fail(405, "Use POST.");
      const room = await hostRoom(store, b);
      const seats = await store.listSeats(room.code);
      const votes = typeof b.voteKey === "string" && b.voteKey ? await store.listVotes(room.code, b.voteKey) : [];
      // newer tables: if they are missing, rooms keep working without phone choices or chat
      let night: any[] = [], chat: any[] = [];
      if (typeof b.nightKey === "string" && b.nightKey) { try { night = await store.listNightActions(room.code, b.nightKey); } catch { night = []; } }
      if (b.chat) { try { chat = await store.listChat(room.code, null, 120); } catch { chat = []; } }
      return {
        seats: seats.map(s => ({ id: s.seat_id, name: s.name, claimed: !!s.token_hash, seen: !!s.seen_at })),
        votes: votes.map(v => ({ seat: v.seat_id, target: v.target, at: v.updated_at, key: b.voteKey })),
        night: night.map(r => ({ step: r.step_key, seat: r.seat_id, ab: r.ab, targets: r.targets || [], opts: r.opts || {}, at: r.updated_at, key: b.nightKey })),
        chat: chat.map(m => ({ id: Number(m.id), channel: m.channel, name: m.name, body: m.body, at: m.created_at })),
      };
    }
    case "resetSeat": {
      if (!isPost) fail(405, "Use POST.");
      const room = await hostRoom(store, b);
      if (!validId(b.seatId)) fail(400, "Bad seat.");
      // shut the seat with a marker no phone holds: the old phone can't save again and nobody can join, until what was saved
      // for the seat is cleared. Only then is it free. If clearing fails the seat stays shut, and resetting again finishes it.
      const marker = `reset-${newSecret()}`; // no ":", so it never reads as a token with a PIN
      await store.patchSeat(room.code, b.seatId, { token_hash: marker, claimed_at: null, seen_at: null });
      if (await store.clearSeat(room.code, b.seatId, marker)) await store.swapSeatToken(room.code, b.seatId, marker, null);
      return { ok: true };
    }
    case "close": {
      if (!isPost) fail(405, "Use POST.");
      const room = await hostRoom(store, b);
      await store.deleteRoom(room.code);
      return { ok: true };
    }
    case "seats": {
      const code = cleanCode(q.code || b.code);
      const room = await store.getRoom(code);
      if (!room) fail(404, "No room with that code. Check it with the Game Master.");
      const seats = await store.listSeats(code);
      return { code, phase: (room!.public_view && room!.public_view.phase) || "setup", seats: seats.map(s => ({ id: s.seat_id, name: s.name, claimed: !!s.token_hash, pin: !!parseSeat(s.token_hash).pin })) };
    }
    case "claim": {
      if (!isPost) fail(405, "Use POST.");
      const code = cleanCode(b.code);
      if (!validId(b.seatId)) fail(400, "Bad seat.");
      const seat = await store.getSeat(code, b.seatId);
      if (!seat) fail(404, "That name is no longer in the game.");
      const token = newSecret(), pin = newPin(), packed = packSeat(sha(token), pinHash(code, b.seatId, pin), 0);
      if (!(await store.claimSeat(code, b.seatId, packed))) fail(409, `Someone has already joined as ${seat!.name}. If it was you on another phone, use your PIN. If not, ask the Game Master to reset that seat.`);
      // a new person starts with nothing private left from whoever held the seat before (a removed seat added back, say).
      // Cleared before the token leaves, so nothing in the seat is theirs yet, and only while the seat is still this claim's:
      // if it was reset meanwhile, this claim lost it. If clearing fails, the seat is let go again. A PIN rejoin is the
      // same person, so it keeps everything.
      let mine = false;
      try { mine = await store.clearSeat(code, b.seatId, packed); }
      catch (e) { await store.swapSeatToken(code, b.seatId, packed, null).catch(() => { /* the Game Master can reset it */ }); throw e; }
      if (!mine) fail(409, "The Game Master just reset that seat. Try again.");
      return { token, name: seat!.name, pin };
    }
    case "rejoin": {
      // Move a seat to this phone with its PIN. The old phone's token stops working. Five wrong PINs lock the seat until the Game Master resets it.
      if (!isPost) fail(405, "Use POST.");
      const code = cleanCode(b.code);
      if (!validId(b.seatId)) fail(400, "Bad seat.");
      const pin = String(b.pin || "");
      if (!/^\d{4}$/.test(pin)) fail(400, "The PIN is 4 digits.");
      const seat = await store.getSeat(code, b.seatId);
      if (!seat) fail(404, "That name is no longer in the game.");
      if (!seat!.token_hash) fail(409, "Nobody has joined with this name yet — join it normally.");
      const cur = parseSeat(seat!.token_hash);
      if (!cur.pin) fail(409, "This seat has no PIN. Ask the Game Master to reset it, then join again.");
      if (cur.fails >= PIN_TRIES) fail(423, "Too many wrong PINs. Ask the Game Master to reset this seat.");
      if (sameText(pinHash(code, b.seatId, pin), cur.pin)) {
        const token = newSecret();
        if (!(await store.swapSeatToken(code, b.seatId, seat!.token_hash, packSeat(sha(token), cur.pin, 0)))) fail(409, "Try again in a moment.");
        return { token, name: seat!.name, pin };
      }
      const fails = cur.fails + 1;
      if (!(await store.swapSeatToken(code, b.seatId, seat!.token_hash, packSeat(cur.tok, cur.pin, fails)))) fail(409, "Try again in a moment.");
      return fail(403, fails >= PIN_TRIES ? "Wrong PIN. This seat is now locked — ask the Game Master to reset it." : `Wrong PIN. ${PIN_TRIES - fails} ${PIN_TRIES - fails === 1 ? "try" : "tries"} left.`);
    }
    case "stageLink": {
      if (!isPost) fail(405, "Use POST.");
      const room = await hostRoom(store, b);
      return { key: stageKey(room.host_hash) };
    }
    case "stage": {
      // The TV screen: only what every phone already sees (the public view and who has joined), so the room code alone opens it —
      // typed on a TV remote at /tv. Older links still carry the host's stage key; it is no longer needed.
      const code = cleanCode(q.code);
      const room = await store.getRoom(code);
      if (!room) fail(404, "room-gone");
      const seats = await store.listSeats(code);
      return { code, version: room!.version, publicView: room!.public_view || {}, seats: seats.map(s => ({ id: s.seat_id, name: s.name, joined: !!s.token_hash })), now: Date.now(), at: room!.updated_at ? Date.parse(room!.updated_at) : null };
    }
    case "view": {
      const code = cleanCode(q.code);
      const seat = await playerSeat(store, code, q.seat, q.token);
      if (q.seen === "1" && !seat.seen_at) await store.patchSeat(code, seat.seat_id, { seen_at: new Date().toISOString() });
      const room = await store.getRoom(code);
      if (!room) fail(404, "room-gone");
      const pv = room!.public_view || {};
      const myVote = pv.vote && pv.vote.key ? await store.getVote(code, seat.seat_id, pv.vote.key) : null;
      const view = { ...seat.view };
      delete view._willLife; // host-only permission, including after the game ends
      let chat: any[] | null = null;
      if (view.chat && view.chat.channel) { try { chat = chatOut(await store.listChat(code, view.chat.channel, CHAT_PAGE), seat.seat_id); } catch { chat = null; } }
      let sent: Record<string, any> = {};
      if (view.night && view.night.key) {
        try { for (const r of await store.listNightActions(code, view.night.key)) if ((view.night.steps || []).some((x: any) => x.key === r.step_key)) sent[r.step_key] = { ab: r.ab, targets: r.targets || [], opts: r.opts || {}, at: r.updated_at, mine: r.seat_id === seat.seat_id }; }
        catch { sent = {}; }
      }
      // this seat's own guesses, so a reload or a rejoin shows them: missing (no key), empty (saved: null) or failed
      let afterlife: any;
      if (view.afterlife && validGame(view.afterlife.game)) {
        try { afterlife = await store.getGuess(code, view.afterlife.game, seat.seat_id, view.afterlife.life); } catch { afterlife = { failed: true }; }
        // the seat may have been reset and taken while that was read: only the phone that still holds it gets them
        if (afterlife?.saved) await playerSeat(store, code, q.seat, q.token);
      }
      let will;
      if (view.will?.open && validGame(view.game) && view.will.game === view.game && validLife(view.will.life)) {
        try { will = { saved: await store.getWill(code, view.game, seat.seat_id, view.will.life), closed: false }; }
        catch { will = { failed: true }; }
        if (will.saved) {
          const latest = await playerSeat(store, code, q.seat, q.token);
          if (latest.view?.game !== view.game || !latest.view.will?.open || latest.view.will.life !== view.will.life) will = { saved: null, closed: true };
        }
      }
      // now/at (both server time) let a phone tell how old the Game Master's last update is without trusting its own clock
      return { version: room!.version, name: seat.name, view, publicView: pv, myVote: myVote ? myVote.target : null, chat, sent, now: Date.now(), at: room!.updated_at ? Date.parse(room!.updated_at) : null, ...(afterlife ? { afterlife } : {}), ...(will ? { will } : {}) };
    }
    case "vote": {
      if (!isPost) fail(405, "Use POST.");
      const code = cleanCode(b.code);
      const seat = await playerSeat(store, code, b.seat, b.token);
      const room = await store.getRoom(code);
      const v = room && room.public_view && room.public_view.vote;
      if (!v || v.key !== b.voteKey) fail(409, "Voting is closed.");
      if (!(v.eligible || []).includes(seat.seat_id)) fail(403, "You can't vote right now.");
      const t = b.target == null ? null : String(b.target);
      const ok = t === null || (t === "skip" && v.allowSkip) || (v.nominees || []).some((n: any) => n.id === t);
      if (!ok) fail(400, "That player is not on trial.");
      await store.upsertVote(code, seat.seat_id, v.key, t);
      return { ok: true, target: t };
    }
    case "act": {
      if (!isPost) fail(405, "Use POST.");
      const code = cleanCode(b.code);
      const seat = await playerSeat(store, code, b.seat, b.token);
      const row = checkNightChoice(seat.view, b);
      await store.upsertNightAction(code, Object.assign({ night_key: seat.view.night.key, seat_id: seat.seat_id }, row));
      return { ok: true };
    }
    case "chat": {
      if (!isPost) fail(405, "Use POST.");
      const code = cleanCode(b.code);
      const seat = await playerSeat(store, code, b.seat, b.token);
      const c = seat.view && seat.view.chat;
      if (!c || !c.channel) fail(403, "There is no chat for you in this game.");
      if (!c.open) fail(409, "The chat is closed until night falls.");
      const body = String(b.body || "").replace(/\s+/g, " ").trim();
      if (!body) fail(400, "Type a message first.");
      if (body.length > CHAT_MAX) fail(400, `Keep it under ${CHAT_MAX} characters.`);
      await store.insertChat(code, { channel: c.channel, seat_id: seat.seat_id, name: seat.name, body });
      return { ok: true, chat: chatOut(await store.listChat(code, c.channel, CHAT_PAGE), seat.seat_id) };
    }
    case "will": {
      if (!isPost) fail(405, "Use POST.");
      const code = cleanCode(b.code);
      const seat = await playerSeat(store, code, b.seat, b.token);
      const w = seat.view?.will;
      if (!w?.open || seat.view.alive !== true) fail(403, "You can’t edit a will right now.");
      if (!validGame(b.game) || !validLife(b.life) || b.game !== seat.view.game || b.game !== w.game || b.life !== w.life) fail(409, "The game has moved on.");
      if (!Number.isInteger(b.rev) || b.rev < 1 || b.rev > 1e9 || typeof b.body !== "string" || [...b.body].length > 300 || /[\u0000\ud800-\udfff]/u.test(b.body)) fail(400, "Enter up to 300 characters.");
      const { game, life, rev, body } = b;
      const result = await store.saveWill(code, b.seat, parseSeat(seat.token_hash).tok, { game, life, rev, body });
      if (result === "gone") fail(403, "seat-reset");
      if (result === "closed" || result === "stale") fail(409, "Check the latest saved will.");
      return { ok: true, rev };
    }
    case "readWill": {
      if (!isPost) fail(405, "Use POST.");
      const room = await hostRoom(store, b);
      if (!validId(b.seat) || !validGame(b.game) || !validLife(b.life)) fail(400, "Bad will request.");
      const pv = room.public_view;
      if (pv?.game !== b.game || !pv.players?.some((p: any) => p.id === b.seat && p.alive === false)) fail(403, "No announced death.");
      const seat = await willSeat(store, room.code, b);
      if (!seat.token_hash) return { body: null };
      if (seat.token_hash.startsWith("reset-")) fail(409, "The seat changed. Try again.");
      const saved = await store.getWill(room.code, b.game, b.seat, b.life);
      const latest = await willSeat(store, room.code, b);
      if (parseSeat(seat.token_hash).tok !== parseSeat(latest.token_hash).tok) fail(409, "The seat changed. Try again.");
      return { body: saved?.body ?? null };
    }
    case "guess": {
      if (!isPost) fail(405, "Use POST.");
      const code = cleanCode(b.code);
      const seat = await playerSeat(store, code, b.seat, b.token);
      const r = await store.saveGuess(code, await checkGuess(store, code, seat, b), parseSeat(seat.token_hash).tok);
      if (r.result === "gone") fail(403, "seat-reset");
      if (r.result === "closed") fail(409, GAME_OVER);
      if (r.result === "stale") fail(409, "A newer change is already saved.");
      return { ok: true, rev: r.rev };
    }
    case "closeGuesses": {
      // the Game Master's phone, once the game has ended and before the result reaches any screen
      if (!isPost) fail(405, "Use POST.");
      const room = await hostRoom(store, b);
      if (!validGame(b.game)) fail(400, "Bad game.");
      const list = await store.closeGuesses(room.code, b.game);
      return list === null ? { missing: true } : { guesses: list };
    }
    case "openGuesses": {
      // the Game Master undid the end
      if (!isPost) fail(405, "Use POST.");
      const room = await hostRoom(store, b);
      if (!validGame(b.game)) fail(400, "Bad game.");
      await store.openGuesses(room.code, b.game);
      return { ok: true };
    }
    default: return fail(400, "Unknown action.");
  }
}
