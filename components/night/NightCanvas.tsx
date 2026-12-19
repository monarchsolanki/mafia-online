"use client";
import { useEffect, useRef, useState } from "react";
import type { NightScene, Role } from "@/lib/engine/engine";
import { RoleArt } from "@/components/roles/RoleArt";
import { Icon } from "@/components/ui/Icon";
import { nightMs } from "@/lib/client/nightPlayback";
import { drawNight, loadPictures, roleOf, type Pictures } from "./drawNight";
import styles from "./night.module.css";

interface Playback { playing: boolean; stepAt: number; heldMs: number }
interface Props extends Playback {
  scene: NightScene;
  wide?: boolean;
  reduced: boolean;
  onFinish?: () => void;
}

export function NightCanvas({ scene, playing, stepAt, heldMs, wide = false, reduced, onFinish }: Props) {
  const surface = useRef<HTMLCanvasElement>(null);
  const artwork = useRef<HTMLDivElement>(null);
  const [caption, setCaption] = useState("");
  const [library, setLibrary] = useState<Record<string, Role>>({});
  const [pictures, setPictures] = useState<Pictures>(() => new Map());
  const roles = [...new Set(scene.seats.map(s => s.roleId))];
  const artKey = JSON.stringify([roles, scene.beats.map(b => b.kind)]);

  // The host already has the engine offline. Other screens only need the
  // role catalogue when watching. Plain cards still work if the load fails.
  useEffect(() => {
    import("@/lib/engine/engine").then(m => setLibrary(m.default.LIBMAP)).catch(() => {});
  }, []);

  useEffect(() => {
    let live = true, pending = 0;
    const loaded = loadPictures(artwork.current!, scene, () => {
      if (live && !pending) pending = requestAnimationFrame(() => {
        pending = 0;
        setPictures(new Map(loaded));
      });
    });
    return () => { live = false; cancelAnimationFrame(pending); };
  }, [artKey, library]);

  useEffect(() => {
    const ctx = surface.current?.getContext("2d");
    if (!ctx) return;
    const family = getComputedStyle(document.body).fontFamily;
    const length = nightMs(scene);
    let frame = 0, last = -Infinity, previous = "";
    function paint(now: number) {
      // Read from the same time origin as the TV remote. Refreshes and layout
      // changes don't reset playback. Reduced motion shows a still per event.
      const elapsed = Math.min(length, Math.max(0, playing ? Date.now() - stepAt : heldMs));
      if (now - last >= (reduced ? 100 : 1000 / 30) || elapsed === length) {
        const line = drawNight(ctx!, scene, pictures, library, elapsed, reduced, family, wide);
        if (line !== previous) { previous = line; setCaption(line); }
        last = now;
      }
      if (!playing) return;
      if (elapsed >= length) onFinish?.();
      else frame = requestAnimationFrame(paint);
    }
    paint(performance.now());
    return () => cancelAnimationFrame(frame);
  }, [scene, playing, stepAt, heldMs, reduced, wide, pictures, library, onFinish]);

  return (
    <div className={wide ? styles.wide : styles.screen}>
      <div hidden ref={artwork}>
        {roles.map(id => {
          const role = roleOf(library, id);
          return role && <div data-role={id} key={id}><RoleArt id={id} team={role.team} icon={role.icon} name={role.name} still /></div>;
        })}
      </div>
      <canvas ref={surface} width={wide ? 1760 : 720} height={wide ? 840 : 1080} role="img" aria-label={"Night " + scene.night + ". " + caption} />
      <span className="sr" aria-live="polite">{caption}</span>
      {wide && !playing && <span className={styles.paused}>Paused</span>}
    </div>
  );
}

function NightPlayer({ scene, close }: { scene: NightScene; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reduced] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [clock, setClock] = useState<Playback>(() => ({ playing: true, stepAt: Date.now(), heldMs: 0 }));
  const length = nightMs(scene);
  const done = clock.heldMs === length;
  function pause() {
    const now = Date.now();
    setClock(c => c.playing ? { ...c, playing: false, heldMs: Math.min(length, now - c.stepAt) } : c);
  }
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    const hide = () => { if (document.hidden) pause(); };
    document.addEventListener("visibilitychange", hide);
    return () => { el.close(); document.removeEventListener("visibilitychange", hide); };
  }, []);
  function play(offset: number) { setClock({ playing: true, stepAt: Date.now() - offset, heldMs: 0 }); }
  return (
    <dialog className={styles.dialog} ref={dialog} onCancel={close} aria-label="Night of the game">
      <div className={styles.bar}>
        <h2 className="subtitle">Night of the game</h2>
        <button className="iconbtn" aria-label="Close night" onClick={close}><Icon name="x" /></button>
      </div>
      <NightCanvas scene={scene} reduced={reduced} {...clock} onFinish={pause} />
      <div className={styles.bar}>
        <button className="btn ghost" onClick={() => play(0)}><Icon name="restart" />Restart</button>
        <button className="btn primary" onClick={() => clock.playing ? pause() : done ? close() : play(clock.heldMs)}>
          <Icon name={clock.playing ? "pause" : done ? "check" : "play"} />
          {clock.playing ? "Pause" : done ? "Done" : "Play"}
        </button>
      </div>
    </dialog>
  );
}

export function WatchNight({ scene }: { scene?: NightScene | null }) {
  const [open, setOpen] = useState(false);
  if (!scene) return null;
  return (
    <div className={styles.watch}>
      <button className="btn block" onClick={() => setOpen(true)}><Icon name="play" />Watch the night of the game</button>
      {open && <NightPlayer key={scene.night} scene={scene} close={() => setOpen(false)} />}
    </div>
  );
}
