"use client";
import { townSpoken } from "@/lib/client/showdown";
import { useEffect, useState } from "react";
import E from "@/lib/engine/engine";
import { A, P, role } from "@/lib/client/store";
import * as act from "@/lib/client/actions";
import { Sound } from "@/lib/client/sound";
import { Icon } from "@/components/ui/Icon";
import { Hold } from "@/components/ui/Hold";
import { RoleCard } from "@/components/fx/RoleCard";
import { RoleAnswer, type Answer } from "@/components/fx/RoleAnswer";
import { DeathScene } from "@/components/fx/DeathScene";
import { VoteReveal, LastWords } from "@/components/fx/VoteDrama";

/* eslint-disable @typescript-eslint/no-explicit-any */
/** A private answer that names roles, ready to draw as cards. Older saves kept only each role's id and name. */
function answerOf(m: any): Answer | null {
  if (!m || !m.roles || !m.roles.length) return null;
  const roles = m.roles.map((r: any) => { if (r.team && r.icon) return r; const d = role(r.id); return d ? { id: r.id, name: r.name, team: d.team, icon: d.icon } : r; });
  return { subject: m.subject, roles, exact: m.exact || null, note: m.note || null };
}

function AutoHide({ onHide, secs = 20 }: { onHide: () => void; secs?: number }) {
  const [left, setLeft] = useState(secs);
  useEffect(() => {
    const i = setInterval(() => setLeft(l => l - 1), 1000);
    const t = setTimeout(onHide, secs * 1000);
    return () => { clearInterval(i); clearTimeout(t); };
  }, [onHide, secs]);
  return <p className="countdown" aria-live="polite">Hides by itself in {left}s</p>;
}

function ReturnToGod({ ov }: { ov: any }) {
  const pin = A.s.config.godPin;
  return (
    <div className="stage" role="dialog" aria-modal="true" aria-label="Return the phone">
      <div className="stage-body">
        <Icon name="phone" size="xl" />
        <h1 className="display">{ov.skipped ? "Reveal closed." : ov.type === "reveal" && ov.queue.length > 1 ? "Everyone has seen their role." : "Card hidden."}</h1>
        <p className="lead">Hand the phone back to the Game Master.</p>
        {pin && <>
          <p className="label" style={{ marginTop: 18 }}>Game Master PIN</p>
          <p className="display num" style={{ letterSpacing: "0.4em", minHeight: 48 }} aria-live="polite">{"•".repeat(A.ui.pin.length)}</p>
          <div className="pinpad" style={{ marginTop: 6 }}>{["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"].map((d, i) => d === "" ? <span key={i} /> : <button key={i} onClick={() => act.pinKey(d)} aria-label={d === "⌫" ? "Delete" : d}>{d}</button>)}</div>
        </>}
      </div>
      {!pin && <div className="stage-foot"><Hold label="Game Master: hold to continue" ms={1200} onDone={act.closeOverlay} /></div>}
    </div>
  );
}

