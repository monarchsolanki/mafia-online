// API tests: every room action, host accounts and the library, on (1) the memory store and (2) a stand-in for
// Supabase's REST API; plus the connection checker and the real route handlers.
/* eslint-disable @typescript-eslint/no-explicit-any */
import http from "node:http";
import { willRoomSuite } from "./willsRoom";
import { AddressInfo } from "node:net";
import { describe, test, expect, beforeAll, afterAll } from "vitest";
import { handleRoom } from "@/lib/server/rooms";
import { memoryStore, getStore, config, diagnose, type Store } from "@/lib/server/store";
import { HttpError } from "@/lib/server/http";
import { signup, login, recover, currentHost, sessionCookie, COOKIE } from "@/lib/server/auth";
import { saveItem, listItems, getItem, deleteItem } from "@/lib/server/library";

const ENV_KEYS = ["SUPABASE_URL", "SUPABASE_SECRET_KEY", "SUPABASE_PUBLISHABLE_KEY", "VERCEL"];
function withEnv(e: Record<string, string>) {
  for (const k of ENV_KEYS) delete process.env[k];
  Object.assign(process.env, e);
  delete (globalThis as any).__omertaMemoryStore;
}
async function expectErr(p: Promise<unknown>, status: number) {
  try { await p; } catch (e: any) { expect(e.status, e.message).toBe(status); return e; }
  throw new Error(`expected an error with status ${status}`);
}

