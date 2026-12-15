"use client";
// For a TV's own browser: open /tv, type the room code from the Game Master's phone, and the TV screen opens right here.
// A TV remote has arrows and OK, so the letters are on screen — only the 24 a room code can use — and any keyboard works too.
// The screen opens in this page (no reload), so the key press that opened it also lets the TV play the chimes.
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import StageApp from "./StageApp";
import { TvCanvas, useFit } from "./TvFit";
import { Sound } from "@/lib/client/sound";

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ".split(""); // room codes never use I or O
const LEN = 5, COLS = 8;
const LAST = "omerta.tv.last";
const clean = (v: string) => v.toUpperCase().replace(/[^A-Z]/g, "").replace(/[IO]/g, "").slice(0, LEN);
const lsGet = (k: string) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
const lsSet = (k: string, v: string) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* blocked */ } };

/** Whether a room with this code is open: "yes", "no", or "?" when the game can't be reached. */
async function roomIs(code: string): Promise<"yes" | "no" | "?"> {
  try {
    const r = await fetch(`/api/room?action=seats&code=${encodeURIComponent(code)}`, { cache: "no-store" });
    return r.ok ? "yes" : r.status === 404 ? "no" : "?";
  } catch { return "?"; }
}

export default function TvJoin({ photos = {} }: { photos?: Record<string, string> }) {
  const fit = useFit();
  const [open, setOpen] = useState<string>(""); const [code, setCode] = useState(""); const [say, setSay] = useState(""); const [busy, setBusy] = useState(false);
  const [last, setLast] = useState("");
  const [nonce, setNonce] = useState(0);
  const pad = useRef<HTMLDivElement>(null); const lastBtn = useRef<HTMLButtonElement>(null); const tried = useRef(""); const lastKey = useRef(0);

  useEffect(() => {
    document.documentElement.dataset.act = "night";
    const q = clean(new URL(location.href).searchParams.get("room") || "");
    if (q.length === LEN) { setOpen(q); return; } // the TV reloaded on a room it had open
    const l = clean(lsGet(LAST));
    if (l.length === LEN) roomIs(l).then(r => { if (r !== "no") setLast(l); else lsSet(LAST, ""); });
    requestAnimationFrame(() => { const b = pad.current && pad.current.querySelector<HTMLButtonElement>("button"); if (b) b.focus(); });
  }, []);
  useEffect(() => { if (last && lastBtn.current) lastBtn.current.focus(); }, [last]); // the room this TV showed last: one press of OK

  const go = (c: string) => {
    Sound.unlock(); lsSet(LAST, c);
    try { history.replaceState(null, "", `/tv?room=${c}`); } catch { /* fine without */ }
    setOpen(c);
  };
  // five letters in: check the room, then open it
  useEffect(() => {
    if (code.length < LEN) { tried.current = ""; return; }
    const tag = code + ":" + nonce; if (tried.current === tag) return; tried.current = tag;
    let live = true; setBusy(true); setSay(`Looking for room ${code}…`);
    roomIs(code).then(r => {
      if (!live) return; setBusy(false);
      if (r === "yes") { setSay(""); go(code); }
      else setSay(r === "no" ? `There’s no room ${code}. Check the code on the Game Master’s phone.` : "Can’t reach the game. Check the TV’s internet connection, then press OK on Try again.");
    });
    return () => { live = false; };
  }, [code, nonce]);

  const type = (l: string) => { if (busy) return; Sound.unlock(); setSay(""); setCode(c => (c.length >= LEN ? c : c + l)); };
  const back = () => { if (busy) return; setSay(""); setCode(c => c.slice(0, -1)); };
  // a key that just switched itself off (Delete or Clear on an empty code) must not leave the remote with nothing in focus
  useEffect(() => {
    const el = document.activeElement as HTMLButtonElement | null;
    if (open || (el && el !== document.body && !el.disabled)) return;
    const keys = pad.current ? pad.current.querySelectorAll<HTMLButtonElement>(".tvj-key:not(.wide)") : null;
    if (keys && keys[lastKey.current]) keys[lastKey.current].focus();
  }, [code, busy, say, open]);
  const retry = () => { Sound.unlock(); setSay(""); setNonce(n => n + 1); };

  // the remote's arrows move between the keys; letters and Backspace work from a keyboard anywhere on the page
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const k = e.key;
    if (/^[a-zA-Z]$/.test(k) && !e.ctrlKey && !e.metaKey && !e.altKey) { const l = clean(k); if (l) type(l); e.preventDefault(); return; }
    if (k === "Backspace") { back(); e.preventDefault(); return; }
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(k) || !pad.current) return;
    e.preventDefault();
    const letters = Array.from(pad.current.querySelectorAll<HTMLButtonElement>(".tvj-key:not(.wide)"));
    const acts = Array.from(pad.current.querySelectorAll<HTMLButtonElement>(".tvj-key.wide:not([disabled])"));
    const lb = lastBtn.current; const el = document.activeElement as HTMLButtonElement;
    const li = letters.indexOf(el), ai = acts.indexOf(el); const rows = Math.ceil(letters.length / COLS);
    const to = (b?: HTMLButtonElement | null) => { if (b && !b.disabled) b.focus(); };
    if (li >= 0) {
      const r = Math.floor(li / COLS), c = li % COLS;
      if (k === "ArrowLeft") to(c > 0 ? letters[li - 1] : lb);
      else if (k === "ArrowRight") to(c < COLS - 1 ? letters[li + 1] : null);
      else if (k === "ArrowUp") to(r > 0 ? letters[li - COLS] : null);
      else to(r < rows - 1 ? letters[li + COLS] : acts.length ? acts[Math.min(acts.length - 1, Math.floor((c * acts.length) / COLS))] : null);
    } else if (ai >= 0) {
      if (k === "ArrowLeft") to(ai > 0 ? acts[ai - 1] : null);
      else if (k === "ArrowRight") to(ai < acts.length - 1 ? acts[ai + 1] : null);
      else if (k === "ArrowUp") to(letters[(rows - 1) * COLS + Math.min(COLS - 1, Math.floor(((ai + 0.5) * COLS) / acts.length))]);
    } else if (el === lb) { if (k === "ArrowRight" || k === "ArrowDown") to(letters[0]); }
    else to(lb || letters[0]);
  };

  if (open) return <StageApp code={open} photos={photos} />;

  return (
    <TvCanvas fit={fit} className="shell tv tvj">
      <div className="tvj-wrap" onKeyDown={onKey}>
        <div className="tvj-left">
          <span className="wordmark tvj-mark">Omertà</span>
          <h1 className="tv-big">The big screen</h1>
          <p className="tv-lead">Type the room code from the Game Master’s phone.</p>
          <div className="tvj-slots" aria-live="polite" aria-label={code ? `Room code so far: ${code.split("").join(" ")}` : "No letters yet"}>
            {Array.from({ length: LEN }, (_, i) => <span key={i} className={`tvj-slot${i === code.length ? " next" : ""}`}>{code[i] || ""}</span>)}
          </div>
          <p className={`tv-note tvj-say${busy ? "" : say ? " warn" : ""}`} role="status">{say || " "}</p>
          {last && !code && <button ref={lastBtn} className="btn tvj-last" onClick={() => go(last)}>Open room <b className="num">{last}</b> again</button>}
        </div>
        <div className="tvj-pad" ref={pad} role="group" aria-label="Letters">
          {LETTERS.map((l, i) => <button key={l} className="tvj-key" onClick={() => type(l)} onFocus={() => { lastKey.current = i; }}>{l}</button>)}
          <button className="tvj-key wide" onClick={back} disabled={!code} aria-label="Delete the last letter">⌫ Delete</button>
          <button className="tvj-key wide" onClick={() => { if (!busy) { setCode(""); setSay(""); } }} disabled={!code}>Clear</button>
          <button className="tvj-key wide go" onClick={() => { if (!busy) retry(); }} disabled={code.length < LEN}>Try again</button>
          <p className="tv-dim tvj-hint">Use the arrows and OK on the remote, or type on a keyboard.</p>
        </div>
      </div>
    </TvCanvas>
  );
}
