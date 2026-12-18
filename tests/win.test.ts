// @ts-nocheck — rule scripts drive the untyped engine directly
// Win conditions, checked exhaustively: who wins, when the game ends, and that it never ends too early or too late.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect } from "vitest";
import Engine from "@/lib/engine/engine";

const E: any = Engine;

/* ---------- helpers ---------- */
// A game in Night 1 with these roles in seat order (P0, P1, …).
function game(roles: string[], cfg: Record<string, any> = {}) {
  const s = E.newGame(); Object.assign(s.config, cfg);
  roles.forEach((_, i) => E.addPlayer(s, "P" + i));
  s.players.forEach((p: any, i: number) => E.setRole(s, p, roles[i]));
  E.startGame(s);
  return s;
}
// The same game with only the seats in `alive` still living (the rest dead before the check).
function left(roles: string[], alive: number[], cfg: Record<string, any> = {}) {
  const s = game(roles, cfg);
  s.players.forEach((p: any, i: number) => { if (!alive.includes(i)) p.alive = false; });
  return s;
}
const win = (s: any) => E.evaluateWin(s);
const winnersOf = (w: any) => (w.winners || []).map((x: any) => x.id).sort();
const ids = (s: any, seats: number[]) => seats.map(i => s.players[i].id).sort();
// Day 1 of a game, with the seats outside `alive` killed by the Game Master during the day (each death runs the full win check).
function dayWith(roles: string[], alive: number[], cfg: Record<string, any> = {}) {
  let s = game(roles, cfg); s = E.resolveNight(s); E.startDay(s);
  s.players.forEach((p: any, i: number) => { if (!alive.includes(i) && p.alive) E.manualKill(s, p.id); });
  return s;
}

/* ---------- the reported game: Mafia + Mafia Roleblocker + Jester ---------- */
describe("a living Jester or Executioner never holds up a won game", () => {
  test("Mafia + Mafia Roleblocker + Jester: the Mafia win", () => {
    const w = win(left(["mafia", "consort", "jester", "villager", "villager", "doctor"], [0, 1, 2]));
    expect(w.status).toBe("over"); expect(w.faction).toBe("mafia");
  });
  test("…and the Game Master is told at once, in play", () => {
    const s = dayWith(["mafia", "consort", "jester", "villager", "villager", "doctor"], [0, 1, 2]);
    expect(s.winPrompt && s.winPrompt.faction).toBe("mafia");
    expect(s.winPrompt.winners.map((x: any) => x.id).sort()).toEqual(ids(s, [0, 1]));
  });
  test("an old saved rule that asked for a 'showdown' changes nothing", () => {
    const w = win(left(["mafia", "consort", "jester", "villager", "villager"], [0, 1, 2], { showdown: true }));
    expect(w.status).toBe("over"); expect(w.faction).toBe("mafia");
  });
  test("Godfather + Jester + Survivor: Mafia win, the Survivor wins too, the Jester loses", () => {
    const s = left(["godfather", "jester", "survivor", "villager", "villager"], [0, 1, 2]); const w = win(s);
    expect(w.faction).toBe("mafia"); expect(winnersOf(w)).toEqual(ids(s, [0, 2]));
  });
  test("Town + Jester: the Town wins and the Jester loses", () => {
    const s = left(["villager", "doctor", "jester", "mafia", "mafia"], [0, 1, 2]); const w = win(s);
    expect(w.status).toBe("over"); expect(w.faction).toBe("town"); expect(winnersOf(w)).toEqual(ids(s, [0, 1]));
  });
  test("Town + an Executioner whose target lives: the Town wins", () => {
    const s = left(["villager", "villager", "executioner", "mafia"], [0, 1, 2]); const w = win(s);
    expect(w.status).toBe("over"); expect(w.faction).toBe("town");
  });
  test("Mafia at parity with an Executioner alive: the Mafia win", () => {
    const s = left(["mafia", "mafia", "executioner", "villager", "villager"], [0, 1, 2, 3]); s.players[2].meta.target = s.players[3].id;
    const w = win(s); expect(w.status).toBe("over"); expect(w.faction).toBe("mafia");
  });
  test("Serial Killer + Jester + Survivor: the Serial Killer wins", () => {
    const s = left(["serialkiller", "jester", "survivor", "villager"], [0, 1, 2]); const w = win(s);
    expect(w.faction).toBe("solo:" + s.players[0].id); expect(winnersOf(w)).toEqual(ids(s, [0, 2]));
  });
  test("two Jesters and one Mafia: the Mafia win", () => {
    expect(win(left(["mafia", "jester", "jester", "villager"], [0, 1, 2])).faction).toBe("mafia");
  });
});

