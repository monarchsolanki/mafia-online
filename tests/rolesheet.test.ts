// The role-cards link: what the Game Master shares with the table. It must carry the whole list and the house rules, read back
// cleanly on any phone, and never give away which roles are decoys.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect } from "vitest";
import Engine from "@/lib/engine/engine";
const E: any = Engine;
import { sheetHash, sheetPath, readSheet, ruleLines } from "@/lib/client/rolesheet";
import { playerView, publicView } from "@/lib/client/online";

function game(roles: string[], decoys = 0) {
  const s: any = E.newGame();
  roles.forEach((_, i) => E.addPlayer(s, "P" + i));
  s.players.forEach((p: any, i: number) => E.setRole(s, p, roles[i]));
  s.setup.pool = {}; roles.forEach(r => { s.setup.pool[r] = (s.setup.pool[r] || 0) + 1; }); s.setup.dealt = true; s.setup.decoys = decoys;
  return s;
}
const ROLES = ["godfather", "mafia", "doctor", "police", "vigilante", "villager", "villager", "amnesiac"];

describe("the role-cards link", () => {
  test("carries every possible role, in the same order as the list, with no decoy marks", () => {
    const s = game(ROLES, 4);
    const list = E.possibleRoles(s, 4); expect(list.filter((r: any) => r.decoy)).toHaveLength(4);
    const h = sheetHash(s);
    expect(h.startsWith("#v1;r=")).toBe(true);
    expect(h).not.toMatch(/decoy/i);
    const back = readSheet(h)!;
    expect(back.all).toBe(false);
    expect(back.roles.map(r => r.id)).toEqual(list.map((r: any) => r.id));
    // a decoy card looks exactly like a real one
    const dec = back.roles.find(r => r.id === list.find((x: any) => x.decoy).id)!;
    const real = back.roles.find(r => r.id === "doctor")!;
    expect(Object.keys(dec).sort()).toEqual(Object.keys(real).sort());
    expect(sheetPath(s)).toBe("/roles" + h);
    // decoys sit in alphabetical order among the real roles, never bunched at the end of a team
    for (const t of ["town", "mafia"]) { const names = back.roles.filter(r => r.team === t).map(r => r.name); expect(names).toEqual(names.slice().sort((a, b) => a.localeCompare(b))); }
  });

  test("each card has what a player needs: what it does, abilities, how it wins", () => {
    const back = readSheet(sheetHash(game(ROLES)))!;
    const doc = back.roles.find(r => r.id === "doctor")!;
    expect(doc).toMatchObject({ name: "Doctor", team: "town" });
    expect(doc.desc.length).toBeGreaterThan(20); expect(doc.winText.length).toBeGreaterThan(5); expect(doc.abilities.length).toBeGreaterThan(0);
    expect(back.roles.some(r => r.id === "drunk")).toBe(false);
  });

  test("house rules travel as short codes and read as plain words", () => {
    const s = game(ROLES);
    Object.assign(s.config, { voteMode: "trial", voteTie: "host", revealOnDeath: false, ghostVotes: true, lastWords: 30, dayTimer: 5, godfatherInnocent: true });
    const h = sheetHash(s); expect(h).toMatch(/;h=/); expect(h.length).toBeLessThan(400);
    const rules = readSheet(h)!.rules.join(" ");
    expect(rules).toMatch(/on trial/); expect(rules).toMatch(/Game Master breaks a tie/); expect(rules).toMatch(/stays secret/);
    expect(rules).toMatch(/ghost vote/); expect(rules).toMatch(/30 seconds/); expect(rules).toMatch(/5 minutes/); expect(rules).toMatch(/Godfather looks innocent/);
    expect(ruleLines({ zz: "1", vm: "bogus" })).toEqual([]); // codes from a newer version are skipped, not shown raw
  });

  test("a custom role made on the host's phone reaches other phones with its text", () => {
    const s = game(ROLES);
    const r = E.addCustomRole(s, { name: "Night Owl", team: "town", short: "Sees who stays home.", desc: "Each night, watch a house.", winText: "With the Town." });
    s.setup.pool[r.id] = 1; s.players[6].roleId = r.id;
    const back = readSheet(sheetHash(s))!;
    const c = back.roles.find(x => x.name === "Night Owl")!;
    expect(c).toMatchObject({ team: "town", short: "Sees who stays home.", custom: true });
  });

  test("a damaged or hostile link is read safely", () => {
    expect(readSheet("#v1;h=vm-trial")).toBeNull(); // no roles
    expect(readSheet("#v1;r=")).toBeNull();
    const odd = readSheet("#v1;r=doctor.<script>.doctor.nosuchrole.police;c=%%%")!;
    expect(odd.roles.map(r => r.id)).toEqual(["doctor", "police"]); // junk and repeats dropped
    const xss = readSheet("#v1;r=x1;c=" + Buffer.from(JSON.stringify({ x1: { n: "<img src=x onerror=alert(1)>".repeat(5), t: "evil", s: 7 } })).toString("base64url"))!;
    expect(xss.roles[0].name.length).toBeLessThanOrEqual(40); expect(xss.roles[0].team).toBe("neutral"); expect(xss.roles[0].short).toBe("");
  });

  test("no hash: every role, as a guide to the whole game", () => {
    const all = readSheet("")!;
    expect(all.all).toBe(true); expect(all.roles.length).toBeGreaterThan(40);
    expect(all.roles.some(r => r.id === "drunk")).toBe(false);
  });

  test("players' phones get the link only when the host shares the list", () => {
    const s = game(ROLES, 2); E.startGame(s);
    expect(publicView(s).possibleLink).toBeUndefined();
    s.config.shareRoles = true;
    const pv = publicView(s);
    expect(pv.possibleLink).toBe(sheetPath(s));
    expect(JSON.stringify(pv)).not.toMatch(/decoy/i);
    expect(playerView(s, s.players[0])).toBeTruthy();
  });
});