// ---- a minimal PostgREST stand-in: eq / is.null / lt / not.in filters, select, order, upsert-merge, PATCH representation, DELETE
function fakePostgrest() {
  const db: Record<string, any[]> = { rooms: [], seats: [], votes: [], night_actions: [], chat_messages: [], hosts: [], host_sessions: [], host_items: [], afterlife_guesses: [], last_wills: [] };
  const keys: Record<string, string[]> = { rooms: ["code"], seats: ["room_code", "seat_id"], votes: ["room_code", "seat_id", "vote_key"], night_actions: ["room_code", "night_key", "step_key"], chat_messages: ["id"], hosts: ["id"], host_sessions: ["token_hash"], host_items: ["id"], afterlife_guesses: ["room_code", "game_id", "seat_id", "life"] };
  let seq = 0;
  const unique: Record<string, string[]> = { hosts: ["username"] };
  const seen: string[] = []; let mode = "";
  const match = (row: any, filters: any[]) => filters.every(([col, op, val]) => op === "eq" ? String(row[col]) === val : op === "neq" ? String(row[col]) !== val : op === "is" ? (val === "null" ? row[col] == null : false) : op === "not.is" ? (val === "null" ? row[col] != null : false) : op === "lt" ? (typeof row[col] === "number" ? row[col] < +val : String(row[col]) < val) : op === "not.in" ? !val.includes(String(row[col])) : true);
  // The SQL functions in supabase/schema.sql, each one step like the database's lock makes them.
  const rpc: Record<string, (a: any) => any> = {
    room_sync(a) {
      const room = db.rooms.find(r => r.code === a.p_room && r.host_hash === a.p_host);
      if (!room || room.version >= a.p_version) return false;
      const keep = new Set(a.p_seats.map((s: any) => s.seat_id));
      const retained = (s: any) => s.room_code !== a.p_room || keep.has(s.seat_id);
      db.seats = db.seats.filter(retained);
      if (db.last_wills) db.last_wills = db.last_wills.filter(retained);
      for (const row of a.p_seats) {
        const seat = db.seats.find(s => s.room_code === a.p_room && s.seat_id === row.seat_id);
        if (seat) Object.assign(seat, row);
        else db.seats.push({ room_code: a.p_room, token_hash: null, claimed_at: null, seen_at: null, ...row });
      }
      Object.assign(room, { version: a.p_version, public_view: a.p_public, updated_at: new Date().toISOString() });
      return true;
    },
    will_save(a) {
      const seat = db.seats.find(s => s.room_code === a.p_room && s.seat_id === a.p_seat);
      if (!seat || !a.p_tok || seat.token_hash?.split(":")[0] !== a.p_tok) return "gone";
      const v = seat.view, w = v?.will;
      if (!v?.alive || v.game !== a.p_game || !w?.open || w.game !== a.p_game || w.life !== a.p_life) return "closed";
      const row = db.last_wills.find(r => r.room_code === a.p_room && r.seat_id === a.p_seat && r.game_id === a.p_game && r.life === a.p_life);
      if (row && row.rev >= a.p_rev) return row.rev === a.p_rev && row.body === a.p_body ? "same" : "stale";
      if (row) Object.assign(row, { rev: a.p_rev, body: a.p_body });
      else db.last_wills.push({ room_code: a.p_room, seat_id: a.p_seat, game_id: a.p_game, life: a.p_life, rev: a.p_rev, body: a.p_body });
      return "saved";
    },
    will_clear(a) {
      const seat = db.seats.find(s => s.room_code === a.p_room && s.seat_id === a.p_seat);
      if (!seat || seat.token_hash !== a.p_holder) return false;
      db.last_wills = db.last_wills.filter(r => r.room_code !== a.p_room || r.seat_id !== a.p_seat);
      return true;
    },
    afterlife_save(a) {
      const rows = db.afterlife_guesses, same = (r: any) => r.room_code === a.p_room && r.game_id === a.p_game;
      const seat = db.seats.find(r => r.room_code === a.p_room && r.seat_id === a.p_seat);
      if (!seat || !seat.token_hash || !a.p_tok || String(seat.token_hash).split(":")[0] !== a.p_tok) return { result: "gone", rev: 0 };
      if (rows.some(r => same(r) && r.seat_id === "*")) return { result: "closed", rev: 0 };
      const cur = rows.find(r => same(r) && r.seat_id === a.p_seat && r.life === a.p_life);
      if (cur && (a.p_rev < cur.rev || (a.p_rev === cur.rev && (JSON.stringify(cur.mafia) !== JSON.stringify(a.p_mafia) || cur.winner !== a.p_winner)))) return { result: "stale", rev: cur.rev };
      if (cur && a.p_rev === cur.rev) return { result: "same", rev: cur.rev };
      const at = new Date().toISOString();
      if (cur) Object.assign(cur, { rev: a.p_rev, mafia: a.p_mafia, winner: a.p_winner, updated_at: at });
      else rows.push({ room_code: a.p_room, game_id: a.p_game, seat_id: a.p_seat, life: a.p_life, rev: a.p_rev, mafia: a.p_mafia, winner: a.p_winner, closed: null, updated_at: at });
      return { result: "saved", rev: a.p_rev };
    },
    afterlife_close(a) {
      const rows = db.afterlife_guesses, same = (r: any) => r.room_code === a.p_room && r.game_id === a.p_game;
      const done = rows.find(r => same(r) && r.seat_id === "*"); if (done) return done.closed;
      const list = rows.filter(r => same(r) && r.seat_id !== "*").sort((x, y) => (x.seat_id < y.seat_id ? -1 : x.seat_id > y.seat_id ? 1 : x.life - y.life))
        .map(r => ({ seat: r.seat_id, life: r.life, mafia: r.mafia, winner: r.winner, rev: r.rev, at: Date.parse(r.updated_at) }));
      rows.push({ room_code: a.p_room, game_id: a.p_game, seat_id: "*", life: 0, rev: 0, mafia: [], winner: null, closed: list, updated_at: new Date().toISOString() });
      return list;
    },
    afterlife_open(a) { db.afterlife_guesses = db.afterlife_guesses.filter(r => !(r.room_code === a.p_room && r.game_id === a.p_game && r.seat_id === "*")); return null; },
    afterlife_clear(a) {
      const seat = db.seats.find(r => r.room_code === a.p_room && r.seat_id === a.p_seat);
      if (!seat || seat.token_hash !== a.p_holder) return false;
      db.afterlife_guesses = db.afterlife_guesses.filter(r => !(r.room_code === a.p_room && r.seat_id === a.p_seat));
      return true;
    },
    afterlife_prune(a) {
      db.afterlife_guesses = db.afterlife_guesses.filter(r => r.room_code !== a.p_room || r.seat_id === "*" || db.seats.some(x => x.room_code === a.p_room && x.seat_id === r.seat_id));
      return null;
    },
  };
  const server = http.createServer((req, res) => {
    let body = ""; req.on("data", c => (body += c)); req.on("end", () => {
      const send = (status: number, data: any) => { res.statusCode = status; res.setHeader("Content-Type", "application/json"); res.end(data === null ? "" : JSON.stringify(data)); };
      const u = new URL(req.url!, "http://x"); const table = u.pathname.replace("/rest/v1/", "");
      seen.push(`${req.method} ${req.url}`);
      if (mode === "missing") return send(404, { code: "PGRST205", message: "Could not find the table 'public.rooms' in the schema cache" });
      if (mode === "badkey") return send(401, { message: "Invalid API key" });
      if (mode === "paused") return send(540, { message: "Project is paused" });
      if (mode === "origin") { res.statusCode = 526; res.setHeader("Content-Type", "text/plain"); return res.end("<title>supabase.co | 526: Invalid SSL certificate</title>"); }
      if (!req.headers.apikey) return send(401, { message: "no apikey" });
      if (table.startsWith("rpc/")) {
        const fn = rpc[table.slice(4)];
        const backing = table === "rpc/room_sync" ? db.rooms : table.startsWith("rpc/will_") ? db.last_wills : db.afterlife_guesses;
        if (!fn || req.method !== "POST" || !backing) return send(404, { code: "PGRST202", message: `Could not find the function public.${table.slice(4)} in the schema cache` });
        const out = fn(JSON.parse(body || "{}")); return out === null ? send(204, null) : send(200, out);
      }
      if (!db[table]) return send(404, { code: "PGRST205", message: `Could not find the table 'public.${table}' in the schema cache` });
      const filters: any[] = []; let order: string[] | null = null; let onConflict: string[] | null = null; let limit = 0;
      for (const [k, v] of u.searchParams) {
        if (k === "select") continue; if (k === "order") { order = v.split("."); continue; } if (k === "on_conflict") { onConflict = v.split(","); continue; }
        if (k === "limit") { limit = +v; continue; }
        if (v.startsWith("eq.")) filters.push([k, "eq", v.slice(3)]); else if (v.startsWith("neq.")) filters.push([k, "neq", v.slice(4)]); else if (v.startsWith("is.")) filters.push([k, "is", v.slice(3)]);
        else if (v.startsWith("lt.")) filters.push([k, "lt", v.slice(3)]);
        else if (v.startsWith("not.is.")) filters.push([k, "not.is", v.slice(7)]);
        else if (v.startsWith("not.in.(")) filters.push([k, "not.in", v.slice(8, -1).split(",")]); else return send(400, { message: `bad filter ${k}=${v}` });
      }
      const prefer = String(req.headers.prefer || ""); const rows = db[table];
      if (req.method === "GET") {
        let out = rows.filter(r => match(r, filters));
        if (order) { const [col, dir] = order; out = out.slice().sort((a, b) => (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (dir === "desc" ? -1 : 1)); }
        if (limit) out = out.slice(0, limit);
        return send(200, out);
      }
      if (req.method === "POST") {
        const items = [].concat(JSON.parse(body)); const k = onConflict || keys[table];
        for (const it of items as any[]) {
          const ex = rows.find(r => k.every(c => r[c] === it[c]));
          if (ex) { if (!prefer.includes("resolution=merge-duplicates")) return send(409, { message: "duplicate key" }); Object.assign(ex, it); continue; }
          if ((unique[table] || []).some(c => rows.some(r => r[c] === it[c]))) return send(409, { message: "duplicate key" });
          rows.push(Object.assign(table === "seats" ? { token_hash: null, claimed_at: null, seen_at: null } : {}, table === "chat_messages" ? { id: ++seq, created_at: new Date().toISOString() } : {}, it));
        }
        return send(prefer.includes("return=representation") ? 201 : 201, prefer.includes("return=representation") ? items : null);
      }
      if (req.method === "PATCH") { const p = JSON.parse(body); const hit = rows.filter(r => match(r, filters)); hit.forEach(r => Object.assign(r, p)); return send(200, prefer.includes("return=representation") ? hit : null); }
      if (req.method === "DELETE") {
        const del = rows.filter(r => match(r, filters)); db[table] = rows.filter(r => !del.includes(r));
        if (table === "rooms") for (const r of del) for (const t of ["seats", "votes", "night_actions", "chat_messages", "afterlife_guesses", "last_wills"]) if (db[t]) db[t] = db[t].filter(s => s.room_code !== r.code);
        if (table === "seats" && db.last_wills) db.last_wills = db.last_wills.filter(r => !del.some(s => s.room_code === r.room_code && s.seat_id === r.seat_id));
        if (table === "hosts") for (const r of del) { db.host_sessions = db.host_sessions.filter(s => s.host_id !== r.id); db.host_items = db.host_items.filter(s => s.host_id !== r.id); }
        return send(204, null);
      }
      send(405, {});
    });
  });
  return new Promise<{ url: string; db: typeof db; rpc: typeof rpc; seen: string[]; setMode: (m: string) => void; close: () => void }>(r =>
    server.listen(0, "127.0.0.1", () => r({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, db, rpc, seen, setMode: m => { mode = m; }, close: () => server.close() })));
}

function roomSuite(label: string, makeStore: () => Store) {
  test.each(["before seats", "during cleanup"])(label + ": a delayed sync %s cannot undo an announcement", async stall => {
    const store = makeStore();
    const post = (action: string, b: object) => handleRoom(store, "POST", { action }, b);
    const host = await post("create", {});
    const { code } = host;
    const seats = Array.from({ length: 20 }, (_, i) => ({ id: "p" + i, name: "Seat " + i }));
    const seat = "p6", game = "g1";
    const sync = (version: number, alive: boolean, list = seats) => post("sync", {
      ...host, version, seats: list,
      views: { [seat]: { game, alive, will: alive ? { game, life: 0, open: true } : undefined } },
      publicView: { game, phase: alive ? "night" : "day", players: list.map(p => ({ ...p, alive: p.id !== seat || alive })) },
    });
    await sync(100, true);
    const { token } = await post("claim", { code, seatId: seat });
    let unblock!: () => void, arrived!: () => void;
    const gate = new Promise<void>(ok => { unblock = ok; });
    const waiting = new Promise<void>(ok => { arrived = ok; });
    // Hold a request that already read the old version, or one between seat removal and the old public write.
    if (stall === "before seats") {
      const get = store.getRoom;
      store.getRoom = async id => {
        store.getRoom = get;
        const room = await get(id);
        arrived(); await gate;
        return room;
      };
    } else {
      const prune = store.pruneGuesses;
      store.pruneGuesses = async id => {
        store.pruneGuesses = prune;
        arrived(); await gate;
        return prune(id);
      };
    }
    const early = sync(101, true, seats.slice(0, 19)).catch(e => e.status);
    await waiting;
    try { await sync(102, false); } finally { unblock(); }
    expect(await early).toEqual(stall === "before seats" ? 409 : { ok: true });
    const phone = await handleRoom(store, "GET", { action: "view", code, seat, token }, {});
    const tv = await handleRoom(store, "GET", { action: "stage", code }, {});
    expect([phone.view.alive, tv.publicView.players[6].alive]).toEqual([false, false]);
    expect([phone.version, tv.version, tv.seats.length]).toEqual([102, 102, 20]);
    await expectErr(post("will", { code, seat, token, game, life: 0, rev: 1, body: "Too late" }), 403);
    await expectErr(sync(102, true), 409);
    await expectErr(sync(101, true, []), 409);
    expect((await store.getSeat(code, seat))?.view.alive).toBe(false);
  });

  test(`${label}: rooms — create, sync, claim, view, vote, reset, close`, async () => {
    const store = makeStore();
    const call = (method: string, q: any, b?: any) => handleRoom(store, method, q || {}, b || {});
    const { code, hostSecret } = await call("POST", { action: "create" });
    expect(code).toMatch(/^[A-Z]{5}$/); expect(hostSecret.length).toBeGreaterThan(20);
    const seats = [{ id: "p1", name: "Priya" }, { id: "p2", name: "Rahul" }, { id: "p3", name: "Aman" }];
    const views = { p1: { card: { roleName: "Doctor" } }, p2: { card: { roleName: "Godfather" } }, p3: { card: { roleName: "Villager" } } };
    await call("POST", { action: "sync" }, { code, hostSecret, version: 5, seats, views, publicView: { phase: "setup", vote: null } });
    await expectErr(call("POST", { action: "sync" }, { code, hostSecret: "wrong", seats, views }), 403);
    const list = await call("GET", { action: "seats", code: code.toLowerCase() });
    expect(list.seats.map((s: any) => s.name).join()).toBe("Priya,Rahul,Aman");
    expect(JSON.stringify(list)).not.toContain("Godfather");
    const c1 = await call("POST", { action: "claim" }, { code, seatId: "p1" });
    await expectErr(call("POST", { action: "claim" }, { code, seatId: "p1" }), 409);
    const v1 = await call("GET", { action: "view", code, seat: "p1", token: c1.token, seen: "1" });
    expect(v1.view.card.roleName).toBe("Doctor"); expect(JSON.stringify(v1)).not.toContain("Godfather");
    await expectErr(call("GET", { action: "view", code, seat: "p2", token: c1.token }), 403);
    await expectErr(call("GET", { action: "view", code, seat: "p1", token: "nope" }), 403);
    let st = await call("POST", { action: "status" }, { code, hostSecret });
    expect(st.seats.find((s: any) => s.id === "p1")).toMatchObject({ claimed: true, seen: true });
    await expectErr(call("POST", { action: "vote" }, { code, seat: "p1", token: c1.token, voteKey: "D1R1", target: "p2" }), 409);
    await call("POST", { action: "sync" }, { code, hostSecret, version: 6, seats, views, publicView: { phase: "day", vote: { key: "D1R1", nominees: [{ id: "p2", name: "Rahul" }], allowSkip: true, eligible: ["p1", "p2"] } } });
    await call("POST", { action: "vote" }, { code, seat: "p1", token: c1.token, voteKey: "D1R1", target: "p2" });
    await expectErr(call("POST", { action: "vote" }, { code, seat: "p1", token: c1.token, voteKey: "D1R1", target: "p3" }), 400);
    expect((await call("GET", { action: "view", code, seat: "p1", token: c1.token })).myVote).toBe("p2");
    await call("POST", { action: "vote" }, { code, seat: "p1", token: c1.token, voteKey: "D1R1", target: "skip" });
    st = await call("POST", { action: "status" }, { code, hostSecret, voteKey: "D1R1" });
    expect(st.votes).toHaveLength(1); expect(st.votes[0]).toMatchObject({ target: "skip", seat: "p1" });
    const c3 = await call("POST", { action: "claim" }, { code, seatId: "p3" });
    await expectErr(call("POST", { action: "vote" }, { code, seat: "p3", token: c3.token, voteKey: "D1R1", target: "p2" }), 403);
    await call("POST", { action: "sync" }, { code, hostSecret, version: 7, seats: seats.slice(0, 2), views, publicView: { phase: "day" } });
    await expectErr(call("GET", { action: "view", code, seat: "p3", token: c3.token }), 404);
    await call("POST", { action: "resetSeat" }, { code, hostSecret, seatId: "p1" });
    await expectErr(call("GET", { action: "view", code, seat: "p1", token: c1.token }), 403);
    expect((await call("POST", { action: "claim" }, { code, seatId: "p1" })).token).toBeTruthy();
    expect((await call("POST", { action: "status" }, { code, hostSecret })).seats).toHaveLength(2);
    await call("POST", { action: "close" }, { code, hostSecret });
    await expectErr(call("GET", { action: "seats", code }), 404);
  });

  test(`${label}: rooms — a PIN moves a seat to another phone; five wrong PINs lock it`, async () => {
    const store = makeStore();
    const call = (method: string, q: any, b?: any) => handleRoom(store, method, q || {}, b || {});
    const { code, hostSecret } = await call("POST", { action: "create" });
    const seats = [{ id: "p1", name: "Priya" }, { id: "p2", name: "Rahul" }];
    await call("POST", { action: "sync" }, { code, hostSecret, version: 1, seats, views: { p1: { card: { roleName: "Doctor" } }, p2: {} }, publicView: { phase: "setup" } });
    const c1 = await call("POST", { action: "claim" }, { code, seatId: "p1" });
    expect(c1.pin).toMatch(/^\d{4}$/);
    const listed = (await call("GET", { action: "seats", code })).seats;
    expect(listed.find((x: any) => x.id === "p1")).toMatchObject({ claimed: true, pin: true });
    expect(listed.find((x: any) => x.id === "p2")).toMatchObject({ claimed: false, pin: false });
    expect(JSON.stringify(listed)).not.toContain(c1.pin);
    // the right PIN: a new token for the new phone, and the old phone is out
    await expectErr(call("POST", { action: "rejoin" }, { code, seatId: "p1", pin: "12" }), 400);
    await expectErr(call("POST", { action: "rejoin" }, { code, seatId: "p2", pin: "1234" }), 409); // nobody has joined as Rahul
    const r1 = await call("POST", { action: "rejoin" }, { code, seatId: "p1", pin: c1.pin });
    expect(r1.token).toBeTruthy(); expect(r1.token).not.toBe(c1.token); expect(r1.name).toBe("Priya");
    expect((await call("GET", { action: "view", code, seat: "p1", token: r1.token })).view.card.roleName).toBe("Doctor");
    await expectErr(call("GET", { action: "view", code, seat: "p1", token: c1.token }), 403);
    // wrong PINs count down, a right one resets the count, five in a row lock the seat (even against the right PIN)
    const wrong = c1.pin === "0000" ? "1111" : "0000";
    const e1 = await expectErr(call("POST", { action: "rejoin" }, { code, seatId: "p1", pin: wrong }), 403);
    expect(e1.message).toMatch(/4 tries left/);
    const r2 = await call("POST", { action: "rejoin" }, { code, seatId: "p1", pin: c1.pin });
    for (let i = 0; i < 4; i++) await expectErr(call("POST", { action: "rejoin" }, { code, seatId: "p1", pin: wrong }), 403);
    const e5 = await expectErr(call("POST", { action: "rejoin" }, { code, seatId: "p1", pin: wrong }), 403);
    expect(e5.message).toMatch(/locked/);
    await expectErr(call("POST", { action: "rejoin" }, { code, seatId: "p1", pin: c1.pin }), 423);
    expect((await call("GET", { action: "view", code, seat: "p1", token: r2.token })).name).toBe("Priya"); // the phone in hand keeps playing
    // the Game Master's reset clears the PIN and the lock
    await call("POST", { action: "resetSeat" }, { code, hostSecret, seatId: "p1" });
    const c2 = await call("POST", { action: "claim" }, { code, seatId: "p1" });
    expect((await call("POST", { action: "rejoin" }, { code, seatId: "p1", pin: c2.pin })).token).toBeTruthy();
  });

  test(`${label}: rooms — parallel wrong PINs never get past the lock`, async () => {
    const store = makeStore();
    const call = (method: string, q: any, b?: any) => handleRoom(store, method, q || {}, b || {});
    const { code, hostSecret } = await call("POST", { action: "create" });
    await call("POST", { action: "sync" }, { code, hostSecret, version: 1, seats: [{ id: "p1", name: "Priya" }], views: {}, publicView: { phase: "setup" } });
    const c1 = await call("POST", { action: "claim" }, { code, seatId: "p1" });
    const guesses = Array.from({ length: 40 }, (_, i) => String(i).padStart(4, "0")).filter(g => g !== c1.pin);
    // 8 rounds of 39 guesses at once: only one guess per round can be judged (the rest lose the swap and learn nothing)
    const statuses: number[] = [];
    for (let round = 0; round < 8; round++) for (const r of await Promise.allSettled(guesses.map(pin => call("POST", { action: "rejoin" }, { code, seatId: "p1", pin })))) statuses.push(r.status === "rejected" ? (r.reason as any).status : 200);
    expect(statuses.filter(x => x === 403)).toHaveLength(5); // judged and wrong — exactly five, then the lock
    expect(statuses.filter(x => x === 200)).toHaveLength(0);
    expect(new Set(statuses)).toEqual(new Set([403, 409, 423]));
    expect(Number(String((await store.getSeat(code, "p1"))!.token_hash).split(":")[2])).toBe(5);
    await expectErr(call("POST", { action: "rejoin" }, { code, seatId: "p1", pin: c1.pin }), 423);
  });

  test(`${label}: rooms — the stage screen sees only the public view, opened by the room code (a TV remote types it)`, async () => {
    const store = makeStore();
    const call = (method: string, q: any, b?: any) => handleRoom(store, method, q || {}, b || {});
    const { code, hostSecret } = await call("POST", { action: "create" });
    await call("POST", { action: "sync" }, { code, hostSecret, version: 9, seats: [{ id: "p1", name: "Priya" }, { id: "p2", name: "Rahul" }], views: { p1: { card: { roleName: "Godfather" } } }, publicView: { phase: "night", night: 2 } });
    await call("POST", { action: "claim" }, { code, seatId: "p1" });
    await expectErr(call("POST", { action: "stageLink" }, { code, hostSecret: "wrong" }), 403);
    const { key } = await call("POST", { action: "stageLink" }, { code, hostSecret });
    expect(key).toMatch(/^[0-9a-f]{24}$/);
    expect((await call("POST", { action: "stageLink" }, { code, hostSecret })).key).toBe(key); // stable for the room
    for (const st of [await call("GET", { action: "stage", code: code.toLowerCase() }), await call("GET", { action: "stage", code, key }), await call("GET", { action: "stage", code, key: "an-old-or-wrong-key" })]) {
      expect(st.publicView).toEqual({ phase: "night", night: 2 });
      expect(st.seats).toEqual([{ id: "p1", name: "Priya", joined: true }, { id: "p2", name: "Rahul", joined: false }]);
      expect(JSON.stringify(st)).not.toMatch(/Godfather|token|hash/);
    }
    await expectErr(call("GET", { action: "stage", code: "ZZZZZ" }), 404);
  });

  test(`${label}: rooms — night choices from phones and the faction chat`, async () => {
    const store = makeStore();
    const call = (method: string, q: any, b?: any) => handleRoom(store, method, q || {}, b || {});
    const { code, hostSecret } = await call("POST", { action: "create" });
    const seats = [{ id: "m1", name: "Rahul" }, { id: "m2", name: "Priya" }, { id: "d1", name: "Kabir" }, { id: "v1", name: "Isha" }];
    const tg = (ids: string[]) => ids.map(id => ({ id, name: id, ok: true, why: "" }));
    const faction = { key: "mafia", type: "faction", kind: "factionKill", verb: "Kill", carriers: [{ id: "m1", name: "Rahul" }, { id: "m2", name: "Priya" }], carrier: "m1", strong: {}, targets: tg(["d1", "v1"]).concat([{ id: "m1", name: "Rahul", ok: false, why: "Self" } as any]) };
    const chat = { channel: "g1:mafia", label: "The Mafia", open: true, members: [] };
    const doc = { key: "d1", type: "player", title: "Doctor", abilities: [{ id: "heal", verb: "Heal", kind: "heal", target: "any", ok: true, targets: tg(["m1", "m2", "d1", "v1"]) }] };
    const views = { m1: { night: { key: "g1:N1", steps: [faction] }, chat }, m2: { night: { key: "g1:N1", steps: [faction] }, chat }, d1: { night: { key: "g1:N1", steps: [doc] } }, v1: {} };
    await call("POST", { action: "sync" }, { code, hostSecret, version: 1, seats, views, publicView: { phase: "night" } });
    const t: Record<string, string> = {};
    for (const s of seats) t[s.id] = (await call("POST", { action: "claim" }, { code, seatId: s.id })).token;
    const act = (seat: string, b: any) => call("POST", { action: "act" }, Object.assign({ code, seat, token: t[seat], nightKey: "g1:N1" }, b));
    await expectErr(act("m1", { stepKey: "mafia", targets: ["d1"], opts: { carrier: "m1" }, nightKey: "g1:N0" }), 409);
    await expectErr(act("v1", { stepKey: "mafia", targets: ["d1"], opts: { carrier: "m1" } }), 409); // the villager has no night at all
    await expectErr(act("d1", { stepKey: "mafia", targets: ["v1"], opts: { carrier: "m1" } }), 403);
    await expectErr(act("m1", { stepKey: "mafia", targets: ["m1"], opts: { carrier: "m1" } }), 400);
    await expectErr(act("m1", { stepKey: "mafia", targets: ["d1"], opts: { carrier: "v1" } }), 400);
    await act("m1", { stepKey: "mafia", targets: ["d1"], opts: { carrier: "m1", strong: true } });
    await act("m2", { stepKey: "mafia", targets: ["v1"], opts: { carrier: "m2" } }); // a teammate changes the team's choice
    await expectErr(act("d1", { stepKey: "d1", ab: "heal", targets: ["d1", "v1"] }), 400);
    await act("d1", { stepKey: "d1", ab: "heal", targets: ["v1"] });
    let st = await call("POST", { action: "status" }, { code, hostSecret, nightKey: "g1:N1" });
    expect(st.night).toHaveLength(2);
    expect(st.night.find((r: any) => r.step === "mafia")).toMatchObject({ seat: "m2", ab: "factionKill", targets: ["v1"], opts: { carrier: "m2", strong: false } });
    const vm1 = await call("GET", { action: "view", code, seat: "m1", token: t.m1 });
    expect(vm1.sent.mafia).toMatchObject({ targets: ["v1"], mine: false });
    const vd = await call("GET", { action: "view", code, seat: "d1", token: t.d1 });
    expect(Object.keys(vd.sent)).toEqual(["d1"]); expect(vd.chat).toBeNull();
    // chat: only the faction, only while open
    await expectErr(call("POST", { action: "chat" }, { code, seat: "v1", token: t.v1, body: "hi" }), 403);
    await expectErr(call("POST", { action: "chat" }, { code, seat: "m1", token: t.m1, body: "   " }), 400);
    await expectErr(call("POST", { action: "chat" }, { code, seat: "m1", token: t.m1, body: "x".repeat(281) }), 400);
    const sent = await call("POST", { action: "chat" }, { code, seat: "m1", token: t.m1, body: "  Kabir   is the doc  " });
    expect(sent.chat).toHaveLength(1); expect(sent.chat[0]).toMatchObject({ name: "Rahul", body: "Kabir is the doc", mine: true });
    await call("POST", { action: "chat" }, { code, seat: "m2", token: t.m2, body: "agreed" });
    const vm2 = await call("GET", { action: "view", code, seat: "m2", token: t.m2 });
    expect(vm2.chat.map((m: any) => [m.name, m.mine])).toEqual([["Rahul", false], ["Priya", true]]);
    expect(JSON.stringify(await call("GET", { action: "view", code, seat: "v1", token: t.v1 }))).not.toContain("Kabir is the doc");
    st = await call("POST", { action: "status" }, { code, hostSecret, chat: true });
    expect(st.chat.map((m: any) => m.body)).toEqual(["Kabir is the doc", "agreed"]);
    await call("POST", { action: "sync" }, { code, hostSecret, version: 2, seats, views: { m1: { chat: Object.assign({}, chat, { open: false }) } }, publicView: { phase: "day" } });
    await expectErr(call("POST", { action: "chat" }, { code, seat: "m1", token: t.m1, body: "day talk" }), 409);
    await expectErr(act("m1", { stepKey: "mafia", targets: ["d1"], opts: { carrier: "m1" } }), 409);
    await call("POST", { action: "close" }, { code, hostSecret });
  });

  test(`${label}: afterlife — guesses save as revisions, stay private, close once and reopen on undo`, async () => {
    const store = makeStore();
    const call = (method: string, q: any, b?: any) => handleRoom(store, method, q || {}, b || {});
    expect((await call("GET", { action: "config" })).features).toEqual({ afterlife: true, wills: true });
    const { code, hostSecret } = await call("POST", { action: "create" });
    const seats = [{ id: "p1", name: "Priya" }, { id: "p2", name: "Rahul" }, { id: "p3", name: "Aman" }, { id: "p4", name: "Dev" }];
    const both = [{ id: "p2", name: "Rahul" }, { id: "p3", name: "Aman" }];
    const out = (life: number, over?: any) => ({ afterlife: Object.assign({ game: "g1", life, open: true, mafia: true, choices: both }, over) });
    const views: any = { p1: out(1), p2: {}, p3: {}, p4: out(1, { mafia: false }) };
    let version = 0;
    const sync = () => call("POST", { action: "sync" }, { code, hostSecret, version: ++version, seats, views, publicView: { phase: "day", game: "g1" } });
    await sync();
    const tok: Record<string, string> = {};
    for (const s of ["p1", "p2", "p4"]) tok[s] = (await call("POST", { action: "claim" }, { code, seatId: s })).token;
    const guess = (seat: string, b: any) => call("POST", { action: "guess" }, Object.assign({ code, seat, token: tok[seat], game: "g1", life: 1, mafia: [], winner: null }, b));
    const back = async (seat: string) => (await call("GET", { action: "view", code, seat, token: tok[seat] })).afterlife;
    const close = (game = "g1") => call("POST", { action: "closeGuesses" }, { code, hostSecret, game });
    const open = (game = "g1") => call("POST", { action: "openGuesses" }, { code, hostSecret, game });

    // nothing saved yet; a living seat has no afterlife and can't guess
    expect(await back("p1")).toEqual({ saved: null, closed: false });
    expect(await back("p2")).toBeUndefined();
    await expectErr(guess("p2", { rev: 1, winner: "town" }), 403);
    await expectErr(guess("p1", { token: "nope", rev: 1, winner: "town" }), 403);
    // another game or another life is a screen that has moved on
    await expectErr(guess("p1", { game: "g0", rev: 1, winner: "town" }), 409);
    await expectErr(guess("p1", { life: 2, rev: 1, winner: "town" }), 409);
    // only the view's choices, once each, and only the three answers
    await expectErr(guess("p1", { rev: 1, mafia: ["p1"] }), 400);
    await expectErr(guess("p1", { rev: 1, mafia: ["p4"] }), 400);
    await expectErr(guess("p1", { rev: 1, mafia: ["p2", "p2"] }), 400);
    await expectErr(guess("p1", { rev: 1, mafia: "p2" }), 400);
    await expectErr(guess("p1", { rev: 1, winner: "jester" }), 400);
    await expectErr(guess("p1", { rev: 0, winner: "town" }), 400);
    await expectErr(guess("p1", { rev: 1.5, winner: "town" }), 400);
    // a player who was shown the Mafia only guesses who wins
    await expectErr(guess("p4", { rev: 1, mafia: ["p2"], winner: "town" }), 400);
    expect(await guess("p4", { rev: 1, winner: "town" })).toEqual({ ok: true, rev: 1 });

    // revisions: a retry is safe, a late or different save never replaces a newer one
    expect(await guess("p1", { rev: 1, mafia: ["p3", "p2"] })).toEqual({ ok: true, rev: 1 });
    expect((await back("p1")).saved).toEqual({ mafia: ["p2", "p3"], winner: null, rev: 1 });
    expect(await guess("p1", { rev: 1, mafia: ["p2", "p3"] })).toEqual({ ok: true, rev: 1 });
    await expectErr(guess("p1", { rev: 1, mafia: ["p2"] }), 409);
    expect(await guess("p1", { rev: 3, mafia: ["p2"], winner: "mafia" })).toEqual({ ok: true, rev: 3 });
    await expectErr(guess("p1", { rev: 2, mafia: ["p3"], winner: "town" }), 409);
    expect((await back("p1")).saved).toEqual({ mafia: ["p2"], winner: "mafia", rev: 3 });

    // Rahul dies: he's no longer a choice, but a pick of him stays and can still be removed
    views.p1 = out(1, { choices: [{ id: "p3", name: "Aman" }] }); await sync();
    expect(await guess("p1", { rev: 4, mafia: ["p2", "p3"], winner: "mafia" })).toEqual({ ok: true, rev: 4 });
    await expectErr(guess("p1", { rev: 5, mafia: ["p4"], winner: "mafia" }), 400);

    // nothing the Game Master polls, another seat or the TV reads ever carries a guess
    const st = await call("POST", { action: "status" }, { code, hostSecret, chat: true, voteKey: "D1R1", nightKey: "x" });
    expect(JSON.stringify(st)).not.toMatch(/winner|afterlife|"rev"/);
    expect(JSON.stringify(await call("GET", { action: "view", code, seat: "p2", token: tok.p2 }))).not.toMatch(/winner|"saved"/);
    expect(JSON.stringify(await call("GET", { action: "stage", code }))).not.toMatch(/winner|"saved"/);

    // the end: one list, by the room's clock; the same list again; nothing after it
    await expectErr(call("POST", { action: "closeGuesses" }, { code, hostSecret: "wrong", game: "g1" }), 403);
    await expectErr(call("POST", { action: "closeGuesses" }, { code, hostSecret, game: "" }), 400);
    const ended = await close();
    expect(ended.guesses.map((g: any) => [g.seat, g.life, g.mafia, g.winner, g.rev])).toEqual([["p1", 1, ["p2", "p3"], "mafia", 4], ["p4", 1, [], "town", 1]]);
    expect(ended.guesses.every((g: any) => Number.isInteger(g.at) && Math.abs(Date.now() - g.at) < 60e3)).toBe(true);
    await expectErr(guess("p1", { rev: 5, mafia: ["p3"], winner: "town" }), 409); // the view is still open: the room refuses anyway
    expect(await close()).toEqual(ended);
    expect(await back("p1")).toEqual({ saved: { mafia: ["p2", "p3"], winner: "mafia", rev: 4 }, closed: true });
    expect(JSON.stringify(await call("POST", { action: "status" }, { code, hostSecret }))).not.toMatch(/winner|afterlife/);
    expect((await close("g2")).guesses).toEqual([]); // each game closes on its own

    // the Game Master undoes the end: the late guess never landed, and guesses open again
    expect(await open()).toEqual({ ok: true });
    expect(await back("p1")).toEqual({ saved: { mafia: ["p2", "p3"], winner: "mafia", rev: 4 }, closed: false });
    // a retried save keeps its time, so a retry never loses the tie-break
    await new Promise(r => setTimeout(r, 15));
    expect(await guess("p1", { rev: 4, mafia: ["p3", "p2"], winner: "mafia" })).toEqual({ ok: true, rev: 4 });
    expect((await close()).guesses).toEqual(ended.guesses);
    await open();
    expect(await guess("p1", { rev: 5, mafia: ["p3"], winner: "town" })).toEqual({ ok: true, rev: 5 });

    // a guess and the close racing each other: answered ok means counted, in either order
    for (const first of ["guess", "close"]) {
      await open();
      const rev = first === "guess" ? 6 : 7;
      const early = first === "close" ? close() : null;
      const g = guess("p1", { rev, mafia: [], winner: "other" }).then(() => true, (e: any) => { expect(e.status).toBe(409); return false; });
      const c = early || close();
      const [ok, list] = [await g, await c];
      expect(list.guesses.find((x: any) => x.seat === "p1").rev === rev).toBe(ok);
    }

    // brought back and killed again: a fresh life, and the old life's requests can't touch it
    await open();
    views.p1 = out(2); await sync();
    expect(await back("p1")).toEqual({ saved: null, closed: false });
    await expectErr(guess("p1", { life: 1, rev: 9, winner: "town" }), 409);
    expect(await guess("p1", { life: 2, rev: 1, winner: "mafia" })).toEqual({ ok: true, rev: 1 });

    // resetting a seat removes its guesses; removing a seat removes its rows; the closing row stays
    await call("POST", { action: "resetSeat" }, { code, hostSecret, seatId: "p1" });
    tok.p1 = (await call("POST", { action: "claim" }, { code, seatId: "p1" })).token;
    expect(await back("p1")).toEqual({ saved: null, closed: false });
    expect(await guess("p1", { life: 2, rev: 1, winner: "town" })).toEqual({ ok: true, rev: 1 });
    delete views.p4; await call("POST", { action: "sync" }, { code, hostSecret, version: ++version, seats: seats.filter(s => s.id !== "p4"), views, publicView: { phase: "day", game: "g1" } });
    expect((await close()).guesses.map((g: any) => [g.seat, g.life])).toEqual([["p1", 2]]);
    expect((await close("g2")).guesses).toEqual([]);
    await call("POST", { action: "close" }, { code, hostSecret });
    await expectErr(close(), 404);
  });

  test(`${label}: afterlife — a reset or removed seat never hands its guesses on, even when the clean-up fails or a save races it`, async () => {
    const store = makeStore();
    const call = (method: string, q: any, b?: any) => handleRoom(store, method, q || {}, b || {});
    const { code, hostSecret } = await call("POST", { action: "create" });
    const seats = [{ id: "p1", name: "Isha" }, { id: "p2", name: "Rahul" }];
    const views: any = { p1: { afterlife: { game: "g1", life: 1, open: true, mafia: true, choices: [{ id: "p2", name: "Rahul" }] } }, p2: {} };
    let version = 0;
    const sync = (list = seats) => call("POST", { action: "sync" }, { code, hostSecret, version: ++version, seats: list, views, publicView: { phase: "day", game: "g1" } });
    const claim = () => call("POST", { action: "claim" }, { code, seatId: "p1" });
    const guess = (token: string, rev: number) => call("POST", { action: "guess" }, { code, seat: "p1", token, game: "g1", life: 1, rev, mafia: [], winner: "town" });
    const back = async (token: string) => (await call("GET", { action: "view", code, seat: "p1", token })).afterlife;
    const reset = () => call("POST", { action: "resetSeat" }, { code, hostSecret, seatId: "p1" });
    const broken = (fn: keyof Store) => { const real = (store as any)[fn]; (store as any)[fn] = async () => { throw new HttpError(502, "The database is busy."); }; return () => { (store as any)[fn] = real; }; };
    const empty = { saved: null, closed: false };
    await sync();

    const taken = async () => (await call("GET", { action: "seats", code })).seats.find((x: any) => x.id === "p1").claimed;
    // the clean-up fails during a reset: the reset says so and the seat stays shut, so nobody can join it and the old
    // phone can't save. Resetting again finishes it, and the next person starts empty
    let token = (await claim()).token;
    expect(await guess(token, 1)).toEqual({ ok: true, rev: 1 });
    let fix = broken("clearSeat");
    await expectErr(reset(), 502);
    expect(await taken()).toBe(true);
    await expectErr(claim(), 409);
    await expectErr(guess(token, 2), 403);
    fix();
    await expectErr(claim(), 409);
    expect(await reset()).toEqual({ ok: true });
    expect(await taken()).toBe(false);
    token = (await claim()).token;
    expect(await back(token)).toEqual(empty);
    // the clean-up fails during a claim: the seat is let go again, and the claim says so
    await reset(); fix = broken("clearSeat");
    await expectErr(claim(), 502);
    expect(await taken()).toBe(false);
    fix();
    token = (await claim()).token;

    // a save checked before a reset lands after it and after the next claim: refused, and nothing reaches the new player
    expect(await guess(token, 1)).toEqual({ ok: true, rev: 1 });
    const save = store.saveGuess; let next = "";
    (store as any).saveGuess = async (...a: any[]) => { await reset(); next = (await claim()).token; return (save as any).apply(store, a); };
    await expectErr(guess(token, 2), 403);
    (store as any).saveGuess = save;
    expect(await back(next)).toEqual(empty);

    // removed while the clean-up fails, then added back: the old phone is out and the next person starts empty
    expect(await guess(next, 1)).toEqual({ ok: true, rev: 1 });
    fix = broken("pruneGuesses");
    await sync([seats[1]]);
    fix();
    await sync();
    await expectErr(guess(next, 2), 403);
    const c = await claim();
    expect(await back(c.token)).toEqual(empty);

    // a PIN rejoin is the same player, so their guesses stay; a claim on a taken seat touches nothing
    expect(await guess(c.token, 1)).toEqual({ ok: true, rev: 1 });
    const moved = (await call("POST", { action: "rejoin" }, { code, seatId: "p1", pin: c.pin })).token;
    await expectErr(claim(), 409);
    expect((await back(moved)).saved).toEqual({ mafia: [], winner: "town", rev: 1 });
  });

  test(`${label}: afterlife — a clean-up that runs late never removes what a newer player saved`, async () => {
    const store = makeStore();
    const call = (method: string, q: any, b?: any) => handleRoom(store, method, q || {}, b || {});
    const { code, hostSecret } = await call("POST", { action: "create" });
    const seats = [{ id: "p1", name: "Isha" }, { id: "p2", name: "Rahul" }];
    const views: any = { p1: { afterlife: { game: "g1", life: 1, open: true, mafia: true, choices: [{ id: "p2", name: "Rahul" }] } }, p2: {} };
    let version = 0;
    const sync = (list = seats) => call("POST", { action: "sync" }, { code, hostSecret, version: ++version, seats: list, views, publicView: { phase: "day", game: "g1" } });
    const claim = () => call("POST", { action: "claim" }, { code, seatId: "p1" });
    const guess = (token: string, rev: number) => call("POST", { action: "guess" }, { code, seat: "p1", token, game: "g1", life: 1, rev, mafia: ["p2"], winner: "mafia" });
    const back = async (token: string) => (await call("GET", { action: "view", code, seat: "p1", token })).afterlife;
    const reset = () => call("POST", { action: "resetSeat" }, { code, hostSecret, seatId: "p1" });
    const saved = { saved: { mafia: ["p2"], winner: "mafia", rev: 1 }, closed: false };
    // holds the next clean-up of a seat's guesses (whichever store method does it) until released
    const CLEAN = ["deleteGuesses", "clearSeat", "pruneGuesses"];
    const hold = () => {
      let reached!: () => void, release!: () => void, used = false; const real: Record<string, any> = {};
      const at = new Promise<void>(r => (reached = r)), gate = new Promise<void>(r => (release = r));
      for (const n of CLEAN) if (typeof (store as any)[n] === "function") {
        real[n] = (store as any)[n];
        (store as any)[n] = async (...a: any[]) => { if (!used) { used = true; reached(); await gate; } return real[n].apply(store, a); };
      }
      return { at, release: () => { release(); for (const n in real) (store as any)[n] = real[n]; } };
    };
    await sync();

    // a reset held before its clean-up: nobody can take the seat until it is done, and then the next player keeps
    // what they save
    let token = (await claim()).token;
    expect(await guess(token, 1)).toEqual({ ok: true, rev: 1 });
    let h = hold(); const r = reset(); await h.at;
    await expectErr(claim(), 409);
    h.release(); await r;
    token = (await claim()).token;
    expect(await guess(token, 1)).toEqual({ ok: true, rev: 1 });
    expect(await back(token)).toEqual(saved);

    // an earlier claim's clean-up held until after a reset, a new claim and a save: that claim lost the seat, and the
    // new player's save stays
    await reset();
    h = hold(); const late = claim().then(() => "claimed", (e: any) => e.status); await h.at;
    await reset();
    token = (await claim()).token;
    expect(await guess(token, 1)).toEqual({ ok: true, rev: 1 });
    h.release();
    expect(await late).toBe(409);
    expect(await back(token)).toEqual(saved);

    // the clean-up after a seat is removed, held until it has been added back, claimed and saved: the save stays
    h = hold(); const gone = sync([seats[1]]); await h.at;
    await sync();
    token = (await claim()).token;
    expect(await guess(token, 1)).toEqual({ ok: true, rev: 1 });
    h.release(); await gone;
    expect(await back(token)).toEqual(saved);
  });

  test(`${label}: afterlife — a slow view or a slow removal never hands one player's guesses to another`, async () => {
    const store = makeStore();
    const call = (method: string, q: any, b?: any) => handleRoom(store, method, q || {}, b || {});
    const { code, hostSecret } = await call("POST", { action: "create" });
    const seats = [{ id: "p1", name: "Isha" }, { id: "p2", name: "Rahul" }];
    const views: any = { p1: { afterlife: { game: "g1", life: 1, open: true, mafia: true, choices: [{ id: "p2", name: "Rahul" }] } }, p2: {} };
    let version = 0;
    const sync = (list = seats) => call("POST", { action: "sync" }, { code, hostSecret, version: ++version, seats: list, views, publicView: { phase: "day", game: "g1" } });
    const claim = async () => (await call("POST", { action: "claim" }, { code, seatId: "p1" })).token as string;
    const guess = (token: string, winner: string) => call("POST", { action: "guess" }, { code, seat: "p1", token, game: "g1", life: 1, rev: 1, mafia: [], winner });
    const view = (token: string) => call("GET", { action: "view", code, seat: "p1", token });
    await sync();

    // Isha's phone asks for its view, and the read of her guesses is slow. Meanwhile the Game Master resets her seat,
    // someone else takes it and saves. Her phone must not get their answer
    const old = await claim();
    expect(await guess(old, "town")).toEqual({ ok: true, rev: 1 });
    const real = store.getGuess; let reached!: () => void, release!: () => void;
    const at = new Promise<void>(r => (reached = r)), gate = new Promise<void>(r => (release = r));
    store.getGuess = async (...a) => { store.getGuess = real; reached(); await gate; return real.apply(store, a); };
    const slow = view(old).then(v => v.afterlife, (e: any) => e.status); await at;
    await call("POST", { action: "resetSeat" }, { code, hostSecret, seatId: "p1" });
    const next = await claim();
    expect(await guess(next, "mafia")).toEqual({ ok: true, rev: 1 });
    release();
    expect(await slow).toBe(403);
    expect((await view(next)).afterlife).toEqual({ saved: { mafia: [], winner: "mafia", rev: 1 }, closed: false });

    // removing a seat: however the two clean-up steps finish, its guesses are gone afterwards
    const commit = store.syncRoom;
    store.syncRoom = async (...a) => { await new Promise(r => setTimeout(r, 20)); return commit.apply(store, a); };
    try { await sync([seats[1]]); } finally { store.syncRoom = commit; }
    expect(await store.getGuess(code, "g1", "p1", 1)).toEqual({ saved: null, closed: false });
  });

  test(`${label}: host accounts — sign up, log in, lock out, recover, sessions`, async () => {
    const store = makeStore();
    const req = (token?: string) => new Request("https://omerta.test/api/auth", { headers: token ? { cookie: `${COOKIE}=${token}` } : {} });
    const a = await signup(store, { username: "Monarch", password: "correct horse" });
    expect(a.host).toMatchObject({ username: "monarch", displayName: "Monarch" });
    expect(a.recoveryCode).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(await currentHost(store, req(a.token))).toMatchObject({ username: "monarch" });
    expect(await currentHost(store, req("forged"))).toBeNull();
    await expectErr(signup(store, { username: "MONARCH", password: "another one" }), 409);
    await expectErr(signup(store, { username: "x", password: "long enough" }), 400);
    await expectErr(signup(store, { username: "bad name!", password: "long enough" }), 400);
    await expectErr(signup(store, { username: "riya", password: "short" }), 400);
    const b = await login(store, { username: " monarch ", password: "correct horse" });
    expect(b.host.username).toBe("monarch");
    await expectErr(login(store, { username: "monarch", password: "wrong" }), 401);
    await expectErr(login(store, { username: "nobody", password: "whatever1" }), 401);
    for (let i = 0; i < 7; i++) await expectErr(login(store, { username: "monarch", password: "wrong" + i }), 401);
    const locked = await expectErr(login(store, { username: "monarch", password: "correct horse" }), 429);
    expect(locked.message).toMatch(/Try again in \d+ minute/);
    await store.updateHost(b.host.id, { locked_until: null }); // time passes
    expect((await login(store, { username: "monarch", password: "correct horse" })).host.username).toBe("monarch");
    await expectErr(recover(store, { username: "monarch", recoveryCode: "AAAA-BBBB-CCCC", password: "new password" }), 401);
    const r = await recover(store, { username: "monarch", recoveryCode: a.recoveryCode.toLowerCase().replace(/-/g, " "), password: "new password" });
    expect(r.recoveryCode).not.toBe(a.recoveryCode);
    expect(await currentHost(store, req(a.token))).toBeNull(); // recovery signs every other device out
    expect(await currentHost(store, req(r.token))).toMatchObject({ username: "monarch" });
    await expectErr(login(store, { username: "monarch", password: "correct horse" }), 401);
    expect((await login(store, { username: "monarch", password: "new password" })).host.username).toBe("monarch");
    await expectErr(recover(store, { username: "monarch", recoveryCode: a.recoveryCode, password: "third password" }), 401); // old code is spent
    const raw = JSON.stringify(await store.getHostByName("monarch"));
    expect(raw).not.toContain("new password"); expect(raw).not.toContain(r.recoveryCode);
  });

  test(`${label}: library — save, list, update, isolate hosts, delete, limits`, async () => {
    const store = makeStore();
    const { host: h1 } = await signup(store, { username: "host-one", password: "password1" });
    const { host: h2 } = await signup(store, { username: "host-two", password: "password2" });
    const setup = await saveItem(store, h1, { kind: "setup", name: "Friday 10", meta: { n: 10 }, data: { pool: { mafia: 2, villager: 8 } } });
    const group = await saveItem(store, h1, { kind: "group", name: "College", data: { players: ["Aman", "Riya"] } });
    expect((await listItems(store, h1)).map(i => i.name).sort()).toEqual(["College", "Friday 10"]);
    expect((await listItems(store, h1)).find(i => i.id === setup.id)?.data).toEqual({ pool: { mafia: 2, villager: 8 } }); // small items list with their data
    expect((await getItem(store, h1, setup.id)).data).toEqual({ pool: { mafia: 2, villager: 8 } });
    await saveItem(store, h1, { id: setup.id, kind: "setup", name: "Friday 12", data: { pool: { mafia: 3, villager: 9 } } });
    expect((await getItem(store, h1, setup.id)).name).toBe("Friday 12");
    expect(await listItems(store, h2)).toEqual([]);
    await expectErr(getItem(store, h2, setup.id), 404);
    await expectErr(saveItem(store, h2, { id: setup.id, kind: "setup", name: "Stolen", data: {} }), 409); // cannot overwrite another host's item
    expect((await getItem(store, h1, setup.id)).name).toBe("Friday 12");
    await deleteItem(store, h2, group.id); // someone else's id: nothing happens
    expect(await listItems(store, h1)).toHaveLength(2);
    await deleteItem(store, h1, group.id);
    expect((await listItems(store, h1)).map(i => i.name)).toEqual(["Friday 12"]);
    await expectErr(saveItem(store, h1, { kind: "photo", name: "x", data: {} }), 400);
    await expectErr(saveItem(store, h1, { kind: "setup", name: "  ", data: {} }), 400);
    await expectErr(saveItem(store, h1, { kind: "group", name: "Huge", data: { s: "x".repeat(40_000) } }), 413);
    const game = await saveItem(store, h1, { kind: "game", name: "Night 2 · 10 players", meta: { phase: "night", night: 2 }, data: { v: 1, players: [] } });
    const listed = (await listItems(store, h1)).find(i => i.id === game.id);
    expect(listed?.meta).toEqual({ phase: "night", night: 2 });
    expect(listed?.data).toBeUndefined(); // games load on demand
    expect((await getItem(store, h1, game.id)).data).toEqual({ v: 1, players: [] });
  });
}

describe("memory store", () => {
  roomSuite("memory", () => memoryStore());
  willRoomSuite("memory", () => memoryStore());
});

describe("Supabase REST stand-in", () => {
  let fake: Awaited<ReturnType<typeof fakePostgrest>>;
  beforeAll(async () => { fake = await fakePostgrest(); withEnv({ SUPABASE_URL: fake.url, SUPABASE_SECRET_KEY: "sb_secret_test" }); });
  afterAll(() => { fake.close(); withEnv({}); });
  roomSuite("supabase-REST", () => getStore());
  willRoomSuite("supabase-REST", () => getStore());
  test("REST: atomic claim, seat pruning and item ownership use the expected filters", () => {
    expect(fake.seen).toContain("POST /rest/v1/rpc/room_sync");
    expect(fake.seen.filter(s => /^(POST|DELETE) \/rest\/v1\/seats\?/.test(s))).toEqual([]);
    expect(fake.seen.some(s => /token_hash=is\.null/.test(s))).toBe(true);
    expect(fake.seen.some(s => /^PATCH \/rest\/v1\/host_items\?host_id=eq\.[0-9a-f-]+&id=eq\./.test(s))).toBe(true);
  });
  test("REST: rooms with the previous schema still sync, retain claims and prune seats", async () => {
    const fn = fake.rpc.room_sync; delete fake.rpc.room_sync;
    try {
      const store = getStore();
      const post = (action: string, b: object) => handleRoom(store, "POST", { action }, b);
      const host = await post("create", {});
      const seats = [{ id: "p1", name: "Asha" }, { id: "p2", name: "Dev" }];
      await post("sync", { ...host, version: 1, seats });
      const { token } = await post("claim", { code: host.code, seatId: "p1" });
      await post("sync", { ...host, version: 2, seats: seats.slice(0, 1), publicView: { phase: "day" } });
      await expectErr(post("sync", { ...host, version: 1, seats: [] }), 409);
      const phone = await handleRoom(store, "GET", { action: "view", code: host.code, seat: "p1", token }, {});
      expect(phone.publicView.phase).toBe("day");
      expect(await store.getSeat(host.code, "p2")).toBeNull();
    } finally { fake.rpc.room_sync = fn; }
  });
  test("REST: the afterlife uses the database's functions and never filters on the closing row's seat", () => {
    for (const fn of ["afterlife_save", "afterlife_close", "afterlife_open", "afterlife_clear", "afterlife_prune"]) expect(fake.seen).toContain(`POST /rest/v1/rpc/${fn}`);
    expect(fake.seen.filter(s => /^DELETE \/rest\/v1\/afterlife_guesses/.test(s))).toEqual([]); // only the functions remove guesses
    expect(fake.seen.some(s => /afterlife_guesses\?room_code=eq\.[A-Z]{5}&game_id=eq\.g1&closed=not\.is\.null/.test(s))).toBe(true);
    expect(fake.seen.filter(s => s.includes("afterlife") && /seat_id=[^&]*(\*|%2A)/.test(s))).toEqual([]);
  });
  test("REST: with the old schema the afterlife stays hidden and everything else keeps working", async () => {
    const table = fake.db.afterlife_guesses; delete fake.db.afterlife_guesses;
    try {
      const store = getStore();
      const call = (method: string, q: any, b?: any) => handleRoom(store, method, q || {}, b || {});
      expect((await call("GET", { action: "config" })).features).toEqual({ afterlife: false, wills: true });
      const { code, hostSecret } = await call("POST", { action: "create" });
      const seats = [{ id: "p1", name: "Priya" }, { id: "p2", name: "Rahul" }];
      const views = { p1: { afterlife: { game: "g1", life: 1, open: true, mafia: true, choices: [{ id: "p2", name: "Rahul" }] } }, p2: {} };
      await call("POST", { action: "sync" }, { code, hostSecret, version: 1, seats, views, publicView: { phase: "day" } });
      await call("POST", { action: "sync" }, { code, hostSecret, version: 2, seats: seats.slice(0, 1), views, publicView: { phase: "day" } });
      const token = (await call("POST", { action: "claim" }, { code, seatId: "p1" })).token;
      const v = await call("GET", { action: "view", code, seat: "p1", token });
      expect(v.afterlife).toEqual({ failed: true }); expect(v.name).toBe("Priya");
      await expectErr(call("POST", { action: "guess" }, { code, seat: "p1", token, game: "g1", life: 1, rev: 1, mafia: [], winner: "town" }), 502);
      expect(await call("POST", { action: "closeGuesses" }, { code, hostSecret, game: "g1" })).toEqual({ missing: true });
      expect(await call("POST", { action: "openGuesses" }, { code, hostSecret, game: "g1" })).toEqual({ ok: true });
      expect(await call("POST", { action: "resetSeat" }, { code, hostSecret, seatId: "p1" })).toEqual({ ok: true });
      const d = await diagnose();
      expect(d.ok).toBe(false);
      expect(d.steps.find(s => s.name === "Table “afterlife_guesses”")).toMatchObject({ ok: false, fix: expect.stringContaining("supabase/schema.sql") });
      expect(d.steps.filter(s => !s.ok).map(s => s.name)).toEqual(["Table “afterlife_guesses”"]);
    } finally { fake.db.afterlife_guesses = table; }
  });
  test("REST: with the earlier afterlife schema, which can't clear a seat safely, the afterlife stays hidden", async () => {
    const clear = fake.rpc.afterlife_clear; delete fake.rpc.afterlife_clear;
    try {
      const store = getStore();
      expect((await handleRoom(store, "GET", { action: "config" }, {})).features).toEqual({ afterlife: false, wills: true });
      const d = await diagnose();
      expect(d.steps.find(s => s.name === "Table “afterlife_guesses”")).toMatchObject({ ok: false, fix: expect.stringContaining("supabase/schema.sql") });
    } finally { fake.rpc.afterlife_clear = clear; }
    expect((await handleRoom(getStore(), "GET", { action: "config" }, {})).features).toEqual({ afterlife: true, wills: true });
  });
  test("REST: a room already using the afterlife on the earlier schema never passes guesses to the seat's next player", async () => {
    const store = getStore();
    const call = (method: string, q: any, b?: any) => handleRoom(store, method, q || {}, b || {});
    const { code, hostSecret } = await call("POST", { action: "create" });
    const seats = [{ id: "p1", name: "Isha" }, { id: "p2", name: "Rahul" }];
    const views = { p1: { afterlife: { game: "g1", life: 1, open: true, mafia: true, choices: [{ id: "p2", name: "Rahul" }] } }, p2: {} };
    let version = 0;
    const sync = (list = seats) => call("POST", { action: "sync" }, { code, hostSecret, version: ++version, seats: list, views, publicView: { phase: "day", game: "g1" } });
    const claim = () => call("POST", { action: "claim" }, { code, seatId: "p1" });
    const taken = async () => (await call("GET", { action: "seats", code })).seats.find((x: any) => x.id === "p1").claimed;
    await sync();
    const old = (await claim()).token;
    expect(await call("POST", { action: "guess" }, { code, seat: "p1", token: old, game: "g1", life: 1, rev: 1, mafia: [], winner: "town" })).toEqual({ ok: true, rev: 1 });
    // the earlier schema had the table and the save, but not these two
    const fns = { clear: fake.rpc.afterlife_clear, prune: fake.rpc.afterlife_prune };
    delete fake.rpc.afterlife_clear; delete fake.rpc.afterlife_prune;
    try {
      // a reset can't clear Isha's guesses, so it says so and the seat stays shut
      await expectErr(call("POST", { action: "resetSeat" }, { code, hostSecret, seatId: "p1" }), 502);
      expect(await taken()).toBe(true);
      await expectErr(claim(), 409);
      await expectErr(call("GET", { action: "view", code, seat: "p1", token: old }), 403);
      // taken out and added back, the seat is free but still has her guesses: nobody gets it until they can be cleared
      await sync([seats[1]]); await sync();
      await expectErr(claim(), 502);
      expect(await taken()).toBe(false);
    } finally { Object.assign(fake.rpc, { afterlife_clear: fns.clear, afterlife_prune: fns.prune }); }
    // once the schema is run again, the next player starts empty
    const next = (await claim()).token;
    expect((await call("GET", { action: "view", code, seat: "p1", token: next })).afterlife).toEqual({ saved: null, closed: false });
  });
  test("REST: old, afterlife-only and wills-only schemas enable exactly the available features", async () => {
    const store = getStore();
    const flags = async () => (await handleRoom(store, "GET", { action: "config" }, {})).features;
    const { last_wills, afterlife_guesses } = fake.db;
    try {
      delete fake.db.last_wills;
      expect(await flags()).toEqual({ afterlife: true, wills: false });
      expect((await diagnose()).steps.filter(s => !s.ok).map(s => s.name)).toEqual(["Table “last_wills”"]);
      delete fake.db.afterlife_guesses;
      expect(await flags()).toEqual({ afterlife: false, wills: false });
      const host = await handleRoom(store, "POST", { action: "create" }, {});
      await handleRoom(store, "POST", { action: "sync" }, { ...host, seats: [{ id: "p1", name: "Omar" }] });
      expect((await handleRoom(store, "POST", { action: "claim" }, { code: host.code, seatId: "p1" })).token).toBeTruthy();
      fake.db.last_wills = last_wills;
      expect(await flags()).toEqual({ afterlife: false, wills: true });
    } finally { Object.assign(fake.db, { last_wills, afterlife_guesses }); }
    expect(await flags()).toEqual({ afterlife: true, wills: true });
  });
  test("REST: missing will cleanup prevents a seat changing hands with a private draft", async () => {
    const store = getStore();
    const post = (action: string, b: object) => handleRoom(store, "POST", { action }, b);
    const host = await post("create", {});
    const { code } = host;
    const seat = "p1", game = "g1", life = 0;
    const seats = [{ id: seat, name: "Omar" }];
    const views = { p1: { game, alive: true, will: { game, life, open: true, max: 300 } } };
    await post("sync", { ...host, seats, views });
    const claim = () => post("claim", { code, seatId: seat });
    const reset = () => post("resetSeat", { ...host, seatId: seat });
    const { token } = await claim();
    await post("will", { code, token, seat, game, life, body: "Private draft", rev: 1 });
    const clear = fake.rpc.will_clear;
    delete fake.rpc.will_clear;
    try {
      expect((await handleRoom(store, "GET", { action: "config" }, {})).features).toEqual({ afterlife: true, wills: false });
      await expectErr(reset(), 502);
      await expectErr(claim(), 409);
    } finally { fake.rpc.will_clear = clear; }
    await reset();
    const next = await claim();
    const reply = await handleRoom(store, "GET", { action: "view", code, seat, token: next.token }, {});
    expect(reply.will.saved).toBeNull();
  });
  test("diagnose: healthy, missing tables, rejected key, paused, origin down, unreachable", async () => {
    let d = await diagnose();
    expect(d.ok).toBe(true); expect(d.steps.map(s => s.name)).toContain("Table “host_items”");
    expect(JSON.stringify(d)).not.toContain("sb_secret_test");
    fake.setMode("missing"); d = await diagnose();
    expect(d.ok).toBe(false); expect(d.steps.some(s => !s.ok && /schema\.sql/.test(s.fix))).toBe(true);
    fake.setMode("badkey"); d = await diagnose();
    expect(d.steps.some(s => !s.ok && /secret key/i.test(s.fix))).toBe(true);
    fake.setMode("paused"); d = await diagnose();
    expect(d.steps.some(s => !s.ok && /paused/.test(s.fix))).toBe(true);
    fake.setMode("origin"); d = await diagnose();
    expect(d.ok).toBe(false);
    expect(d.steps.some(s => !s.ok && /cannot reach this project’s database \(error 526\)/.test(s.fix) && /Supabase dashboard/.test(s.fix))).toBe(true);
    fake.setMode("");
  });
});

describe("configuration and connection checker", () => {
  afterAll(() => withEnv({}));
  test("pasted values are cleaned up", () => {
    withEnv({ SUPABASE_URL: '  "abcd1234.supabase.co/rest/v1/" ', SUPABASE_SECRET_KEY: ' "sb_secret_abc"\n' });
    expect(config()).toMatchObject({ url: "https://abcd1234.supabase.co", secretKey: "sb_secret_abc" });
  });
  test("every misconfiguration explains itself", async () => {
    withEnv({ VERCEL: "1" });
    expect(() => getStore()).toThrow(/SUPABASE_URL and SUPABASE_SECRET_KEY/);
    withEnv({ VERCEL: "1", SUPABASE_URL: "https://abcd1234.supabase.co" });
    expect(() => getStore()).toThrow(/SUPABASE_SECRET_KEY is missing/);
    withEnv({ VERCEL: "1", SUPABASE_URL: "https://abcd1234.supabase.co", SUPABASE_SECRET_KEY: "sb_secret_ab••" });
    expect(() => getStore()).toThrow(/character a key cannot have/);
    withEnv({ SUPABASE_URL: "http://127.0.0.1:1", SUPABASE_SECRET_KEY: "sb_secret_test" });
    expect((await diagnose()).steps.some(s => !s.ok && /reach|connect/i.test(s.fix))).toBe(true);
    withEnv({ SUPABASE_URL: "https://abcd1234.supabase.co", SUPABASE_SECRET_KEY: "sb_publishable_abc" });
    expect((await diagnose()).steps.some(s => !s.ok && /publishable/.test(s.fix))).toBe(true);
    withEnv({ VERCEL: "1" });
    expect((await diagnose()).steps.some(s => /Environment Variables/.test(s.fix))).toBe(true);
    withEnv({});
    expect(await diagnose()).toMatchObject({ ok: true, storage: "memory" });
  });
});

describe("route handlers", () => {
  afterAll(() => withEnv({}));
  test("auth and library routes: cookie session, same-origin check, readable errors", async () => {
    withEnv({});
    const auth = await import("@/app/api/auth/route");
    const lib = await import("@/app/api/library/route");
    const room = await import("@/app/api/room/route");
    const post = (url: string, body: unknown, headers: Record<string, string> = {}) => new Request(url, { method: "POST", headers: Object.assign({ "content-type": "application/json", origin: "http://localhost" }, headers), body: JSON.stringify(body) });
    let r = await auth.POST(post("http://localhost/api/auth", { action: "signup", username: "Isha", password: "hunter22!" }));
    expect(r.status).toBe(201);
    const set = r.headers.get("set-cookie") || "";
    expect(set).toMatch(/HttpOnly/); expect(set).toMatch(/SameSite=Lax/); expect(set).not.toMatch(/Secure/); // plain http in development
    const body = await r.json(); expect(body.recoveryCode).toBeTruthy(); expect(JSON.stringify(body)).not.toContain("pass_hash");
    const cookie = set.split(";")[0];
    r = await auth.GET(new Request("http://localhost/api/auth", { headers: { cookie } }));
    expect((await r.json()).host.username).toBe("isha");
    r = await lib.POST(post("http://localhost/api/library", { kind: "group", name: "Flatmates", data: { players: ["A", "B"] } }, { cookie }));
    expect(r.status).toBe(200);
    r = await lib.GET(new Request("http://localhost/api/library", { headers: { cookie } }));
    expect((await r.json()).items.map((i: any) => i.name)).toEqual(["Flatmates"]);
    r = await lib.GET(new Request("http://localhost/api/library"));
    expect(r.status).toBe(401); expect((await r.json()).error).toMatch(/Sign in/);
    r = await lib.POST(post("http://localhost/api/library", { kind: "group", name: "X", data: {} }, { cookie, origin: "https://evil.example" }));
    expect(r.status).toBe(403);
    // behind a proxy or `next start`, req.url can name another host than the one the browser used
    r = await lib.POST(post("http://localhost:3100/api/library", { kind: "group", name: "Proxy", data: {} }, { cookie, origin: "http://127.0.0.1:3100", host: "127.0.0.1:3100" }));
    expect(r.status).toBe(200);
    r = await lib.POST(post("http://localhost/api/library", { kind: "group", name: "Fwd", data: {} }, { cookie, origin: "https://omerta.vercel.app", "x-forwarded-host": "omerta.vercel.app" }));
    expect(r.status).toBe(200);
    r = await lib.POST(post("http://localhost/api/library", { kind: "group", name: "X", data: {} }, { cookie, origin: "https://evil.example", "x-forwarded-host": "omerta.vercel.app" }));
    expect(r.status).toBe(403);
    r = await auth.POST(new Request("http://localhost/api/auth", { method: "POST", headers: { "content-type": "text/plain", cookie }, body: JSON.stringify({ action: "logout" }) }));
    expect(r.status).toBe(415);
    r = await auth.POST(post("http://localhost/api/auth", { action: "logout" }, { cookie }));
    expect(r.headers.get("set-cookie")).toMatch(/Max-Age=0/);
    r = await auth.GET(new Request("http://localhost/api/auth", { headers: { cookie } }));
    expect((await r.json()).host).toBeNull();
    expect(sessionCookie("t", new Request("https://x.vercel.app/"))).toMatch(/Secure/);
    r = await room.GET(new Request("http://localhost/api/room?action=config"));
    expect(await r.json()).toMatchObject({ storage: "memory" });
    withEnv({ VERCEL: "1", SUPABASE_URL: "https://abcd1234.supabase.co", SUPABASE_SECRET_KEY: "sb_secret_ab•" });
    r = await room.POST(post("http://localhost/api/room?action=create", {}));
    expect(r.status).toBe(503); expect((await r.json()).error).toMatch(/character a key cannot have/);
    r = await room.GET(new Request("http://localhost/api/room?action=diagnose"));
    expect(r.status).toBe(200); expect((await r.json()).ok).toBe(false);
  });
});
