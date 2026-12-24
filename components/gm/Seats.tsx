"use client";
// The seating map on the Game Master's phone: the players' names round the table, seat 1 at the top and the rest
// clockwise. In setup, tap two names (or drag one onto another) to swap their seats. In play it's a way to look at the
// players screen, and tapping a name opens that player, as the tiles do.
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { seatLayout, tableHeight } from "@/lib/client/seats";

export interface Seat {
  id: string; name: string;
  /** A second line under the name (the role, on the Game Master's players screen). */
  sub?: string | null;
  out?: boolean;
  /** On trial. */
  lit?: boolean;
  /** Has markers, listed in the key under the table. */
  marked?: boolean;
  label?: string;
}

export function SeatTable({ seats, label, picked, onTap, onDrop }: {
  seats: Seat[]; label: string;
  /** The seat picked for a swap; leave out when tapping doesn't pick. */
  picked?: string | null;
  onTap: (id: string) => void;
  /** Drag one name onto another. Leave out to turn dragging off. */
  onDrop?: (from: string, to: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null); const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth)); ro.observe(el); setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const chipH = seats.some(p => p.sub) ? 46 : 34;
  const height = width ? tableHeight(seats.length, width, chipH) : 0;
  const lay = height ? seatLayout(seats.length, width, height, chipH) : null;
  const wPx = lay ? lay.w * width : 0;

  const drag = useRef<{ id: string; x: number; y: number; moved: boolean } | null>(null);
  const dropped = useRef(false);
  const [off, setOff] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const down = (e: PointerEvent<HTMLButtonElement>, id: string) => {
    if (!onDrop || (e.pointerType === "mouse" && e.button !== 0)) return;
    drag.current = { id, x: e.clientX, y: e.clientY, moved: false }; e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current; if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 8) return;
    d.moved = true; setOff({ id: d.id, dx, dy });
  };
  const up = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current; drag.current = null; setOff(null);
    if (!d || !d.moved || !onDrop) return;
    dropped.current = true; // the click that follows a drag is not a tap
    const under = document.elementsFromPoint(e.clientX, e.clientY).map(el => el.closest<HTMLElement>("[data-seat]")).find(el => el && el.dataset.seat !== d.id);
    if (under && under.dataset.seat) onDrop(d.id, under.dataset.seat);
  };
  const cancel = () => { drag.current = null; setOff(null); };

  return (
    <div ref={box} className="seats" style={{ height: height || 240 }} role="group" aria-label={label}>
      {/* the table runs through the seats' centres, so each name sits on its edge like a chair */}
      {lay && <div className="seats-table" aria-hidden="true" style={{ inset: `${chipH / 2}px ${wPx / 2}px` }} />}
      {lay && seats.map((p, i) => {
        const at = lay.pts[i]; const moving = off && off.id === p.id;
        return (
          <button key={p.id} type="button" data-seat={p.id}
            className={`seat${p.sub ? " two" : ""}${p.out ? " out" : ""}${p.lit ? " lit" : ""}${onDrop ? " movable" : ""}${moving ? " moving" : ""}`}
            style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%`, maxWidth: wPx, transform: moving ? `translate(calc(-50% + ${off.dx}px), calc(-50% + ${off.dy}px))` : undefined }}
            aria-pressed={picked === undefined ? undefined : picked === p.id}
            aria-label={p.label || `Seat ${i + 1}, ${p.name}`}
            onClick={() => { if (dropped.current) { dropped.current = false; return; } onTap(p.id); }}
            onPointerDown={e => down(e, p.id)} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}>
            <span className="top"><span className="no num">{i + 1}</span><span className="nm">{p.name}</span>{p.marked && <span className="mk" aria-hidden="true" />}</span>
            {p.sub && <span className="sub">{p.sub}</span>}
          </button>
        );
      })}
    </div>
  );
}