/* ---------- last faction standing ---------- */
describe("last faction standing", () => {
  test.each([
    [["villager", "doctor", "mafia", "godfather"], [0, 1], "town"],
    [["villager", "mafia", "consort"], [1, 2], "mafia"],
    [["villager", "cultleader", "cultist"], [1, 2], "cult"],
    [["villager", "vampire", "vampire"], [1, 2], "vampire"],
    [["villager", "mafia", "silencer", "framer", "janitor"], [3], "mafia"],
  ])("%j with seats %j alive → %s", (roles, alive, f) => {
    const w = win(left(roles, alive)); expect(w.status).toBe("over"); expect(w.faction).toBe(f);
  });
  test("a lone solo killer wins as themselves", () => {
    for (const r of ["serialkiller", "arsonist", "werewolf"]) { const s = left(["villager", r, "mafia"], [1]); expect(win(s).faction).toBe("solo:" + s.players[1].id); }
  });
  test("every member of the winning faction wins, dead or alive; nobody else does without a goal of their own", () => {
    const s = left(["mafia", "godfather", "consort", "villager", "doctor", "police"], [0, 2]); const w = win(s);
    expect(w.faction).toBe("mafia"); expect(winnersOf(w)).toEqual(ids(s, [0, 1, 2]));
  });
  test("nobody left: a draw", () => { const w = win(left(["mafia", "villager"], [])); expect(w.status).toBe("over"); expect(w.faction).toBe("draw"); });
  test("only independents left: a draw, and they are judged on their own goals", () => {
    const s = left(["jester", "survivor", "villager", "mafia"], [0, 1]); const w = win(s);
    expect(w.faction).toBe("draw"); expect(winnersOf(w)).toEqual(ids(s, [1]));
  });
  test("two killing sides still alive: play on", () => {
    expect(win(left(["mafia", "serialkiller", "villager", "villager"], [0, 1])).status).toBe("ongoing");
    expect(win(left(["mafia", "serialkiller", "villager"], [0, 1, 2])).status).toBe("ongoing");
    expect(win(left(["mafia", "vampire", "villager"], [0, 1])).status).toBe("ongoing");
    expect(win(left(["serialkiller", "arsonist", "villager"], [0, 1])).status).toBe("ongoing");
  });
});

