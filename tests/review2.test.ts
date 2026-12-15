// Fixes from the review of the role-cards page and the role-change reveal: a later change must not leak at dawn, a link can't
// turn Object's own fields into cards, the trial-majority house rule reaches the table, and reading a call again never strands
// the narrator on a quiet step.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect, vi, afterEach } from "vitest";
import E from "@/lib/engine/engine";
import { playerView } from "@/lib/client/online";
import { readSheet, ruleLines } from "@/lib/client/rolesheet";
import { A } from "@/lib/client/store";
import * as act from "@/lib/client/actions";
import { Voice } from "@/lib/client/voice";

function game(roles: string[]) {
  const s: any = E.newGame();
  roles.forEach((_, i) => E.addPlayer(s, "P" + i));
  s.players.forEach((p: any, i: number) => E.setRole(s, p, roles[i]));
  s.setup.pool = {}; roles.forEach(r => { s.setup.pool[r] = (s.setup.pool[r] || 0) + 1; }); s.setup.dealt = true;
  s.initialRoles = s.players.map((p: any) => ({ id: p.id, roleId: p.roleId, team: p.team }));
  E.startGame(s);
  return s;
}

describe("a role change made at dawn waits with the night's change", () => {
  test("the phone keeps the old card and no news until the day starts, then shows both changes", () => {
    let s = game(["amnesiac", "doctor", "godfather", "villager", "villager"]);
    const id = s.players[0].id;
    s.players[1].alive = false;
    s.actions.push({ key: id, actor: id, ab: "remember", targets: [s.players[1].id], opts: {} });
    s = E.resolveNight(s);
    E.manualSetRole(s, id, "villager"); // the Game Master changes it again before starting the day
    const me = () => s.players.find((p: any) => p.id === id);
    let v = playerView(s, me());
    expect(v.card.roleId).toBe("amnesiac");
    expect(v.roleNews).toEqual([]);
    E.startDay(s);
    v = playerView(s, me());
    expect(v.card.roleId).toBe("villager");
    expect(v.roleNews.map((r: any) => r.to)).toEqual(["Doctor", "Villager"]);
  });
});

describe("the role-cards link", () => {
  test("names of Object's own fields are not roles", () => {
    const s: any = E.newGame();
    for (const id of ["constructor", "toString", "valueOf", "hasOwnProperty", "__proto__"]) expect(E.getRole(s, id)).toBeNull();
    const sh = readSheet("#v1;r=doctor.constructor.toString.valueOf.hasOwnProperty")!;
    expect(sh.roles.map(r => r.id)).toEqual(["doctor"]);
  });

  test("a guilty verdict that needs a true majority is spelled out", () => {
    expect(ruleLines({ vm: "trial", th: "maj" } as any).join(" ")).toMatch(/more than half of all the votes/);
    expect(ruleLines({ vm: "trial" } as any).join(" ")).not.toMatch(/more than half/);
  });
});

describe("reading a quiet step's call again", () => {
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });
  test("the narrator still moves on by itself", () => {
    vi.useFakeTimers();
    // like the browser: starting a new line cancels the one being read, and that line never reports its end
    let pending: ReturnType<typeof setTimeout> | null = null;
    vi.spyOn(Voice, "say").mockImplementation((_t: string, onEnd?: () => void) => { if (pending) clearTimeout(pending); pending = onEnd ? setTimeout(onEnd, 1500) : null; });
    vi.spyOn(Voice, "stop").mockImplementation(() => {});
    (globalThis as any).window = (globalThis as any).window || { scrollTo() {} };
    const s = game(["godfather", "vigilante", "doctor", "villager", "villager"]);
    A.s = s; A.hist = []; A.ui.nightIdx = 0; A.ui.draft = null; A.ui.overlay = null; A.ui.autoNext = null; A.prefs.voice = true;
    const steps = E.nightSteps(A.s); const v = steps.findIndex((x: any) => x.title === "Vigilante");
    act.nightStep(v - 1); act.nightSkip();
    expect(act.nightCurrent()!.title).toBe("Vigilante");
    vi.advanceTimersByTime(500);
    act.speak("Vigilante, wake up."); // the host taps the speaker while the call is still being read
    vi.advanceTimersByTime(9000);
    expect(act.nightCurrent()?.title).not.toBe("Vigilante");
  });
});
