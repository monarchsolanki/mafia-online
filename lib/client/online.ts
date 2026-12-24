"use client";
// Online rooms, Game Master side: host a room, push every player's private slice, read phone votes back.
import { createClient, type SupabaseClient, type RealtimeChannel } from "@supabase/supabase-js";
import E from "@/lib/engine/engine";
import { announcementOf } from "./script";
import { voteMatrix } from "./matrix";
import type { Game, Player, WillKey } from "@/lib/engine/engine";
import { createWillReader } from "./willReader";
import { A, LS, emit, save, toast } from "./store";
import { sheetPath } from "./rolesheet";
import { fitPublicView } from "./publicFit";

/* eslint-disable @typescript-eslint/no-explicit-any */
const OKEY = "omerta.online.v1";

/* ---------- what each phone is allowed to see ---------- */
function hiddenAtDawn(s: Game): Set<string> {
  // between resolving a night and starting the day, nobody's phone may learn who died
  if (s.phase !== "dawn") return new Set();
  return new Set(s.deaths.filter(d => d.ph === "N" + s.night || d.ph === "D" + s.night).map(d => d.id));
}
/** What the TV needs to draw a role's picture — only ever for a role that is already public. */
function artOf(s: Game, roleId: string | null | undefined): { id: string; team: string; icon: string; custom?: true } | null {
  const r: any = roleId ? E.getRole(s, roleId) : null; if (!r) return null;
  const art: { id: string; team: string; icon: string; custom?: true } = { id: String(r.id), team: String(r.team || "neutral"), icon: String(r.icon || "user") };
  if (!Object.prototype.hasOwnProperty.call(E.LIBMAP, r.id)) art.custom = true; // a custom role never takes a built-in role's uploaded picture
  return art;
}
// The host's remote for the TV's replay: Next and Back add up in `shift`, and every tap raises `rev` so the TV can drop
// a push that arrives late.
export const replayTvOf = (s: Game) => ({ rev: 0, playing: true, shift: 0, done: false, ...(s.replayTv || {}) });
/** The night that plays back: the host's choice while it can still be picked, else the engine's best night. */
export const sceneNightOf = (s: Game): number | null =>
  s.sceneNight && E.sceneNights(s).includes(s.sceneNight) ? s.sceneNight : E.bestNight(s);