/* ---------- parity: a killing side that controls the vote ---------- */
describe("parity", () => {
  test("1 Mafia vs 1 other: the Mafia win", () => expect(win(left(["mafia", "villager", "villager"], [0, 1])).faction).toBe("mafia"));
  test("2 Mafia vs 2 others: the Mafia win", () => expect(win(left(["mafia", "mafia", "villager", "villager", "doctor"], [0, 1, 2, 3])).faction).toBe("mafia"));
  test("2 Mafia vs 3 others: play on", () => expect(win(left(["mafia", "mafia", "villager", "villager", "doctor"], [0, 1, 2, 3, 4])).status).toBe("ongoing"));
  test("independents count against the killers: 1 Mafia, 1 Town, 1 Jester plays on", () => expect(win(left(["mafia", "villager", "jester"], [0, 1, 2])).status).toBe("ongoing"));
  test("parity off: 1 Mafia vs 1 Town plays on", () => expect(win(left(["mafia", "villager", "villager"], [0, 1], { parity: false })).status).toBe("ongoing"));
  test("a solo killer at parity wins", () => { const s = left(["serialkiller", "villager", "villager"], [0, 1]); expect(win(s).faction).toBe("solo:" + s.players[0].id); });
  test("the Cult and the Vampires win at parity", () => {
    expect(win(left(["cultleader", "cultist", "villager", "villager"], [0, 1, 2, 3])).faction).toBe("cult");
    expect(win(left(["vampire", "villager", "villager"], [0, 1])).faction).toBe("vampire");
  });
  test("a revealed Mayor's extra votes keep the town in control: play on", () => {
    const s = left(["mafia", "mafia", "mayor", "villager", "villager"], [0, 1, 2, 3]); s.players[2].fx.revealed = true;
    expect(win(s).status).toBe("ongoing");
  });
  test("an unrevealed Mayor is one vote like anyone: the Mafia win", () => {
    expect(win(left(["mafia", "mafia", "mayor", "villager", "villager"], [0, 1, 2, 3])).faction).toBe("mafia");
  });
  test("a revealed Mayor whose one-time bonus is spent is one vote again", () => {
    const s = left(["mafia", "mafia", "mayor", "villager", "villager"], [0, 1, 2, 3], { mayorOnce: true }); s.players[2].fx.revealed = true; s.players[2].fx.mayorSpent = true;
    expect(win(s).faction).toBe("mafia");
  });
  test("an unused ghost vote of a dead townsperson keeps the town in control", () => {
    const s = left(["mafia", "mafia", "villager", "villager", "villager"], [0, 1, 2, 3], { ghostVotes: true });
    expect(win(s).status).toBe("ongoing");
    s.players[4].meta.ghostUsed = true; expect(win(s).faction).toBe("mafia");
  });
  test("a dead Mafia member's ghost vote counts for the Mafia", () => {
    const s = left(["mafia", "mafia", "villager", "villager", "villager", "consort"], [0, 1, 2, 3], { ghostVotes: true });
    s.players[4].meta.ghostUsed = true; // the town's ghost is spent; the dead Roleblocker still has one
    expect(win(s).faction).toBe("mafia");
  });
  test("a sleeping Sleeper does not know the Mafia, so it does not vote with them: play on", () => {
    expect(win(left(["mafia", "sleeper", "villager", "villager"], [0, 1, 2, 3])).status).toBe("ongoing");
  });
  test("an awakened Sleeper votes with the Mafia: the Mafia win", () => {
    const s = left(["mafia", "sleeper", "villager", "villager"], [0, 1, 2, 3]); s.players[1].meta.awake = true;
    expect(win(s).faction).toBe("mafia");
  });
  test("the Mafia's numbers include their sleeping members once the town is gone", () => {
    expect(win(left(["mafia", "sleeper", "villager"], [0, 1])).faction).toBe("mafia");
  });
});

/* ---------- hidden Mafia with no real Mafia left ---------- */
describe("hidden Mafia members alone cannot carry the game", () => {
  test("a Sleeper with no real Mafia left: the Town wins, the Sleeper loses", () => {
    const s = left(["sleeper", "villager", "villager", "mafia"], [0, 1, 2]); const w = win(s);
    expect(w.faction).toBe("town"); expect(winnersOf(w)).toEqual(ids(s, [1, 2]));
  });
  test("a Silent Mafia with no real Mafia left: the Town wins", () => expect(win(left(["silentmafia", "villager", "mafia"], [0, 1])).faction).toBe("town"));
  test("a lone Sleeper and a Serial Killer: the Serial Killer wins", () => { const s = left(["sleeper", "serialkiller", "mafia"], [0, 1]); expect(win(s).faction).toBe("solo:" + s.players[1].id); });
});

