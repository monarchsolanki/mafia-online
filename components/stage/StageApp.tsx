"use client";
// The stage screen: a TV, laptop or projector everyone can see. It shows only what every phone already sees — the phase,
// the morning news, the vote, the verdict and the winner — never a role that isn't public. Read-only; the room code opens it
// (typed with a TV remote at /tv). Laid out on a 1920 × 1080 canvas and scaled to the screen, from a 960 × 540 TV browser to 4K.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { TvAwards } from "@/components/ui/Awards";
import { useEffect, useEffectEvent, useState, useSyncExternalStore, type CSSProperties } from "react";
import QRCode from "qrcode";
import { createClient, type SupabaseClient, type RealtimeChannel } from "@supabase/supabase-js";
import { Icon } from "@/components/ui/Icon";
import { VoteReveal, LastWords } from "@/components/fx/VoteDrama";
import { tvRevealKey } from "@/lib/client/voteReveal";
import { Sound, soundSetup } from "@/lib/client/sound";
import { Voice } from "@/lib/client/voice";
import { RoleArt } from "@/components/roles/RoleArt";
import { TvCanvas, Shrink, useFit, useWakeLock } from "./TvFit";
import { TvReplay } from "./TvReplay";
import { TvShowdown, TvVerdict } from "./TvShowdown";
import { showdownLine, townSpoken, verdictKey } from "@/lib/client/showdown";
import { TvWills, tvWills } from "./TvWills";
import type { RevealedBallot, ShownWill } from "@/lib/engine/engine";
import { NightCanvas } from "@/components/night/NightCanvas";
import { applyControl, introMs, revealEnds, startClock, tick } from "@/lib/client/replayClock";
import { TvSeats, tvRevealSeatsOf, tvSeatsOf } from "./TvSeats";
import { dawnWords, decided, gameOver, nightFalls, ownWords, voteOpens } from "@/lib/client/lines";
import { voteLines } from "@/lib/client/seats";

const PREFS = "omerta.stage.v1";
const T = {
  v: 0, code: "", key: "", data: null as any, err: "", gone: false,
  sound: true, voice: false, full: false,
  seen: new Set<string>(), // vote reveals already played on this screen
  wills: [] as ShownWill[],
  bt: null as null | { key: string; end: number }, lw: null as null | { key: string; end: number },
  last: "", sb: null as SupabaseClient | null, ch: null as RealtimeChannel | null, pollT: null as ReturnType<typeof setInterval> | null,
};
const subs = new Set<() => void>();
const emit = () => { T.v++; subs.forEach(f => f()); };
const useT = () => useSyncExternalStore(cb => { subs.add(cb); return () => { subs.delete(cb); }; }, () => T.v, () => T.v);
function savePrefs() { try { localStorage.setItem(PREFS, JSON.stringify({ sound: T.sound, voice: T.voice })); } catch { /* blocked */ } }

async function api(action: string, query: Record<string, string>) {
  const r = await fetch("/api/room?" + new URLSearchParams(Object.assign({ action }, query)).toString(), { cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || "The game did not answer."), { status: r.status });
  return j;
}

/* ---------- what changed, said and heard once ---------- */
export function tvResultHeadline({ faction, factionName }: { faction: string; factionName: string }): string {
  const verb = faction === "draw" || String(faction).startsWith("solo:") ? "wins" : "win";
  return `${factionName} ${verb}.`;
}

