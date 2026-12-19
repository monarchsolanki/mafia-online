// The night of the game: after a game ends, the engine picks the night the table will argue about and turns it into a
// scene that the TV, the phones and the video can draw. `bestNight(s)` picks the night, `sceneNights(s)` lists every
// night that could be picked, and `nightScene(s, n)` gives the seats, what happened in the order the engine resolved it,
// and who died at dawn. Captions carry player ids where the names go, so a screen can show names or seat numbers.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect } from "vitest";
import E from "@/lib/engine/engine";
import { publicView, replayTvOf } from "@/lib/client/online";
import { A, LS, KEY } from "@/lib/client/store";
import * as host from "@/lib/client/actions";
import { fitPublicView } from "@/lib/client/publicFit";

const NAMES = ["Aman", "Riya", "Kabir", "Dev", "Isha", "Neha", "Omar", "Pia", "Ravi", "Sara"];

function game(roles: string[], names = NAMES) {
  const s: any = E.newGame();
  roles.forEach((_, i) => E.addPlayer(s, names[i]));
  s.players.forEach((p: any, i: number) => E.setRole(s, p, roles[i]));
  s.setup.pool = {}; roles.forEach(r => { s.setup.pool[r] = (s.setup.pool[r] || 0) + 1; }); s.setup.dealt = true;
  s.initialRoles = s.players.map((p: any) => ({ id: p.id, roleId: p.roleId, team: p.team }));
  s.config.noKillN1 = false;
  E.startGame(s);
  return s;
}
const id = (s: any, name: string) => s.players.find((p: any) => p.name === name).id;
const act = (s: any, actor: string, ab: string, ...targets: string[]) =>
  s.actions.push({ key: id(s, actor), actor: id(s, actor), ab, targets: targets.map(t => id(s, t)), opts: {} });
const kill = (s: any, actor: string, target: string, faction = "mafia") =>
  s.actions.push({ key: faction, actor: id(s, actor), ab: "kill", targets: [id(s, target)], opts: {} });
const nextNight = (s: any) => { E.startDay(s); E.endDay(s); return s; };
const ended = (s: any) => { E.endGame(s); return s; };
// Aman and Neha are the Mafia; Isha leads the Cult
const TEN = ["godfather", "doctor", "escort", "police", "cultleader", "mafioso", "villager", "villager", "villager", "villager"];
const captions = (sc: any) => [...sc.beats.map((b: any) => b.caption), ...sc.dawn.map((d: any) => d.caption)];
const fill = (s: any, caption: string) => caption.replace(/\{([^}]+)\}/g, (_, x) => E.pname(s, x));