/* ---------- independents ---------- */
describe("independents win on their own goals", () => {
  test("Witch: wins when the Town loses, alive", () => {
    let s = left(["witch", "mafia", "villager"], [0, 1]); expect(winnersOf(win(s))).toEqual(ids(s, [0, 1]));
    s = left(["witch", "villager", "mafia"], [0, 1]); let w = win(s); expect(w.faction).toBe("town"); expect(winnersOf(w)).toEqual(ids(s, [1]));
    s = left(["witch", "mafia", "villager"], [1]); expect(winnersOf(win(s))).toEqual(ids(s, [1]));
  });
  test("Survivor: wins if alive at the end, with any side", () => {
    let s = left(["survivor", "villager", "mafia"], [0, 1]); expect(winnersOf(win(s))).toEqual(ids(s, [0, 1]));
    s = left(["survivor", "villager", "mafia"], [1]); expect(winnersOf(win(s))).toEqual(ids(s, [1]));
  });
  test("Guardian Angel: wins if the ward lives, even when dead", () => {
    const s = left(["guardian", "villager", "villager", "mafia"], [1, 2]); s.players[0].meta.target = s.players[1].id;
    expect(winnersOf(win(s))).toEqual(ids(s, [0, 1, 2]));
  });
  test("Executioner: wins with any side once the target was executed", () => {
    let s = game(["executioner", "villager", "villager", "mafia", "villager"]); s.players[0].meta.target = s.players[1].id;
    s = E.resolveNight(s); E.startDay(s); E.quickExecute(s, s.players[1].id);
    expect(s.players[0].meta.won).toBe(true);
    s.players[3].alive = false; const w = win(s);
    expect(w.faction).toBe("town"); expect(winnersOf(w)).toEqual(ids(s, [0, 1, 2, 4])); // the Town (the executed target included) and the Executioner
  });
});

/* ---------- the Jester ---------- */
describe("the Jester", () => {
  test("executed: the game ends at once with the Jester as the winner", () => {
    let s = game(["jester", "villager", "villager", "mafia", "villager"]); s = E.resolveNight(s); E.startDay(s); E.quickExecute(s, s.players[0].id);
    expect(s.phase).toBe("ended"); expect(s.result.faction).toBe("solo:" + s.players[0].id);
    expect(s.result.winners.map((x: any) => x.id)).toContain(s.players[0].id);
  });
  test("rule off: the game plays on and the Jester still wins at the end", () => {
    let s = game(["jester", "villager", "villager", "mafia", "villager"], { jesterEnds: false }); s = E.resolveNight(s); E.startDay(s); E.quickExecute(s, s.players[0].id);
    expect(s.phase).not.toBe("ended"); expect(win(s).status).toBe("ongoing");
    E.manualKill(s, s.players[3].id); expect(s.winPrompt.faction).toBe("town");
    expect(s.winPrompt.winners.map((x: any) => x.id)).toContain(s.players[0].id);
  });
  test("killed at night, the Jester simply loses", () => {
    const s = left(["jester", "villager", "villager", "mafia"], [1, 2]); const w = win(s);
    expect(w.faction).toBe("town"); expect(winnersOf(w)).not.toContain(s.players[0].id);
  });
});

/* ---------- the Saint ---------- */
describe("the Saint", () => {
  test("executed while the Mafia live: the Mafia win on the spot", () => {
    let s = game(["saint", "villager", "villager", "mafia", "villager", "villager", "doctor"]); s = E.resolveNight(s); E.startDay(s); E.quickExecute(s, s.players[0].id);
    expect(s.phase).toBe("ended"); expect(s.result.faction).toBe("mafia");
  });
  test("executed after every Mafia member died: no Mafia win", () => {
    let s = game(["saint", "villager", "villager", "mafia", "serialkiller", "villager", "doctor"]); s = E.resolveNight(s); E.startDay(s);
    E.manualKill(s, s.players[3].id); E.dismissWin(s); E.quickExecute(s, s.players[0].id);
    expect(s.phase).not.toBe("ended"); expect(win(s).faction === "mafia").toBe(false);
  });
});