function PrivateFlow({ ov }: { ov: any }) {
  const pid = ov.type === "reveal" ? ov.queue[ov.i] : ov.pid;
  if (ov.stage === "done") return <ReturnToGod ov={ov} />;
  const p = P(pid); if (!p) return null;
  if (ov.stage === "pass") {
    const remaining = ov.type === "reveal" ? ov.queue.length - ov.i : 1;
    return (
      <div className="stage" role="dialog" aria-modal="true" aria-label="Pass the phone">
        <div className="stage-body">
          <p className="kick">Pass the phone to</p>
          <h1 className="mega develop" key={pid}>{p.name}</h1>
          <p className="lead" style={{ marginTop: 6 }}>{ov.type === "reveal" ? "Only you should see the next screen. Shield it, then hold to see your role." : ov.passLine || (ov.messages.some((m: any) => m.newRole) ? "You have private information from the night — and a new role. Hold to read it." : "You have private information from the night. Hold to read it.")}</p>
          {ov.type === "reveal" && remaining > 1 && <p className="tiny muted">{remaining} players left to see their role</p>}
        </div>
        <div className="stage-foot">
          <Hold label={ov.type === "reveal" ? "Hold to see your role" : "Hold to read"} onDone={act.overlayShow} />
          <p className="tiny muted" style={{ textAlign: "center", marginTop: 14 }}>Game Master only</p>
          <button className="btn" onClick={act.overlaySkip}><Icon name="forward" size="sm" />{ov.type === "reveal" ? "Skip all reveals and close" : "Close"}</button>
        </div>
      </div>
    );
  }
  if (ov.type === "private") {
    // a role change shows the whole new card, not just a sentence: the player has to know what they can do now
    const changed = ov.messages.some((m: any) => m.newRole);
    // an answer that names a role shows that role's card; a Sleeper who just woke sees their card with the family
    const family = !changed && ov.messages.some((m: any) => m.card === "family");
    const cards = changed || family || ov.messages.some((m: any) => answerOf(m));
    return (
      <div className="stage" role="dialog" aria-modal="true" aria-label="Private result">
        <div className="stage-body" style={cards ? { justifyContent: "flex-start", paddingTop: "4vh" } : undefined}>
          <p className="kick">{p.name}{ov.title ? " · " + ov.title : ""}</p>
          <h2 className="display develop">{ov.heading || "Your night."}</h2>
          {ov.messages.length ? <div className="stack" style={{ marginTop: 8 }}>{ov.messages.map((m: any, i: number) => { const a = answerOf(m);
            return a ? <RoleAnswer key={i} a={a} /> : <p key={i} className="title" style={{ fontWeight: 560 }}>{m.text}</p>; })}</div> : <p className="lead">Nothing to report tonight.</p>}
          {changed && <div className="newrole"><p className="label">Your new role</p><RoleCard c={E.playerCard(A.s, pid)} /></div>}
          {family && <div className="newrole"><p className="label">Your card now</p><RoleCard c={E.playerCard(A.s, pid)} compact /></div>}
          <AutoHide onHide={act.overlayHide} secs={cards ? 60 : 20} />
        </div>
        <div className="stage-foot"><button className="btn block primary" onClick={act.overlayHide}><Icon name="eyeoff" />Hide</button></div>
      </div>
    );
  }
  return (
    <div className="stage" role="dialog" aria-modal="true" aria-label="Your role">
      <div className="stage-body" style={{ justifyContent: "flex-start", paddingTop: "4vh" }}>
        <RoleCard c={E.playerCard(A.s, pid)} />
        <AutoHide onHide={act.overlayHide} />
      </div>
      <div className="stage-foot"><button className="btn block primary" onClick={act.overlayHide}><Icon name="eyeoff" />Hide and pass the phone</button></div>
    </div>
  );
}

function ResultScreen({ ov }: { ov: any }) {
  const p = P(ov.pid); const a = answerOf(ov);
  return (
    <div className="stage" role="dialog" aria-modal="true" aria-label="Private result">
      <div className="stage-body" style={a ? { justifyContent: "flex-start", paddingTop: "4vh" } : undefined}>
        <p className="kick">For {p ? p.name : "you"} only</p>
        {a ? <RoleAnswer a={a} big /> : <h2 className="display develop">{ov.text}</h2>}
      </div>
      <div className="stage-foot"><button className="btn block primary" onClick={act.closeOverlay}><Icon name="eyeoff" />Done — hide this</button></div>
    </div>
  );
}