export function publicView(s: Game): any {
  const phase = s.phase === "reveal-done" || s.phase === "dawn" ? "night" : s.phase;
  const hide = hiddenAtDawn(s);
  const lastDeath = (id: string) => s.deaths.slice().reverse().find(d => d.id === id);
  const pv: any = { phase, night: s.night, day: s.day, dealt: !!s.setup.dealt,
    players: s.players.map(p => { const alive = s.phase === "setup" || p.alive || hide.has(p.id); const d = alive ? null : lastDeath(p.id);
      const told = d ? E.toldRole(s, d) : null; // a role kept back at dawn stays off the phones and the TV
      return { id: p.id, name: p.name, alive, role: told ? told : p.alive && p.fx.exposed ? E.getRole(s, p.roleId).name : null }; }) };
  if ((s.phase === "day" || s.phase === "ended") && s.lastAnnounce && s.lastAnnounce.n === s.day) {
    const a = announcementOf(s, s.day, s.lastAnnounce.format, s.lastAnnounce.custom); const recs: any[] = (s.reports[s.day] && s.reports[s.day].deaths) || [];
    pv.announce = { ...a, deaths: a.deaths.map((d, i) => ({ ...d, art: d.role && recs[i] ? artOf(s, recs[i].role) : null })) };
  }
  if (s.phase === "day") pv.notes = s.publicNotes.filter(n => n.ph === "D" + s.day).map(n => n.text);
  const ds = s.dayState;
  const showdown = E.showdown(s);
  if (showdown) pv.showdown = showdown;
  if (s.phase === "day" && ds && ds.open && !ds.locked) {
    const trial = ds.trial ? { id: ds.trial.accused, name: E.pname(s, ds.trial.accused) } : null;
    pv.vote = { key: ballotKey(s), round: ds.round, allowSkip: trial ? false : !!s.config.allowSkip, trial, ghosts: !!s.config.ghostVotes,
      nominees: trial ? [{ id: "guilty", name: "Guilty" }, { id: "innocent", name: "Innocent" }] : ds.nominees.map(id => ({ id, name: E.pname(s, id) })),
      eligible: s.players.filter(p => E.mayVote(s, p)).map(p => p.id),
      ...(ds.ballotEndsAt ? { left: Math.max(0, ds.ballotEndsAt - Date.now()), total: ds.ballotTotal || 0 } : {}) }; // `left`: measured here, so phones never compare clocks
  }
  if (s.phase === "day" && ds && !ds.open && !ds.done && ds.lastVerdict) pv.verdict = ds.lastVerdict.reason;
  // a game can end on the execution itself (the Jester): phones still hear the execution, then the end
  const endedOnTheDay = s.phase === "ended" && s.day >= 1 && s.day === s.night;
  if ((s.phase === "day" || endedOnTheDay) && ds && ds.done && ds.result) {
    const r = ds.result;
    pv.voteResult = r.type === "execute" ? (r.spared ? `${E.pname(s, r.target)} was voted out — but survived as the Prince.` : `${E.pname(s, r.target)} was executed.`) : (r.reason || "Nobody was executed.");
    if (r.type === "execute") {
      const d = s.deaths.slice().reverse().find(x => x.id === r.target && x.execution);
      pv.execution = { key: `D${s.day}`, name: E.pname(s, r.target), spared: !!r.spared, role: d && d.publicRole ? d.publicRole : null, hidden: !!(d && s.config.revealOnDeath && d.cleaned), art: d && d.publicRole ? artOf(s, d.role) : null };
    }
  }
  // vote drama: the locked ballots, and the accused's last words while they run
  if ((s.phase === "day" || (endedOnTheDay && showdown)) && ds && ds.reveal) pv.voteReveal = ds.reveal;
  // `left` is measured on this device at send time, so phones never compare clocks with the Game Master's
  if (s.phase === "day" && ds && ds.lastWords && !ds.done) pv.lastWords = { target: ds.lastWords.target, name: E.pname(s, ds.lastWords.target), endsAt: ds.lastWords.endsAt, total: ds.lastWords.total, left: Math.max(0, ds.lastWords.endsAt - Date.now()) };
  // the possible-roles list, when the host shares it: names and teams only — which ones are decoys never leaves the host's device
  if (s.config.shareRoles && s.setup.dealt && s.phase !== "ended") { pv.possible = E.possibleRoles(s, s.setup.decoys || 0).map(r => ({ id: r.id, name: r.name, team: r.team, icon: r.icon, short: r.short })); pv.possibleLink = sheetPath(s); }
  if (s.phase === "ended" && s.result) pv.result = { factionName: s.result.factionName, faction: s.result.faction, reason: s.result.reason,
    winners: s.result.winners.map(w => ({ name: E.pname(s, w.id), why: w.why })),
    roles: s.players.map(p => ({ name: p.name, role: E.getRole(s, p.roleId).name, team: E.teamLabel(p), alive: p.alive, drunk: !!p.meta.drunk, art: artOf(s, p.roleId) })), story: E.story(s), awards: E.awards(s), matrix: voteMatrix(s, true),
    replay: E.replay(s), replayTv: replayTvOf(s), scene: (n => (n ? E.nightScene(s, n) : null))(sceneNightOf(s)) };
  pv.game = s.id; // a rematch gets a new id, so nothing a phone kept from the last game matches
  const wills = E.shownWills(s);
  if (wills.length) pv.wills = wills;
  // A long game's results can outgrow the room's limit: trim the copy that phones and the TV get, and say so there.
  // The host's own end screen reads the game directly, so it keeps every detail.
  return fitPublicView(pv);
}
/* ---------- night choices and the faction chat, as each phone may see them ---------- */
export const phoneMode = (s: Game): "off" | "mafia" | "all" => (["mafia", "all"].includes(s.config.phoneActions) ? s.config.phoneActions : "off");
export const chatMode = (s: Game): "off" | "night" | "always" => (["off", "always"].includes(s.config.mafiaChat) ? s.config.mafiaChat : "night");
export const nightKeyOf = (s: Game) => (s.phase === "night" ? `${s.id}:N${s.night}` : "");
// The phone must not learn hidden roles from a refusal: a transport-immune target stays selectable (the transport simply fails).
const phoneOk = (t: { ok: boolean; why: string }) => t.ok || t.why === "Cannot be transported";
function phoneTargets(s: Game, actor: string, ab: string, slot = 0) {
  return E.legalTargets(s, actor, ab, slot, null)
    .filter(t => phoneOk(t) || !["Dead", "Alive", "Teammate", "Not Town"].includes(t.why))
    .map(t => ({ id: t.id, name: E.pname(s, t.id), ok: phoneOk(t), why: phoneOk(t) ? "" : t.why }));
}
const nameList = (s: Game, ids: string[]) => ids.map(id => E.pname(s, id));
function phoneNight(s: Game, p: Player): any {
  const mode = phoneMode(s); const key = nightKeyOf(s);
  if (mode === "off" || !key || !p.alive) return null;
  const steps: any[] = [];
  for (const st of E.nightSteps(s)) {
    const ex = s.actions.find(a => a.key === st.key);
    if (st.type === "faction" && st.rest && st.actors!.includes(p.id)) steps.push({ key: st.key, type: "rest", title: "No kill tonight" });
    else if (st.type === "faction" && st.actors!.includes(p.id)) {
      const carrier = ex ? ex.actor : E.defaultCarrier(s, st.faction!) || p.id; const mafia = st.faction === "mafia";
      const strong: Record<string, number> = {};
      for (const id of st.actors!) { const q = E.getP(s, id); if (q && q.roleId === "strongman" && (q.uses.strong || 0) > 0) strong[id] = q.uses.strong; }
      steps.push({ key: st.key, type: "faction", kind: st.kind, title: mafia ? "Tonight’s kill" : "Tonight’s bite", verb: mafia ? "Kill" : "Bite",
        carriers: st.actors!.map(id => { const q = E.getP(s, id)!; return { id, name: q.name, role: E.effRole(s, q).name, forfeits: E.nightAbilities(s, q).length > 0 }; }),
        carrier, strong, targets: phoneTargets(s, carrier, st.kind!),
        current: ex ? { targets: ex.targets, names: nameList(s, ex.targets), carrier: ex.actor, carrierName: E.pname(s, ex.actor), strong: !!(ex.opts && ex.opts.strong) } : null });
    } else if (mode === "all" && st.type === "player" && st.actor === p.id) {
      const carrying = s.actions.find(a => (a.key === "mafia" || a.key === "vampire") && a.actor === p.id);
      steps.push({ key: st.key, type: "player", title: st.title, carrying: carrying ? { verb: carrying.key === "mafia" ? "kill" : "bite", name: E.pname(s, carrying.targets[0]) } : null,
        abilities: st.abilities!.map(a => {
          const o: any = { id: a.id, verb: a.verb, kind: a.kind, target: a.target, ok: a.ok, why: a.ok ? "" : a.why || "", gm: a.kind === "duel" };
          if (a.ok && !["self", "none", "assigned"].includes(a.target)) { o.targets = phoneTargets(s, p.id, a.id, 0); if (a.target === "two") o.targets2 = phoneTargets(s, p.id, a.id, 1); }
          if (a.target === "assigned") o.ward = p.meta.target ? E.pname(s, p.meta.target) : null;
          if (a.kind === "jail") o.execute = p.uses.execute || 0;
          if (a.kind === "hypnotize") o.msgs = E.HYPNO_MSGS;
          return o;
        }),
        current: ex ? { ab: ex.ab, targets: ex.targets, names: nameList(s, ex.targets), opts: ex.opts || {} } : null });
    }
  }
  return steps.length ? { key, steps } : null;
}
function phoneChat(s: Game, p: Player): any {
  const mode = chatMode(s); if (mode === "off" || !p.alive || s.phase === "setup" || s.phase === "ended") return null;
  for (const f of ["mafia", "vampire"] as const) {
    const members = s.players.filter(q => q.alive && q.team === f && !E.isHidden(s, q));
    if (members.length < 2 || !members.some(q => q.id === p.id)) continue;
    const night = s.phase === "night" || s.phase === "reveal-done";
    return { channel: `${s.id}:${f}`, label: f === "mafia" ? "The Mafia" : "The Vampires", open: mode === "always" || night, members: members.filter(q => q.id !== p.id).map(q => q.name) };
  }
  return null;
}

