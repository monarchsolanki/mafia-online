"use client";
import { useEffect, useRef, useState } from "react";
import type { GameStory, NightScene, Role } from "@/lib/engine/engine";
import { nightMs } from "@/lib/client/nightPlayback";
import { canShareFile, fallbackStory, recordClip, sceneForFile } from "@/lib/client/nightVideo";
import { renderStory } from "@/lib/client/storycard";
import { Icon } from "@/components/ui/Icon";
import { drawNight, type NightLayer, type Pictures } from "./drawNight";
import styles from "./night.module.css";

// Only built-in RoleArt SVGs and action icons from loadPictures. No player
// photos, custom role artwork or screen capture enter the recording.
export interface NightArt {
  library: Record<string, Role>;
  pictures: Pictures;
  status: "loading" | "ready" | "missing";
}
interface Props {
  scene: NightScene;
  story?: GameStory | null;
  art: NightArt;
  reduced: boolean;
  previewAt: number;
  restart: () => void;
  close: () => void;
}
interface Output { file: File; url: string; shareable: boolean }

export function NightExport({ scene, story, art, reduced, previewAt, restart, close }: Props) {
  const preview = useRef<HTMLCanvasElement>(null);
  const active = useRef<AbortController | null>(null);
  const [hide, setHide] = useState(false);
  const [output, setOutput] = useState<Output | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [timedOut, setTimedOut] = useState(false);
  const waiting = art.status === "loading" && !timedOut;
  const duration = nightMs(scene);
  const busy = remaining !== null;
  const picture = output?.file.type === "image/png";

  // A stalled download must leave the picture fallback reachable offline.
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setTimedOut(true), 8000);
    return () => clearTimeout(timer);
  }, [waiting]);

  // Hold the paused frame here. The file always starts at the opening.
  useEffect(() => {
    if (busy || output) return;
    const ctx = preview.current?.getContext("2d");
    if (ctx) {
      try {
        drawNight(ctx, scene, art.pictures, art.library, previewAt, reduced, getComputedStyle(document.body).fontFamily, false);
      } catch { setNotice("Preview unavailable. Try saving the night."); }
    }
  }, [busy, output, art.pictures, art.library, scene, reduced, previewAt]);

  useEffect(() => {
    if (output) return () => URL.revokeObjectURL(output.url);
  }, [output]);

  function stop(message: string) {
    if (!active.current) return;
    active.current.abort();
    active.current = null;
    setRemaining(null);
    setNotice(message);
  }

  useEffect(() => {
    const interrupt = () => stop("Recording stopped. Keep the app open and try again.");
    const onVisibility = () => { if (document.hidden) interrupt(); };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", interrupt);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", interrupt);
      active.current?.abort();
      active.current = null;
    };
  }, []);

  async function save() {
    const canvas = preview.current;
    if (!canvas || active.current || waiting) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setNotice("");
    setRemaining(Math.ceil(duration / 1000));
    try {
      let file: File;
      try {
        if (art.status !== "ready") throw new Error("Role pictures unavailable");
        const copy = sceneForFile(scene, hide);
        // Reset the previous preview BEFORE captureStream, including pixels
        // under the labels. Never reuse the named replay's cached background.
        canvas.width = 720;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas unavailable");
        const base = document.createElement("canvas");
        base.width = canvas.width;
        base.height = canvas.height;
        const buffer = base.getContext("2d");
        const layer: NightLayer | undefined = buffer ? { ctx: buffer } : undefined;
        const family = getComputedStyle(document.body).fontFamily;
        const paint = (ms: number) => {
          drawNight(ctx, copy, art.pictures, art.library, ms, reduced, family, false, layer);
          // Reduced motion reuses a still until the next action. Refresh a
          // single unchanged pixel so captureStream holds the final still
          // for its full duration, without redrawing the table.
          if (reduced && layer) ctx.drawImage(base, 0, 0, 1, 1, 0, 0, 1, 1);
          setRemaining(Math.ceil((duration - ms) / 1000));
        };
        file = await recordClip(canvas, duration, paint, signal);
      } catch {
        if (signal.aborted) return;
        setRemaining(0);
        const card = await renderStory(fallbackStory(scene, story, hide));
        file = new File([card], "omerta-story.png", { type: "image/png" });
      }
      if (!signal.aborted) {
        setOutput({ file, url: URL.createObjectURL(file), shareable: canShareFile(navigator, file) });
      }
    } catch {
      if (!signal.aborted) setNotice("Couldn’t save the night. Try again.");
    } finally {
      if (active.current === controller) { active.current = null; setRemaining(null); }
    }
  }

  async function share() {
    if (!output) return;
    try {
      // A new tap supplies transient activation. Share just the file, never
      // the original story text, which can contain player or custom names.
      await navigator.share({ files: [output.file] });
    } catch (error) {
      if ((error as { name?: string })?.name !== "AbortError") setNotice("Sharing failed. Download the file and attach it in WhatsApp.");
    }
  }

  return (
    <>
      <div className={styles.preview}>
        {!output ? <canvas ref={preview} width={720} height={1080} role="img" aria-label={"Night " + scene.night} />
          : picture ? <img src={output.url} alt="Story card ready to share" />
          : <video controls playsInline preload="auto" src={output.url} aria-label="Recorded night" />}
      </div>
      <div className={styles.export}>
        {busy ? <>
          <p role="status" className="small num">{remaining ? remaining + "s left · Keep the app open" : "Preparing your file…"}</p>
          <progress aria-label="Recording the night" max={duration} value={Math.max(0, duration - remaining * 1000)} />
          <button className="btn block" onClick={() => stop("Recording cancelled.")}>Cancel</button>
        </> : <>
          <button className={styles.privacy} role="switch" aria-label="Hide names" aria-checked={hide}
            onClick={() => { setOutput(null); setNotice(""); setHide(!hide); }}>
            <span>Hide names<small>{hide ? "Seat numbers in the file" : "Player names in the file"}</small></span>
            <span aria-hidden="true" className="switch" aria-checked={hide} />
          </button>
          <p className="small muted" role="status">
            {notice || (output ? (picture ? "This phone couldn’t record an MP4. Share this picture instead."
              : "MP4 · " + (output.file.size / 1_000_000).toFixed(2) + " MB · Ready to share")
              : waiting ? "Loading role pictures…"
              : art.status !== "ready" ? "Role pictures couldn’t load. Save a picture instead."
              : "Records from the start in " + Math.ceil(duration / 1000) + " seconds.")}
          </p>
          {output ? <>
            {!output.shareable && <p className="small">Download the file to send it in WhatsApp.</p>}
            <div className={styles.actions}>
              {output.shareable && <button className="btn primary" onClick={share}><Icon name="share" />Share</button>}
              <a className={output.shareable ? "btn" : "btn primary"} href={output.url} download={output.file.name}><Icon name="download" />Download</a>
            </div>
          </> : <button className="btn block primary" disabled={waiting} onClick={save}>
            <Icon name="download" />{waiting || art.status === "ready" ? "Save as a video" : "Save a picture"}
          </button>}
          <div className={styles.actions}>
            <button className="btn ghost" onClick={restart}><Icon name="restart" />Restart</button>
            <button className="btn ghost" onClick={close}>Done<Icon name="check" /></button>
          </div>
        </>}
      </div>
    </>
  );
}
