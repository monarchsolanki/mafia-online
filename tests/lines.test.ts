// Livelier narration: a few wordings for each spoken moment, picked from public facts only, so the Game Master's phone
// and the TV say the same words and nothing about hidden roles changes what is said.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import Engine from "@/lib/engine/engine";
import { openLine, closeLine, dawnLine, sleepLine, wakeLine } from "@/lib/client/script";
import { LINES, pick, nightFalls, dawnWords, voteOpens, decided, gameOver, CUSTOM_LIMIT, customText, dawnScene } from "@/lib/client/lines";
import { publicView } from "@/lib/client/online";
import { A } from "@/lib/client/store";
import * as act from "@/lib/client/actions";
import { TvNews } from "@/components/stage/StageApp";
import { Morning } from "@/components/player/PlayerApp";
import { DeathScene } from "@/components/fx/DeathScene";
import { OverlayHost } from "@/components/gm/Overlays";

const E: any = Engine;
const NAMES = ["Aman", "Riya", "Kabir", "Dev", "Isha", "Neha", "Arjun", "Tara"];
const ROLES = ["police", "doctor", "villager", "villager", "mafia", "godfather", "jester", "villager"];
const P = (s: any, n: string) => s.players.find((p: any) => p.name === n);

/** Eight players, with the given roles in seat order, and a fixed game id. */
function game(roles = ROLES, id = "game-1") {
  const s = E.newGame(); s.id = id;
  NAMES.forEach(n => E.addPlayer(s, n));
  s.players.forEach((p: any, i: number) => E.setRole(s, p, roles[i]));
  return E.startGame(s);
}
/** Night 1 with the Mafia killing `victim`, then the day announced in `format`, as the Game Master's phone does it. */
function dawn(victim: string | null, format: string, custom = "", roles = ROLES, id = "game-1") {
  const s0 = game(roles, id);
  if (victim) E.setAction(s0, { key: "mafia", actor: P(s0, "Isha").id, ab: "factionKill", targets: [P(s0, victim).id], opts: {} });
  const s = E.resolveNight(s0);
  E.startDay(s); s.lastAnnounce = { n: 1, format, custom, alive: s.players.filter((p: any) => p.alive).length };
  return s;
}
const tv = (s: any) => { const pv = publicView(s); return dawnWords(pv.game, pv.announce); };
const FORMATS = ["full", "role", "cause", "name", "custom"];

/** Every wording the table can produce, for a spread of numbers and names. */
function everyWording(): string[] {
  const out: string[] = [...LINES.firstNight(), ...LINES.eyesClosed(), ...LINES.quiet(), ...LINES.oneDeath(), ...LINES.vote(), ...LINES.decided(), ...LINES.over()];
  for (let n = 1; n <= 20; n++) out.push(...LINES.night(n), ...LINES.wake(n), ...LINES.manyDeaths(n), ...LINES.left(n));
  out.push(...LINES.trial("Asha"));
  return out;
}