describe("picking the night of the game", () => {
  test("a save from a kill counts more than a conversion", () => {
    let s = game(TEN);
    kill(s, "Aman", "Omar"); act(s, "Riya", "heal", "Omar");
    s = nextNight(E.resolveNight(s));
    act(s, "Isha", "recruit", "Pia");
    s = ended(E.resolveNight(s));
    expect(E.bestNight(s)).toBe(1);
  });

  test("a conversion counts more than a kill", () => {
    let s = game(TEN);
    act(s, "Isha", "recruit", "Pia");
    s = nextNight(E.resolveNight(s));
    kill(s, "Aman", "Omar");
    s = ended(E.resolveNight(s));
    expect(s.deaths.map((d: any) => d.ph)).toEqual(["N2"]);
    expect(E.bestNight(s)).toBe(1);
  });

  test("a kill counts more than a block", () => {
    let s = game(TEN);
    kill(s, "Aman", "Omar");
    s = nextNight(E.resolveNight(s));
    act(s, "Kabir", "block", "Dev"); act(s, "Dev", "inv", "Ravi");
    s = ended(E.resolveNight(s));
    expect(E.bestNight(s)).toBe(1);
  });

  test("a redirect counts like a block, and more than a check that finds a Mafia member", () => {
    let s = game(["godfather", "transporter", "escort", "police", "mafioso", "villager", "villager", "villager"]);
    act(s, "Riya", "swap", "Neha", "Omar");
    s = nextNight(E.resolveNight(s));
    act(s, "Dev", "inv", "Isha");
    s = ended(E.resolveNight(s));
    expect(E.bestNight(s)).toBe(1);
  });

  test("a check that finds a Mafia member counts a little, and a check on a Villager counts nothing", () => {
    let s = game(TEN);
    act(s, "Dev", "inv", "Omar");
    s = nextNight(E.resolveNight(s));
    act(s, "Dev", "inv", "Neha");
    s = ended(E.resolveNight(s));
    expect(E.sceneNights(s)).toEqual([2]);
    expect(E.bestNight(s)).toBe(2);
  });

  test("a tie goes to the later night", () => {
    let s = game(TEN);
    kill(s, "Aman", "Omar");
    s = nextNight(E.resolveNight(s));
    kill(s, "Aman", "Pia");
    s = ended(E.resolveNight(s));
    expect(E.bestNight(s)).toBe(2);
  });

  test("a night where nothing happened is never picked", () => {
    let s = game(TEN);
    act(s, "Riya", "heal", "Pia"); act(s, "Dev", "inv", "Omar"); // nobody attacked Pia, and Omar is a Villager
    s = ended(E.resolveNight(s));
    expect(E.sceneNights(s)).toEqual([]);
    expect(E.bestNight(s)).toBeNull();
    expect(E.nightScene(s, 1)).toBeNull();
  });

  test("a game ended mid-night picks only the nights that were resolved", () => {
    let s = game(TEN);
    kill(s, "Aman", "Omar");
    s = nextNight(E.resolveNight(s));
    kill(s, "Aman", "Pia"); act(s, "Riya", "heal", "Pia"); // recorded, never resolved
    s = ended(s);
    expect(E.sceneNights(s)).toEqual([1]);
    expect(E.bestNight(s)).toBe(1);
    expect(E.nightScene(s, 2)).toBeNull();
  });

  test("a game saved before the replay has no night of the game", () => {
    let s = game(TEN);
    kill(s, "Aman", "Omar");
    s = ended(E.resolveNight(s));
    delete s.reports[1].acts;
    expect(E.bestNight(s)).toBeNull();
    expect(E.nightScene(s, 1)).toBeNull();
  });

  test("nothing is picked before the game ends", () => {
    let s = game(TEN);
    kill(s, "Aman", "Omar");
    s = E.resolveNight(s);
    expect(E.sceneNights(s)).toEqual([]);
    expect(E.bestNight(s)).toBeNull();
    expect(E.nightScene(s, 1)).toBeNull();
  });
});

