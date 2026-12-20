import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import E from "@/lib/engine/engine";
import { drawNight } from "@/components/night/drawNight";
import { sceneForFile } from "@/lib/client/nightVideo";
import { nightMs } from "@/lib/client/nightPlayback";

const game = JSON.parse(readFileSync("tests/fixtures/scene-20.json", "utf8"));
const scene = E.nightScene(game, 2)!;

// Deliberately no roundRect. Keep the old canvas API explicit to catch new requirements.
function canvas() {
  const noop = () => {};
  const labels: string[] = [];
  const arcTo = vi.fn(), drawImage = vi.fn();
  const ctx = {
    canvas: { width: 720, height: 1080 },
    save: noop, restore: noop, scale: noop, translate: noop, beginPath: noop, closePath: noop,
    moveTo: noop, lineTo: noop, quadraticCurveTo: noop, arc: noop, arcTo, clip: noop,
    stroke: noop, fill: noop, fillRect: noop, setLineDash: noop, drawImage,
    createLinearGradient: () => ({ addColorStop: noop }),
    measureText: (line: string) => ({ width: line.length * 12 }),
    fillText: (line: string) => labels.push(line),
  } as unknown as CanvasRenderingContext2D;
  return { ctx, labels, arcTo, drawImage };
}

test("phone and TV draw all 20 seat labels without roundRect", () => {
  for (const wide of [false, true]) {
    const { ctx, labels, arcTo } = canvas();
    drawNight(ctx, scene, new Map(), E.LIBMAP, 500, false, "sans-serif", wide);
    expect(arcTo).toHaveBeenCalledTimes(4 * scene.seats.length);
    for (const seat of scene.seats) expect(labels).toContain(seat.short);
  }
});

test("a hidden recording draws only seat numbers from the first frame through dawn", () => {
  const source = { ...scene, seats: scene.seats.map((s, i) => ({ ...s, name: "Secret " + i, short: "X" + i })) };
  const hidden = sceneForFile(source, true);
  const pictures = new Map();
  for (const reduced of [false, true]) {
    const target = canvas(), base = canvas();
    const layer = { ctx: base.ctx };
    for (let frame = 0; frame <= nightMs(hidden) * 24 / 1000; frame++) {
      drawNight(target.ctx, hidden, pictures, E.LIBMAP, frame * 1000 / 24, reduced, "sans-serif", false, layer);
    }
    const labels = [...base.labels, ...target.labels];
    expect(labels.join(" ")).not.toMatch(/Secret|X\d/);
    for (let i = 1; i <= 20; i++) expect(labels).toContain(String(i));
    expect(labels).toContain("Seat 2 healed Seat 4");
    expect(labels).toContain("Seat 8 and Seat 7");
    expect(labels).toContain("Seat 7 was killed by a Bodyguard");
  }
});

test("a save and both deaths are named on the centre card, even with reduced motion", () => {
  for (const wide of [true, false]) for (const reduced of [true, false]) {
    const { ctx, labels } = canvas();
    drawNight(ctx, scene, new Map(), E.LIBMAP, 22_500, reduced, "sans-serif", wide);
    expect(labels).toContain("Saved");
    expect(labels).toContain("Died");
    expect(labels).toContain("Pia and Omar");
  }
});

test("the action icon does not peek out from behind the result card", () => {
  const { ctx, drawImage } = canvas();
  const dagger = {} as HTMLImageElement;
  drawNight(ctx, scene, new Map([["#dagger", dagger]]), E.LIBMAP, 22_500, false, "sans-serif", false);
  // Below the table only. The midpoint of this path is underneath the card.
  expect(drawImage.mock.calls.filter(args => args[0] === dagger)).toHaveLength(1);
});

test("the table is painted once per beat or impact and reduced motion reuses a still", () => {
  const target = canvas(), base = canvas();
  const layer = { ctx: base.ctx };
  const draw = (at: number, reduced = false) =>
    drawNight(target.ctx, scene, new Map(), E.LIBMAP, at, reduced, "sans-serif", false, layer);
  draw(20_500);
  const count = 4 * scene.seats.length;
  expect(base.arcTo).toHaveBeenCalledTimes(count);
  draw(21_000);
  expect(base.arcTo).toHaveBeenCalledTimes(count);
  expect(target.drawImage).toHaveBeenCalledTimes(2);
  draw(22_500);
  expect(base.arcTo).toHaveBeenCalledTimes(2 * count);
  expect(base.labels).toContain("Pia and Omar");
  draw(23_000, true);
  expect(base.arcTo).toHaveBeenCalledTimes(3 * count);
  const frames = target.drawImage.mock.calls.length;
  draw(24_000, true);
  expect(target.drawImage).toHaveBeenCalledTimes(frames);
  draw(32_000, true);
  draw(36_000, true);
  expect(base.arcTo).toHaveBeenCalledTimes(5 * count);
});