export function playerView(s: Game, p: Player): any {
  const hide = hiddenAtDawn(s);
  const v: any = { id: p.id, name: p.name, alive: s.phase === "setup" || p.alive || hide.has(p.id) };
  // a night's private results reach the phone once the Game Master starts the following day
  const upTo = s.phase === "day" || s.phase === "ended" ? s.day : Math.max(0, s.night - 1);
  // A role change from a night arrives with that night's results. Until then every phone sees the table as it was before that
  // night — the player's own card, and teammates on everyone else's (a new recruit doesn't show up on the Cult's cards early) —
  // and anything that happened to that player after it waits too, so nothing tells early or shows a change the Game Master might undo.
  const heldOf = (pid: string) => { const list = (s.roleNews || []).filter(r => r.pid === pid); const i = list.findIndex(r => r.night != null && r.night > upTo); return i < 0 ? null : { first: list[i], at: i, list }; };
  const before = (q: Player): Player => {
    const h = heldOf(q.id); if (!h) return q; const r = h.first;
    const meta = r.fromMeta ? Object.assign({}, r.fromMeta) : r.fromFake ? Object.assign({}, q.meta, { fake: r.fromFake }) : q.meta; // older saves kept less
    return Object.assign({}, q, { roleId: r.from, team: r.fromTeam, uses: r.fromUses, meta });
  };
  const anyHeld = (s.roleNews || []).some(r => r.night != null && r.night > upTo);
  if (p.roleId && (s.setup.dealt || s.phase !== "setup")) v.card = E.playerCard(anyHeld ? Object.assign({}, s, { players: s.players.map(before) }) : s, p.id);
  const mine = heldOf(p.id); const told = mine ? mine.list.slice(0, mine.at) : (s.roleNews || []).filter(r => r.pid === p.id);
  const shown = (id: string, fake: string | null) => E.getRole(s, id === "drunk" && fake ? fake : id).name; // a Drunk only ever sees the role they believe in
  v.roleNews = told.map(r => ({ key: r.key, from: shown(r.from, r.fromFake), to: shown(r.to, r.toFake), text: r.text, night: r.night }));
  v.results = [];
  for (let n = upTo; n >= 1; n--) {
    const rep = s.reports[n]; if (!rep) continue;
    const m = rep.messages.filter(x => x.to === p.id);
    // an answer that names roles goes with what the phone needs to draw each role's card (older saves kept only id and name)
    const a = m.find(x => x.roles && x.roles.length);
    const list = a ? a.roles!.map(r => { if (r.team && r.icon) return r; const d: any = E.getRole(s, r.id); return d ? { id: r.id, name: r.name, team: d.team, icon: d.icon } : r; }) : null;
    if (m.length) v.results.push({ night: n, messages: m.map(x => x.text), roles: a ? { subject: a.subject, list, exact: a.exact || null, note: a.note || null, text: a.text } : null });
  }
  if (s.phase === "day") v.today = { mute: p.fx.blackmailed === s.day, noVote: E.isSilenced(s, p), why: p.fx.silenced === s.day ? "silenced" : E.isSilenced(s, p) ? "accused" : "" };
  const night = phoneNight(s, p); if (night) v.night = night;
  const chat = phoneChat(s, p); if (chat) v.chat = chat;
  const showdown = E.showdown(s);
  if (showdown) v.showdown = showdown;
  v.game = s.id;
  return v;
}
/* ---------- the afterlife: a player who is out guesses who the Mafia are and who wins ---------- */
/** How many of a player's deaths the phones have been told about: a death held back at dawn doesn't count yet.
 *  The room keys a player's guesses (and their will) by it, so a late save from one life never lands in the next. */
