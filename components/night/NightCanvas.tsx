"use client";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { GameStory, NightScene, Role } from "@/lib/engine/engine";
import { RoleArt } from "@/components/roles/RoleArt";
import { Icon } from "@/components/ui/Icon";
import { nightMs } from "@/lib/client/nightPlayback";
import { drawNight, loadPictures, picturesReady, roleOf, type NightLayer, type Pictures } from "./drawNight";
import { NightExport, type NightArt } from "./NightExport";
import styles from "./night.module.css";

interface Playback { playing: boolean; stepAt: number; heldMs: number }
interface Props extends Playback {
  scene: NightScene;
  wide?: boolean;
  reduced: boolean;
  onFinish?: () => void;
}

// Keep the loader mounted when a phone switches from watching to saving.
// A tap can arrive while the catalogue or individual portraits are in flight.
function useNightArt(scene: NightScene) {
  const artwork = useRef<HTMLDivElement>(null);
  const [library, setLibrary] = useState<Record<string, Role>>();
  const [pictures, setPictures] = useState<Pictures>(() => new Map());
  const [missing, setMissing] = useState(false);
  const roles = [...new Set(scene.seats.map(s => s.roleId))];
  const artKey = JSON.stringify([roles, scene.beats.map(b => b.kind)]);

  // The host already has the engine offline. Other screens only need the
  // role catalogue when watching. Plain cards still work if the load fails.
  useEffect(() => {
    import("@/lib/engine/engine").then(m => setLibrary(m.default.LIBMAP)).catch(() => setMissing(true));
  }, []);

  useEffect(() => {
    let live = true, pending = 0;
    const loaded = loadPictures(artwork.current!, scene, () => {
      if (live && !pending) pending = requestAnimationFrame(() => {
        pending = 0;
        setPictures(new Map(loaded));
      });
    }, () => { if (live) setMissing(true); });
    return () => { live = false; cancelAnimationFrame(pending); };
  }, [artKey, library]);

  const art: NightArt = {
    pictures, library: library ?? {},
    status: picturesReady(scene, library, pictures) ? "ready" : missing ? "missing" : "loading",
  };
  const source = (
    <div hidden ref={artwork}>
      {roles.map(id => {
        const role = library && roleOf(library, id);
        return role && <div data-role={id} key={id}><RoleArt id={id} team={role.team} icon={role.icon} name={role.name} still /></div>;
      })}
    </div>
  );
  return { art, source };
}

export function NightCanvas(props: Props) {
  const { art, source } = useNightArt(props.scene);
  return <>{source}<NightFrames {...props} art={art} /></>;
}

function NightFrames({ scene, playing, stepAt, heldMs, wide = false, reduced, onFinish, art }: Props & { art: NightArt }) {
  const surface = useRef<HTMLCanvasElement>(null);
  const background = useRef<HTMLCanvasElement | null>(null);
  const [scale, setScale] = useState(1);
  const [caption, setCaption] = useState("");
  const [failed, setFailed] = useState(false);
  const { library, pictures } = art;
  const finish = useEffectEvent(() => onFinish?.());

  useEffect(() => {
    const el = surface.current!;
    const resize = () => {
      // Measure CSS zoom on the TV as well as the screen's pixel density.
      const pixels = el.getBoundingClientRect().width * (window.devicePixelRatio || 1);
      setScale(wide ? (pixels > 2400 ? 2 : 1) : (pixels > 900 ? 1.5 : 1));
    };
    resize();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resize);
    observer?.observe(el);
    window.addEventListener("resize", resize);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, [wide]);

  useEffect(() => {
    if (failed) return;
    const ctx = surface.current?.getContext("2d");
    if (!ctx) { setFailed(true); return; }
    // A detached HTML canvas works on browsers that lack OffscreenCanvas.
    const base = background.current ??= document.createElement("canvas");
    if (base.width !== ctx.canvas.width) base.width = ctx.canvas.width;
    if (base.height !== ctx.canvas.height) base.height = ctx.canvas.height;
    const buffer = base.getContext("2d");
    const layer: NightLayer | undefined = buffer ? { ctx: buffer } : undefined;
    const family = getComputedStyle(document.body).fontFamily;
    const length = nightMs(scene);
    let frame = 0, last = -Infinity, previous = "";
    function paint(now: number) {
      // Read from the same time origin as the TV remote. Refreshes and layout
      // changes don't reset playback. Reduced motion shows a still per event.
      const elapsed = Math.min(length, Math.max(0, playing ? Date.now() - stepAt : heldMs));
      if (now - last >= (reduced ? 100 : 1000 / 30) || elapsed === length) {
        try {
          const line = drawNight(ctx!, scene, pictures, library, elapsed, reduced, family, wide, layer);
          if (line !== previous) { previous = line; setCaption(line); }
        } catch {
          // Keep the last frame. The TV clock and the phone's close button
          // must still work if this browser can't draw part of the scene.
          setFailed(true);
          return;
        }
        last = now;
      }
      if (elapsed >= length) finish();
      else if (playing) frame = requestAnimationFrame(paint);
    }
    paint(performance.now());
    return () => cancelAnimationFrame(frame);
  }, [scene, playing, stepAt, heldMs, reduced, wide, pictures, library, failed, scale]);

  return (
    <div className={wide ? styles.wide : styles.screen}>
      <canvas ref={surface} width={(wide ? 1760 : 720) * scale} height={(wide ? 840 : 1080) * scale} role="img" aria-label={"Night " + scene.night + ". " + caption} />
      <span className="sr" aria-live="polite">{caption}</span>
      {failed ? <span role="status" className={styles.paused}>Animation unavailable</span>
        : wide && !playing && <span className={styles.paused}>Paused</span>}
    </div>
  );
}