describe("the table", () => {
  test("each moment has a few wordings", () => {
    for (const set of [LINES.firstNight(), LINES.night(3), LINES.eyesClosed(), LINES.wake(2), LINES.quiet(), LINES.oneDeath(), LINES.manyDeaths(2), LINES.vote(), LINES.trial("Asha"), LINES.decided(), LINES.over()])
      expect(set.length).toBeGreaterThanOrEqual(3);
  });
  test("every wording is a sentence-case sentence and names no role", () => {
    const roleNames = E.allRoles(null).map((r: any) => r.name.toLowerCase());
    for (const line of everyWording()) {
      expect(line).toMatch(/^[A-Z0-9]/);
      expect(line).toMatch(/[.?]$/);
      for (const name of roleNames) expect(line.toLowerCase()).not.toMatch(new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`));
    }
  });
  test("a night's wordings all tell the table to close their eyes", () => {
    for (const line of [...LINES.firstNight(), ...LINES.night(4), ...LINES.eyesClosed()]) expect(line.toLowerCase()).toMatch(/eyes/);
  });
});

describe("picking a line", () => {
  test("the same game, moment and number always give the same line", () => {
    const set = LINES.night(3);
    expect(pick("game-1", "night", 3, set)).toBe(pick("game-1", "night", 3, set));
    expect(set).toContain(pick("game-1", "night", 3, set));
  });
  test("no wording repeats on two nights running, in any game", () => {
    const same = (a: string, b: string, n: number) => a.replace(`${n + 1}`, "#") === b.replace(`${n}`, "#");
    for (let g = 0; g < 50; g++) for (let n = 1; n < 12; n++) {
      const id = "game-" + g;
      expect(same(nightFalls(id, n + 1), nightFalls(id, n), n)).toBe(false);
      expect(pick(id, "eyes", n + 1, LINES.eyesClosed())).not.toBe(pick(id, "eyes", n, LINES.eyesClosed()));
      expect(same(pick(id, "wake", n + 1, LINES.wake(n + 1)), pick(id, "wake", n, LINES.wake(n)), n)).toBe(false);
      expect(pick(id, "quiet", n + 1, LINES.quiet())).not.toBe(pick(id, "quiet", n, LINES.quiet()));
    }
  });
  test("the first night never sounds like the second", () => {
    for (const first of LINES.firstNight()) for (const second of LINES.night(2))
      expect(first.replace("1", "#")).not.toBe(second.replace("2", "#"));
  });
  test("different games don't all start the same way", () => {
    const seen = new Set<string>(); for (let g = 0; g < 30; g++) seen.add(nightFalls("game-" + g, 2));
    expect(seen.size).toBeGreaterThan(1);
  });
});

describe("the Game Master's phone", () => {
  test("night falls and eyes closed come from the table, and the calls stay word for word", () => {
    const s = game();
    expect(LINES.firstNight()).toContain(openLine(s));
    expect(LINES.eyesClosed()).toContain(closeLine(s));
    const maf = E.nightSteps(s).find((st: any) => st.key === "mafia");
    expect(wakeLine(s, maf)).toBe("Mafia, wake up. Choose tonight’s victim.");
    expect(sleepLine(maf)).toBe("Mafia, go back to sleep.");
  });
  test("reading a line again, or after an undo, gives the same line", () => {
    const s = dawn("Kabir", "full");
    const copy = JSON.parse(JSON.stringify(s));
    expect(dawnLine(copy, 1, "full")).toBe(dawnLine(s, 1, "full"));
    expect(openLine(copy)).toBe(openLine(s));
  });
});

describe("dawn", () => {
  test("each format reads the same facts as before", () => {
    expect(dawnLine(dawn("Kabir", "full"), 1, "full")).toContain("Kabir was found dead — killed by the Mafia. They were the Villager.");
    expect(dawnLine(dawn("Kabir", "role"), 1, "role")).toContain("Kabir did not wake up. They were the Villager.");
    expect(dawnLine(dawn("Kabir", "cause"), 1, "cause")).toContain("Kabir was found dead — killed by the Mafia.");
    expect(dawnLine(dawn("Kabir", "cause"), 1, "cause")).not.toContain("Villager");
    expect(dawnLine(dawn("Kabir", "name"), 1, "name")).toContain("Kabir did not wake up.");
    expect(dawnLine(dawn("Kabir", "name"), 1, "name")).not.toContain("Villager");
  });
  test("it opens with the day and reacts to the night", () => {
    const quiet = dawnLine(dawn(null, "full"), 1, "full");
    expect(LINES.wake(1).some(w => quiet.startsWith(w))).toBe(true);
    expect(LINES.quiet().some(q => quiet.includes(q))).toBe(true);
    const one = dawnLine(dawn("Kabir", "full"), 1, "full");
    expect(LINES.oneDeath().some(q => one.includes(q))).toBe(true);
    expect(one).toMatch(/(Seven of you remain|Seven players are left)\.$/);
  });
  test("custom text is read as typed, cut at the same length on both screens, and an empty one reads only the day", () => {
    const s = dawn("Kabir", "custom", "A quiet night, they say.");
    const head = pick(s.id, "wake", 1, LINES.wake(1));
    expect(dawnLine(s, 1, "custom", "A quiet night, they say.")).toBe(`${head} A quiet night, they say.`);
    const long = "x".repeat(CUSTOM_LIMIT + 1);
    const l = dawn("Kabir", "custom", long);
    expect(dawnLine(l, 1, "custom", long)).toBe(`${head} ${"x".repeat(CUSTOM_LIMIT)}`);
    expect(tv(l)).toBe(dawnLine(l, 1, "custom", long));
    const e = dawn("Kabir", "custom", "");
    expect(dawnLine(e, 1, "custom", "")).toBe(head);
    expect(tv(e)).toBe(head);
  });
});

describe("the TV", () => {
  test("says the same words as the Game Master's phone, in every format", () => {
    for (const f of FORMATS) for (const v of [null, "Kabir"]) {
      const s = dawn(v, f, "Something happened.");
      expect(tv(s)).toBe(dawnLine(s, 1, f, "Something happened."));
    }
  });
  test("says the same thing later in the day, after an execution", () => {
    const s = dawn("Kabir", "full"); const before = tv(s);
    E.quickExecute(s, P(s, "Aman").id);
    expect(tv(s)).toBe(before);
  });
  test("its night, vote and end lines come from the table", () => {
    const s = game(); const pv = publicView(s);
    expect(nightFalls(pv.game, pv.night)).toBe(openLine(s));
    expect(LINES.vote()).toContain(voteOpens("game-1", 2, null));
    expect(LINES.trial("Asha")).toContain(voteOpens("game-1", 2, "Asha"));
    expect(LINES.decided()).toContain(decided("game-1", 2));
    expect(LINES.over()).toContain(gameOver("game-1"));
  });
});

describe("nothing about hidden roles changes what is said", () => {
  // Same id, same names, same public events; only who holds the Police and the Doctor is swapped.
  const SWAPPED = ["doctor", "police", ...ROLES.slice(2)];
  test("at night, at dawn in every format, and on the TV", () => {
    expect(openLine(game(ROLES))).toBe(openLine(game(SWAPPED)));
    expect(closeLine(game(ROLES))).toBe(closeLine(game(SWAPPED)));
    for (const f of FORMATS) for (const v of [null, "Kabir"]) {
      const a = dawn(v, f, "Something happened.", ROLES), b = dawn(v, f, "Something happened.", SWAPPED);
      expect(dawnLine(a, 1, f, "Something happened.")).toBe(dawnLine(b, 1, f, "Something happened."));
      expect(tv(a)).toBe(tv(b));
      expect(dawnLine(a, 1, f, "Something happened.")).not.toBe("");
    }
  });
});

describe("custom text on every screen", () => {
  const tvNews = (s: any) => renderToStaticMarkup(createElement(TvNews, { pv: publicView(s), photos: {}, big: true }));
  const morning = (s: any) => renderToStaticMarkup(createElement(Morning, { pv: publicView(s) }));
  test("an empty custom announcement lists no deaths on the TV or the phones, and reads only the day", () => {
    const s = dawn("Kabir", "custom", "");
    expect(publicView(s).announce.custom).toBe("");
    expect(tvNews(s)).toBe("");
    expect(morning(s)).toBe("");
    expect(dawnScene(publicView(s).announce)).toEqual({ deaths: [], custom: "" });
    expect(tv(s)).toBe(pick(s.id, "wake", 1, LINES.wake(1)));
  });
  test("custom text shows instead of the deaths", () => {
    const s = dawn("Kabir", "custom", "The fog lifts.");
    expect(tvNews(s)).toContain("The fog lifts."); expect(tvNews(s)).not.toContain("Kabir");
    expect(morning(s)).toContain("The fog lifts."); expect(morning(s)).not.toContain("Kabir");
    expect(dawnScene(publicView(s).announce)).toEqual({ deaths: [], custom: "The fog lifts." });
  });
  test("the news read out by the town still lists the deaths", () => {
    const s = dawn("Kabir", "name");
    expect(tvNews(s)).toContain("Kabir"); expect(morning(s)).toContain("Kabir");
    expect(dawnScene(publicView(s).announce).deaths.map(d => d.name)).toEqual(["Kabir"]);
  });
  test("an empty custom announcement is not shown as a quiet night", () => {
    const scene = (custom: string | null) => renderToStaticMarkup(createElement(DeathScene, { heading: "Day 1.", deaths: [], custom, onDone: () => {} }));
    expect(scene("")).not.toContain("sunrise");
    expect(scene(null)).toContain("sunrise");
  });
  test("the Game Master's phone shows the same: their own words, or the deaths, never both", () => {
    const host = (custom: string, format = "custom") => {
      A.s = dawn("Kabir", format, custom); A.ui.overlay = { type: "announce", n: 1, format, custom } as any;
      const html = renderToStaticMarkup(createElement(OverlayHost)); A.ui.overlay = null; return html;
    };
    expect(host("")).toContain("The town wakes.");
    expect(host("")).not.toContain("one of its own");
    expect(host("")).not.toContain("sunrise");
    expect(host("", "name")).toContain("The town wakes to find one of its own gone.");
  });
  test("starting the day keeps one custom text on the Game Master's phone, in the saved game and on the TV", () => {
    A.s = E.resolveNight(game()); A.hist = []; A.ui.annFormat = "custom"; A.ui.annCustom = "  " + "x".repeat(CUSTOM_LIMIT + 1) + "  ";
    act.startDay();
    const want = "x".repeat(CUSTOM_LIMIT);
    expect((A.ui.overlay as any).custom).toBe(want);
    expect(A.s.lastAnnounce!.custom).toBe(want);
    expect(publicView(A.s).announce.custom).toBe(want);
    expect(customText("  The fog lifts. \n")).toBe("The fog lifts.");
    A.ui.overlay = null; A.ui.annFormat = ""; A.ui.annCustom = "";
  });
});