export function announcedLife(s: Game, id: string): number {
  const held = (d: { ph?: string }) => s.phase === "dawn" && (d.ph === "N" + s.night || d.ph === "D" + s.night); // as hiddenAtDawn
  return s.deaths.filter(d => d.id === id && !held(d)).length;
}
/** What this seat may guess, or null. Only once the death has been announced; the choices are the players every phone
 *  sees alive. After the end it carries the seat's own score, and no other seat's. */
export function afterlifeView(s: Game, p: Player): any {
  if (s.config.afterlife === false || s.phase === "setup" || p.alive) return null;
  const hide = hiddenAtDawn(s);
  if (hide.has(p.id)) return null;
  const life = announcedLife(s, p.id); if (life < 1) return null;
  const mafia = !E.knewMafia(s, p.id);
  if (s.phase === "ended") {
    const own = s.afterlife && s.afterlife.scores && s.afterlife.scores[p.id];
    return { game: s.id, life, open: false, mafia, choices: [], score: own ? own.score : null };
  }
  const choices = s.players.filter(q => q.id !== p.id && (q.alive || hide.has(q.id))).map(q => ({ id: q.id, name: q.name }));
  return { game: s.id, life, open: true, mafia, choices };
}
/** Everything one sync sends. `features` says which newer tables the room has (its `config` answer). */
export function onlinePayload(s: Game, features: { afterlife?: boolean; wills?: boolean } = {}) {
  const views: Record<string, any> = {};
  for (const p of s.players) {
    views[p.id] = playerView(s, p);
    const a = features.afterlife ? afterlifeView(s, p) : null; if (a) views[p.id].afterlife = a;
    const will = features.wills ? E.willView(s, p.id) : null;
    if (will) views[p.id].will = will;
  }
  const pending = features.wills ? E.pendingWills(s) : [];
  return { seats: s.players.map(p => ({ id: p.id, name: p.name })), views, publicView: publicView(s),
    ...(pending.length ? { willDeaths: pending } : {}) };
}
// One key per ballot: each round of a vote, and each trial of the day, so a phone never carries an old ballot into a new one.
// A ballot opened again the same day gets a new key, so a vote from the cancelled one never counts.
// Each ballot opened today has its own number, and the key names the game too, so a rematch in the same room never picks
// up the last game's votes. A game saved mid-vote by an older version has no number and keeps the key it had.
const gameTag = (s: Game) => String(s.id || "").replace(/[^A-Za-z0-9]/g, "").slice(-12);
const ballotKey = (s: Game) => { const ds = s.dayState!;
  return `D${s.day}R${ds.round}${ds.trial ? "T" + (ds.trials || 1) : ""}${ds.ballot ? `B${ds.ballot}-${gameTag(s)}` : ""}`; };