describe("the scene of a night", () => {
  test("seats are in seat order, with each player's role and life as that night began", () => {
    let s = game(TEN);
    kill(s, "Aman", "Omar"); act(s, "Isha", "recruit", "Pia");
    s = nextNight(E.resolveNight(s));
    kill(s, "Aman", "Ravi");
    s = ended(E.resolveNight(s));
    const n1 = E.nightScene(s, 1)!, n2 = E.nightScene(s, 2)!;
    expect(n1.night).toBe(1);
    expect(n1.seats.map((x: any) => x.name)).toEqual(NAMES);
    expect(n1.seats.map((x: any) => x.id)).toEqual(s.players.map((p: any) => p.id));
    const seat = (sc: any, name: string) => sc.seats.find((x: any) => x.name === name);
    expect(seat(n1, "Pia")).toMatchObject({ roleId: "villager", alive: true });
    expect(seat(n2, "Pia")).toMatchObject({ roleId: "cultist", alive: true });
    expect(seat(n1, "Omar")).toMatchObject({ alive: true });
    expect(seat(n2, "Omar")).toMatchObject({ alive: false });
  });

  test("beats follow the order the engine resolved them, not the order they were entered", () => {
    let s = game(["godfather", "doctor", "escort", "police", "jailkeeper", "transporter", "villager", "villager", "villager", "villager"]);
    act(s, "Dev", "inv", "Aman");
    act(s, "Riya", "heal", "Omar");
    kill(s, "Aman", "Pia");
    act(s, "Kabir", "block", "Dev");
    act(s, "Neha", "swap", "Omar", "Pia");
    act(s, "Isha", "jail", "Ravi");
    s = ended(E.resolveNight(s));
    const sc = E.nightScene(s, 1)!;
    expect(sc.beats.map((b: any) => b.kind)).toEqual(["jail", "transport", "roleblock", "heal", "factionKill", "checkSus"]);
    const by = (kind: string): any => sc.beats.find((b: any) => b.kind === kind);
    // a swap is one beat with both players
    expect(by("transport")).toMatchObject({ from: [id(s, "Neha")], to: [id(s, "Omar"), id(s, "Pia")] });
    expect(by("transport").effects).toEqual([{ id: id(s, "Omar"), outcome: "done" }, { id: id(s, "Pia"), outcome: "done" }]);
    // the swap moved the heal onto Pia and the kill onto Omar
    expect(by("heal")).toMatchObject({ to: [id(s, "Pia")], effects: [{ id: id(s, "Pia"), outcome: "done" }] });
    expect(fill(s, by("heal").caption)).toBe("Riya set out to heal Omar, but reached Pia instead");
    expect(by("factionKill")).toMatchObject({ from: [id(s, "Aman")], to: [id(s, "Omar")], effects: [{ id: id(s, "Omar"), outcome: "died" }] });
    // the blocked check stops halfway
    expect(by("checkSus").effects).toEqual([{ id: id(s, "Aman"), outcome: "blocked" }]);
    expect(fill(s, by("checkSus").caption)).toBe("Dev tried to check Aman, but was blocked");
    expect(sc.dawn).toEqual([{ id: id(s, "Omar"), outcome: "died", caption: `{${id(s, "Omar")}} was killed by the Mafia` }]);
  });

  test("every beat matches a line in that night's replay", () => {
    let s = game(["godfather", "doctor", "escort", "police", "jailkeeper", "transporter", "villager", "villager", "villager", "villager"]);
    act(s, "Dev", "inv", "Aman"); act(s, "Riya", "heal", "Omar"); kill(s, "Aman", "Pia");
    act(s, "Kabir", "block", "Dev"); act(s, "Neha", "swap", "Omar", "Pia"); act(s, "Isha", "jail", "Ravi");
    s = ended(E.resolveNight(s));
    const lines = E.replay(s).find((x: any) => x.key === "N1")!.lines.map((l: any) => l.text);
    const sc = E.nightScene(s, 1)!;
    for (const b of sc.beats) {
      const actor = E.pname(s, b.from[0]);
      const target = b.to.length ? E.pname(s, b.to[0]) : null;
      expect(lines.some((l: string) => l.startsWith(actor) || l.includes(`sent ${actor}`)), `${actor} ${b.kind}`).toBe(true);
      if (target) expect(lines.some((l: string) => l.includes(actor) && l.includes(target)), `${actor} ${b.kind} ${target}`).toBe(true);
    }
  });

  test("a Witch's control is one beat with both players, and the forced action says so", () => {
    let s = game(["godfather", "witch", "vigilante", "villager", "villager", "villager", "villager"]);
    s.night = 2; // the Vigilante can't shoot on Night 1
    act(s, "Riya", "control", "Kabir", "Dev");
    s = ended(E.resolveNight(s));
    const sc = E.nightScene(s, 2)!;
    expect(sc.beats.map((b: any) => b.kind)).toEqual(["control", "kill"]);
    expect(sc.beats[0]).toMatchObject({ from: [id(s, "Riya")], to: [id(s, "Kabir"), id(s, "Dev")], effects: [{ id: id(s, "Kabir"), outcome: "done" }] });
    expect(fill(s, sc.beats[0].caption)).toBe("Riya made Kabir target Dev");
    expect(sc.beats[1]).toMatchObject({ from: [id(s, "Kabir")], to: [id(s, "Dev")], effects: [{ id: id(s, "Dev"), outcome: "died" }] });
    expect(fill(s, sc.beats[1].caption)).toBe("Kabir attacked Dev, forced by the Witch");
  });

  test("an ignite has no target, and its effects name everyone it burned", () => {
    let s = game(["arsonist", "villager", "villager", "villager", "villager", "villager", "villager"]);
    s.players.find((p: any) => p.name === "Riya").fx.doused = true;
    s.players.find((p: any) => p.name === "Kabir").fx.doused = true;
    act(s, "Aman", "ignite");
    s = ended(E.resolveNight(s));
    const b = E.nightScene(s, 1)!.beats[0];
    expect(b).toMatchObject({ kind: "ignite", from: [id(s, "Aman")], to: [] });
    expect(b.effects).toEqual([{ id: id(s, "Aman"), outcome: "done" }, { id: id(s, "Riya"), outcome: "died" }, { id: id(s, "Kabir"), outcome: "died" }]);
    expect(fill(s, b.caption)).toBe("Aman set fire to every doused player");
  });

  test("a Werewolf's rampage shows the player at home surviving and their visiting Doctor dying", () => {
    let s = game(["werewolf", "doctor", "villager", "villager", "villager", "villager", "villager"]);
    s.night = 2; // full moon
    act(s, "Aman", "rampage", "Kabir"); act(s, "Riya", "heal", "Kabir");
    s = ended(E.resolveNight(s));
    const sc = E.nightScene(s, 2)!;
    const rampage: any = sc.beats.find((b: any) => b.kind === "rampage");
    expect(rampage.to).toEqual([id(s, "Kabir")]);
    expect(rampage.effects).toEqual([{ id: id(s, "Kabir"), outcome: "saved" }, { id: id(s, "Riya"), outcome: "died" }]);
    expect(sc.beats.find((b: any) => b.kind === "heal")!.effects).toEqual([{ id: id(s, "Kabir"), outcome: "saved" }]);
    expect(sc.dawn.map((d: any) => fill(s, d.caption))).toEqual(["Riya was mauled by the Werewolf"]);
  });

  test("players who did the same thing to the same player share one beat", () => {
    let s = game(["godfather", "police", "police", "police", "police", "villager", "villager", "villager", "villager", "villager"]);
    for (const cop of ["Riya", "Kabir", "Dev", "Isha"]) act(s, cop, "inv", "Aman");
    s = ended(E.resolveNight(s));
    const beats = E.nightScene(s, 1)!.beats;
    expect(beats).toHaveLength(1);
    expect(beats[0].from).toEqual(["Riya", "Kabir", "Dev", "Isha"].map(n => id(s, n)));
    expect(fill(s, beats[0].caption)).toBe("Riya, Kabir, Dev and 1 other checked Aman");
  });

  test("captions carry ids, never names, even when players have similar names", () => {
    const names = ["Ann", "Ann", "Anna", "Dev", "Isha", "Neha", "Omar"];
    let s = game(["godfather", "doctor", "police", "escort", "villager", "villager", "villager"], names);
    const [ann1, ann2, anna] = s.players.map((p: any) => p.id);
    s.actions.push({ key: "mafia", actor: ann1, ab: "kill", targets: [anna], opts: {} });
    s.actions.push({ key: ann2, actor: ann2, ab: "heal", targets: [anna], opts: {} });
    s.actions.push({ key: anna, actor: anna, ab: "inv", targets: [ann1], opts: {} });
    act(s, "Dev", "block", "Isha");
    s = ended(E.resolveNight(s));
    const sc = E.nightScene(s, 1)!;
    for (const c of captions(sc)) {
      expect(c).not.toMatch(/Ann|Dev|Isha|Neha|Omar/);
      expect(c).toMatch(/\{[^}]+\}/);
    }
    const shorts = sc.seats.map((x: any) => x.short);
    expect(new Set(shorts).size).toBe(shorts.length);
    expect(shorts.slice(0, 3)).toEqual(["Ann 1", "Ann 2", "Anna"]);
  });

  test("a check's caption never carries its answer", () => {
    let s = game(TEN);
    act(s, "Dev", "inv", "Neha");
    s = ended(E.resolveNight(s));
    expect(s.reports[1].messages.some((m: any) => m.to === id(s, "Dev") && m.tag === "result")).toBe(true);
    const b = E.nightScene(s, 1)!.beats[0];
    expect(b.caption).toBe(`{${id(s, "Dev")}} checked {${id(s, "Neha")}}`);
  });

  test("a compact scene keeps every player and beat kind, with shorter captions", () => {
    let s = game(["godfather", "police", "police", "police", "police", "doctor", "villager", "villager", "villager", "villager"]);
    for (const cop of ["Riya", "Kabir", "Dev", "Isha"]) act(s, cop, "inv", "Aman");
    kill(s, "Aman", "Omar"); act(s, "Neha", "heal", "Omar");
    s = ended(E.resolveNight(s));
    const full = E.nightScene(s, 1)!, small = E.compactScene(full);
    expect(small.compact).toBe(true);
    expect(small.seats).toEqual(full.seats);
    expect(small.beats.map((b: any) => b.kind)).toEqual(full.beats.map((b: any) => b.kind));
    expect(small.beats.map((b: any) => b.effects)).toEqual(full.beats.map((b: any) => b.effects));
    expect(fill(s, small.beats.find((b: any) => b.kind === "checkSus")!.caption)).toBe("Riya and 3 others checked Aman");
    expect(JSON.stringify(small).length).toBeLessThan(JSON.stringify(full).length);
  });
});

