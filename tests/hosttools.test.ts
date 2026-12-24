// Host tools: the composer's mood meters and plain-words explanation, tap-to-swap options, the possible-roles list
// with decoys, and the narrator's script.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect } from "vitest";
import Engine from "@/lib/engine/engine";
import { wakeLine, sleepLine, openLine, nightScript, dawnLine } from "@/lib/client/script";
import { LINES } from "@/lib/client/lines";

const E: any = Engine;
const NAMES = ["Aman", "Riya", "Kabir", "Dev", "Isha", "Neha", "Arjun", "Tara", "Zoya", "Om"];
const P = (s: any, n: string) => s.players.find((p: any) => p.name === n);
function game(roles: string[], cfg: Record<string, any> = {}) {
  const s = E.newGame(); Object.assign(s.config, cfg);
  roles.forEach((_, i) => E.addPlayer(s, NAMES[i]));
  s.players.forEach((p: any, i: number) => E.setRole(s, p, roles[i]));
  s.initialRoles = s.players.map((p: any) => ({ id: p.id, roleId: p.roleId, team: p.team }));
  const pool: Record<string, number> = {}; for (const r of roles) pool[r] = (pool[r] || 0) + 1;
  s.setup.pool = pool; s.setup.dealt = true;
  E.startGame(s); return s;
}

describe("mood meters", () => {
  const s = E.newGame();
  test("every meter is a whole number from 0 to 5", () => {
    for (const pool of [{ villager: 6, mafia: 2 }, { police: 3, investigator: 3, lookout: 2, mafia: 2 }, { framer: 3, disguiser: 3, blacksheep: 2, mafia: 1 }, {}]) {
      for (const v of Object.values(E.moodOf(s, pool)) as number[]) { expect(Number.isInteger(v)).toBe(true); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(5); }
    }
  });
  test("each meter moves with the roles that drive it", () => {
    const plain = E.moodOf(s, { villager: 6, mafia: 2 });
    expect(plain).toEqual({ clues: 0, danger: expect.any(Number), deception: 0, wildcards: 0 });
    expect(E.moodOf(s, { villager: 3, police: 1, lookout: 1, tracker: 1, mafia: 2 }).clues).toBeGreaterThan(plain.clues);
    expect(E.moodOf(s, { villager: 4, framer: 1, blacksheep: 1, mafia: 2 }).deception).toBeGreaterThan(plain.deception);
    expect(E.moodOf(s, { villager: 4, jester: 1, executioner: 1, mafia: 2 }).wildcards).toBeGreaterThan(plain.wildcards);
    expect(E.moodOf(s, { villager: 4, serialkiller: 1, vigilante: 1, mafia: 2 }).danger).toBeGreaterThan(plain.danger);
  });
  test("the Drunk card adds deception but takes no seat", () => {
    expect(E.moodOf(s, { villager: 6, police: 1, mafia: 2, drunk: 1 }).deception).toBeGreaterThan(E.moodOf(s, { villager: 6, police: 1, mafia: 2 }).deception);
  });
});

describe("plain-words explanation", () => {
  const s = E.newGame();
  test("counts the sides, names the Town's tools and gives a verdict", () => {
    const lines = E.explainPool(s, { villager: 4, police: 1, doctor: 1, godfather: 1, mafia: 1, jester: 1 });
    expect(lines[0]).toMatch(/^6 Town against 2 Mafia and 1 on their own\./);
    expect(lines.join(" ")).toContain("the Police");
    expect(lines.join(" ")).toContain("protects with the Doctor");
    expect(lines.join(" ")).toContain("The Mafia bring the Godfather.");
    expect(lines.join(" ")).toContain("Playing for themselves: the Jester.");
    expect(lines[lines.length - 1]).toMatch(/^Overall: /);
  });
  test("a bare list says so, and a lopsided one says which way", () => {
    const lines = E.explainPool(s, { villager: 3, mafia: 2 });
    expect(lines).toContain("The Town has no power roles: only their votes and their reads.");
    expect(lines[lines.length - 1]).toMatch(/evil-favored/);
  });
  test("an empty list explains nothing", () => { expect(E.explainPool(s, {})).toEqual([]); });
});

describe("tap-to-swap options", () => {
  const s = E.newGame();
  const pool = { villager: 4, doctor: 1, police: 1, mayor: 1, godfather: 1, mafia: 1 };
  test("same side only, never the role itself, closest strength first", () => {
    const opts = E.swapOptions(s, pool, "doctor");
    expect(opts.length).toBeGreaterThan(3);
    expect(opts.every((o: any) => o.team === "town" && o.id !== "doctor")).toBe(true);
    const gaps = opts.map((o: any) => Math.abs(o.dw)); expect(gaps).toEqual([...gaps].sort((a, b) => a - b));
    expect(E.swapOptions(s, pool, "godfather").every((o: any) => o.team === "mafia")).toBe(true);
  });
  test("a unique role already in the list is not offered twice", () => {
    expect(E.swapOptions(s, pool, "doctor").some((o: any) => o.id === "mayor")).toBe(false);
  });
  test("roles switched off for suggestions are not offered", () => {
    const off = E.newGame(); off.setup.disabled = ["investigator"];
    expect(E.swapOptions(off, pool, "doctor").some((o: any) => o.id === "investigator")).toBe(false);
    expect(E.swapOptions(s, pool, "doctor").some((o: any) => o.id === "investigator")).toBe(true);
  });
  test("each option states the balance after the swap", () => {
    for (const o of E.swapOptions(s, pool, "police")) {
      const np: Record<string, number> = { ...pool, police: 0, [o.id]: ((pool as any)[o.id] || 0) + 1 }; delete np.police;
      expect(o.after).toBe(E.balanceOf(s, np).label);
    }
  });
});

