import { readFileSync } from "node:fs";
import { afterEach, expect, test, vi } from "vitest";
import E from "@/lib/engine/engine";
import { frameAt } from "@/lib/client/nightPlayback";
import { recordingType, clipFile, canShareFile, recordClip, sceneForFile, fallbackStory } from "@/lib/client/nightVideo";

const fixture = JSON.parse(readFileSync("tests/fixtures/scene-20.json", "utf8"));
const scene = E.nightScene(fixture, 2)!;
const story = E.story(fixture)!;
const header = "\0\0\0 ftypisom";
const sample = new Blob([header, "avc1", "avcC"]);

test("the export uses full names by default and a separate numbered copy when hidden", () => {
  const original = structuredClone(scene);
  const normal = sceneForFile(scene, false);
  expect(frameAt(normal, 11_000).caption).toBe("Riya healed Dev");
  const hidden = sceneForFile(scene, true);
  expect(hidden.seats[16]).toMatchObject({ name: "Seat 17", short: "17" });
  expect(hidden.seats[17]).toMatchObject({ name: "Seat 18", short: "18" });
  expect(frameAt(hidden, 11_000).announcement).toBe("Seat 2 healed Seat 4. Seat 4 was saved.");
  expect(frameAt(hidden, 39_000).caption).toBe("Seat 7 was killed by a Bodyguard");
  expect(scene).toEqual(original);
});

test("the named picture shows only the chosen night's deaths and saves, with no game results", () => {
  const other = { ...story, nights: 9, winners: ["Kara"], headline: "Kara wins", reason: "Town won",
    chapters: [{ label: "Night 9", lines: ["Nina died"] }], highlights: ["MVP: Tej"] };
  const card = fallbackStory(scene, other, false);
  expect(card.headline).toBe("Night 2");
  expect(card.nights).toBe(1);
  expect(card.chapters).toEqual([
    { label: "At dawn", lines: ["Wen was shot by the Veteran.", "Pia was killed by the Serial Killer while guarding.", "Omar was killed by a Bodyguard."] },
    { label: "Saved", lines: ["Dev was saved.", "Vik was saved."] },
  ]);
  expect(card.winners).toEqual([]);
  expect(card.highlights).toEqual([]);
  expect(card).toEqual(fallbackStory(scene, null, false));
  expect(JSON.stringify(card)).not.toMatch(/Kara|Nina|Tej|MVP|Night 9|Town won/);
});

test("choosing a different night leaves out the other nights and the game-wide totals", () => {
  const first = E.nightScene(fixture, 1)!;
  for (const hidden of [false, true]) {
    const card = fallbackStory(first, story, hidden);
    expect(card).toMatchObject({ headline: "Night 1", nights: 1, highlights: [], winners: [] });
    expect(card).toEqual(fallbackStory(first, null, hidden));
    expect(JSON.stringify(card)).not.toMatch(/Pia|Omar|Wen|Vik|Ann Lee|Night 2/);
    expect(card.chapters).toHaveLength(1);
    expect(card.chapters[0].lines[0]).toContain(hidden ? "Seat " : "Sara");
  }
});

test("a night with only saves reports no deaths and lists a saved player once", () => {
  const card = fallbackStory({ ...scene, dawn: [] }, story, false);
  expect(card.chapters).toEqual([
    { label: "At dawn", lines: ["Everyone survived."] },
    { label: "Saved", lines: ["Dev was saved.", "Vik was saved."] },
  ]);
});

test("a player saved from one attack but killed by another appears only at dawn", () => {
  const omar = scene.seats.find(s => s.name === "Omar")!.id;
  const riya = scene.seats.find(s => s.name === "Riya")!.id;
  const night: typeof scene = {
    ...scene,
    beats: [{ kind: "guard", from: [riya], to: [omar], effects: [{ id: omar, outcome: "saved" }],
      caption: "{" + riya + "} guarded {" + omar + "}" }],
    dawn: [{ id: omar, outcome: "died", caption: "{" + omar + "} was killed by the Serial Killer" }],
  };
  for (const hidden of [false, true]) {
    const name = hidden ? "Seat 7" : "Omar";
    expect(fallbackStory(night, story, hidden).chapters).toEqual([
      { label: "At dawn", lines: [name + " was killed by the Serial Killer."] },
    ]);
  }
});

test("a busy night groups names to fit all 20 outcomes on one picture", () => {
  const dawn = scene.seats.slice(0, 18).map(({ id }) => ({
    id, outcome: "died" as const, caption: "{" + id + "} was killed by a Bodyguard",
  }));
  // Seat 18 was also protected, but died. Only seats 19 and 20 survived.
  const effects = scene.seats.slice(17).map(({ id }) => ({ id, outcome: "saved" as const }));
  const busy = { ...scene, dawn, beats: [{ ...scene.beats[0], effects }] };
  const card = fallbackStory(busy, story, false);
  const hidden = fallbackStory(busy, story, true);
  expect(card.chapters[1].lines).toEqual([scene.seats.slice(18).map(s => s.name).join(", ")]);
  expect(hidden.chapters[1].lines).toEqual(["Seat 19, Seat 20"]);
  for (const [index, seat] of scene.seats.entries()) {
    const chapter = index < 18 ? 0 : 1;
    expect(card.chapters[chapter].lines).toHaveLength(1);
    expect(card.chapters[chapter].lines[0]).toContain(seat.name);
    expect(hidden.chapters[chapter].lines[0]).toContain("Seat " + (index + 1));
    expect(JSON.stringify(hidden.chapters)).not.toContain(seat.name);
  }
});

