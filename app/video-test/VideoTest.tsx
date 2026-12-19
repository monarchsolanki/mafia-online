"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { canShareFile, recordClip, SECONDS } from "./clip";
import { painter } from "./draw";
import styles from "./test.module.css";

interface Clip { file: File; url: string; shareable: boolean }

export default function VideoTest() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const recording = useRef<AbortController | null>(null);
  const [clip, setClip] = useState<Clip | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const busy = remaining !== null;

  useEffect(() => {
    const surface = canvas.current!;
    let active = true;
    document.fonts.ready.then(() => {
      const context = surface.getContext("2d");
      if (active && !recording.current && context) painter(context, false)(0);
    });
    const stop = () => recording.current?.abort("Recording stopped. Keep the page open and try again.");
    const onVisibility = () => { if (document.hidden) stop(); };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", stop);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", stop);
      recording.current?.abort();
      recording.current = null;
    };
  }, []);

  useEffect(() => {
    if (clip) return () => URL.revokeObjectURL(clip.url);
  }, [clip]);

  async function record() {
    const surface = canvas.current!, context = surface.getContext("2d");
    if (!context) { setMessage("The drawing couldn’t start. Try a different browser."); return; }
    if (recording.current) return;
    const controller = new AbortController();
    recording.current = controller;
    setClip(null); setMessage(""); setRemaining(SECONDS);
    const paint = painter(context, matchMedia("(prefers-reduced-motion: reduce)").matches);
    try {
      const file = await recordClip(surface, elapsed => {
        paint(elapsed);
        setRemaining(SECONDS - Math.floor(elapsed));
      }, controller.signal);
      if (controller.signal.aborted) throw controller.signal.reason;
      setClip({ file, url: URL.createObjectURL(file), shareable: canShareFile(navigator, file) });
    } catch (error) {
      if (recording.current) {
        paint(0);
        setMessage(controller.signal.aborted ? controller.signal.reason :
          error instanceof Error && !(error instanceof DOMException) ? error.message : "Recording failed. Try Safari on iPhone or Chrome on Android.");
      }
    } finally {
      if (recording.current) { recording.current = null; setRemaining(null); }
    }
  }

  async function share() {
    if (!clip) return;
    try {
      await navigator.share({ files: [clip.file] });
      setMessage("Open the WhatsApp chat and check that the whole clip plays.");
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setMessage("Sharing failed. Download the MP4 and attach it in WhatsApp.");
      }
    }
  }

  return (
    <main className={styles.page}>
      <h1 className="display">Video test</h1>
      <p className="lead">Send a sample clip to WhatsApp and check that it plays in the chat.</p>
      <div className={styles.frame}>
        <canvas hidden={!!clip} ref={canvas} width={720} height={900} aria-label="A clock tower above the town from midnight to dawn" />
        {clip && <video controls playsInline preload="auto" src={clip.url} aria-label="Recorded sample"
          onError={() => setMessage("This phone couldn’t play the recording. Try another browser.")} />}
      </div>
      {clip ? <>
        <p className="small muted">MP4 · {(clip.file.size / 1_000_000).toFixed(2)} MB · 720 × 900</p>
        {clip.shareable ? <button className="btn block primary" onClick={share}><Icon name="share" />Share</button>
          : <p className="small">This browser can’t share the file directly. Download it and attach it in WhatsApp.</p>}
        <div className={styles.actions}>
          <a className={clip.shareable ? "btn" : "btn primary"} href={clip.url} download={clip.file.name}><Icon name="download" />Download</a>
          <button className="btn ghost" onClick={record}>Record again</button>
        </div>
      </> : busy ? <>
        <p className="small num">{remaining ? remaining + "s left · Keep this page open" : "Preparing the MP4…"}</p>
        <button className="btn block" onClick={() => recording.current?.abort("Recording cancelled.")}>Cancel</button>
      </> : <>
        <button className="btn block primary" onClick={record}><Icon name="play" />Record {SECONDS} seconds</button>
        <p className="small muted">Made on this device using only the drawing above.</p>
      </>}
      <p className={message ? "small" : "sr"} role="status">{message || (busy ? "Recording…" : clip ? "Your clip is ready." : "")}</p>
    </main>
  );
}