describe("possible roles with decoys", () => {
  const roles = ["police", "doctor", "villager", "villager", "mafia", "godfather", "jester", "villager"];
  test("lists every dealt role once, never the Drunk, with no decoys by default", () => {
    const s = game(roles); s.setup.pool.drunk = 1;
    const list = E.possibleRoles(s, 0);
    expect(list.map((r: any) => r.id).sort()).toEqual(["doctor", "godfather", "jester", "mafia", "police", "villager"]);
    expect(list.some((r: any) => r.decoy)).toBe(false);
  });
  test("adds exactly the decoys asked for, none of them in the game, good and evil mixed", () => {
    const s = game(roles);
    const list = E.possibleRoles(s, 4); const dec = list.filter((r: any) => r.decoy);
    expect(dec).toHaveLength(4);
    for (const d of dec) { expect(s.setup.pool[d.id]).toBeUndefined(); expect(["drunk", "cultist"]).not.toContain(d.id); }
    expect(dec.some((d: any) => d.team === "town")).toBe(true);
    expect(dec.some((d: any) => d.team !== "town")).toBe(true);
  });
  test("the decoys stay the same for a game, and differ between games", () => {
    const s = game(roles);
    const a = E.possibleRoles(s, 6).filter((r: any) => r.decoy).map((r: any) => r.id);
    expect(E.possibleRoles(s, 6).filter((r: any) => r.decoy).map((r: any) => r.id)).toEqual(a);
    const t = game(roles); t.id = s.id + "x";
    const sets = new Set([a.join(), ...["y", "z", "w"].map(k => { t.id = s.id + k; return E.possibleRoles(t, 6).filter((r: any) => r.decoy).map((r: any) => r.id).join(); })]);
    expect(sets.size).toBeGreaterThan(1);
  });
  test("sorted Town, then Mafia, then everyone else", () => {
    const s = game(roles); const order = E.possibleRoles(s, 6).map((r: any) => (r.team === "town" ? 0 : r.team === "mafia" ? 1 : 2));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});

describe("the narrator's script", () => {
  test("calls each step by role, never by name, in console order", () => {
    const s = game(["police", "doctor", "villager", "villager", "mafia", "godfather", "jester", "villager"]);
    const steps = E.nightSteps(s); const script = nightScript(s);
    expect(script.map(l => l.key)).toEqual(steps.map((st: any) => st.key));
    expect(LINES.firstNight()).toContain(openLine(s));
    const maf = steps.find((st: any) => st.key === "mafia");
    expect(wakeLine(s, maf)).toBe("Mafia, wake up. Choose tonight’s victim.");
    expect(sleepLine(maf)).toBe("Mafia, go back to sleep.");
    const doc = steps.find((st: any) => st.roleId === "doctor");
    expect(wakeLine(s, doc)).toBe("Doctor, wake up. Who will you protect tonight?");
    for (const l of script) for (const n of NAMES) expect(l.wake + l.sleep).not.toContain(n);
  });
  test("a role with no living holder is called exactly like a live one", () => {
    const s = game(["police", "doctor", "villager", "villager", "mafia", "godfather", "jester", "villager"]);
    P(s, "Riya").alive = false;
    const bluff = E.nightSteps(s).find((st: any) => st.type === "bluff");
    expect(bluff).toBeTruthy();
    expect(wakeLine(s, bluff)).toBe("Doctor, wake up. Who will you protect tonight?");
  });
  test("the dawn news follows the announcement format", () => {
    const s0 = game(["police", "doctor", "villager", "villager", "mafia", "godfather", "jester", "villager"]);
    E.setAction(s0, { key: "mafia", actor: P(s0, "Isha").id, ab: "factionKill", targets: [P(s0, "Kabir").id], opts: {} });
    const s = E.resolveNight(s0);
    const head = (line: string) => LINES.wake(1).find(w => line.startsWith(w + " "));
    const full = dawnLine(s, 1, "full"), name = dawnLine(s, 1, "name");
    expect(head(full)).toBeTruthy();
    expect(full).toContain("Kabir was found dead — killed by the Mafia. They were the Villager.");
    expect(name).toContain("Kabir did not wake up.");
    expect(name).not.toContain("Villager");
    expect(name).not.toContain("Mafia");
    const own = dawnLine(s, 1, "custom", "A quiet night, they say.");
    expect(own).toBe(`${head(own)} A quiet night, they say.`);
    const q = E.resolveNight(game(["police", "doctor", "villager", "villager", "mafia", "godfather", "jester", "villager"]));
    expect(LINES.quiet().some(l => dawnLine(q, 1, "full").endsWith(l))).toBe(true);
  });
});