describe("the night of the game on phones and the TV", () => {
  test("the scene reaches the room only after the game ends", () => {
    let s = game(TEN);
    kill(s, "Aman", "Omar"); act(s, "Riya", "heal", "Omar");
    expect(JSON.stringify(publicView(s))).not.toMatch(/scene/);
    s = E.resolveNight(s);
    expect(JSON.stringify(publicView(s))).not.toMatch(/scene/);
    E.startDay(s);
    expect(JSON.stringify(publicView(s))).not.toMatch(/scene/);
    s = ended(s);
    expect(publicView(s).result.scene).toEqual(E.nightScene(s, 1));
  });

  test("the host's choice plays instead of the best night, unless it can't be picked", () => {
    let s = game(TEN);
    kill(s, "Aman", "Omar");
    s = nextNight(E.resolveNight(s));
    kill(s, "Aman", "Pia");
    s = nextNight(E.resolveNight(s));
    act(s, "Riya", "heal", "Ravi"); // nothing happens on Night 3
    s = ended(E.resolveNight(s));
    expect(publicView(s).result.scene.night).toBe(2);
    s.sceneNight = 1;
    expect(publicView(s).result.scene.night).toBe(1);
    s.sceneNight = 3;
    expect(publicView(s).result.scene.night).toBe(2);
  });

  test("a game with no night of the game sends no scene", () => {
    const s = ended(game(TEN));
    expect(publicView(s).result.scene).toBeNull();
  });

  test("a 20-player game of ten busy nights fits the room with the full scene", () => {
    const names = Array.from({ length: 20 }, (_, i) => "अनन्या" + "क".repeat(16) + String(i).padStart(2, "0"));
    const roles = ["godfather", "mafioso", "framer", "consort", "doctor", "doctor", "police", "police", "investigator", "lookout", "tracker",
      "escort", "bodyguard", "transporter", "watcher", "villager", "villager", "villager", "villager", "villager"];
    let s = game(roles, names);
    const ids = s.players.map((p: any) => p.id);
    const everyone = (n: number) => {
      s.actions.push({ key: "mafia", actor: ids[0], ab: "kill", targets: [ids[15 + (n % 5)]], opts: {} });
      for (let i = 2; i < 15; i++) {
        const ab = E.nightAbilities(s, s.players[i])[0]; if (!ab) continue;
        const t = ab.kind === "transport" ? [ids[16], ids[17]] : [ab.kind === "heal" ? ids[15 + (n % 5)] : ids[(i * 3 + n) % 20 === i ? 0 : (i * 3 + n) % 20]];
        s.actions.push({ key: ids[i], actor: ids[i], ab: ab.id, targets: t, opts: {} });
      }
    };
    for (let n = 1; n <= 10; n++) {
      everyone(n);
      s = E.resolveNight(s);
      if (s.phase === "ended") break;
      E.startDay(s);
      const votes: Record<string, string> = {};
      ids.forEach((v: string, i: number) => { votes[v] = ids[(i + n) % 20]; });
      s.votes.push({ day: n, round: 1, votes, totals: {}, result: { type: "revote", reason: "A tie." } });
      E.endDay(s);
    }
    if (s.phase !== "ended") E.endGame(s);
    const pv = publicView(s);
    expect(Buffer.byteLength(JSON.stringify(pv))).toBeLessThanOrEqual(80_000);
    expect(pv.result.scene).toBeTruthy();
    expect(pv.result.scene.compact).toBeUndefined();
    expect(pv.result.scene.seats).toHaveLength(20);
  });

  test("a 40-player game where everyone visits one player still fits, with its scene", () => {
    const s0: any = E.newGame();
    for (let i = 0; i < 40; i++) E.addPlayer(s0, "अनन्या" + "क".repeat(16) + String(i).padStart(2, "0"));
    const kinds = ["police", "investigator", "lookout", "tracker", "doctor", "escort", "bodyguard", "watcher", "framer", "consort"];
    s0.players.forEach((p: any, i: number) => E.setRole(s0, p, i === 0 ? "godfather" : i === 1 ? "villager" : kinds[i % kinds.length]));
    s0.initialRoles = s0.players.map((p: any) => ({ id: p.id, roleId: p.roleId, team: p.team }));
    s0.config.noKillN1 = false;
    E.startGame(s0);
    let s = s0; const ids = s.players.map((p: any) => p.id);
    s.actions.push({ key: "mafia", actor: ids[0], ab: "kill", targets: [ids[1]], opts: {} });
    for (let i = 2; i < 40; i++) {
      const ab = E.nightAbilities(s, s.players[i])[0];
      if (ab) s.actions.push({ key: ids[i], actor: ids[i], ab: ab.id, targets: [ids[1]], opts: {} });
    }
    s = E.resolveNight(s);
    for (let d = 1; d <= 10; d++) for (let round = 1; round <= 3; round++) {
      const votes: Record<string, string> = {}, totals: Record<string, number> = {};
      ids.forEach((v: string, i: number) => { const t = ids[(i * 7 + d + round) % 40]; votes[v] = t; totals[t] = (totals[t] || 0) + 1; });
      s.votes.push({ day: d, round, votes, totals, result: { type: "revote", reason: "A tie." } });
    }
    E.endGame(s);
    const pv = publicView(s);
    expect(Buffer.byteLength(JSON.stringify(pv))).toBeLessThanOrEqual(80_000);
    expect(pv.result.scene.night).toBe(1);
    expect(pv.result.scene.seats).toHaveLength(40);
  });
});

