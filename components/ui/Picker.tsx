"use client";
/* A drop-down drawn in the app's own style, in place of the browser's grey menu.
 * On a phone it rises as a bottom sheet, like every other sheet in the app; on a wider screen it opens as a panel
 * right under the field. Names show as the app's rounded tiles, the chosen one filled with a check.
 * Keyboard: Enter, Space or Down opens it; the arrows move; Home and End jump; a letter jumps to the next name
 * starting with it; Enter picks; Escape or Tab closes and focus returns to the field. */
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";

export type PickerOpt = { id: string; name: string; note?: string; off?: boolean; lead?: ReactNode; tail?: ReactNode };

type Props = {
  label: string; value: string; options: PickerOpt[]; onPick: (id: string) => void;
  placeholder?: string; disabled?: boolean; layout?: "grid" | "list"; variant?: "field" | "pill" | "text";
  showLabel?: boolean; clearable?: boolean; current?: ReactNode; noTick?: boolean;
  /** id of the text that explains this choice, read out with the field */
  describedBy?: string;
};

const wantSheet = () => typeof window !== "undefined" && (window.innerWidth < 700 || window.innerHeight < 520);

export function Picker({ label, value, options, onPick, placeholder = "Choose", disabled = false, layout = "grid", variant = "field", showLabel = true, clearable = false, current, noTick = false, describedBy }: Props) {
  const [open, setOpen] = useState(false); const [sheet, setSheet] = useState(false);
  const [pos, setPos] = useState<React.CSSProperties | null>(null);
  const trig = useRef<HTMLButtonElement>(null); const panel = useRef<HTMLDivElement>(null); const list = useRef<HTMLDivElement>(null);
  const labelId = useId(); const listId = useId();
  const chosen = options.find(o => o.id === value);

  const close = (refocus = true) => { setOpen(false); setPos(null); if (refocus) trig.current?.focus({ preventScroll: true }); };
  const openIt = () => { if (disabled) return; setSheet(wantSheet()); setOpen(true); };
  const pick = (o: PickerOpt) => { if (o.off) return; onPick(o.id); close(); };

  // place the panel under the field (or over it when there is more room above), as wide as the field
  useLayoutEffect(() => {
    if (!open || sheet || !trig.current || !panel.current) return;
    const r = trig.current.getBoundingClientRect(); const h = panel.current.scrollHeight;
    const below = innerHeight - r.bottom - 14, above = r.top - 14;
    const width = Math.max(r.width, layout === "grid" ? 320 : 280); const left = Math.min(Math.max(8, r.left), innerWidth - width - 8);
    setPos(h <= below || below >= above ? { top: r.bottom + 6, left, width, maxHeight: below } : { bottom: innerHeight - r.top + 6, left, width, maxHeight: above, transformOrigin: "bottom" });
  }, [open, sheet, layout, options.length]);

  // focus the chosen option (or the first one that can be picked); close on page scroll, resize and Escape
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      const el = list.current?.querySelector<HTMLElement>('[aria-selected="true"]') || list.current?.querySelector<HTMLElement>('[role="option"]:not([aria-disabled="true"])');
      el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: "nearest" });
    }, 0);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } };
    // a page scroll closes the panel only once the field has really moved: a scroll that ended just before the click
    // still delivers its event a frame later, and must not shut the panel the moment it opens
    const top0 = trig.current ? trig.current.getBoundingClientRect().top : 0;
    const onScroll = () => { const t = trig.current; if (!t || Math.abs(t.getBoundingClientRect().top - top0) > 2) close(false); };
    const onAway = () => close(false);
    window.addEventListener("keydown", onKey, true);
    if (!sheet) { window.addEventListener("scroll", onScroll, { passive: true }); window.addEventListener("resize", onAway); }
    if (sheet) document.documentElement.classList.add("pk-lock");
    return () => { clearTimeout(t); window.removeEventListener("keydown", onKey, true); window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onAway); document.documentElement.classList.remove("pk-lock"); };
  }, [open, sheet]); // eslint-disable-line react-hooks/exhaustive-deps

  const onListKey = (e: React.KeyboardEvent) => {
    const els = Array.from(list.current?.querySelectorAll<HTMLElement>('[role="option"]') || []); if (!els.length) return;
    const i = Math.max(0, els.indexOf(document.activeElement as HTMLElement));
    const cols = layout === "list" ? 1 : Math.max(1, Math.round((list.current!.clientWidth || 1) / (els[0].offsetWidth || 1)));
    const go = (j: number) => { const k = Math.max(0, Math.min(els.length - 1, j)); els[k].focus({ preventScroll: true }); els[k].scrollIntoView({ block: "nearest" }); };
    if (e.key === "ArrowDown") { e.preventDefault(); go(i + cols); }
    else if (e.key === "ArrowUp") { e.preventDefault(); go(i - cols); }
    else if (e.key === "ArrowRight" && cols > 1) { e.preventDefault(); go(i + 1); }
    else if (e.key === "ArrowLeft" && cols > 1) { e.preventDefault(); go(i - 1); }
    else if (e.key === "Home") { e.preventDefault(); go(0); }
    else if (e.key === "End") { e.preventDefault(); go(els.length - 1); }
    else if (e.key === "Tab") { close(false); }
    else if (e.key.length === 1 && /\S/.test(e.key)) { // jump to the next name starting with that letter
      const k = e.key.toLowerCase(); const n = els.length;
      for (let s = 1; s <= n; s++) { const j = (i + s) % n; if ((options[j].name || "").toLowerCase().startsWith(k)) { go(j); break; } }
    }
  };

  const items = (
    <div ref={list} id={listId} role="listbox" aria-labelledby={labelId} className={`pk-opts ${layout}`} onKeyDown={onListKey}>
      {options.map(o => { const sel = o.id === value;
        return (
          <button key={o.id} type="button" role="option" aria-selected={sel} aria-disabled={o.off || undefined} tabIndex={-1}
            className={`pk-opt${sel ? " sel" : ""}${o.off ? " off" : ""}`} onClick={() => pick(o)}>
            {o.lead && <span className="pk-lead">{o.lead}</span>}
            <span className="pk-nm">{o.name}{o.note && <span className="pk-note">{o.note}</span>}</span>
            {sel && !noTick ? <Icon name="check" size="sm" className="pk-tick" /> : o.tail ? <span className="pk-tail">{o.tail}</span> : null}
          </button>);
      })}
    </div>
  );
  const foot = clearable && value ? <button type="button" className="btn ghost sm pk-clear" onClick={() => { onPick(""); close(); }}><Icon name="x" size="sm" />Clear</button> : null;

  return (
    <div className={`pk ${variant}`}>
      {showLabel ? <span className="label" id={labelId}>{label}</span> : <span className="sr" id={labelId}>{label}</span>}
      <button ref={trig} type="button" className={`pk-trigger${chosen || current ? "" : " empty"}${open ? " open" : ""}`} disabled={disabled}
        aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined} aria-labelledby={`${labelId} ${labelId}-v`} aria-describedby={describedBy}
        onClick={() => (open ? close() : openIt())}
        onKeyDown={e => { if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); openIt(); } }}>
        <span className="pk-val" id={`${labelId}-v`}>{current || (chosen ? chosen.name : placeholder)}</span>
        <Icon name="down" size="sm" className="pk-chev" />
      </button>
      {open && typeof document !== "undefined" && createPortal(sheet ? (
        <div className="scrim pk-scrim" onClick={() => close()}>
          <div className="sheet pk-sheet" role="dialog" aria-modal="true" aria-labelledby={`${labelId}-h`} ref={panel} onClick={e => e.stopPropagation()}>
            <div className="grab" aria-hidden="true" />
            <header><h2 id={`${labelId}-h`}>{label}</h2>{foot}<button type="button" className="iconbtn" onClick={() => close()} aria-label="Close"><Icon name="x" /></button></header>
            {items}
          </div>
        </div>
      ) : (
        <>
          <div className="pk-veil" onClick={() => close()} />
          <div className={`pk-pop${pos && pos.bottom !== undefined ? " up" : ""}`} ref={panel} style={pos || { visibility: "hidden", top: 0, left: 0 }}>
            {items}
            {foot && <div className="pk-popfoot">{foot}</div>}
          </div>
        </>
      ), document.body)}
    </div>
  );
}
