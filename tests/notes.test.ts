// Private notes: a mark and one line about each other player, kept only on the phone that wrote them, for one room,
// game and seat at a time (docs/plans/v2.3.md, feature 3).
import { afterEach, describe, expect, test, vi } from "vitest";
import { createNotes, follow, nextMark, oneLine, NOTE_MAX, NOTES_KEY, type Shelf } from "@/lib/client/notes";

/** A phone's localStorage. */
function phone(): Shelf & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: k => data.get(k) ?? null, setItem: (k, v) => { data.set(k, String(v)); }, removeItem: k => { data.delete(k); } };
}
const me = { code: "ROOMA", seat: "isha" };
const playing = (game: string, phase = "day") => ({ view: { game, alive: true }, publicView: { phase, game } });

describe("a mark and one line", () => {
  test("tapping cycles suspect, trusted, unsure, then back to none", () => {
    expect(nextMark(undefined)).toBe("suspect");
    expect(nextMark("suspect")).toBe("trusted");
    expect(nextMark("trusted")).toBe("unsure");
    expect(nextMark("unsure")).toBeUndefined();
  });

  test("the text stays on one line and stops at the limit without splitting a character", () => {
    expect(oneLine("Quiet on\nDay 1\tthen loud")).toBe("Quiet on Day 1 then loud");
    expect(oneLine("  keeps spaces as typed ")).toBe("  keeps spaces as typed ");
    const long = "🎭".repeat(NOTE_MAX + 5);
    expect([...oneLine(long)]).toHaveLength(NOTE_MAX);
    expect(oneLine(long)).toBe("🎭".repeat(NOTE_MAX));
  });
});

describe("kept on this phone", () => {
  test("saved as they change, and kept on a reload mid-edit and when the same seat reconnects", () => {
    const shelf = phone();
    const n = createNotes(() => shelf);
    follow(n, me, playing("g1"));
    n.cycle("rahul"); n.write("rahul", "Quiet on");
    n.cycle("priya"); n.cycle("priya");
    expect(n.get("rahul")).toEqual({ mark: "suspect", text: "Quiet on" });
    expect(n.get("priya")).toEqual({ mark: "trusted" });
    expect(n.get("dev")).toEqual({});
    // the page reloads mid-edit: a fresh start on the same phone
    const again = createNotes(() => shelf);
    follow(again, me, playing("g1"));
    expect(again.get("rahul")).toEqual({ mark: "suspect", text: "Quiet on" });
    expect(again.kept()).toBe(true);
    // the night falls and the phone reconnects: nothing changes
    follow(again, me, playing("g1", "night"));
    expect(again.get("priya")).toEqual({ mark: "trusted" });
  });

  test("a mark cycled back to none and an emptied line leave nothing behind", () => {
    const shelf = phone(); const n = createNotes(() => shelf);
    follow(n, me, playing("g1"));
    for (let i = 0; i < 4; i++) n.cycle("rahul");
    n.write("dev", "x"); n.write("dev", "");
    expect(n.get("rahul")).toEqual({}); expect(n.get("dev")).toEqual({});
    expect(JSON.parse(shelf.data.get(NOTES_KEY)!).notes).toEqual({});
  });

  test("nothing until the phone knows which game it is in", () => {
    const shelf = phone(); const n = createNotes(() => shelf);
    follow(n, me, { view: { alive: true }, publicView: { phase: "day" } });
    expect(n.scope()).toBeNull();
    n.cycle("rahul"); n.write("rahul", "lost");
    expect(n.get("rahul")).toEqual({});
    expect(shelf.data.size).toBe(0);
  });
});

