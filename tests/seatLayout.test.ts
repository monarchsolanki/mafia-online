// Where each seat sits round the table: seat 1 at the top, the rest clockwise, as the night animation draws them.
// Names must never cover each other, from 1 player to 20, on small and large phones and in the TV's side panel.
import { describe, expect, test } from "vitest";
import { seatLayout, tableHeight } from "@/lib/client/seats";

const CHIP_H = 34;

// The Game Master's phone sizes the table to the group; the TV's side panel is a fixed box.
const BOXES = [
  { name: "a 360-pixel phone", w: 328, h: (n: number) => tableHeight(n, 328, CHIP_H), min: 96 },
  { name: "a 430-pixel phone", w: 398, h: (n: number) => tableHeight(n, 398, CHIP_H), min: 96 },
  { name: "the TV's side panel", w: 420, h: () => 520, min: 60 },
];

describe("seat layout", () => {
  test("seat 1 is at the top, and the seats go clockwise", () => {
    const { pts } = seatLayout(8, 328, 476, CHIP_H);
    expect(pts[0].x).toBeCloseTo(0.5, 5);
    expect(pts[0].y).toBeLessThan(0.2);
    expect(pts[1].x).toBeGreaterThan(0.5); // clockwise: the next seat is to the right of the top
    expect(pts[2].x).toBeGreaterThan(pts[0].x);
    expect(pts[7].x).toBeLessThan(0.5);
  });
  for (const box of BOXES) test(`names never overlap and stay inside on ${box.name}, from 1 to 20 players`, () => {
    for (let n = 1; n <= 20; n++) {
      const h = box.h(n); const { pts, w } = seatLayout(n, box.w, h, CHIP_H);
      expect(pts.length).toBe(n);
      expect(h).toBeLessThanOrEqual(box.w * 2);
      const wp = w * box.w;
      expect(wp, `${n} players`).toBeGreaterThanOrEqual(box.min); // room for a name
      for (const p of pts) {
        expect(p.x * box.w - wp / 2).toBeGreaterThanOrEqual(0);
        expect(p.x * box.w + wp / 2).toBeLessThanOrEqual(box.w);
        expect(p.y * h - CHIP_H / 2).toBeGreaterThanOrEqual(0);
        expect(p.y * h + CHIP_H / 2).toBeLessThanOrEqual(h);
      }
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const dx = Math.abs(pts[i].x - pts[j].x) * box.w, dy = Math.abs(pts[i].y - pts[j].y) * h;
        expect(dx >= wp - 0.5 || dy >= CHIP_H - 0.5, `${n} players: seats ${i + 1} and ${j + 1} overlap`).toBe(true);
      }
    }
  });
  test("the TV's vote reveal gives names more room than the side panel, and they still never overlap", () => {
    // The reveal's table: 1180 pixels wide, capped at 0.55 of its width, names 60 pixels tall.
    const W = 1180, H = Math.round(W * 0.55), CH = 60;
    for (let n = 2; n <= 20; n++) {
      const { pts, w } = seatLayout(n, W, H, CH, 260); const wp = w * W;
      expect(wp, `${n} players`).toBeGreaterThan(128);
      expect(wp).toBeLessThanOrEqual(260);
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const dx = Math.abs(pts[i].x - pts[j].x) * W, dy = Math.abs(pts[i].y - pts[j].y) * H;
        expect(dx >= wp - 0.5 || dy >= CH - 0.5, `${n} players: seats ${i + 1} and ${j + 1} overlap`).toBe(true);
      }
    }
    expect(seatLayout(10, 328, 476, CHIP_H)).toEqual(seatLayout(10, 328, 476, CHIP_H, 128)); // the default is unchanged
  });
    test("the same table always gives the same seats", () => {
    expect(seatLayout(12, 328, 476, CHIP_H)).toEqual(seatLayout(12, 328, 476, CHIP_H));
  });
});
