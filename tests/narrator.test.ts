// The narrator must never stall on a step with nothing to record: a dead role called only as a bluff, an ability that can't be
// used tonight (the Vigilante on Night 1), or a player busy with the Mafia kill. It calls them, waits, sends them back to sleep
// and carries on — and stops at the next role that has a real choice to make.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import E from "@/lib/engine/engine";
import { A } from "@/lib/client/store";
import * as act from "@/lib/client/actions";
import { Voice } from "@/lib/client/voice";
import { LINES } from "@/lib/client/lines";

let said: string[] = [];
(globalThis as any).window = (globalThis as any).window || { scrollTo() {} }; // the console scrolls to the top between steps
beforeEach(() => {
  vi.useFakeTimers(); said = [];
  // the browser's voice: say the line, then report the end a moment later
  vi.spyOn(Voice, "say").mockImplementation((t: string, onEnd?: () => void) => { said.push(t); if (onEnd) setTimeout(onEnd, 1500); });
  vi.spyOn(Voice, "stop").mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

function night(roles: string[], dead: string[] = []) {
  const s: any = E.newGame(); s.config.bluffDead = true;
  roles.forEach((_, i) => E.addPlayer(s, "P" + i));
  s.players.forEach((p: any, i: number) => E.setRole(s, p, roles[i]));
  s.setup.pool = {}; roles.forEach(r => { s.setup.pool[r] = (s.setup.pool[r] || 0) + 1; }); s.setup.dealt = true;
  s.initialRoles = s.players.map((p: any) => ({ id: p.id, roleId: p.roleId, team: p.team }));
  E.startGame(s);
  for (const r of dead) s.players.find((p: any) => p.roleId === r).alive = false;
  A.s = s; A.hist = []; A.ui.nightIdx = 0; A.ui.draft = null; A.ui.overlay = null; A.ui.autoNext = null; A.prefs.voice = true;
  return s;
}
const titles = () => E.nightSteps(A.s).map((st: any) => st.title + (st.type === "bluff" ? " (bluff)" : ""));
const current = () => act.nightCurrent();

describe("the narrator carries on through steps with nothing to record", () => {
  test("Night 1: the Vigilante and a dead Police are called, paused on, and passed — the Doctor waits for the host", () => {
    night(["godfather", "vigilante", "doctor", "police", "villager", "villager"], ["police"]);
    const order = titles();
    expect(order).toContain("Vigilante"); expect(order).toContain("Police (bluff)"); expect(order).toContain("Doctor");
    expect(act.quietStep(E.nightSteps(A.s).find((s: any) => s.title === "Vigilante"))).toBe(true);
    expect(act.quietStep(E.nightSteps(A.s).find((s: any) => s.type === "bluff"))).toBe(true);
    expect(act.quietStep(E.nightSteps(A.s).find((s: any) => s.title === "Doctor"))).toBe(false);

    // walk the night: the host only ever acts on steps with a real choice
    let guard = 0;
    while (current() && guard++ < 20) {
      const st = current()!;
      if (act.quietStep(st)) {
        // the call is read, then a pause of 4–7 s, then it moves on by itself
        let t = 0, armed: number | null = null;
        while (current() && current()!.key === st.key && t < 20000) {
          vi.advanceTimersByTime(100); t += 100;
          if (armed === null && A.ui.autoNext && A.ui.autoNext.key === st.key && A.ui.autoNext.at) armed = t;
        }
        expect(current() ? current()!.key : null).not.toBe(st.key);
        expect(armed).not.toBeNull();
        expect(t - armed!).toBeGreaterThanOrEqual(3900); // never faster than a real call
        expect(t - armed!).toBeLessThanOrEqual(7100);
        expect(act.stepState(st)).toBe("skip");
      } else {
        // a real choice: it waits, however long the host takes
        vi.advanceTimersByTime(30000); expect(current()!.key).toBe(st.key); expect(A.ui.autoNext).toBeNull();
        act.nightSkip();
      }
    }
    expect(current()).toBeUndefined(); // reached the end of the night
    const all = said.join(" ");
    expect(all).toMatch(/Vigilante, wake up/); expect(all).toMatch(/Vigilante, go back to sleep/);
    expect(all).toMatch(/Police, wake up/); expect(all).toMatch(/Police, go back to sleep/);
    expect(LINES.eyesClosed().some(l => said[said.length - 1].endsWith(l))).toBe(true);
  });

  test("“Wait” holds the narrator on a quiet step", () => {
    night(["godfather", "vigilante", "doctor", "villager", "villager"]);
    const steps = E.nightSteps(A.s); const vi1 = steps.findIndex((s: any) => s.title === "Vigilante");
    act.nightStep(vi1 - 1); act.nightSkip(); // the step before the Vigilante is done → the narrator calls the Vigilante
    expect(current()!.title).toBe("Vigilante");
    vi.advanceTimersByTime(1500); expect(A.ui.autoNext).toBeTruthy();
    act.autoHold(); expect(A.ui.autoNext).toBeNull();
    vi.advanceTimersByTime(20000); expect(current()!.title).toBe("Vigilante");
  });

  test("with the narrator off nothing moves by itself", () => {
    night(["godfather", "vigilante", "doctor", "villager", "villager"]);
    A.prefs.voice = false;
    const steps = E.nightSteps(A.s); const vi1 = steps.findIndex((s: any) => s.title === "Vigilante");
    act.nightStep(vi1 - 1); act.nightSkip();
    vi.advanceTimersByTime(20000); expect(current()!.title).toBe("Vigilante"); expect(said).toEqual([]);
  });

  test("going back by hand cancels the countdown", () => {
    night(["godfather", "vigilante", "doctor", "villager", "villager"]);
    const steps = E.nightSteps(A.s); const vi1 = steps.findIndex((s: any) => s.title === "Vigilante");
    act.nightStep(vi1 - 1); act.nightSkip(); vi.advanceTimersByTime(1500);
    act.nightStep(vi1 - 1); vi.advanceTimersByTime(20000);
    expect(current()!.key).toBe(steps[vi1 - 1].key);
  });
});