function cue(pv: any) {
  if (pendingVerdict(pv)) return;
  // Day can already show the execution while the Game Master resolves a last stand.
  const shown = verdictKey(pv);
  if (shown && pv.phase === "day") T.seen.add(shown);
  const sig = [pv.phase, pv.night, pv.day, pv.announce ? pv.announce.day : "", pv.vote ? pv.vote.key : "", pv.execution ? pv.execution.key : "", pv.voteResult || "", pv.result ? pv.result.faction : ""].join("|");
  if (sig === T.last) return; const first = !T.last; const prev = T.last.split("|"); T.last = sig;
  if (first) return; // the screen just opened: no fanfare for a state it found
  const say = (t: string) => { if (T.voice) Voice.say(t); };
  if (pv.phase === "ended" && pv.result && prev[7] !== pv.result.faction) { Sound.end(); say(`${gameOver(pv.game)} ${tvResultHeadline(pv.result)} ${pv.result.reason || ""}`); return; }
  if (pv.phase === "night" && (prev[0] !== "night" || prev[1] !== String(pv.night))) { Sound.night(); say(nightFalls(pv.game, pv.night)); return; }
  if (pv.phase === "day" && pv.announce && !pv.showdown && prev[3] !== String(pv.announce.day)) { if (pv.announce.deaths.length) Sound.kill(); else Sound.day(); say(dawnWords(pv.game, pv.announce)); return; }
  if (pv.execution && prev[5] !== pv.execution.key) { Sound.kill(); say(`${pv.showdown ? townSpoken : decided(pv.game, pv.day)} ${pv.voteResult || ""}${pv.execution.role ? ` They were the ${pv.execution.role}.` : ""}`); return; }
  if (pv.voteResult && prev[6] !== pv.voteResult) { Sound.confirm(); say(pv.voteResult); return; }
  if (pv.vote && prev[4] !== pv.vote.key) {
    Sound.tick();
    const message = voteOpens(pv.game, pv.day, pv.vote.trial ? pv.vote.trial.name : null);
    say(pv.showdown ? `${showdownLine(pv.showdown)} ${message}` : message);
  }
}

function pendingVerdict(pv: any) {
  if (pv.phase !== "ended" || !pv.result || !pv.showdown) return null;
  const key = verdictKey(pv);
  return key && !T.seen.has(key) ? key : null;
}

/** A reconnect may find the same reveal, or an old one still attached to the next round. */
function pendingReveal(pv: any) {
  const key = tvRevealKey(pv);
  return key && !pv.lastWords && !T.seen.has(key) ? key : null;
}

async function load() {
  try {
    const j = await api("stage", T.key ? { code: T.code, key: T.key } : { code: T.code });
    T.wills = tvWills(j.publicView || {}, T.data?.publicView, T.wills);
    T.data = j; T.err = ""; const pv = j.publicView || {}; const age = j.now && j.at ? Math.max(0, j.now - j.at) : 0;
    if (pv.vote && typeof pv.vote.left === "number") { if (!T.bt || T.bt.key !== pv.vote.key) T.bt = { key: pv.vote.key, end: Date.now() + Math.max(0, pv.vote.left - age) }; } else T.bt = null;
    if (pv.lastWords) { const k = `${pv.lastWords.target}|${pv.lastWords.endsAt}`; if (!T.lw || T.lw.key !== k) T.lw = { key: k, end: Date.now() + Math.max(0, (typeof pv.lastWords.left === "number" ? pv.lastWords.left : pv.lastWords.total * 1000) - age) }; } else T.lw = null;
    // Last words take over immediately. Never replay these ballots when the countdown ends.
    const key = tvRevealKey(pv);
    if (pv.lastWords && key) T.seen.add(key);
    if (!pendingReveal(pv)) cue(pv);
    emit();
  } catch (e: any) {
    if (e.status === 404 || e.status === 403) { T.gone = true; T.err = e.status === 404 ? `Room ${T.code} has closed, or the code is wrong. Check it on the Game Master’s phone.` : e.message; disconnect(); }
    else T.err = T.data ? "Reconnecting…" : "Can’t reach the game right now. Still trying…";
    emit();
  }
}
async function connect() {
  disconnect();
  try {
    const cfg = await api("config", {}); const rt = cfg && cfg.realtime;
    if (rt) { T.sb = T.sb || createClient(rt.url, rt.key, { auth: { persistSession: false, autoRefreshToken: false } }); T.ch = T.sb.channel("omerta-" + T.code, { config: { broadcast: { self: false } } }); T.ch.on("broadcast", { event: "update" }, () => load()).subscribe(); }
  } catch { T.ch = null; }
  T.pollT = setInterval(() => load(), T.ch ? 10000 : 2500);
}
function disconnect() { if (T.pollT) clearInterval(T.pollT); T.pollT = null; if (T.ch && T.sb) { try { T.sb.removeChannel(T.ch); } catch { /* gone */ } } T.ch = null; }