describe("making room for the scene", () => {
  const bigGame = () => {
    let s = game(["godfather", "police", "police", "police", "police", "doctor", "escort", "villager", "villager", "villager"]);
    for (const cop of ["Riya", "Kabir", "Dev", "Isha"]) act(s, cop, "inv", "Aman");
    kill(s, "Aman", "Pia"); act(s, "Neha", "heal", "Ravi"); act(s, "Omar", "block", "Neha");
    s = ended(E.resolveNight(s));
    return s;
  };
  const size = (x: unknown) => Buffer.byteLength(JSON.stringify(x));
  const full = (s: any) => { const pv = publicView(s); return pv; };

  test("the replay goes before the scene, and a compact scene before the story", () => {
    const s = bigGame();
    const pv = full(s);
    expect(pv.result.replay.length).toBeGreaterThan(0);
    expect(size(E.compactScene(pv.result.scene))).toBeLessThan(size(pv.result.scene));
    const noReplay = structuredClone(pv);
    if (noReplay.result.matrix) { delete noReplay.result.matrix; noReplay.result.matrixOmitted = true; }
    delete noReplay.result.replay; noReplay.result.replayShort = true;
    // room for everything but the replay: the scene stays whole
    let fit: any = fitPublicView(structuredClone(pv), size(noReplay));
    expect(fit.result.replay).toBeUndefined();
    expect(fit.result.scene).toEqual(pv.result.scene);
    expect(fit.result.story).toBeTruthy();
    // less room: the compact scene takes its place, and the story stays
    const compact = { ...noReplay, result: { ...noReplay.result, scene: E.compactScene(pv.result.scene) } };
    fit = fitPublicView(structuredClone(pv), size(compact));
    expect(fit.result.scene).toEqual(E.compactScene(pv.result.scene));
    expect(fit.result.story).toBeTruthy();
    // less still: the story goes, and the compact scene stays
    const noStory = { ...compact, result: { ...compact.result, story: undefined } };
    fit = fitPublicView(structuredClone(pv), size(noStory));
    expect(fit.result.story).toBeUndefined();
    expect(fit.result.scene.compact).toBe(true);
  });
});