export function NightPlayer({ scene: selected, story, close }: { scene: NightScene; story?: GameStory | null; close: () => void }) {
  // A room poll repeats the same night. A different choice remounts this player.
  const [scene] = useState(selected);
  const dialog = useRef<HTMLDialogElement>(null);
  const native = typeof HTMLDialogElement !== "undefined" && typeof HTMLDialogElement.prototype.showModal === "function";
  const [reduced] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [clock, setClock] = useState<Playback>(() => ({ playing: true, stepAt: Date.now(), heldMs: 0 }));
  const length = nightMs(scene);
  const { art, source } = useNightArt(scene);
  const [saving, setSaving] = useState(false);
  function openSave() {
    pause();
    setSaving(true);
  }
  function pause() {
    const now = Date.now();
    setClock(c => c.playing ? { ...c, playing: false, heldMs: Math.min(length, now - c.stepAt) } : c);
  }
  useEffect(() => {
    const el = dialog.current!;
    const before = document.activeElement;
    if (native) el.showModal();
    else el.querySelector("button")?.focus();
    const hide = () => { if (document.hidden) pause(); };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      if (native) el.close();
      else if (before instanceof HTMLElement) before.focus();
    };
  }, []);
  function play(offset: number) {
    setSaving(false);
    setClock({ playing: true, stepAt: Date.now() - offset, heldMs: 0 });
  }
  const panel = (
    <dialog className={styles.dialog} ref={dialog} open={native ? undefined : true} onCancel={close}
      aria-label="Night of the game" role="dialog" aria-modal="true" onKeyDown={e => {
        if (native) return;
        if (e.key === "Escape") close();
        if (e.key !== "Tab") return;
        const buttons = e.currentTarget.querySelectorAll<HTMLElement>("button, a[href], video[controls]");
        const first = buttons[0], last = buttons[buttons.length - 1];
        if (e.target === (e.shiftKey ? first : last)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }}>
      <div className={styles.bar}>
        <h2 className="subtitle">Night of the game</h2>
        <button className="iconbtn" aria-label="Close night" onClick={close}><Icon name="x" /></button>
      </div>
      {source}
      {saving ? <NightExport scene={scene} story={story} art={art} reduced={reduced}
        previewAt={clock.heldMs} restart={() => play(0)} close={close} /> : <>
        <NightFrames scene={scene} reduced={reduced} {...clock} art={art} onFinish={openSave} />
        <div className={styles.controls}>
          <button className="btn ghost" onClick={() => play(0)}><Icon name="restart" />Restart</button>
          <button className="btn primary" onClick={() => clock.playing ? pause() : play(clock.heldMs)}>
            <Icon name={clock.playing ? "pause" : "play"} />
            {clock.playing ? "Pause" : "Play"}
          </button>
          <button className="btn" onClick={openSave}><Icon name="download" />Save as a video</button>
        </div>
      </>}
    </dialog>
  );
  return native ? panel : createPortal(<div className={styles.backdrop}>{panel}</div>, document.body);
}

export function WatchNight({ scene, story }: { scene?: NightScene | null; story?: GameStory | null }) {
  const [open, setOpen] = useState(false);
  if (!scene) return null;
  return (
    <div className={styles.watch}>
      <button className="btn block" onClick={() => setOpen(true)}><Icon name="play" />Watch the night of the game</button>
      {open && <NightPlayer key={scene.night} scene={scene} story={story} close={() => setOpen(false)} />}
    </div>
  );
}