test("a hidden fallback card never copies free text, winners or names from the story", () => {
  const named = { ...story, headline: "Ann Lee wins", reason: "secret reason", winners: ["winner"],
    chapters: [{ label: "Ann", lines: ["private cause"] }], highlights: ["host name"] };
  const card = fallbackStory(scene, named, true);
  expect(JSON.stringify(card)).not.toMatch(/Ann|secret|private|winner"|host name|Omar|Pia|Wen|Riya|Dev/);
  expect(JSON.stringify(card.chapters)).toContain("Seat 7 was killed by a Bodyguard");
  expect(JSON.stringify(card)).toContain("Seat 4");
});

test("a room with the story and replay trimmed away still has a fallback card", () => {
  const compact = E.compactScene(scene);
  expect(JSON.stringify(fallbackStory(compact, null, false))).toContain("Wen was shot by the Veteran");
  expect(JSON.stringify(fallbackStory(compact, undefined, true))).not.toContain("Wen");
});

test("prefers AVC and rejects WebM-only browsers", () => {
  expect(recordingType(t => t === "video/mp4" || t.includes("avc1"))).toContain("avc1");
  expect(recordingType(t => t === "video/mp4")).toBe("video/mp4");
  expect(recordingType(t => t === "video/webm")).toBeUndefined();
});

test("only offers a nonempty H.264 MP4 strictly under 16 MB", async () => {
  const file = await clipFile(sample);
  expect(file.type).toBe("video/mp4");
  expect(file.name).toBe("omerta-night.mp4");
  expect(file.size).toBe(sample.size);
  await expect(clipFile(new Blob())).rejects.toThrow(/empty/);
  await expect(clipFile(new Blob([new Uint8Array(16_000_000)]))).rejects.toThrow(/16 MB/);
  await expect(clipFile(new Blob([header, "vp09"]))).rejects.toThrow(/H.264/);
  await expect(clipFile(new Blob(["webm avcC"]))).rejects.toThrow(/H.264/);
});

test("checks file sharing with the actual finished file", () => {
  const file = new File(["demo"], "omerta-night.mp4", { type: "video/mp4" });
  const share = async () => {};
  expect(canShareFile({}, file)).toBe(false);
  expect(canShareFile({ share, canShare: () => false }, file)).toBe(false);
  expect(canShareFile({ share, canShare: () => { throw new Error(); } }, file)).toBe(false);
  expect(canShareFile({ share, canShare: data => data?.files?.[0] === file }, file)).toBe(true);
});

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

// Vitest has no camera or browser encoder. Drive the real recording loop with
// a controllable animation clock and the recorder's data/stop events.
function recording() {
  const stopTrack = vi.fn();
  const surface = { captureStream: () => ({ getTracks: () => [{ stop: stopTrack }] }) } as unknown as HTMLCanvasElement;
  let now = 0, frame: FrameRequestCallback | undefined;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => { frame = f; return 1; });
  vi.stubGlobal("cancelAnimationFrame", () => { frame = undefined; });
  vi.stubGlobal("MediaRecorder", class {
    static isTypeSupported() { return true; }
    state = "inactive";
    ondataavailable?: (e: { data: Blob }) => void;
    onstop?: () => void;
    start() { this.state = "recording"; }
    stop() {
      this.state = "inactive";
      this.ondataavailable?.({ data: sample });
      this.onstop?.();
    }
  });
  return { surface, stopTrack, advance(ms: number) { now = ms; frame?.(now); } };
}

test("the 40-second fixture records past the test page’s 20-second cutoff and stops its stream", async () => {
  const { surface, advance, stopTrack } = recording();
  const paint = vi.fn();
  const clip = recordClip(surface, 40_000, paint, new AbortController().signal);
  advance(20_000);
  expect(paint).toHaveBeenCalledWith(20_000);
  advance(40_030);
  expect((await clip).type).toBe("video/mp4");
  expect(paint).toHaveBeenLastCalledWith(40_000);
  expect(stopTrack).toHaveBeenCalledOnce();
});

test("cancelling an active recording releases its track and never produces a partial file", async () => {
  const { surface, stopTrack } = recording();
  const controller = new AbortController();
  const clip = recordClip(surface, 40_000, () => {}, controller.signal);
  controller.abort();
  await expect(clip).rejects.toMatchObject({ name: "AbortError" });
  expect(stopTrack).toHaveBeenCalledOnce();
});

test("a later drawing error stops recording and releases its stream", async () => {
  const { surface, advance, stopTrack } = recording();
  const clip = recordClip(surface, 40_000, t => { if (t > 500) throw new Error("paint"); }, new AbortController().signal);
  advance(1000);
  await expect(clip).rejects.toThrow("paint");
  expect(stopTrack).toHaveBeenCalledOnce();
});

test("capture starts on frame zero even when Save was opened partway through a night", async () => {
  const { surface, advance } = recording();
  const start = surface.captureStream;
  let preview = 12_500;
  const first = vi.fn();
  surface.captureStream = () => { first(preview); return start(); };
  const clip = recordClip(surface, 20_000, ms => { preview = ms; }, new AbortController().signal);
  advance(20_000);
  await clip;
  expect(first).toHaveBeenCalledWith(0);
  expect(preview).toBe(20_000);
});
