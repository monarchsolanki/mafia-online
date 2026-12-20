import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { NightCanvas, NightPlayer } from "@/components/night/NightCanvas";
import { NightExport } from "@/components/night/NightExport";
import E from "@/lib/engine/engine";
import { picturesReady, type Pictures } from "@/components/night/drawNight";

const game = JSON.parse(readFileSync("tests/fixtures/scene-20.json", "utf8"));
const scene = E.nightScene(game, 2)!;
const image = {} as HTMLImageElement;

test("an early save waits for the catalogue and every distinct built-in portrait, even if the icons loaded first", () => {
  const pictures: Pictures = new Map([["#moon", image], ["#ban", image]]);
  expect(picturesReady(scene, undefined, pictures)).toBe(false);
  const roles = [...new Set(scene.seats.map(s => s.roleId))];
  const last = roles.pop()!;
  for (const id of roles) pictures.set(id, image);
  expect(picturesReady(scene, E.LIBMAP, pictures)).toBe(false);
  pictures.set(last, image);
  expect(picturesReady(scene, E.LIBMAP, pictures)).toBe(true);
});

test("a plain card for a custom role doesn't block early saving", () => {
  const seats = [scene.seats[0], { ...scene.seats[1], roleId: "custom-night" }];
  const mixed = { ...scene, seats };
  const pictures: Pictures = new Map();
  expect(picturesReady(mixed, E.LIBMAP, pictures)).toBe(false);
  pictures.set(seats[0].roleId, image);
  expect(picturesReady(mixed, E.LIBMAP, pictures)).toBe(true);
});

test("the initial phone player has Save next to the playback controls, the TV does not", () => {
  vi.stubGlobal("HTMLDialogElement", class { showModal() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  try {
    const player = renderToStaticMarkup(createElement(NightPlayer, { scene, close: () => {} }));
    expect(player).toContain("Restart");
    expect(player).toContain("Pause");
    expect(player).toContain("Save as a video");
    expect(player).not.toContain("Hide names");
    const tv = renderToStaticMarkup(createElement(NightCanvas, {
      scene, playing: true, stepAt: 0, heldMs: 0, wide: true, reduced: false,
    }));
    expect(tv).not.toContain("Save as a video");
  } finally {
    vi.unstubAllGlobals();
  }
});

test("an early tap opens privacy settings but cannot record missing portraits", () => {
  const panel = (status: "loading" | "ready" | "missing") => renderToStaticMarkup(createElement(NightExport, {
    scene, art: { library: E.LIBMAP, pictures: new Map(), status }, previewAt: 100, reduced: true,
    restart: () => {}, close: () => {},
  }));
  const loading = panel("loading");
  expect(loading).toContain('aria-label="Hide names" aria-checked="false"');
  expect(loading).toContain("Loading role pictures");
  expect(loading).toContain("disabled");
  expect(panel("ready")).not.toContain("disabled");
  expect(panel("missing")).toContain("Save a picture");
});
