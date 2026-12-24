"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
// The seating map on the TV: the players round the table, seat 1 at the top and the rest clockwise, from the public
// view only. Before the game it shows who has joined. In play, a player who is out is struck through, with their role
// once it has been announced, and a player on trial is lit. At night every seat looks the same. During the vote
// reveal, a line runs from each revealed voter's seat to the seat they voted for (`voteLines`).
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { seatLayout, tableHeight, type SeatLine } from "@/lib/client/seats";

export interface TvSeat { id: string; name: string; role?: string | null; out?: boolean; lit?: boolean; waiting?: boolean }

/** The TV's seats from the public view: names, who is out (with a role only once announced) and who is on trial.
 *  At night every seat looks the same: a name and nothing else. */
export function tvSeatsOf(pv: any, ps: any[]): TvSeat[] {
  if (pv.phase === "night") return ps.map(p => ({ id: p.id, name: p.name }));
  return ps.map(p => ({ id: p.id, name: p.name, role: p.role || null, out: !p.alive,
    lit: !!(pv.vote && pv.vote.trial && pv.vote.trial.id === p.id), waiting: (pv.phase === "setup" || !pv.players) && !p.joined }));
}

/** The TV's seats during the vote reveal: the table as it was when the ballot was locked, so an execution (or a death
 *  that follows it) that the Game Master has already carried out can't show before the reveal gets there. A reveal saved
 *  before 2.4 has no table, so its seats show names only. */
export function tvRevealSeatsOf(pv: any): TvSeat[] {
  const ps: any[] = pv.players || []; const at: any[] | undefined = pv.voteReveal && pv.voteReveal.table;
  const then = new Map((at || []).map(p => [p.id, p]));
  return ps.map(p => { const t = then.get(p.id); return t ? { id: p.id, name: p.name, role: t.role || null, out: !t.alive } : { id: p.id, name: p.name }; });
}

/** The vote lines, under the names. Each line runs between two seat centres, so it comes out from under the voter's
 *  name and goes in under the name they voted for. The newest is lit, and a vote that counts more than once shows its
 *  weight halfway along. */
export function SeatLines({ lines, pts, width, height }: { lines: SeatLine[]; pts: { x: number; y: number }[]; width: number; height: number }) {
  if (!lines.length || !width || !height) return null;
  return (
    <svg className="vote-lines" aria-hidden="true" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      {lines.map(l => {
        const a = pts[l.from], b = pts[l.to]; if (!a || !b) return null;
        const x1 = a.x * width, y1 = a.y * height, x2 = b.x * width, y2 = b.y * height;
        const len = Math.round(Math.hypot(x2 - x1, y2 - y1));
        return (
          <g key={l.n}>
            <line className={l.last ? "vote-line last" : "vote-line"} x1={x1} y1={y1} x2={x2} y2={y2}
              style={{ strokeDasharray: len, ["--len" as string]: len } as CSSProperties} />
            {l.w > 1 && <text className="vote-weight" x={(x1 + x2) / 2} y={(y1 + y2) / 2}>×{l.w}</text>}
          </g>
        );
      })}
    </svg>
  );
}

/** `tall` caps the table's height as a share of its width: the side panel can be tall, the vote reveal needs it wide.
 *  `big` is for the vote reveal, which fills the TV: names big enough to read across the room. */
export function TvSeats({ seats, label, lines = [], tall = 1.25, big = false }: { seats: TvSeat[]; label: string; lines?: SeatLine[]; tall?: number; big?: boolean }) {
  const box = useRef<HTMLDivElement>(null); const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth)); ro.observe(el); setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const two = seats.some(p => p.role); const chipH = big ? (two ? 76 : 60) : two ? 50 : 38;
  const height = width ? Math.min(tableHeight(seats.length, width, chipH), Math.round(width * tall)) : 0;
  const lay = height ? seatLayout(seats.length, width, height, chipH, big ? 260 : 128) : null;
  const wPx = lay ? lay.w * width : 0;
  return (
    <div ref={box} className={`seats tv-seats${big ? " big" : ""}`} style={{ height: height || 260 }} role="list" aria-label={label}>
      {lay && <div className="seats-table" aria-hidden="true" style={{ inset: `${chipH + 6}px ${wPx + 6}px` }} />}
      {lay && <SeatLines lines={lines} pts={lay.pts} width={width} height={height} />}
      {lay && seats.map((p, i) => (
        <span key={p.id} role="listitem" className={`seat${p.role ? " two" : ""}${p.out ? " out" : ""}${p.lit ? " lit" : ""}${p.waiting ? " waiting" : ""}`}
          style={{ left: `${lay.pts[i].x * 100}%`, top: `${lay.pts[i].y * 100}%`, maxWidth: wPx }}
          aria-label={`Seat ${i + 1}, ${p.name}${p.waiting ? ", not joined yet" : ""}${p.out ? ", out" : ""}${p.role ? `, ${p.role}` : ""}${p.lit ? ", on trial" : ""}`}>
          <span className="top"><span className="no num">{i + 1}</span><span className="nm">{p.name}</span></span>
          {p.role && <span className="sub">{p.role}</span>}
        </span>
      ))}
    </div>
  );
}
