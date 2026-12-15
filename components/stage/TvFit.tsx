"use client";
// The TV screen is laid out once, on a 1920 × 1080 canvas, and scaled to whatever screen it is on. A TV browser that reports a
// small 960 × 540, a 1080p set and a 4K panel all show the same picture, with every letter sharp (CSS zoom lays the text out
// again at the real size rather than stretching pixels). A screen with extra height or width gets a canvas that is taller or
// wider, never smaller. On a phone, or a tablet held upright, the page lays out as usual and scrolls.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

const W = 1920, H = 1080;
export type Fit = { k: number; w: number; h: number } | null;

const zoomWorks = () => { try { return typeof CSS !== "undefined" && !!CSS.supports && CSS.supports("zoom", "2"); } catch { return false; } };
function measure(): Fit {
  const vw = window.innerWidth, vh = window.innerHeight;
  if (!vw || !vh || vw < 900 || vw < vh * 1.15) return null; // a phone or an upright tablet
  const k = Math.min(vw / W, vh / H);
  return { k, w: vw / k, h: vh / k };
}
const same = (a: Fit, b: Fit) => (!a || !b ? a === b : Math.abs(a.k - b.k) < 1e-4 && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5);

/** The current fit, kept up to date as the window or TV changes size. */
export function useFit(): Fit {
  const [fit, setFit] = useState<Fit>(() => (typeof window === "undefined" ? null : measure()));
  useEffect(() => {
    const on = () => setFit(f => { const n = measure(); return same(f, n) ? f : n; });
    on(); window.addEventListener("resize", on); window.addEventListener("orientationchange", on);
    const t = setInterval(on, 1500); // some TV browsers never fire resize when they leave full screen
    return () => { window.removeEventListener("resize", on); window.removeEventListener("orientationchange", on); clearInterval(t); };
  }, []);
  return fit;
}

/** The whole screen. `--u` is 1% of the canvas width and `--v` 1% of its height: the TV styles size themselves with these. */
export function TvCanvas({ fit, className = "", children }: { fit: Fit; className?: string; children: ReactNode }) {
  if (!fit) return <div className={`tv-free ${className}`}>{children}</div>;
  const vars = { "--u": `${fit.w / 100}px`, "--v": `${fit.h / 100}px` } as CSSProperties;
  const size: CSSProperties = zoomWorks() ? { width: fit.w, height: fit.h, zoom: fit.k } : { width: fit.w, height: fit.h, transform: `scale(${fit.k})`, transformOrigin: "0 0" };
  return <div className="tv-fitwrap"><div className={`tv-canvas ${className}`} style={{ ...size, ...vars }}>{children}</div></div>;
}

/** On the canvas there is no scrolling (a TV remote can't), so a part that would run off the bottom shrinks until it fits. */
export function Shrink({ on, className = "", origin = "top left", children }: { on: boolean; className?: string; origin?: string; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null); const inner = useRef<HTMLDivElement>(null); const [f, setF] = useState(1);
  useLayoutEffect(() => {
    if (!on) { setF(1); return; }
    const fit = () => {
      const o = outer.current, i = inner.current; if (!o || !i) return;
      const nh = i.scrollHeight, nw = i.scrollWidth; if (!nh || !nw) return;
      const cs = getComputedStyle(o); const px = (v: string) => parseFloat(v) || 0;
      const h = o.clientHeight - px(cs.paddingTop) - px(cs.paddingBottom), w = o.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight);
      const n = Math.max(0.35, Math.min(1, h / nh, w / nw)); // both measured on the same canvas, so the ratio holds under zoom
      setF(p => (Math.abs(p - n) > 0.008 ? n : p));
    };
    fit();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    if (ro) { if (outer.current) ro.observe(outer.current); if (inner.current) ro.observe(inner.current); }
    const t = setInterval(fit, 700); // TV browsers without ResizeObserver; pictures and fonts that arrive late
    return () => { if (ro) ro.disconnect(); clearInterval(t); };
  }, [on]);
  if (!on) return <div className={className}>{children}</div>;
  return (
    <div ref={outer} className={`tv-shrink ${className}`}>
      <div ref={inner} className="tv-shrink-in" style={f < 1 ? { transform: `scale(${f})`, transformOrigin: origin } : undefined}>{children}</div>
    </div>
  );
}

/** Keeps a TV or laptop awake while the screen is open (where the browser allows it), and again whenever it comes back into view. */
export function useWakeLock() {
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null; let dead = false;
    const ask = async () => {
      if (dead || document.visibilityState !== "visible") return;
      try { const n = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }; if (n.wakeLock) lock = await n.wakeLock.request("screen"); } catch { lock = null; }
    };
    ask(); const again = () => { ask(); };
    document.addEventListener("visibilitychange", again); document.addEventListener("pointerdown", again, { once: true }); document.addEventListener("keydown", again, { once: true });
    return () => { dead = true; document.removeEventListener("visibilitychange", again); if (lock) lock.release().catch(() => {}); };
  }, []);
}