/* ---------- the flow: the Game Master is always told, never too soon ---------- */
describe("the win prompt", () => {
  test("a Hunter's last shot is taken before any win is offered", () => {
    const s = dayWith(["mafia", "hunter", "villager", "villager"], [0, 1, 2]);
    E.manualKill(s, s.players[1].id); // the Hunter dies: Mafia 1 vs 1 other, but the Hunter still shoots
    expect(s.pending.some((q: any) => q.type === "hunter")).toBe(true); expect(s.winPrompt).toBeNull();
    const q = s.pending.find((x: any) => x.type === "hunter"); E.resolvePrompt(s, q.id, s.players[0].id);
    expect(s.winPrompt && s.winPrompt.faction).toBe("town");
  });
  test("the Hunter passes: the win stands", () => {
    const s = dayWith(["mafia", "hunter", "villager", "villager"], [0, 1, 2]); E.manualKill(s, s.players[1].id);
    const q = s.pending.find((x: any) => x.type === "hunter"); E.resolvePrompt(s, q.id, null);
    expect(s.winPrompt && s.winPrompt.faction).toBe("mafia");
  });
  test("a Mayor revealing at parity takes the Mafia's win off the table", () => {
    const s = dayWith(["mafia", "mafia", "mayor", "villager", "villager"], [0, 1, 2, 3]);
    expect(s.winPrompt && s.winPrompt.faction).toBe("mafia");
    E.mayorReveal(s, s.players[2].id); expect(s.winPrompt).toBeNull();
  });
  test("a win reached by a vote is offered at once", () => {
    const s = dayWith(["mafia", "villager", "villager", "villager"], [0, 1, 2, 3]); E.quickExecute(s, s.players[0].id);
    expect(s.winPrompt && s.winPrompt.faction).toBe("town");
  });
  test("a win reached at night is offered at dawn", () => {
    let s = game(["mafia", "villager", "villager"]); s.players[2].alive = false; s = E.resolveNight(s);
    expect(s.winPrompt && s.winPrompt.faction).toBe("mafia");
  });
  test("there is no 'showdown' any more", () => {
    const s = dayWith(["mafia", "consort", "jester", "villager", "villager"], [0, 1, 2]);
    expect(s.showdown).toBeFalsy(); E.endDay(s); expect(s.phase).toBe("night");
  });
});