function NightFalls({ n }: { n: number }) {
  const line = n === 1 ? "The city sleeps. Somewhere, a family is choosing." : n % 2 === 0 ? "A full moon rises over the city." : "The city sleeps. The Mafia wakes.";
  return (
    <div className="stage phase-card" role="dialog" aria-modal="true" aria-label={`Night ${n}`}>
      <div className="stage-body">
        <h1 className="mega phase-title">Night {n}.</h1>
        <p className="line settle" style={{ animationDelay: ".5s" }}>{line}</p>
        <p className="title settle" style={{ animationDelay: "1.1s", marginTop: 18 }}>Everyone, close your eyes.</p>
      </div>
      <div className="stage-foot"><button className="btn block primary" onClick={act.closeOverlay}><Icon name="moon" />Begin the night</button></div>
    </div>
  );
}

function WinScene() {
  const s = A.s; const r = s.result;
  const [go, setGo] = useState(false);
  useEffect(() => { const t = setTimeout(() => setGo(true), 60); return () => clearTimeout(t); }, []);
  if (!r) return null;
  return (
    <div className="stage" role="dialog" aria-modal="true" aria-label="The game is over">
      <div className={`flood ${go ? "go" : ""}`} aria-hidden="true" />
      <div className="stage-body" style={{ position: "relative", zIndex: 2 }}>
        <h1 className="mega phase-title">{r.factionName} {r.faction === "draw" || r.faction.startsWith("solo:") ? "wins" : "win"}.</h1>
        <p className="lead settle" style={{ animationDelay: ".6s" }}>{r.reason}</p>
        {r.winners.length > 0 && <p className="title settle" style={{ animationDelay: "1s" }}>{r.winners.map(w => E.pname(s, w.id)).join(", ")}</p>}
      </div>
      <div className="stage-foot" style={{ position: "relative", zIndex: 2 }}><button className="btn block primary" onClick={act.closeOverlay}>See every role</button></div>
    </div>
  );
}

export function OverlayHost() {
  const ov = A.ui.overlay; if (!ov) return null;
  if (ov.type === "reveal" || ov.type === "private") return <PrivateFlow ov={ov} />;
  if (ov.type === "result") return <ResultScreen ov={ov} />;
  if (ov.type === "cine") return <NightFalls n={ov.n} />;
  if (ov.type === "votes") return <VoteReveal pace={E.showdown(A.s) ? "showdown" : "normal"} ballots={ov.ballots} outcome={ov.outcome} round={ov.round} onDone={act.finishVotes} />;
  if (ov.type === "lastwords") return <LastWords name={E.pname(A.s, ov.target)} endsAt={ov.endsAt} total={ov.total} onDone={act.finishLastWords} doneLabel="Carry out the execution" onCancel={act.cancelLastWords} />;
  if (ov.type === "win") return <WinScene />;
  if (ov.type === "announce") {
    const ann = E.dawnAnnouncement(A.s, ov.n); const f = ov.format;
    const showRole = f === "role" || f === "full", showCause = f === "cause" || f === "full";
    return <DeathScene heading={`Day ${ov.n}.`} sub={ann.deaths.length ? (ann.deaths.length === 1 ? "The town wakes to find one of its own gone." : "The town wakes to a terrible night.") : "The town wakes."}
      deaths={f === "custom" ? [] : ann.deaths.map(d => ({ name: d.name, role: showRole && !d.cleaned ? d.role : null, hidden: showRole && !!d.cleaned, cause: showCause ? d.cause : null }))}
      notes={ann.notes} custom={f === "custom" ? ov.custom || " " : null} sound={!!A.prefs.sound} onDone={act.closeOverlay} />;
  }
  if (ov.type === "execution") {
    if (ov.spared) return <DeathScene heading="The town has decided." deaths={[]} custom={`${ov.name} was voted out — but survived. They are the Prince.`} sound={false} onDone={act.closeOverlay} />;
    const showRole = !!A.s.config.revealOnDeath;
    return <DeathScene heading={E.showdown(A.s) ? townSpoken : "The town has decided."} deaths={[{ name: ov.name, role: showRole ? ov.role : null, hidden: showRole && ov.hidden, cause: ov.cause }]} sound={!!A.prefs.sound} onDone={() => { act.closeOverlay(); Sound.tick(); }} />;
  }
  return null;
}
