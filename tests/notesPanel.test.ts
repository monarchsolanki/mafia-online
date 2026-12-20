// The Players list with private notes, rendered as a phone would show it.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { Notes } from "@/components/player/Notes";
import { createNotes, follow, type Shelf } from "@/lib/client/notes";

const players = [
  { id: "rahul", name: "Rahul", alive: true, role: null },
  { id: "isha", name: "Isha", alive: true, role: null },
  { id: "priya", name: "Priya", alive: true, role: "Mayor" },
  { id: "dev", name: "Dev", alive: false, role: "Detective" },
];
function phone(): Shelf { const m = new Map<string, string>(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); }, removeItem: k => { m.delete(k); } }; }
function written(seat: string, shelf: () => Shelf | null = phone) {
  const store = createNotes(shelf);
  follow(store, { code: "ROOMA", seat }, { view: { game: "g1" }, publicView: { phase: "day" } });
  store.cycle("priya"); store.write("priya", "Claimed <b>Mayor</b> late");
  store.cycle("dev"); store.cycle("dev"); store.write("dev", "Trusted me");
  return store;
}
const html = (seat: string, store = written(seat)) => renderToStaticMarkup(createElement(Notes, { players, self: seat, store }));
const row = (h: string, name: string) => h.split('<div class="li">').find(r => r.includes(`>${name}`)) || "";

describe("the notes list", () => {
  test("the marks look the same on a Mafia player's phone and a Villager's", () => {
    const mafia = html("rahul"), villager = html("isha");
    for (const name of ["Priya", "Dev"]) expect(row(mafia, name)).toBe(row(villager, name));
    // the lists differ only in which row is "You"
    const strip = (h: string, me: string) => h.replace(row(h, me), "");
    expect(strip(mafia, "Rahul").replace(row(mafia, "Isha"), "")).toBe(strip(villager, "Isha").replace(row(villager, "Rahul"), ""));
  });

  test("each other player gets a mark to tap and one line; your own row has neither", () => {
    const h = html("isha");
    expect(row(h, "Isha")).toContain("You");
    expect(row(h, "Isha")).not.toMatch(/<input|<button/);
    expect(row(h, "Rahul")).toContain(">Mark</button>");
    expect(row(h, "Rahul")).toContain('aria-label="Rahul: no mark. Tap to change."');
    expect(row(h, "Priya")).toContain(">Suspect</button>");
    expect(row(h, "Dev")).toContain(">Trusted</button>");
  });

  test("a note is plain text, and players who are out keep theirs at the end of the list", () => {
    const h = html("isha");
    expect(row(h, "Priya")).toContain('value="Claimed &lt;b&gt;Mayor&lt;/b&gt; late"');
    expect(h).not.toContain("<b>Mayor</b>");
    expect(row(h, "Dev")).toContain('class="who out"');
    expect(row(h, "Dev")).toContain('value="Trusted me"');
    expect(h.indexOf(">Dev · Detective<")).toBeGreaterThan(h.indexOf(">Priya · Mayor<"));
  });

  test("says so when this phone can't keep notes, and only then", () => {
    expect(html("isha")).not.toContain("can’t keep notes");
    const blocked = written("isha", () => null);
    expect(html("isha", blocked)).toContain("This phone can’t keep notes after you close the page.");
    expect(row(html("isha", blocked), "Priya")).toContain(">Suspect</button>");
  });
});