/* ---------- the screen ---------- */
let wake: any = null;
async function keepAwake() { try { const n = navigator as any; if (n.wakeLock && !wake) { wake = await n.wakeLock.request("screen"); wake.addEventListener("release", () => { wake = null; }); } } catch { /* not allowed */ } }
function goFull() {
  Sound.unlock(); keepAwake();
  const d = document as any; const el = document.documentElement as any;
  if (d.fullscreenElement) { d.exitFullscreen && d.exitFullscreen(); return; }
  (el.requestFullscreen ? el.requestFullscreen() : Promise.reject()).catch(() => {});
}

function Qr({ text, size }: { text: string; size: number }) {
  const [svg, setSvg] = useState("");
  useEffect(() => { let live = true; QRCode.toString(text, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#111111", light: "#ffffff" } }).then(s => { if (live) setSvg(s); }).catch(() => {}); return () => { live = false; }; }, [text]);
  return <div role="img" aria-label="QR code to join this room" style={{ width: size, height: size, borderRadius: 18, overflow: "hidden", background: "#fff", flex: "none", padding: 8 }} dangerouslySetInnerHTML={{ __html: svg }} />;
}
function Clock({ end }: { end: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(i); }, []);
  const left = Math.max(0, Math.ceil((end - now) / 1000));
  return <p className="tv-clock num" aria-live="polite">{left ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "Time’s up"}</p>;
}
type Art = { id: string; team: string; icon: string; custom?: true } | null | undefined;
type Photos = Record<string, string>;
const teamCls = (t: string) => (["town", "mafia", "cult", "vampire", "solo"].includes(t) ? t : "neutral");
const photoOf = (photos: Photos, a: Art) => (a && !a.custom && Object.prototype.hasOwnProperty.call(photos, a.id) ? photos[a.id] : undefined);
/** A player's card on the TV: their role's picture when the role is public, a question mark when it was hidden. */
function Card({ art, name, role, line, photos, still, size = "md", dead, won, i }: { art: Art; name: string; role?: string | null; line?: string | null; photos: Photos; still?: boolean; size?: "lg" | "md" | "sm"; dead?: boolean; won?: boolean; i?: number }) {
  const turn = typeof i === "number";
  const face = (
    <div className={`tv-card ${size}${art ? ` t-${teamCls(art.team)}` : " unknown"}${dead ? " dead" : ""}${won ? " won" : ""}`}>
      {art ? <RoleArt id={art.id} team={art.team} icon={art.icon} name={role || name} src={photoOf(photos, art)} still={still} /> : <div className="ra-box tv-qmark" aria-hidden="true"><span>?</span></div>}
      <div className="tv-card-body">
        <b className="tv-card-name">{name}</b>
        {role ? <span className="tv-card-role">{role}</span> : <span className="tv-card-role muted">Role hidden</span>}
        {line && <span className="tv-card-line">{line}</span>}
      </div>
      {won && <span className="tv-won">Won</span>}
    </div>
  );
  if (!turn) return face;
  // the final reveal: each card turns over in turn
  return <div className="tv-turn" style={{ "--i": i } as CSSProperties}><div className="tv-turn-in">{face}<div className="tv-back" aria-hidden="true"><span>Omertà</span></div></div></div>;
}

const TEAMS: [string, string, (t: string) => boolean][] = [["Town", "town", t => t === "town"], ["Mafia", "mafia", t => t === "mafia"], ["Others", "neutral", t => t !== "town" && t !== "mafia"]];

// Mounted only while the game has a result. A rematch discards the clock, including any Skip.
// Keep the clock above TvCanvas. Switching between free and fitted layouts remounts its contents.
function EndScreen({ r, photos, layout }: { r: any; photos: Photos; layout: (scene: React.ReactNode) => React.ReactNode }) {
  const [reduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const cards = r.roles?.length ?? 0;
  const [clock, setClock] = useState(() => startClock(r.replayTv, Date.now(), introMs(cards, r.awards?.length ?? 0, reduced), r.scene));

  useEffect(() => {
    if (!r.replayTv) return;
    const now = Date.now();
    setClock(c => applyControl(c, r.replayTv, r.replay ?? [], now, r.scene ?? null));
  }, [r]);

  const advance = useEffectEvent(() => {
    const now = Date.now();
    setClock(c => tick(c, r.replay ?? [], now));
  });
  useEffect(() => {
    if (clock.stage === "final") return;
    const timer = setInterval(advance, 250);
    return () => clearInterval(timer);
  }, [clock.stage]);

  if (clock.stage === "scene" && clock.scene) {
    return layout(<NightCanvas key={clock.scene.night} wide scene={clock.scene} playing={clock.playing} stepAt={clock.stepAt} heldMs={clock.heldMs} reduced={reduced} />);
  }
  const step = r.replay?.[clock.pos];
  if (clock.stage === "replay" && step) {
    return layout(<TvReplay key={step.key} step={step} pos={clock.pos} total={r.replay.length} short={r.replayShort} playing={clock.playing} />);
  }

  const reveal = clock.stage === "intro" && !reduced;
  const won = new Set((r.winners || []).map((w: any) => w.name));
  return layout(
    <section className={reveal ? "tv-end revealing" : "tv-end"} style={{ "--award-delay": `${revealEnds(cards, reduced)}ms` } as CSSProperties}>
      <p className="tv-kicker">The game is over</p>
      <h1 className={reveal ? "tv-big phase-title" : "tv-big"}>{tvResultHeadline(r)}</h1>
      {r.reason && <p className="tv-lead">{r.reason}</p>}
      <div className="tv-grid">{(r.roles || []).map((p: any, i: number) => (
        <Card key={p.name + i} i={reveal ? i : undefined} art={p.art} name={p.name} role={`${p.role}${p.drunk ? " · drunk" : ""}`}
          line={p.alive ? null : "Died"} dead={!p.alive} won={won.has(p.name)} photos={photos} still size="sm" />
      ))}</div>
      <TvAwards awards={r.awards} />
      {r.replayShort && !r.replay?.length && <p className="tv-note">The full replay is on the Game Master’s phone.</p>}
    </section>
  );
}

/** The morning news on the TV: the Game Master's own words, or the deaths, and the day's notes. */
export function TvNews({ pv, photos, big }: { pv: any; photos: Photos; big: boolean }) {
  const a = pv.announce; if (!a) return null;
  const own = ownWords(a); const notes: string[] = (a.notes || []).concat(pv.notes || []);
  if (own && !a.custom && !notes.length) return null; // the Game Master tells the news themselves
  const shown = own ? [] : a.deaths.filter((d: any) => d.role || d.hidden);
  return (
    <div className="tv-news">
      <h2 className="tv-label">This morning</h2>
      {own ? (a.custom ? <p className="tv-line">{a.custom}</p> : null) : !a.deaths.length ? <p className="tv-line">Everyone survived the night.</p>
        : shown.length === a.deaths.length ? <div className="tv-cards">{a.deaths.map((d: any) => <Card key={d.name} art={d.art} name={d.name} role={d.hidden ? null : d.role} line={d.cause} photos={photos} size={a.deaths.length > 3 || !big ? "md" : "lg"} />)}</div>
        : a.deaths.map((d: any) => <p key={d.name} className="tv-line"><b>{d.name}</b>{d.hidden ? " · role hidden" : d.role ? ` · ${d.role}` : ""}{d.cause ? <span className="tv-cause"> — {d.cause}</span> : null}</p>)}
      {notes.map((n: string, i: number) => <p key={i} className="tv-note">{n}</p>)}
    </div>
  );
}
function Main({ pv, seats, photos, big }: { pv: any; seats: any[]; photos: Photos; big: boolean }) {
  const join = `${location.origin}/play?room=${T.code}`;
  if (pv.phase === "night") return (
    <section key={`n${pv.night}`}>
      <h1 className="tv-mega phase-title">Night {pv.night}.</h1>
      <p className="tv-lead">Close your eyes. The town sleeps.</p>
      <p className="tv-sub">Phones face down. The Game Master will wake you when it’s your turn.</p>
    </section>
  );
  if (pv.phase === "day") {
    const v = pv.vote;
    const news = <TvNews pv={pv} photos={photos} big={big} />;
    // the ballots have been shown; the Game Master is about to carry out the result
    if (pv.voteReveal && (!v || pv.voteReveal.round === v.round) && !pv.voteResult && !pv.verdict) return (
      <section key={"in" + pv.voteReveal.key}>
        <p className="tv-kicker">Day {pv.day}</p>
        <h1 className="tv-big phase-title">The votes are in.</h1>
        <p className="tv-lead">{pv.voteReveal.outcome}</p>
      </section>
    );
    if (v && pv.showdown) return <TvShowdown key={v.key} count={pv.showdown} players={pv.players} vote={v}
      clock={T.bt && <Clock end={T.bt.end} />} />;
    if (v) return (
      <section key={v.key}>
        <p className="tv-kicker">Day {pv.day}{v.round > 1 ? ` · round ${v.round}` : ""}</p>
        <h1 className="tv-big phase-title">{v.trial ? `${v.trial.name} is on trial.` : "The vote is open."}</h1>
        <p className="tv-lead">{v.trial ? "Guilty or innocent? Vote on your phone." : "Vote on your phone."}</p>
        {!v.trial && <div className="tv-nominees">{v.nominees.map((n: any) => <span key={n.id}>{n.name}</span>)}{v.allowSkip && <span className="tv-dim">or no one</span>}</div>}
        {T.bt && <Clock end={T.bt.end} />}
      </section>
    );
    if (pv.voteResult) return (
      <section key={"r" + pv.voteResult}>
        <p className="tv-kicker">Day {pv.day}</p>
        <h1 className="tv-big phase-title">{pv.showdown && pv.execution ? townSpoken : "The town has decided."}</h1>
        <p className="tv-lead">{pv.voteResult}{pv.execution && pv.execution.role ? ` They were the ${pv.execution.role}.` : pv.execution && pv.execution.hidden ? " Their role is hidden." : ""}</p>
        {pv.execution && !pv.execution.spared && (pv.execution.role || pv.execution.hidden) ? <div className="tv-cards"><Card art={pv.execution.art} name={pv.execution.name} role={pv.execution.hidden ? null : pv.execution.role} line="Executed by the town" photos={photos} size={big ? "lg" : "md"} /></div> : news}
      </section>
    );
    return (
      <section key={`d${pv.day}`}>
        <h1 className="tv-mega phase-title">Day {pv.day}.</h1>
        {pv.verdict ? <p className="tv-lead">{pv.verdict}</p> : <p className="tv-lead">Talk it over. Who do you trust?</p>}
        {news}
      </section>
    );
  }
  // setup: how to join
  const joined = seats.filter(s => s.joined).length;
  return (
    <section key="setup" className="tv-join">
      <div>
        <h1 className="tv-mega phase-title">{pv.dealt ? "Look at your role." : "Join the game."}</h1>
        <p className="tv-lead">{pv.dealt ? "Shield your screen, check your role, then put your phone away." : <>Scan the code, or open <b>{location.host}/play</b> and type the room code.</>}</p>
        <p className="tv-code num" aria-label={`Room code ${T.code.split("").join(" ")}`}>{T.code}</p>
        <p className="tv-sub">{seats.length ? `${joined} of ${seats.length} joined` : "Waiting for the Game Master to add players."}</p>
      </div>
      <Qr text={join} size={big ? 380 : 240} />
    </section>
  );
}

function Side({ pv, seats, photos }: { pv: any; seats: any[]; photos: Photos }) {
  const ps: any[] = pv.players && pv.phase !== "setup" ? pv.players : seats.map(s => ({ id: s.id, name: s.name, alive: true, joined: s.joined }));
  const alive = ps.filter(p => p.alive), dead = ps.filter(p => !p.alive);
  return (
    <aside className="tv-side">
      <div className="tv-panel">
        <div className="spread"><h2 className="tv-label">Players</h2><span className="tv-dim">{pv.phase === "setup" || !pv.players ? `${ps.filter(p => p.joined).length} joined` : `${alive.length} alive · ${dead.length} out`}</span></div>
        {ps.length > 1 ? <TvSeats label="Players round the table" seats={tvSeatsOf(pv, ps)} /> : <div className="tv-chips">
          {alive.map(p => <span key={p.id} className="chip">{pv.phase === "setup" && <span className="dot" style={{ ["--c" as string]: p.joined ? "var(--team-town)" : "color-mix(in oklab, var(--ink) 25%, transparent)" }} />}{p.name}{p.role ? ` · ${p.role}` : ""}</span>)}
          {dead.map(p => <span key={p.id} className="chip muted" style={{ textDecoration: "line-through" }}>{p.name}{p.role ? ` · ${p.role}` : ""}</span>)}
        </div>}
      </div>
      {pv.possible && pv.possible.length > 0 && <div className="tv-panel">
        <h2 className="tv-label">Roles that might be in play</h2>
        {TEAMS.map(([label, cls, f]) => { const rs = pv.possible.filter((r: any) => f(r.team)); return rs.length ? <div key={label} style={{ marginTop: 10 }}><span className={`team ${cls}`}>{label}</span>
          <div className="tv-minis">{rs.map((r: any, i: number) => <span key={r.name + i} className={`tv-mini t-${teamCls(r.team)}`}>{r.id ? <RoleArt id={r.id} team={r.team} icon={r.icon || "user"} name={r.name} src={photoOf(photos, { id: r.id, team: r.team, icon: r.icon })} still /> : null}<span>{r.name}</span></span>)}</div></div> : null; })}
        <p className="tv-dim" style={{ marginTop: 10 }}>Some may not be in the game.</p>
      </div>}
    </aside>
  );
}

function actOf(pv: any): string {
  if (pv.phase === "ended" && pv.result) { const f = pv.result.faction; return f === "town" ? "win-town" : f === "mafia" ? "win-mafia" : f === "draw" ? "win-draw" : "win-solo"; }
  if (pv.phase === "night") return "night";
  if (pv.phase === "day") return pv.vote || pv.lastWords ? "vote" : pv.announce && !pv.voteResult ? "dawn" : "day";
  return "dusk";
}

export default function StageApp({ code, photos = {} }: { code?: string; photos?: Photos }) {
  useT(); const fit = useFit(); const big = !!fit; useWakeLock();
  useEffect(() => {
    const u = new URL(location.href); T.code = String(code || u.searchParams.get("room") || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5); T.key = code ? "" : u.searchParams.get("key") || "";
    try { const p = JSON.parse(localStorage.getItem(PREFS) || "{}"); if (typeof p.sound === "boolean") T.sound = p.sound; if (typeof p.voice === "boolean") T.voice = p.voice; } catch { /* blocked */ }
    soundSetup(() => T.sound);
    if (!T.code) { T.gone = true; T.err = `On the TV, open ${location.host}/tv and type the room code from the Game Master’s phone.`; emit(); return; }
    load(); connect();
    const onFull = () => { T.full = !!document.fullscreenElement; emit(); };
    const onVis = () => { if (!document.hidden) { load(); if (T.full) keepAwake(); } };
    document.addEventListener("fullscreenchange", onFull); document.addEventListener("visibilitychange", onVis);
    (window as any).__omertaStage = { T, load, emit };
    return () => { disconnect(); document.removeEventListener("fullscreenchange", onFull); document.removeEventListener("visibilitychange", onVis); };
  }, [code]);
  const pv = (T.data && T.data.publicView) || {}; const seats = (T.data && T.data.seats) || [];
  const verdict = pendingVerdict(pv);
  const theAct = pv.showdown && (pv.phase === "day" || verdict) ? "showdown" : T.data ? actOf(pv) : "dusk";
  useEffect(() => { document.documentElement.dataset.act = theAct; }, [theAct]);

  const plain = (body: React.ReactNode) => <TvCanvas fit={fit} className="shell tv"><main className="tv-main tv-solo"><section className="tv-stage">{body}</section></main></TvCanvas>;
  if (T.gone) return plain(<><h1 className="tv-big">Omertà</h1><p className="tv-lead">{T.err}</p><a className="btn" href="/tv" style={{ marginTop: 28 }} autoFocus>Type a room code</a></>);
  if (!T.data) return plain(<><p className="tv-lead">Connecting to room {T.code}…</p>{T.err && <p className="tv-note" role="status">{T.err}</p>}</>);

  // full-screen moments: last words, then the ballots one by one (once per screen)
  if (pv.lastWords) return <TvCanvas fit={fit} className="tv tv-drama"><LastWords name={pv.lastWords.name} endsAt={T.lw ? T.lw.end : pv.lastWords.endsAt} total={pv.lastWords.total} /></TvCanvas>;
  const revealKey = pendingReveal(pv);
  if (revealKey) {
    const r = pv.voteReveal;
    const done = () => {
      const current = T.data?.publicView;
      if (!current || pendingReveal(current) !== revealKey) return;
      T.seen.add(revealKey);
      cue(current); emit();
    };
    // The seats only ever draw the ballots the reveal has shown, from the public list of players.
    const table = pv.players && pv.players.length > 1 ? (shown: RevealedBallot[]) =>
      <TvSeats label="Votes round the table" seats={tvRevealSeatsOf(pv)} lines={voteLines(pv.players, shown)} tall={0.55} big /> : undefined;
    return <TvCanvas fit={fit} className="tv tv-drama"><VoteReveal key={revealKey} autoAdvance pace={pv.showdown ? "showdown" : "normal"}
      ballots={r.ballots || []} outcome={r.outcome || ""} round={r.round} onDone={done} renderSeats={table} /></TvCanvas>;
  }
  if (verdict) return <TvCanvas fit={fit} className="tv"><TvVerdict key={verdict} voice={T.voice} onDone={() => {
    const current = T.data?.publicView;
    if (!current || pendingVerdict(current) !== verdict) return;
    T.seen.add(verdict); cue(current); emit();
  }} /></TvCanvas>;
  const ended = pv.phase === "ended" && pv.result; // the final reveal takes the whole width
  const wills = T.wills;
  const layout = (scene: React.ReactNode) => (
    <TvCanvas fit={fit} className="shell tv">
      <header className="tv-top">
        <span className="wordmark">Omertà</span>
        <span className="tv-dim">Room <b className="num" style={{ color: "var(--ink)", letterSpacing: "0.08em" }}>{T.code}</b>{pv.phase !== "setup" ? ` · join at ${location.host}/play` : ""}</span>
        <span className="row" style={{ gap: 6 }}>
          <button className="btn sm ghost" onClick={() => { T.sound = !T.sound; savePrefs(); if (T.sound) { Sound.unlock(); Sound.tick(); } emit(); }} aria-pressed={T.sound}><Icon name={T.sound ? "volume" : "mute"} size="sm" />Chimes</button>
          {Voice.supported && <button className="btn sm ghost" onClick={() => { T.voice = !T.voice; savePrefs(); if (T.voice) Voice.say("This screen will read the news aloud."); else Voice.stop(); emit(); }} aria-pressed={T.voice}><Icon name="scroll" size="sm" />Read aloud {T.voice ? "on" : "off"}</button>}
          <button className="btn sm ghost" onClick={goFull}><Icon name={T.full ? "x" : "eye"} size="sm" />{T.full ? "Exit full screen" : "Full screen"}</button>
        </span>
      </header>
      <main className={`tv-main${ended ? " tv-solo" : ""}`}>
        <Shrink on={big} className="tv-stage" origin={ended ? "top center" : "top left"}>{scene}{T.err && <p className="tv-note">{T.err}</p>}</Shrink>
        {!ended && <Shrink on={big} className="tv-sidebox"><Side pv={pv} seats={seats} photos={photos} /></Shrink>}
      </main>
      {wills.length ? <TvWills key={JSON.stringify([pv.game, wills.map(w => [w.seat, w.life])])}
        wills={wills} players={pv.players} big={big} /> : null}
    </TvCanvas>
  );
  return ended
    ? <EndScreen r={pv.result} photos={photos} layout={layout} />
    : layout(<Main pv={pv} seats={seats} photos={photos} big={big} />);
}
