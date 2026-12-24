// Where each seat sits round the table, for the seating map on the Game Master's phone and the TV. Seat 1 is at the
// top and the rest go clockwise, the same start and direction as the night animation (`ring` in nightPlayback.ts).
// The table is an oval that fills its box. Seats are spaced along its edge by how far apart two names need to be
// (a name's width side to side, its height up and down), so that 20 names fit on a 360-pixel phone without covering
// each other. Pure: positions only.
import type { RevealedBallot } from "@/lib/engine/engine";

export interface SeatLayout {
  /** Each seat's centre, as fractions of the box's width (x) and height (y). */
  pts: { x: number; y: number }[];
  /** The widest a name may be, as a fraction of the box's width. */
  w: number;
}

const STEPS = 720;

/** Seat centres in pixels round an oval that leaves room for names `w` wide and `chipH` tall. */
function around(count: number, width: number, height: number, w: number, chipH: number) {
  const ax = (width - w) / 2, by = (height - chipH) / 2;
  const xs: number[] = [], ys: number[] = [], cum: number[] = [0];
  for (let k = 0; k <= STEPS; k++) {
    const t = (k / STEPS) * 2 * Math.PI;
    xs.push(width / 2 + ax * Math.sin(t)); ys.push(height / 2 - by * Math.cos(t));
    // Spaced by how far apart two names have to be: a name's width across, a name's height down.
    if (k) cum.push(cum[k - 1] + Math.max(Math.abs(xs[k] - xs[k - 1]) / w, Math.abs(ys[k] - ys[k - 1]) / chipH));
  }
  const pts: { x: number; y: number }[] = [];
  for (let i = 0, k = 0; i < count; i++) {
    const at = (i / count) * cum[STEPS];
    while (k < STEPS - 1 && cum[k + 1] < at) k++;
    const f = Math.min(1, Math.max(0, (at - cum[k]) / (cum[k + 1] - cum[k] || 1)));
    pts.push({ x: xs[k] + (xs[k + 1] - xs[k]) * f, y: ys[k] + (ys[k + 1] - ys[k]) * f });
  }
  return pts;
}
const clear = (pts: { x: number; y: number }[], w: number, chipH: number) =>
  pts.every((p, i) => pts.every((q, j) => j <= i || Math.abs(p.x - q.x) >= w || Math.abs(p.y - q.y) >= chipH));

/** `n` seats round an oval in a box `width` by `height` pixels, for names `chipH` pixels tall. The names get the
 *  widest room, up to `maxW` pixels, that keeps them from covering each other. */
export function seatLayout(n: number, width: number, height: number, chipH: number, maxW = 128): SeatLayout {
  const count = Math.max(0, Math.floor(n));
  if (!count || width <= 0 || height <= 0) return { pts: [], w: 0 };
  let w = Math.floor(Math.min(maxW, width * 0.42)); let pts = around(count, width, height, w, chipH);
  while (w > 24 && !clear(pts, w, chipH)) { w -= 1; pts = around(count, width, height, w, chipH); }
  return { pts: pts.map(p => ({ x: p.x / width, y: p.y / height })), w: w / width };
}

/** How tall the Game Master's table should be for `n` names in a box `width` pixels wide: the shortest oval, up to
 *  twice as tall as wide, that gives every name room for about ten letters. A big group gets a long table. */
export function tableHeight(n: number, width: number, chipH: number): number {
  const want = Math.min(104, width * 0.34); let best = { h: width, w: -1 };
  for (let k = 0; k <= 20; k++) {
    const h = Math.round(width * (1 + k * 0.05)); const w = seatLayout(n, width, h, chipH).w * width;
    if (w >= want) return h;
    if (w > best.w) best = { h, w };
  }
  return best.h;
}

/** A vote line on the TV's seating map: ballot `n` of the reveal, from the voter's seat to the seat they voted for (both
 *  indexes into the seating order), counting `w` votes. `last` marks the line drawn by the newest ballot shown. */
export interface SeatLine { n: number; from: number; to: number; w: number; last: boolean }

/** The lines for the ballots the reveal has shown so far. Only a vote for a player, naming two different seated
 *  players by id, draws a line: skips, verdicts and older ballots without ids draw none. Ballots are already public as
 *  they are revealed, so the lines show nothing new. */
export function voteLines(players: { id: string }[], shown: RevealedBallot[]): SeatLine[] {
  const seat = new Map(players.map((p, i) => [p.id, i]));
  const lines: SeatLine[] = [];
  shown.forEach((b, n) => {
    if (b.kind !== "player" || !b.fromId || !b.toId) return;
    const from = seat.get(b.fromId), to = seat.get(b.toId);
    if (from === undefined || to === undefined || from === to) return;
    lines.push({ n, from, to, w: b.w && b.w > 1 ? b.w : 1, last: n === shown.length - 1 });
  });
  return lines;
}
