"use client";
// The stage screen: a TV, laptop or projector everyone can see. It shows only what every phone already sees — the phase,
// the morning news, the vote, the verdict and the winner — never a role that isn't public. Read-only; the host's key opens it.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState, useSyncExternalStore } from "react";
import QRCode from "qrcode";
import { createClient, type SupabaseClient, type RealtimeChannel } from "@supabase/supabase-js";
import { Icon } from "@/components/ui/Icon";
import { VoteReveal, LastWords } from "@/components/fx/VoteDrama";
import { Sound, soundSetup } from "@/lib/client/sound";
import { Voice } from "@/lib/client/voice";

const PREFS = "omerta.stage.v1";
const T = {
  v: 0, code: "", key: "", data: null as any, err: "", gone: false,
  sound: true, voice: false, full: false,
  seen: new Set<string>(), // vote reveals already played on this screen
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
function dawnWords(a: any): string {
  if (a.custom) return `Day ${a.day}. ${a.custom}`;
  if (!a.deaths.length) return `Day ${a.day}. Everyone wakes up. Nobody died last night.`;
  return `Day ${a.day}. ${a.deaths.map((d: any) => `${d.name} ${d.cause ? `was found dead — ${d.cause}` : "did not wake up"}.${d.hidden ? " Their role is hidden." : d.role ? ` They were the ${d.role}.` : ""}`).join(" ")}${a.notes && a.notes.length ? " " + a.notes.join(" ") : ""}`;
}
function cue(pv: any) {
  const sig = [pv.phase, pv.night, pv.day, pv.announce ? pv.announce.day : "", pv.vote ? pv.vote.key : "", pv.execution ? pv.execution.key : "", pv.voteResult || "", pv.result ? pv.result.faction : ""].join("|");
  if (sig === T.last) return; const first = !T.last; const prev = T.last.split("|"); T.last = sig;
  if (first) return; // the screen just opened: no fanfare for a state it found
  const say = (t: string) => { if (T.voice) Voice.say(t); };
  if (pv.phase === "ended" && pv.result && prev[7] !== pv.result.faction) { Sound.end(); say(`${pv.result.factionName} win. ${pv.result.reason || ""}`); return; }
  if (pv.phase === "night" && (prev[0] !== "night" || prev[1] !== String(pv.night))) { Sound.night(); say(`Night ${pv.night}. Everyone, close your eyes.`); return; }
  if (pv.phase === "day" && pv.announce && prev[3] !== String(pv.announce.day)) { if (pv.announce.deaths.length) Sound.kill(); else Sound.day(); say(dawnWords(pv.announce)); return; }
  if (pv.execution && prev[5] !== pv.execution.key) { Sound.kill(); say(`The town has decided. ${pv.voteResult || ""}${pv.execution.role ? ` They were the ${pv.execution.role}.` : ""}`); return; }
  if (pv.voteResult && prev[6] !== pv.voteResult) { Sound.confirm(); say(pv.voteResult); return; }
  if (pv.vote && prev[4] !== pv.vote.key) { Sound.tick(); say(pv.vote.trial ? `${pv.vote.trial.name} is on trial. Vote on your phones.` : "The vote is open. Vote on your phones."); }
}

async function load() {
  try {
    const j = await api("stage", { code: T.code, key: T.key });
    T.data = j; T.err = ""; const pv = j.publicView || {}; const age = j.now && j.at ? Math.max(0, j.now - j.at) : 0;
    if (pv.vote && typeof pv.vote.left === "number") { if (!T.bt || T.bt.key !== pv.vote.key) T.bt = { key: pv.vote.key, end: Date.now() + Math.max(0, pv.vote.left - age) }; } else T.bt = null;
    if (pv.lastWords) { const k = `${pv.lastWords.target}|${pv.lastWords.endsAt}`; if (!T.lw || T.lw.key !== k) T.lw = { key: k, end: Date.now() + Math.max(0, (typeof pv.lastWords.left === "number" ? pv.lastWords.left : pv.lastWords.total * 1000) - age) }; } else T.lw = null;
    cue(pv); emit();
  } catch (e: any) {
    if (e.status === 404 || e.status === 403) { T.gone = true; T.err = e.status === 404 ? "This room has closed." : e.message; disconnect(); }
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
const TEAMS: [string, string, (t: string) => boolean][] = [["Town", "town", t => t === "town"], ["Mafia", "mafia", t => t === "mafia"], ["Others", "neutral", t => t !== "town" && t !== "mafia"]];

function Main({ pv, seats }: { pv: any; seats: any[] }) {
  const join = `${location.origin}/play?room=${T.code}`;
  if (pv.phase === "ended" && pv.result) {
    const r = pv.result;
    return (
      <section key="end">
        <p className="tv-kicker">The game is over</p>
        <h1 className="tv-mega phase-title">{r.factionName} win.</h1>
        {r.reason && <p className="tv-lead">{r.reason}</p>}
        {r.winners && r.winners.length > 0 && <p className="tv-sub">{r.winners.map((w: any) => w.name).join(" · ")}</p>}
        <div className="tv-roles">{(r.roles || []).map((p: any) => <span key={p.name} className={`tv-role${p.alive ? "" : " dead"}`}><b>{p.name}</b><span>{p.role}{p.drunk ? " · drunk" : ""}</span></span>)}</div>
      </section>
    );
  }
  if (pv.phase === "night") return (
    <section key={`n${pv.night}`}>
      <h1 className="tv-mega phase-title">Night {pv.night}.</h1>
      <p className="tv-lead">Close your eyes. The town sleeps.</p>
      <p className="tv-sub">Phones face down. The Game Master will wake you when it’s your turn.</p>
    </section>
  );
  if (pv.phase === "day") {
    const a = pv.announce; const v = pv.vote;
    const news = a ? (
      <div className="tv-news">
        <h2 className="tv-label">This morning</h2>
        {a.custom ? <p className="tv-line">{a.custom}</p> : a.deaths.length ? a.deaths.map((d: any) => <p key={d.name} className="tv-line"><b>{d.name}</b>{d.hidden ? " · role hidden" : d.role ? ` · ${d.role}` : ""}{d.cause ? <span className="tv-cause"> — {d.cause}</span> : null}</p>) : <p className="tv-line">Everyone survived the night.</p>}
        {(a.notes || []).concat(pv.notes || []).map((n: string, i: number) => <p key={i} className="tv-note">{n}</p>)}
      </div>
    ) : null;
    // the ballots have been shown; the Game Master is about to carry out the result
    if (v && pv.voteReveal && pv.voteReveal.round === v.round && !pv.voteResult) return (
      <section key={"in" + pv.voteReveal.key}>
        <p className="tv-kicker">Day {pv.day}</p>
        <h1 className="tv-big phase-title">The votes are in.</h1>
        <p className="tv-lead">{pv.voteReveal.outcome}</p>
      </section>
    );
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
        <h1 className="tv-big phase-title">The town has decided.</h1>
        <p className="tv-lead">{pv.voteResult}{pv.execution && pv.execution.role ? ` They were the ${pv.execution.role}.` : pv.execution && pv.execution.hidden ? " Their role is hidden." : ""}</p>
        {news}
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
      <Qr text={join} size={260} />
    </section>
  );
}

function Side({ pv, seats }: { pv: any; seats: any[] }) {
  const ps: any[] = pv.players && pv.phase !== "setup" ? pv.players : seats.map(s => ({ id: s.id, name: s.name, alive: true, joined: s.joined }));
  const alive = ps.filter(p => p.alive), dead = ps.filter(p => !p.alive);
  return (
    <aside className="tv-side">
      <div className="tv-panel">
        <div className="spread"><h2 className="tv-label">Players</h2><span className="tv-dim">{pv.phase === "setup" || !pv.players ? `${ps.filter(p => p.joined).length} joined` : `${alive.length} alive · ${dead.length} out`}</span></div>
        <div className="tv-chips">
          {alive.map(p => <span key={p.id} className="chip">{pv.phase === "setup" && <span className="dot" style={{ ["--c" as string]: p.joined ? "var(--team-town)" : "color-mix(in oklab, var(--ink) 25%, transparent)" }} />}{p.name}{p.role ? ` · ${p.role}` : ""}</span>)}
          {dead.map(p => <span key={p.id} className="chip muted" style={{ textDecoration: "line-through" }}>{p.name}{p.role ? ` · ${p.role}` : ""}</span>)}
        </div>
      </div>
      {pv.possible && pv.possible.length > 0 && <div className="tv-panel">
        <h2 className="tv-label">Roles that might be in play</h2>
        {TEAMS.map(([label, cls, f]) => { const rs = pv.possible.filter((r: any) => f(r.team)); return rs.length ? <div key={label} style={{ marginTop: 10 }}><span className={`team ${cls}`}>{label}</span><div className="tv-chips" style={{ marginTop: 6 }}>{rs.map((r: any) => <span key={r.name} className="chip">{r.name}</span>)}</div></div> : null; })}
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

export default function StageApp() {
  useT();
  useEffect(() => {
    const u = new URL(location.href); T.code = String(u.searchParams.get("room") || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5); T.key = u.searchParams.get("key") || "";
    try { const p = JSON.parse(localStorage.getItem(PREFS) || "{}"); if (typeof p.sound === "boolean") T.sound = p.sound; if (typeof p.voice === "boolean") T.voice = p.voice; } catch { /* blocked */ }
    soundSetup(() => T.sound);
    if (!T.code || !T.key) { T.gone = true; T.err = "Open this screen from the Game Master’s phone: Menu → Players’ phones → TV screen."; emit(); return; }
    load(); connect();
    const onFull = () => { T.full = !!document.fullscreenElement; emit(); };
    const onVis = () => { if (!document.hidden) { load(); if (T.full) keepAwake(); } };
    document.addEventListener("fullscreenchange", onFull); document.addEventListener("visibilitychange", onVis);
    (window as any).__omertaStage = { T, load, emit };
    return () => { disconnect(); document.removeEventListener("fullscreenchange", onFull); document.removeEventListener("visibilitychange", onVis); };
  }, []);
  const pv = (T.data && T.data.publicView) || {}; const seats = (T.data && T.data.seats) || [];
  const theAct = T.data ? actOf(pv) : "dusk";
  useEffect(() => { document.documentElement.dataset.act = theAct; }, [theAct]);

  if (T.gone) return <div className="shell tv"><main className="tv-main"><section><h1 className="tv-big">Omertà</h1><p className="tv-lead">{T.err}</p></section></main></div>;
  if (!T.data) return <div className="shell tv"><main className="tv-main"><section><p className="tv-lead">Connecting to room {T.code}…</p>{T.err && <p className="tv-note" role="status">{T.err}</p>}</section></main></div>;

  // full-screen moments: last words, then the ballots one by one (once per screen)
  if (pv.lastWords) return <LastWords name={pv.lastWords.name} endsAt={T.lw ? T.lw.end : pv.lastWords.endsAt} total={pv.lastWords.total} />;
  if (pv.voteReveal && !T.seen.has(pv.voteReveal.key)) {
    const k = pv.voteReveal.key; const done = () => { T.seen.add(k); emit(); };
    return <RevealOnce key={k} r={pv.voteReveal} onDone={done} />;
  }
  return (
    <div className="shell tv">
      <header className="tv-top">
        <span className="wordmark">Omertà</span>
        <span className="tv-dim">Room <b className="num" style={{ color: "var(--ink)", letterSpacing: "0.08em" }}>{T.code}</b>{pv.phase !== "setup" ? ` · join at ${location.host}/play` : ""}</span>
        <span className="row" style={{ gap: 6 }}>
          <button className="btn sm ghost" onClick={() => { T.sound = !T.sound; savePrefs(); if (T.sound) { Sound.unlock(); Sound.tick(); } emit(); }} aria-pressed={T.sound}><Icon name={T.sound ? "volume" : "mute"} size="sm" />Chimes</button>
          {Voice.supported && <button className="btn sm ghost" onClick={() => { T.voice = !T.voice; savePrefs(); if (T.voice) Voice.say("This screen will read the news aloud."); else Voice.stop(); emit(); }} aria-pressed={T.voice}><Icon name="scroll" size="sm" />Read aloud {T.voice ? "on" : "off"}</button>}
          <button className="btn sm ghost" onClick={goFull}><Icon name={T.full ? "x" : "eye"} size="sm" />{T.full ? "Exit full screen" : "Full screen"}</button>
        </span>
      </header>
      <main className="tv-main">
        <div className="tv-stage"><Main pv={pv} seats={seats} />{T.err && <p className="tv-note">{T.err}</p>}</div>
        <Side pv={pv} seats={seats} />
      </main>
    </div>
  );
}
/** The ballots, revealed on their own; the screen moves on by itself a few seconds after the last one. */
function RevealOnce({ r, onDone }: { r: any; onDone: () => void }) {
  useEffect(() => { const t = setTimeout(onDone, 900 + 750 * (r.ballots || []).length + 8000); return () => clearTimeout(t); }, [r, onDone]);
  return <VoteReveal ballots={r.ballots || []} outcome={r.outcome || ""} round={r.round} onDone={onDone} />;
}
