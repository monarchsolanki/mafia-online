"use client";
// The role cards: a page the Game Master shares with the table (a group chat, a QR code). Every role that might be in the game
// is a card with its own animated picture; tap one and it turns over to show what the role does, how it wins, how to play it
// and how a bluff gives itself away. The list travels in the link, so the page needs no server and shows nothing a player
// shouldn't know.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { readSheet, type Sheet, type SheetRole } from "@/lib/client/rolesheet";
import { tipsFor, BLUFF } from "@/lib/client/tips";
import { Icon } from "@/components/ui/Icon";
import { RoleArt } from "./RoleArt";

const TEAM: Record<string, string> = { town: "Town", mafia: "Mafia", neutral: "Neutral", cult: "Cult", vampire: "Vampires", solo: "Solo killer" };
const teamCls = (t: string) => (["town", "mafia", "cult", "vampire", "solo"].includes(t) ? t : "neutral");
const GROUPS: { label: string; cls: string; line: string; has: (t: string) => boolean }[] = [
  { label: "Town", cls: "town", line: "Find the killers and vote them out by day.", has: t => t === "town" },
  { label: "Mafia", cls: "mafia", line: "Kill by night, blend in by day.", has: t => t === "mafia" },
  { label: "Others", cls: "neutral", line: "Each plays for a goal of their own.", has: t => t !== "town" && t !== "mafia" },
];
const VIEWKEY = "omerta.roles.view";
const still = () => typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
type Photos = Record<string, string>;