/* ---------- an independent re-statement of the rules, checked against the engine on thousands of random tables ---------- */
const ALL = E.allRoles(E.newGame()).map((r: any) => r.id).filter((id: string) => id !== "drunk");
function rnd(seed: number) { let x = seed >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
function oracle(s: any) {
  const alive = s.players.filter((p: any) => p.alive);
  const hidden = (p: any) => E.isHidden(s, p);
  const real = alive.some((p: any) => p.team === "mafia" && !hidden(p));
  const side = (p: any) => p.team === "neutral" ? null : (p.team === "mafia" && hidden(p) && !real) ? null : p.team === "solo" ? "solo:" + p.id : p.team;
  const sides = [...new Set(alive.map(side).filter(Boolean))];
  if (s.config.jesterEnds !== false && s.players.some((p: any) => p.roleId === "jester" && p.meta.won)) return "jester";
  if (s.players.some((p: any) => p.roleId === "saint" && p.meta.martyred)) return "mafia";
  if (sides.length === 0) return "draw";
  if (sides.length === 1) return sides[0];
  const killers = sides.filter(k => k !== "town");
  if (!s.config.parity || killers.length !== 1) return null;
  const F = killers[0]; let mine = 0, rest = 0;
  for (const p of s.players) {
    const votes = p.alive ? (p.roleId === "mayor" && p.fx.revealed && !(s.config.mayorOnce && p.fx.mayorSpent) ? E.mayorMultiplier(s) : 1) : (s.config.ghostVotes && !p.meta.ghostUsed ? 1 : 0);
    if (!votes) continue;
    if (E.factionKey(p) === F && !hidden(p)) mine += votes; else rest += votes;
  }
  return mine >= rest ? F : null;
}
describe("random tables: the engine agrees with the rules", () => {
  test("20,000 random tables", () => {
    const r = rnd(20261218); let checked = 0, over = 0;
    for (let n = 0; n < 20000; n++) {
      const size = 3 + Math.floor(r() * 12); const roles = Array.from({ length: size }, () => ALL[Math.floor(r() * ALL.length)]);
      const cfg = { parity: r() < 0.85, ghostVotes: r() < 0.3, mayorOnce: r() < 0.3, jesterEnds: r() < 0.8 };
      let s; try { s = game(roles, cfg); } catch { continue; }
      for (const p of s.players) {
        if (r() < 0.55) p.alive = false;
        if (p.roleId === "mayor" && r() < 0.5) p.fx.revealed = true;
        if (p.roleId === "mayor" && r() < 0.3) p.fx.mayorSpent = true;
        if (p.roleId === "sleeper" && r() < 0.4) p.meta.awake = true;
        if (!p.alive && r() < 0.4) p.meta.ghostUsed = true;
        if (p.roleId === "jester" && !p.alive && r() < 0.15) p.meta.won = true;
      }
      const want = oracle(s); const w = win(s); checked++;
      const got = w.status === "over" ? (String(w.faction).startsWith("solo:") && E.getP(s, w.faction.slice(5)).roleId === "jester" && w.auto ? "jester" : w.faction) : null;
      if (got !== want) throw new Error(`table ${n}: wanted ${want}, engine said ${got}\n` + s.players.map((p: any) => `${p.name} ${p.roleId}/${p.team}${p.alive ? "" : " dead"}${p.fx.revealed ? " revealed" : ""}${p.meta.awake ? " awake" : ""}${p.meta.won ? " won" : ""}`).join("\n") + "\n" + JSON.stringify(cfg));
      if (w.status === "over") {
        over++;
        const wins = winnersOf(w); expect(new Set(wins).size).toBe(wins.length);
        if (w.faction !== "draw" && !String(w.faction).startsWith("solo:")) for (const p of s.players) if (E.factionKey(p) === w.faction) expect(wins).toContain(p.id);
        for (const p of s.players) if (p.roleId === "jester" && !p.meta.won) expect(wins).not.toContain(p.id);
        for (const p of s.players) if (p.roleId === "survivor" && p.alive) expect(wins).toContain(p.id);
      }
    }
    expect(checked).toBeGreaterThan(19000); expect(over).toBeGreaterThan(5000);
  });
  test("random games played out by the Game Master: whenever a side has won, the Game Master is told", () => {
    const r = rnd(7); let told = 0;
    for (let n = 0; n < 1500; n++) {
      const size = 4 + Math.floor(r() * 10); const roles = Array.from({ length: size }, () => ALL[Math.floor(r() * ALL.length)]);
      let s; try { s = game(roles, { jesterEnds: r() < 0.7 }); s = E.resolveNight(s); E.startDay(s); } catch { continue; }
      for (let step = 0; step < 40 && s.phase !== "ended"; step++) {
        while (s.pending.length) { const q = s.pending[0]; const ch = E.promptChoices(s, q); E.resolvePrompt(s, q.id, ch.length && r() < 0.6 ? ch[Math.floor(r() * ch.length)] : null); if (s.phase === "ended") break; }
        if (s.phase === "ended") break;
        const w = win(s);
        if (w.status === "over") { expect(s.winPrompt || s.pending.length).toBeTruthy(); told++; break; }
        expect(s.winPrompt).toBeNull();
        const alive = s.players.filter((p: any) => p.alive); if (!alive.length) break;
        const t = alive[Math.floor(r() * alive.length)];
        if (s.phase === "day" && !s.dayState.done && r() < 0.5) E.quickExecute(s, t.id); else E.manualKill(s, t.id);
      }
    }
    expect(told).toBeGreaterThan(500);
  });
});

/* ---------- whole games through the real night engine: kills, saves, recruits, bites, the Amnesiac, the Hunter, votes ---------- */
describe("random whole games", () => {
  function nightMoves(s: any, r: () => number) {
    const any = (xs: any[]) => xs[Math.floor(r() * xs.length)];
    for (const st of E.nightSteps(s)) {
      if (st.type === "faction") {
        if (st.rest || r() < 0.1) continue;
        const actor = any(st.actors); const t = E.legalTargets(s, actor, st.kind).filter((x: any) => x.ok);
        if (t.length) E.setAction(s, { key: st.key, actor, ab: st.kind, targets: [any(t).id], opts: {} });
      } else if (st.type === "player") {
        const ab = any(st.abilities.filter((a: any) => a.ok)); if (!ab || r() < 0.2) continue;
        let targets: string[] = [];
        if (ab.target === "self") targets = [st.actor];
        else if (ab.target === "two") {
          const a = E.legalTargets(s, st.actor, ab.id, 0).filter((x: any) => x.ok); if (!a.length) continue; const first = any(a).id;
          const b = E.legalTargets(s, st.actor, ab.id, 1, first).filter((x: any) => x.ok); if (!b.length) continue; targets = [first, any(b).id];
        } else if (ab.target !== "none") { const a = E.legalTargets(s, st.actor, ab.id).filter((x: any) => x.ok); if (!a.length) continue; targets = [any(a).id]; }
        E.setAction(s, { key: st.actor, actor: st.actor, ab: ab.id, targets, opts: {} });
      }
    }
  }
  // the Game Master is told about a win exactly when one is there (a Hunter's shot or the Mafia's last stand may come first)
  function told(s: any) {
    if (s.phase === "ended") return;
    const w = E.evaluateWin(s);
    if (w.status === "over") expect(!!(s.winPrompt && s.winPrompt.faction === w.faction) || s.pending.length > 0 || !!s.winDismissed).toBe(true);
    else expect(s.winPrompt).toBeNull();
  }
  test("2,000 games play to a declared result without a missed or false win", () => {
    const r = rnd(424242); let ended = 0;
    for (let n = 0; n < 2000; n++) {
      const size = 5 + Math.floor(r() * 10);
      const roles = Array.from({ length: size }, (_, i) => i === 0 ? "mafia" : ALL[Math.floor(r() * ALL.length)]);
      const cfg = { jesterEnds: r() < 0.7, ghostVotes: r() < 0.3, lastStand: r() < 0.3, parity: r() < 0.85, noKillN1: r() < 0.3 };
      let s: any; try { s = game(roles, cfg); } catch { continue; }
      for (let cycle = 0; cycle < 30 && s.phase !== "ended"; cycle++) {
        nightMoves(s, r); s = E.resolveNight(s);
        const settle = () => { while (s.pending.length && s.phase !== "ended") { const q = s.pending[0]; const ch = E.promptChoices(s, q); E.resolvePrompt(s, q.id, ch.length && r() < 0.6 ? ch[Math.floor(r() * ch.length)] : null); told(s); } };
        told(s); settle();
        if (s.winPrompt) { if (r() < 0.85) { E.endGame(s, s.winPrompt); break; } E.dismissWin(s); }
        if (s.phase === "ended") break;
        E.startDay(s); told(s);
        const alive = s.players.filter((p: any) => p.alive);
        if (alive.length && r() < 0.75) E.quickExecute(s, alive[Math.floor(r() * alive.length)].id); else E.skipVote(s);
        told(s); settle();
        if (s.winPrompt) { if (r() < 0.85) { E.endGame(s, s.winPrompt); break; } E.dismissWin(s); }
        if (s.phase === "ended") break;
        E.endDay(s);
      }
      if (s.phase === "ended") {
        ended++;
        expect(s.result && s.result.faction).toBeTruthy();
        for (const w of s.result.winners) expect(E.getP(s, w.id)).toBeTruthy();
      }
    }
    expect(ended).toBeGreaterThan(1500);
  }, 30_000); // about 5 s on its own: Vitest's 5 s default fails it whenever the machine is busy
});