describe("making room for a scene of lone actors", () => {
  test("a compact scene that saves nothing is never sent, so the full scene stays until the story has gone", () => {
    let s = game(TEN);
    kill(s, "Aman", "Pia"); act(s, "Riya", "heal", "Ravi"); act(s, "Kabir", "block", "Riya"); act(s, "Dev", "inv", "Aman");
    s = ended(E.resolveNight(s));
    const pv = publicView(s);
    expect(pv.result.scene.beats.every((b: any) => b.from.length === 1)).toBe(true);
    const noReplay = structuredClone(pv);
    if (noReplay.result.matrix) { delete noReplay.result.matrix; noReplay.result.matrixOmitted = true; }
    delete noReplay.result.replay; noReplay.result.replayShort = true;
    const fit: any = fitPublicView(structuredClone(pv), Buffer.byteLength(JSON.stringify(noReplay)) - 1);
    expect(fit.result.story).toBeUndefined();
    expect(fit.result.scene).toEqual(pv.result.scene);
  });
});

describe("the host chooses another night", () => {
  const twoNights = () => {
    let s = game(TEN);
    kill(s, "Aman", "Omar");
    s = nextNight(E.resolveNight(s));
    kill(s, "Aman", "Pia");
    return ended(E.resolveNight(s));
  };

  test("the choice reaches the room and raises the TV's revision once, outside the undo history", () => {
    A.s = twoNights(); A.hist = [];
    const before = replayTvOf(A.s).rev;
    host.chooseSceneNight(1);
    expect(A.s.sceneNight).toBe(1);
    expect(publicView(A.s).result.scene.night).toBe(1);
    const rev = A.s.replayTv!.rev;
    expect(rev).toBeGreaterThan(before);
    host.chooseSceneNight(1); // the night already playing
    expect(A.s.replayTv!.rev).toBe(rev);
    host.chooseSceneNight(2);
    expect(publicView(A.s).result.scene.night).toBe(2);
    expect(A.s.replayTv!.rev).toBeGreaterThan(rev);
    expect(A.hist).toEqual([]);
  });

  test("a night that can't be picked, or a game that hasn't ended, changes nothing", () => {
    A.s = twoNights(); A.hist = [];
    host.chooseSceneNight(3);
    expect(A.s.sceneNight).toBeUndefined();
    expect(A.s.replayTv).toBeUndefined();
    A.s = game(TEN);
    host.chooseSceneNight(1);
    expect(A.s.sceneNight).toBeUndefined();
  });

  test("the choice is saved with the game, so it survives a reload", () => {
    const mem = new Map<string, string>();
    (globalThis as any).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } };
    try {
      A.s = twoNights(); A.hist = [];
      host.chooseSceneNight(1);
      const saved = LS.get<any>(KEY, null);
      expect(saved.s.sceneNight).toBe(1);
      expect(publicView(saved.s).result.scene.night).toBe(1);
    } finally { delete (globalThis as any).localStorage; }
  });

  test("a rematch starts without the choice", () => {
    A.s = twoNights(); A.hist = [];
    host.chooseSceneNight(1);
    expect(E.restartGame(A.s, "same").sceneNight).toBeUndefined();
  });
});