export const voteKey = (s: Game) => (s.phase === "day" && s.dayState && s.dayState.open && !s.dayState.locked ? ballotKey(s) : "");

/* ---------- connection ---------- */
export interface Diag { ok: boolean; storage?: string; steps: { name: string; ok: boolean; detail: string; fix: string }[] }
export const Online = {
  avail: false as boolean | "unconfigured", cfg: null as any,
  // `closed`: the game whose afterlife guesses this room may have closed, kept with the room so a reload doesn't lose it
  room: null as { code: string; hostSecret: string; closed?: string | null; version?: number } | null,
  status: { seats: [] as { id: string; name: string; claimed: boolean; seen: boolean }[], votes: [] as any[], night: [] as any[], chat: [] as any[] },
  readChat: false,
  sb: null as SupabaseClient | null, ch: null as RealtimeChannel | null,
  pushT: null as ReturnType<typeof setTimeout> | null, pollT: null as ReturnType<typeof setInterval> | null,
  lastSent: "", applied: {} as Record<string, string>, err: "", busy: false, checking: false, started: false,
  link() { return `${location.origin}/play?room=${this.room!.code}`; },
  /** The TV screen's link: the room code alone opens it (it shows only what every phone sees). On a TV, /tv takes the code by remote. */
  async stageLink(): Promise<string> {
    const r = this.room; if (!r) throw new Error("Open an online room first.");
    return `${location.origin}/stage?room=${r.code}`;
  },
  async api(action: string, body?: Record<string, unknown>, signal?: AbortSignal) {
    let r: Response;
    try { r = await fetch("/api/room?action=" + action, { method: "POST", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.assign({ action }, body || {})) }); }
    catch { throw Object.assign(new Error("No connection to the server. Check the internet and try again."), { status: 0 }); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || `The server did not answer properly (HTTP ${r.status}). Tap “Check connection”.`), { status: r.status });
    return j;
  },
  // Limit the entire request, including reading its body. Abort the fetch
  // when possible, but release the queue even if the browser ignores abort.
  async pushRequest(action: "sync" | "closeGuesses" | "openGuesses" | "readWill", body: Record<string, unknown>) {
    const controller = typeof AbortController === "undefined" ? null : new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(Object.assign(new Error("The room took too long to respond. Trying again."), { status: 0 }));
        controller?.abort();
      }, 15_000);
    });
    try { return await Promise.race([this.api(action, body, controller?.signal), timeout]); }
    finally { clearTimeout(timer); }
  },
  async diagnose(): Promise<Diag> {
    try { const r = await fetch("/api/room?action=diagnose", { cache: "no-store" }); const j = await r.json(); if (r.ok && Array.isArray(j.steps)) return j; }
    catch { /* falls through */ }
    return { ok: false, steps: [{ name: "Server", ok: false, detail: "The site did not answer.", fix: "Check the internet connection. If it is fine, check that the Vercel deployment is live." }] };
  },
  async init() {
    if (this.started) return; this.started = true;
    this.room = LS.get(OKEY, null);
    try {
      const r = await fetch("/api/room?action=config", { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { if (r.status === 503) { this.avail = "unconfigured"; this.err = j.error || ""; emit(); } return; }
      this.cfg = j; this.avail = true;
    } catch { return; }
    if (this.room) { this.connect(); this.push(true); this.refresh(); }
    emit();
  },
  async host() {
    if (this.busy) return; this.busy = true; this.err = ""; emit();
    try {
      const j = await this.api("create");
      this.room = { code: j.code, hostSecret: j.hostSecret }; LS.set(OKEY, this.room);
      this.connect(); await this.push(true); await this.refresh(); toast(`Room ${j.code} is open`);
    } catch (e: any) { this.err = e.message; toast(e.message); }
    this.busy = false; emit();
  },
  connect() {
    this.disconnect();
    const rt = this.cfg && this.cfg.realtime;
    if (rt && this.room) {
      try {
        this.sb = this.sb || createClient(rt.url, rt.key, { auth: { persistSession: false, autoRefreshToken: false } });
        this.ch = this.sb.channel("omerta-" + this.room.code, { config: { broadcast: { self: false } } });
        this.ch.on("broadcast", { event: "player" }, () => this.refresh()).on("broadcast", { event: "chat" }, () => { if (this.readChat) this.refresh(); }).subscribe();
      } catch { this.ch = null; }
    }
    this.pollT = setInterval(() => this.refresh(), this.ch ? 12000 : 3000);
  },
  disconnect() { if (this.pollT) clearInterval(this.pollT); if (this.ch && this.sb) { try { this.sb.removeChannel(this.ch); } catch { /* gone */ } } this.ch = null; },
  schedule() { if (!this.room) return; if (this.pushT) clearTimeout(this.pushT); this.pushT = setTimeout(() => this.push(), 250); },
  features() { return { afterlife: !!this.cfg?.features?.afterlife, wills: !!this.cfg?.features?.wills }; },
  settling: Promise.resolve() as Promise<void>,
  /** Close and score the guesses before announcing the end, or reopen them on undo. */
  async settleOnce() {
    for (let i = 0; i < 3; i++) {
      const s = A.s, room = this.room; if (!room || !this.features().afterlife) return;
      const scored = s.phase === "ended" && !!s.result && !s.result.forced && s.config.afterlife !== false;
      const auth = { code: room.code, hostSecret: room.hostSecret, game: s.id };
      if (scored && (room.closed !== s.id || !s.afterlife)) {
        // noted before asking, and kept through a reload: if the answer is lost, an undo still knows to open them again
        room.closed = s.id; LS.set(OKEY, room);
        const j = await this.pushRequest("closeGuesses", auth);
        // set directly, not through cmd: undo never holds the guesses, and the game keeps only the scores
        if (A.s === s) { s.afterlife = { scores: j.missing ? {} : E.afterlifeScores(s, j.guesses || []) }; save(); emit(); }
      } else if (!scored && room.closed === s.id) {
        await this.pushRequest("openGuesses", auth);
        if (this.room) { this.room.closed = null; LS.set(OKEY, this.room); }
        if (A.s === s && s.afterlife) { delete s.afterlife; save(); emit(); }
      }
      if (A.s === s) return; // the game changed meanwhile (an undo): settle it as it is now
    }
  },
  retryT: null as ReturnType<typeof setTimeout> | null,
  retry() {
    if (this.retryT) clearTimeout(this.retryT);
    this.retryT = setTimeout(() => { this.retryT = null; this.push(); }, 4000);
  },
  async readWills(game: Game, keys: WillKey[]) {
    const room = this.room;
    if (!room) return;
    for (const key of keys) {
      if (A.s !== game || this.room !== room) return;
      // Ask only for deaths this push has announced. A failed read isn't a
      // decision, and a stale permission must never disconnect the whole room.
      try {
        const state = await willReader.read(key, k => this.pushRequest("readWill", { code: room.code, hostSecret: room.hostSecret, ...k }));
        if (state === "empty") { save(); continue; }
        if (state === "ready") emit();
      } catch {
        this.err = "Couldn’t read the will. Trying again.";
        this.retry(); emit();
      }
      return;
    }
  },
  async push(force?: boolean) {
    // Serialize announcements with their afterlife changes. An undo while a
    // sync is in flight must send the restored view *after* that sync. A slow
    // private read, on the other hand, must never hold up a new announcement.
    const run = this.settling.then(() => this.syncOnce(force));
    this.settling = run.then(() => {}, () => {});
    const sent = await run;
    if (sent && sent.room === this.room) await this.readWills(sent.game, sent.keys);
  },
  async syncOnce(force?: boolean) {
    if (!this.room) return;
    const room = this.room;
    try {
      try { await this.settleOnce(); }
      catch (e: any) { // nothing goes out until the guesses are closed: try again shortly, as the host may be idle on the end screen
        if (e.status !== 404 && e.status !== 403) this.retry();
        throw e;
      }
      if (this.room !== room) return;
      // built inside the try: if the results can't be sent, the host sees why instead of the phones going quiet
      const game = A.s;
      const payload = onlinePayload(game, this.features()); const sig = JSON.stringify(payload);
      if (force || sig !== this.lastSent) {
        // The room may accept a push even if its acknowledgement gets lost.
        this.lastSent = "";
        // Reserve the version before dispatch. A timeout or reload can leave the previous write in flight.
        // Keep it with the room so undo, rematch and a clock adjustment never reuse a version.
        room.version = Math.max(Date.now(), (room.version || 0) + 1);
        LS.set(OKEY, room);
        await this.pushRequest("sync", { code: room.code, hostSecret: room.hostSecret, version: room.version, ...payload });
        if (this.room !== room) return;
        this.lastSent = sig;
        if (this.ch) Promise.resolve(this.ch.send({ type: "broadcast", event: "update", payload: {} })).catch(() => {});
      }
      if (this.err) { this.err = ""; emit(); }
      if (payload.willDeaths) return { room, game, keys: payload.willDeaths };
    } catch (e: any) {
      if (this.room !== room) return;
      this.err = e.message;
      if (e.status === 404 || e.status === 403) this.lost();
      else {
        if (e.status === 0 || (this.features().wills && A.s.config.wills && (!e.status || e.status >= 500))) this.retry();
        emit();
      }
    }
  },
  async refresh() {
    const room = this.room; if (!room) return;
    const key = voteKey(A.s); const nk = nightKeyOf(A.s);
    try {
      const j = await this.api("status", { code: room.code, hostSecret: room.hostSecret, voteKey: key, nightKey: phoneMode(A.s) === "off" ? "" : nk, chat: this.readChat });
      // A delayed poll can outlive the room or arrive on a different night of the same game.
      if (this.room !== room || nk !== nightKeyOf(A.s)) return;
      j.night = j.night || []; j.chat = j.chat || [];
      const before = JSON.stringify([this.status.seats, this.status.night, this.status.chat]); this.status = j; const hadErr = !!this.err; this.err = "";
      const votesChanged = applyRemoteVotes(j.votes, key); const nightChanged = applyRemoteNight(j.night, nk);
      const changed = votesChanged || nightChanged;
      if (changed) { save(); emit(); } else if (hadErr || before !== JSON.stringify([j.seats, j.night, j.chat])) emit();
    } catch (e: any) {
      if (this.room !== room) return;
      this.err = e.message; if (e.status === 404 || e.status === 403) this.lost();
    }
  },
  lost() { willReader.clear(); this.disconnect(); this.room = null; LS.del(OKEY); this.status = { seats: [], votes: [], night: [], chat: [] }; toast("The online room has closed. Host a new one to reconnect the phones."); emit(); },
  async resetSeat(id: string) {
    try {
      await this.api("resetSeat", { code: this.room!.code, hostSecret: this.room!.hostSecret, seatId: id });
      willReader.clear(id);
      if (this.features().wills && A.s.config.wills) this.schedule();
      await this.refresh(); toast("Seat reset — that player can join again.");
    } catch (e: any) { toast(e.message); }
  },
  async close() { try { await this.api("close", { code: this.room!.code, hostSecret: this.room!.hostSecret }); } catch { /* already gone */ } willReader.clear(); this.disconnect(); this.room = null; LS.del(OKEY); this.status = { seats: [], votes: [], night: [], chat: [] }; emit(); },
  joined(): number { return A.s.players.filter(p => (this.status.seats.find(x => x.id === p.id) || { claimed: false }).claimed).length; },
};

export const willReader = createWillReader(() =>
  Online.room && Online.features().wills ? { game: A.s, room: Online.room.code } : null);

/** Night choices sent from phones become recorded actions, checked again against the rules engine.
 *  Each phone change is applied once, so the Game Master can still overrule it on this phone. */
export function applyRemoteNight(rows: any[], key: string): boolean {
  const s = A.s; if (!key || key !== nightKeyOf(s) || !rows || !rows.length) return false;
  if (!s.nightUi || s.nightUi.night !== s.night) s.nightUi = { night: s.night, visited: {} };
  const ui = s.nightUi; ui.phone = ui.phone || {};
  const steps = E.nightSteps(s); let changed = false, fresh = 0;
  for (const r of rows) {
    if (r.key && r.key !== key) continue;
    const stamp = key + "|" + r.step; if (Online.applied[stamp] === r.at) continue;
    Online.applied[stamp] = r.at;
    const st = steps.find(x => x.key === r.step); if (!st) continue;
    const by = E.pname(s, r.seat);
    if (r.ab === null) { E.clearAction(s, st.key); ui.visited[st.key] = "skip"; ui.phone[st.key] = { by, pass: true }; changed = true; fresh++; continue; }
    if (st.type === "faction") {
      if (st.rest) continue; // no kill on Night 1
      const carrier = r.opts && r.opts.carrier; if (!st.actors!.includes(carrier)) continue;
      const t = (r.targets || [])[0]; if (!E.legalTargets(s, carrier, st.kind!).some(x => x.id === t && phoneOk(x))) continue;
      E.setAction(s, { key: st.key, actor: carrier, ab: st.kind!, targets: [t], opts: { strong: !!(r.opts && r.opts.strong) } });
    } else if (st.type === "player") {
      const ab = st.abilities!.find(a => a.id === r.ab && a.ok); if (!ab) continue;
      const t: string[] = r.targets || [];
      const okAt = (id: string, slot: number) => E.legalTargets(s, st.actor!, ab.id, slot, slot ? t[0] : null).some(x => x.id === id && phoneOk(x));
      const need = ab.target === "two" ? 2 : ["self", "none", "assigned"].includes(ab.target) ? 0 : 1;
      if (t.length !== need || t.some((id, i) => !okAt(id, i))) continue;
      const opts: Record<string, unknown> = {};
      if (ab.kind === "jail" && r.opts && r.opts.execute) opts.execute = true;
      if (ab.kind === "hypnotize" && r.opts && E.HYPNO_MSGS.includes(r.opts.msg)) opts.msg = r.opts.msg;
      if (ab.kind === "duel") { ui.phone[st.key] = { by, ab: ab.id, targets: t.slice(), waiting: true }; changed = true; fresh++; continue; } // the Game Master records who won
      E.setAction(s, { key: st.key, actor: st.actor!, ab: ab.id, targets: t.slice(), opts });
    } else continue;
    ui.visited[st.key] = "done"; ui.phone[st.key] = { by }; changed = true; fresh++;
    if (A.ui.draft && A.ui.draft.key === st.key) A.ui.draft = null; // the open step shows the phone's choice
  }
  if (fresh) toast(fresh === 1 ? "A night choice arrived from a phone." : `${fresh} night choices arrived from phones.`);
  return changed;
}

function applyRemoteVotes(votes: any[], key: string): boolean {
  // `key` is the ballot the poll asked about. If another ballot opened while the reply was on its way, it isn't for this one.
  const s = A.s; const ds = s.dayState; if (!key || key !== voteKey(s) || !ds || !ds.open || ds.locked || !votes) return false;
  let changed = false;
  for (const v of votes) {
    if (v.key && v.key !== key) continue;
    const stamp = key + "|" + v.seat; if (Online.applied[stamp] === v.at) continue; // apply each phone change once; GM entries can override
    Online.applied[stamp] = v.at;
    const p = E.getP(s, v.seat); if (!p || !E.mayVote(s, p)) continue; // the accused never votes on their own trial
    const valid = v.target === null || (ds.trial ? v.target === "guilty" || v.target === "innocent" : (v.target === "skip" && s.config.allowSkip) || ds.nominees.includes(v.target));
    if (!valid) continue;
    if (v.target === null) { if (ds.votes[p.id] !== undefined) { delete ds.votes[p.id]; changed = true; } }
    else if (ds.votes[p.id] !== v.target) { ds.votes[p.id] = v.target; changed = true; }
  }
  return changed;
}
