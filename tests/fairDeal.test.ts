import { afterEach, expect, test } from "vitest";
import E from "@/lib/engine/engine";
import { recentRoles } from "@/lib/client/history";

afterEach(() => E.setRng(null));
const history = new Map<string, string[]>([
  ["amy", ["vampire", "werewolf"]],
  ["bob", ["villager", "villager", "villager"]],
]);
for (const name of ["cal", "dan", "eve", "fox", "gil", "hal"]) history.set(name, ["doctor"]);
function table() {
  const s = E.newGame();
  for (const name of ["Amy", "Bob", "Cal", "Dan", "Eve", "Fox", "Gil", "Hal"]) E.addPlayer(s, name);
  s.setup.pool = { mafia: 2, villager: 4, doctor: 1, police: 1 };
  Object.assign(s.players[7], { roleId: "doctor", lock: true });
  return s;
}

test("history skips incomplete games and normalizes names", () => {
  const base = { at: 1, n: 1, roles: {} };
  expect(recentRoles([{ ...base, id: "3" }, ...["mafia", "doctor"].map(role =>
    ({ ...base, id: role, result: { faction: "town", players: [[" AMY ", role, 0, 1] as [string,string,number,number]] } }))]).get("amy")).toEqual(["mafia", "doctor"]);
});

test.each([true, false])("5000 deals keep locks and exact counts with fair deal %s", enabled => {
  E.setRng(E.seeded(1921));
  const s = table();
  expect(s.config.fairDeal).toBe(true);
  if (enabled) delete s.config.fairDeal; else s.config.fairDeal = false;
  const mafia = Array(8).fill(0), power = Array(8).fill(0);
  for (let i = 0; i < 5000; i++) {
    E.assignRoles(s, history);
    const roles = s.players.map(p => p.roleId);
    if (roles[7] !== "doctor" || roles.sort().join() !== "doctor,mafia,mafia,police,villager,villager,villager,villager") throw Error("invalid deal");
    s.players.forEach((p,j) => { if (p.team === "mafia") mafia[j]++; if (p.roleId !== "villager") power[j]++; });
  }
  expect(mafia[0]).toBeGreaterThan(0);
  if (enabled) {
    expect(mafia[0]).toBeLessThan(mafia[2] / 2);
    expect(power[1]).toBeGreaterThan(power[2] + 800);
  } else {
    expect(mafia[0] / 5000).toBeCloseTo(2/7, 1);
    expect(power[1] / 5000).toBeCloseTo(3/7, 1);
  }
});

test("reshuffle keeps original locks, targets and Drunk card while same restart preserves all cards", () => {
  const s = table();
  s.setup.pool = { mafia: 2, guardian: 1, executioner: 1, villager: 2, doctor: 1, police: 1, drunk: 1 };
  E.assignRoles(s, history);
  const original = s.initialRoles;
  const next = E.restartGame(s, "reshuffle", history);
  expect(next.players[7]).toMatchObject({ lock: true, roleId: "doctor" });
  expect(next.players.filter(p => p.meta.drunk)).toHaveLength(1);
  for (const p of next.players.filter(p => ["executioner","guardian"].includes(p.roleId!))) expect(p.meta.target).toBeTruthy();
  expect(E.restartGame(s, "same", history).initialRoles).toEqual(original);
});

test("new and duplicate names keep the exact uniform draw with a changed roster", () => {
  const s = table();
  s.players[3].name = "Guest";
  s.players[4].name = " CAL ";
  let changed = 0;
  for (let i = 1; i <= 5000; i++) {
    E.setRng(E.seeded(i * 7919));
    E.assignRoles(s);
    const before = s.players.map(p => p.roleId);
    E.setRng(E.seeded(i * 7919));
    E.assignRoles(s, history);
    if ([2,3,4].some(j => before[j] !== s.players[j].roleId)) changed++;
  }
  expect(changed).toBe(0);
});

test("a uniform pool still deals when every repeat is unavoidable", () => {
  const s = table();
  s.setup.pool = { villager: 7, doctor: 1 };
  E.assignRoles(s, history);
  expect(s.players.filter(p => p.roleId === "villager")).toHaveLength(7);
});