describe("what a scene must get right", () => {
  test("a typed cause of death never reaches the scene, so it can't name anyone", () => {
    let s = game(["godfather", "doctor", "vigilante", "villager", "villager", "villager", "villager", "villager"]);
    E.addCustomRole(s, { name: "Omar's avenger", team: "town", kind: "kill" } as any);
    E.manualKill(s, id(s, "Dev"), "killed by the Mafia with Riya");
    s = nextNight(E.resolveNight(s));
    E.setRole(s, s.players.find((p: any) => p.name === "Isha"), "c_omarsavenger");
    act(s, "Isha", "act", "Neha"); act(s, "Kabir", "shoot", "Omar"); kill(s, "Aman", "Pia");
    s = ended(E.resolveNight(s));
    const n1 = E.nightScene(s, 1)!, n2 = E.nightScene(s, 2)!;
    expect(n1.dawn.map((d: any) => fill(s, d.caption))).toEqual(["Dev died"]);
    expect(n2.dawn.map((d: any) => fill(s, d.caption)).sort()).toEqual(["Neha died", "Omar was killed by the Vigilante", "Pia was killed by the Mafia"]);
    for (const sc of [n1, n2, E.compactScene(n1), E.compactScene(n2)]) {
      const text = JSON.stringify(sc.dawn) + JSON.stringify(sc.beats.map((b: any) => b.caption));
      expect(text).not.toMatch(/Riya|Omar|avenger/i);
    }
  });

  test("a player brought back on a day is alive as the next night begins, whichever came first that day", () => {
    let s = game(TEN);
    kill(s, "Aman", "Pia");
    s = E.resolveNight(s); E.startDay(s);
    E.manualKill(s, id(s, "Riya")); E.manualRevive(s, id(s, "Riya")); // removed by mistake, then brought back
    E.manualRevive(s, id(s, "Pia")); E.manualKill(s, id(s, "Pia")); // brought back, then removed again
    E.endDay(s);
    kill(s, "Aman", "Omar"); act(s, "Riya", "heal", "Omar");
    s = ended(E.resolveNight(s));
    const seat = (sc: any, name: string) => sc.seats.find((x: any) => x.name === name);
    const n2 = E.nightScene(s, 2)!;
    expect(fill(s, n2.beats.find((b: any) => b.kind === "heal")!.caption)).toBe("Riya healed Omar");
    expect(seat(n2, "Riya").alive).toBe(true);
    expect(seat(n2, "Pia").alive).toBe(false);
    // a game saved before the living players were kept at each night falls back on the deaths and the latest revival
    const old = JSON.parse(JSON.stringify(s)); delete old.nightAlive;
    expect(seat(E.nightScene(old, 2), "Riya").alive).toBe(true);
    expect(seat(E.nightScene(old, 2), "Pia").alive).toBe(false);
  });

  test("a compact scene keeps blocked and failed actions apart from the ones that worked", () => {
    let s = game(["godfather", "doctor", "villager", "escort", "villager", "doctor", "police", "villager"]);
    kill(s, "Aman", "Kabir"); act(s, "Riya", "heal", "Kabir"); act(s, "Neha", "heal", "Kabir"); act(s, "Dev", "block", "Riya");
    act(s, "Omar", "inv", "Isha");
    s = ended(E.resolveNight(s));
    const full = E.nightScene(s, 1)!, small = E.compactScene(full);
    const heals = (sc: any) => sc.beats.filter((b: any) => b.kind === "heal").map((b: any) => [fill(s, b.caption), b.effects]);
    expect(heals(full)).toEqual([
      ["Riya tried to heal Kabir, but was blocked", [{ id: id(s, "Kabir"), outcome: "blocked" }]],
      ["Neha healed Kabir", [{ id: id(s, "Kabir"), outcome: "saved" }]],
    ]);
    expect(heals(small)).toEqual(heals(full));
    // a lone actor's caption is already as short as it gets
    full.beats.forEach((b: any, i: number) => { if (b.from.length === 1) expect(small.beats[i].caption).toBe(b.caption); });
  });

  test("a Witch who controls someone with nothing to use, or a later Witch who passed, redirects nothing", () => {
    let s = game(["godfather", "witch", "villager", "villager", "villager", "witch", "villager", "villager", "villager"]);
    act(s, "Riya", "control", "Omar", "Dev"); // Omar is a Villager
    act(s, "Neha", "control", "Isha", "Kabir"); // so is Isha
    kill(s, "Aman", "Kabir");
    s = nextNight(E.resolveNight(s));
    act(s, "Riya", "control", "Neha", "Dev"); // Neha sits after Riya, and passes this night
    kill(s, "Aman", "Isha");
    s = nextNight(E.resolveNight(s));
    kill(s, "Aman", "Pia");
    s = ended(E.resolveNight(s));
    const control = (n: number) => E.nightScene(s, n)!.beats.filter((b: any) => b.kind === "control").map((b: any) => [fill(s, b.caption), b.effects.map((e: any) => e.outcome)]);
    expect(control(1)).toEqual([["Riya controlled Omar, who had nothing to use", ["failed"]], ["Neha controlled Isha, who had nothing to use", ["failed"]]]);
    expect(control(2)).toEqual([["Riya chose Dev as Neha's first target if they used control", ["failed"]]]);
    expect(E.bestNight(s)).toBe(3); // one kill each night, and the controls add nothing
  });

  test("Witches resolve in seat order, whatever order their controls were entered", () => {
    let s = game(["godfather", "witch", "villager", "doctor", "villager", "witch", "villager"]);
    act(s, "Neha", "control", "Dev", "Omar"); // entered first, but Neha sits after Riya
    act(s, "Riya", "control", "Dev", "Kabir");
    s = ended(E.resolveNight(s));
    const sc = E.nightScene(s, 1)!;
    expect(sc.beats.map((b: any) => fill(s, b.caption))).toEqual([
      "Riya made Dev target Kabir", "Neha made Dev target Omar", "Dev healed Omar, forced by the Witch",
    ]);
  });
});

describe("choosing a night after skipping to the end", () => {
  test("a new night plays again on the TV, and a repeat or invalid choice changes nothing", () => {
    let s = game(TEN);
    kill(s, "Aman", "Omar");
    s = nextNight(E.resolveNight(s));
    kill(s, "Aman", "Pia");
    A.s = ended(E.resolveNight(s)); A.hist = [];
    host.replayTvPlay(false); host.replayTvSkip();
    expect(replayTvOf(A.s)).toMatchObject({ playing: false, done: true });
    const rev = A.s.replayTv!.rev;
    host.chooseSceneNight(1);
    expect(replayTvOf(A.s)).toMatchObject({ playing: true, done: false });
    expect(A.s.replayTv!.rev).toBeGreaterThan(rev);
    host.replayTvSkip();
    const after = { ...A.s.replayTv! };
    host.chooseSceneNight(1); host.chooseSceneNight(5);
    expect(A.s.replayTv).toEqual(after);
  });
});