describe("cleared", () => {
  function written() {
    const shelf = phone(); const n = createNotes(() => shelf);
    follow(n, me, playing("g1"));
    n.cycle("rahul"); n.write("rahul", "Lied about the Doctor");
    return { shelf, n };
  }

  test("when the player leaves, or the room drops the seat (a reset or a removal)", () => {
    const { shelf, n } = written();
    follow(n, null, null);
    expect(n.get("rahul")).toEqual({}); expect(n.scope()).toBeNull();
    expect(shelf.data.has(NOTES_KEY)).toBe(false);
  });

  test("when the game ends", () => {
    const { shelf, n } = written();
    follow(n, me, playing("g1", "ended"));
    expect(n.get("rahul")).toEqual({});
    expect(shelf.data.has(NOTES_KEY)).toBe(false);
    // and a reload on the end screen finds nothing
    const again = createNotes(() => shelf); follow(again, me, playing("g1", "ended"));
    expect(again.get("rahul")).toEqual({});
  });

  test("when a new game starts, even a rematch this phone never saw end", () => {
    const { shelf, n } = written();
    follow(n, me, playing("g2", "setup"));
    expect(n.get("rahul")).toEqual({});
    expect(shelf.data.get(NOTES_KEY)).not.toContain("Doctor");
    // a reload that finds the old game's notes for the new game drops them too
    const old = phone(); const before = createNotes(() => old);
    follow(before, me, playing("g1")); before.write("rahul", "Lied about the Doctor");
    const after = createNotes(() => old); follow(after, me, playing("g2"));
    expect(after.get("rahul")).toEqual({});
    expect(old.data.get(NOTES_KEY)).not.toContain("Doctor");
  });

  test("another seat on this phone never sees the old seat's notes", () => {
    const { shelf } = written();
    const n = createNotes(() => shelf);
    follow(n, { code: "ROOMA", seat: "neha" }, playing("g1"));
    expect(n.get("rahul")).toEqual({});
    expect(shelf.data.get(NOTES_KEY)).not.toContain("Doctor");
    const other = createNotes(() => shelf);
    follow(other, { code: "ROOMB", seat: "isha" }, playing("g1"));
    expect(other.get("rahul")).toEqual({});
  });

  test("a PIN rejoin on another phone starts empty", () => {
    written();
    const n = createNotes(() => phone());
    follow(n, me, playing("g1"));
    expect(n.get("rahul")).toEqual({});
  });
});

describe("a phone that can't store anything", () => {
  test("still keeps notes until the page closes, and says so", () => {
    const blocked: Shelf = { getItem: () => { throw new Error("SecurityError"); }, setItem: () => { throw new Error("QuotaExceededError"); }, removeItem: () => { throw new Error("SecurityError"); } };
    for (const shelf of [() => blocked, () => null, () => { throw new Error("SecurityError"); }]) {
      const n = createNotes(shelf as () => Shelf | null);
      follow(n, me, playing("g1"));
      n.cycle("rahul"); n.write("rahul", "Quiet");
      expect(n.get("rahul")).toEqual({ mark: "suspect", text: "Quiet" });
      expect(n.kept()).toBe(false);
      follow(n, me, playing("g1", "ended"));
      expect(n.get("rahul")).toEqual({});
    }
  });

  test("a full phone that frees up keeps notes again", () => {
    const shelf = phone(); let full = true;
    const n = createNotes(() => ({ ...shelf, setItem: (k: string, v: string) => { if (full) throw new Error("QuotaExceededError"); shelf.setItem(k, v); } }));
    follow(n, me, playing("g1"));
    n.write("rahul", "a");
    expect(n.kept()).toBe(false);
    full = false; n.write("rahul", "ab");
    expect(n.kept()).toBe(true);
    expect(shelf.data.get(NOTES_KEY)).toContain("ab");
  });
});

describe("never sent anywhere", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  test("writing, reloading and clearing notes makes no request", () => {
    const fetch = vi.fn(), ws = vi.fn();
    vi.stubGlobal("fetch", fetch); vi.stubGlobal("WebSocket", ws); vi.stubGlobal("XMLHttpRequest", ws);
    const shelf = phone(); const n = createNotes(() => shelf);
    follow(n, me, playing("g1"));
    n.cycle("rahul"); n.write("rahul", "secret line");
    follow(createNotes(() => shelf), me, playing("g1"));
    follow(n, me, playing("g1", "ended"));
    expect(fetch).not.toHaveBeenCalled(); expect(ws).not.toHaveBeenCalled();
  });
});

describe("the screen", () => {
  test("tells everyone it changed, so the Players list redraws", () => {
    const n = createNotes(() => phone()); const seen = vi.fn();
    const stop = n.subscribe(seen);
    follow(n, me, playing("g1")); n.cycle("rahul"); n.write("rahul", "a");
    expect(seen).toHaveBeenCalledTimes(3);
    const v = n.version(); stop(); n.cycle("rahul");
    expect(seen).toHaveBeenCalledTimes(3); expect(n.version()).toBe(v + 1);
  });
});