function useSheet(): Sheet | null | undefined {
  const [sheet, setSheet] = useState<Sheet | null | undefined>(undefined);
  useEffect(() => { const read = () => setSheet(readSheet(location.hash)); read(); window.addEventListener("hashchange", read); return () => window.removeEventListener("hashchange", read); }, []);
  return sheet;
}
const cardEl = (id: string) => document.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`);

/* ---------- the back of a card: everything about the role ---------- */
function Details({ r }: { r: SheetRole }) {
  const tips = r.custom ? [] : tipsFor(r.id, r.team); const bluff = Object.prototype.hasOwnProperty.call(BLUFF, r.id) ? BLUFF[r.id] : null;
  return (<>
    {r.desc && <p className="rs-desc">{r.desc}</p>}
    {r.abilities.length > 0 && <section><h3 className="label">Abilities</h3><ul>{r.abilities.map((a, i) => <li key={i}>{a}</li>)}</ul></section>}
    {r.winText && <section><h3 className="label">Wins when</h3><p>{r.winText}</p></section>}
    {tips.length > 0 && <section><h3 className="label">How to play it</h3><ul>{tips.map((t, i) => <li key={i}>{t}</li>)}</ul></section>}
    {bluff && <section><h3 className="label">If someone claims it</h3><p><b>Faking it:</b> {bluff.fake}</p><p><b>Catching a fake:</b> {bluff.catch}</p></section>}
  </>);
}
function Face({ r, photo }: { r: SheetRole; photo?: string }) {
  return (<>
    <RoleArt id={r.id} team={r.team} icon={r.icon} name={r.name} src={photo} />
    <span className="rs-facetext">
      <span className="rs-name">{r.name}</span>
      <span className="rs-short">{r.short}</span>
      <span className={`team ${teamCls(r.team)}`}>{TEAM[r.team] || "Neutral"}</span>
    </span>
  </>);
}

/* ---------- the flip: the tapped card lifts out of the grid, turns over and grows to full size ---------- */
function Flip({ roles, index, onIndex, onClose, photos }: { roles: SheetRole[]; index: number; onIndex: (i: number) => void; onClose: (id: string) => void; photos: Photos }) {
  const r = roles[index];
  const [turned, setTurned] = useState(false); const [flat, setFlat] = useState(false);
  const box = useRef<HTMLDivElement>(null); const closeBtn = useRef<HTMLButtonElement>(null); const busy = useRef(false); const back = useRef<HTMLDivElement>(null);
  const first = useRef(index);
  const placeAt = (rect: DOMRect | null) => {
    const el = box.current; if (!el || !rect) return false;
    el.style.transition = "none"; el.style.transform = "none";
    const fin = el.getBoundingClientRect(); const sc = rect.width / fin.width;
    el.style.transform = `translate(${rect.left + rect.width / 2 - (fin.left + fin.width / 2)}px, ${rect.top + rect.height / 2 - (fin.top + fin.height / 2)}px) scale(${sc})`;
    return true;
  };
  useLayoutEffect(() => {
    const html = document.documentElement; html.classList.add("rs-locked");
    const unlock = () => html.classList.remove("rs-locked"); // however this card goes away, the page scrolls again
    const el = box.current!; const c = cardEl(roles[first.current].id);
    if (still() || !placeAt(c ? c.getBoundingClientRect() : null)) { setTurned(true); setFlat(true); closeBtn.current?.focus(); return unlock; }
    void el.offsetWidth; // commit the starting place before animating away from it
    requestAnimationFrame(() => { el.style.transition = ""; el.style.transform = ""; setTurned(true); });
    const inner = el.firstElementChild!;
    const done = (e: Event) => { if (e.target === inner && (e as TransitionEvent).propertyName === "transform") { setFlat(true); closeBtn.current?.focus(); inner.removeEventListener("transitionend", done); } };
    inner.addEventListener("transitionend", done);
    return () => { inner.removeEventListener("transitionend", done); unlock(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const close = () => {
    if (busy.current) return; busy.current = true; const id = roles[index].id;
    const el = box.current; let c = cardEl(id);
    // after Next/Previous the card may sit off screen: bring its place into view so the card has somewhere to land
    if (c) { const b = c.getBoundingClientRect(); if (b.bottom < 0 || b.top > innerHeight) { c.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior }); c = cardEl(id); } }
    const rect = c ? c.getBoundingClientRect() : null;
    if (!el || still() || !rect) { onClose(id); return; }
    setFlat(false); // back into 3D, still showing the back
    requestAnimationFrame(() => requestAnimationFrame(() => {
      setTurned(false); el.style.transition = ""; const fin = (() => { const t = el.style.transform; el.style.transform = "none"; const f = el.getBoundingClientRect(); el.style.transform = t; return f; })();
      el.style.transform = `translate(${rect.left + rect.width / 2 - (fin.left + fin.width / 2)}px, ${rect.top + rect.height / 2 - (fin.top + fin.height / 2)}px) scale(${rect.width / fin.width})`;
      let ended = false; const end = () => { if (ended) return; ended = true; onClose(id); };
      el.addEventListener("transitionend", e => { if (e.target === el && e.propertyName === "transform") end(); }); setTimeout(end, 900);
    }));
  };
  const go = (d: number) => { if (busy.current) return; onIndex((index + d + roles.length) % roles.length); if (back.current) back.current.scrollTop = 0; };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); else if (e.key === "ArrowRight") go(1); else if (e.key === "ArrowLeft") go(-1); };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  });
  return (
    <div className={`rs-zoom${turned ? " on" : ""}`} onClick={e => { if (e.target === e.currentTarget) close(); }} role="dialog" aria-modal="true" aria-label={`${r.name} — role card`}>
      <div className="rs-big" ref={box}>
        <div className={`rs-inner${turned ? " turned" : ""}${flat ? " flat" : ""}`}>
          <div className={`rs-face rs-front t-${teamCls(r.team)}`} aria-hidden={turned}><Face r={r} photo={photos[r.id]} /></div>
          <div className={`rs-face rs-back t-${teamCls(r.team)}`} ref={back}>
            <div className="rs-closebar"><button ref={closeBtn} className="iconbtn" onClick={close} aria-label="Turn the card back"><Icon name="x" /></button></div>
            <div className="rs-banner"><RoleArt key={r.id} id={r.id} team={r.team} icon={r.icon} name={r.name} src={photos[r.id]} banner /></div>
            <div className="rs-text">
              <div className="rs-backhead"><div className="grow"><span className={`team ${teamCls(r.team)}`}>{TEAM[r.team] || "Neutral"}</span><h2 className="rs-title">{r.name}</h2></div></div>
              {r.short && <p className="rs-lead">{r.short}</p>}
              <Details r={r} />
              <div className="rs-nav">
                <button className="btn sm ghost" onClick={() => go(-1)} aria-label="Previous role"><Icon name="back" size="sm" />{roles[(index - 1 + roles.length) % roles.length].name}</button>
                <button className="btn sm ghost" onClick={() => go(1)} aria-label="Next role">{roles[(index + 1) % roles.length].name}<Icon name="chev" size="sm" /></button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function share() {
  const url = location.href; const data = { title: "Possible roles", text: "The roles that might be in our game — tap a card to turn it over:", url };
  (async () => {
    try { if (navigator.share) { await navigator.share(data); return; } } catch (e) { if ((e as Error).name === "AbortError") return; }
    try { await navigator.clipboard.writeText(url); alertOnce("Link copied"); } catch { alertOnce("Copy the address from your browser’s address bar"); }
  })();
}
let toastSet: ((t: string) => void) | null = null;
function alertOnce(t: string) { if (toastSet) toastSet(t); }

export default function RolesApp({ photos = {} }: { photos?: Photos }) {
  const sheet = useSheet();
  const [view, setView] = useState<"cards" | "list">("cards"); const [open, setOpen] = useState<number | null>(null); const [toast, setToast] = useState("");
  useEffect(() => { try { const v = localStorage.getItem(VIEWKEY); if (v === "list" || v === "cards") setView(v); } catch { /* blocked */ } }, []);
  useEffect(() => { document.documentElement.dataset.act = "night"; document.title = "Omertà — role cards"; }, []);
  useEffect(() => { toastSet = t => { setToast(t); setTimeout(() => setToast(""), 2200); }; return () => { toastSet = null; }; }, []);
  useEffect(() => { setOpen(null); }, [sheet]); // a different link is a different list: an open card would point at the wrong role
  const pick = (v: "cards" | "list") => { setView(v); try { localStorage.setItem(VIEWKEY, v); } catch { /* blocked */ } };
  const returnTo = useRef<string | null>(null);
  const back = (id: string) => { returnTo.current = id; setOpen(null); };
  useEffect(() => { if (open === null && returnTo.current) { cardEl(returnTo.current)?.focus(); returnTo.current = null; } }, [open]); // after the card is visible again
  const ph = (id: string) => (Object.prototype.hasOwnProperty.call(photos, id) ? photos[id] : undefined);

  if (sheet === undefined) return <main className="shell" aria-busy="true" />;
  const roles = sheet ? GROUPS.flatMap(g => sheet.roles.filter(r => g.has(r.team))) : [];
  // no prototype, so a custom role called "constructor" finds nothing; custom roles never take a built-in picture
  const own: Photos = Object.create(null); for (const r of roles) { const p = r.custom ? undefined : ph(r.id); if (p) own[r.id] = p; }
  return (
    <div className="shell rs">
      <header className="topbar" style={{ position: "static" }}>
        <span className="wordmark" style={{ flex: 1 }}>Omertà</span>
        {sheet && <div className="seg" role="group" aria-label="View"><button onClick={() => pick("cards")} aria-pressed={view === "cards"}>Cards</button><button onClick={() => pick("list")} aria-pressed={view === "list"}>List</button></div>}
        {sheet && <button className="iconbtn" onClick={share} aria-label="Share this page"><Icon name="share" /></button>}
      </header>
      <main className="page no-tabs" id="main">
        {!sheet ? <section style={{ marginTop: "16vh" }}>
          <h1 className="display">This link looks incomplete.</h1>
          <p className="lead" style={{ marginTop: 10 }}>Ask your Game Master to share it again, or browse every role instead.</p>
          <a className="btn primary" style={{ marginTop: 18 }} href="/roles" onClick={e => { e.preventDefault(); location.hash = ""; location.replace("/roles"); }}>See every role</a>
        </section> : <>
          <section className="rs-hero">
            <h1 className="display">{sheet.all ? "Every role" : "Possible roles"}</h1>
            <p className="lead">{sheet.all ? "Every role in Omertà, from the Villager to the Serial Killer." : "These roles might be in tonight’s game — and a few might not. Anyone can claim any of them."}</p>
            <p className="small rs-count">{roles.length} roles · {view === "cards" ? "tap a card to turn it over" : "tap a role to read more"}</p>
          </section>
          {sheet.rules.length > 0 && <details className="rs-rules"><summary><Icon name="book" size="sm" /><b>House rules</b><span className="small">{sheet.rules.length}</span></summary><ul>{sheet.rules.map((t, k) => <li key={k}>{t}</li>)}</ul></details>}
          {GROUPS.map(g => { const rs = roles.filter(r => g.has(r.team)); if (!rs.length) return null; return (
            <section key={g.label} className="rs-group" aria-labelledby={`g-${g.cls}`}>
              <div className="rs-ghead"><h2 id={`g-${g.cls}`} className={`team ${g.cls}`}>{g.label}</h2><span className="small">{g.line}</span></div>
              {view === "cards" ? <div className="rs-grid">{rs.map(r => { const k = roles.indexOf(r); return (
                <button key={r.id} data-card={r.id} className={`rs-card t-${teamCls(r.team)}${open === k ? " lifted" : ""}`} onClick={() => setOpen(k)} aria-haspopup="dialog" aria-label={`${r.name}, ${TEAM[r.team] || "Neutral"}. Turn the card over`}><Face r={r} photo={own[r.id]} /></button>); })}
              </div> : <div className="list rs-list">{rs.map(r => (
                <details key={r.id} className="rs-row"><summary><RoleArt id={r.id} team={r.team} icon={r.icon} name={r.name} src={own[r.id]} still className="rs-thumb" /><span className="grow"><b>{r.name}</b><span>{r.short}</span></span><Icon name="chev" size="sm" /></summary>
                  <div className="rs-rowbody"><Details r={r} /></div></details>))}
              </div>}
            </section>); })}
          <footer className="rs-foot small">
            {!sheet.all && <p>Shared by your Game Master. If the setup changes, ask them for a new link.</p>}
            <p><a href="/">Run your own game with Omertà →</a></p>
          </footer>
        </>}
      </main>
      {open !== null && roles[open] && <Flip roles={roles} index={open} onIndex={setOpen} onClose={back} photos={own} />}
      {toast && <div className="toast-wrap"><div className="toast" role="status">{toast}</div></div>}
    </div>
  );
}
