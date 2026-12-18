import { expect, test } from "vitest";
import E from "@/lib/engine/engine";
import { publicView } from "@/lib/client/online";

function finished() {
  const s = E.newGame();
  for (const name of ["Amy", "Bob", "Cal", "Dee", "Eli"]) E.addPlayer(s, name);
  s.setup.pool = { mafia: 1, villager: 4 };
  Object.assign(s.players[0], { roleId: "mafia", lock: true });
  E.assignRoles(s);
  E.endGame(s, { status: "over", faction: "town", reason: "Town won", winners: [] });
  return s;
}
test("no early awards, unfinished games or forced endings", () => {
  const s = finished();
  expect(publicView(s).result.awards).toEqual(E.awards(s));
  s.phase = "day";
  expect(publicView(s).result).toBeUndefined();
  expect(E.awards(s)).toEqual([]);
  s.phase = "ended";
  s.result!.forced = true;
  expect(E.awards(s)).toEqual([]);
  s.result = null;
  expect(E.awards(s)).toEqual([]);
});

test("show of hands does not count toward ballot awards", () => {
  const s = finished();
  for (let i = 0; i < 3; i++) s.votes.push({ votes: {} });
  expect(E.awards(s).map(a => a.title)).toEqual(["MVP"]);
  expect(E.awards(s)[0].names).toEqual([E.stats(s).mvp!.name]);
});

test("saves count attacks, but only helping others earns Lifesaver", () => {
  const s = finished();
  const [a,b] = s.players.map(p => p.id);
  Object.assign(s.reports, { 1: { visits: [], messages: [], saves: [{target:a,by:a}] } });
  expect(E.awards(s).map(x => x.title)).toEqual(["MVP", "Lucky survivor"]);
  s.reports[1].saves.push({target:a,by:b,how:"heal",cause:"attack"});
  expect(E.awards(s).slice(1)).toMatchObject([{names:["Amy"],why:"survived 2 attacks"},{title:"Lifesaver",names:["Bob"]}]);
});

test("older games without roleNews, ghost ballots, trial acquittals, skips and thresholds", () => {
  const s = finished();
  const [a,b,c,d,e] = s.players.map(p => p.id);
  delete s.roleNews;
  s.players[1].alive = false;
  s.votes.push({ votes: { [b]: a, [c]: d } });
  expect(E.awards(s)).toHaveLength(1);
  s.votes.push({ trial:a, votes: { [b]:"guilty", [c]:"innocent" } });
  expect(E.awards(s).slice(1)).toMatchObject([{title:"Sharp eye",ids:[b]},{title:"Untouchable",ids:[c,e]}]);
  s.votes.push({ votes: { [a]:d, [c]:d, [e]:"skip" } });
  expect(E.awards(s).map(x => x.title)).toEqual(["MVP","Sharp eye","Public enemy","Untouchable"]);
  s.votes.push({ votes: { [c]:d, [e]:c } });
  expect(E.awards(s).at(-1)).toMatchObject({title:"Barking up the wrong tree",ids:[c]});
});

test("omit four-way ties, keep three-way ties", () => {
  const s = finished();
  const [a,b,c] = s.players.map(p => p.id);
  s.votes.push({votes:{[b]:a}}, {votes:{[c]:a}});
  expect(E.awards(s).some(x => x.title === "Untouchable")).toBe(false);
  s.votes.push({votes:{[b]:c}});
  expect(E.awards(s).find(x => x.title === "Untouchable")?.names).toEqual(["Bob","Dee","Eli"]);
});

test("show-of-hands verdict retains guilty phone ballots and uses both teams on the day", () => {
  const s = finished();
  const [,b,c,d] = s.players.map(p => p.id);
  s.players[2].team = "cult";
  s.players[3].team = "vampire";
  Object.assign(s, { roleNews: [
    { ph: "N2", pid: c, fromTeam: "town" },
    { ph: "N3", pid: d, fromTeam: "town" },
  ] });
  for (const day of [1,2,3]) s.votes.push({ day, result: { target: c }, votes: { [b]: "guilty", [d]: "guilty" } });
  expect(E.awards(s).find(x => x.title === "Sharp eye")).toMatchObject({ ids: [b], why: "2 votes against the killer side" });
  expect(E.awards(s).find(x => x.title === "Public enemy")?.ids).toEqual([c]);
});

test("pass awards to the next eligible player, cap at five and allow MVP twice", () => {
  const s = finished();
  const [a,b,c,d,e] = s.players.map(p => p.id);
  Object.assign(s.reports, { 1: { visits: [], messages: [], saves: [
    {target:b,by:c}, {target:b,by:c}, {target:d,by:b}, {target:e,by:b}, {target:a,by:b},
  ] } });
  for (let i = 0; i < 3; i++) s.votes.push({ day:1, votes: { [b]:a, [d]:a, [e]:c } });
  expect(E.awards(s).map(x => [x.title, x.ids])).toEqual([
    ["MVP",[b]], ["Lucky survivor",[b]], ["Lifesaver",[c]], ["Sharp eye",[d]], ["Public enemy",[a]],
  ]);
});

test("MVP explains the scoring actions without counting execution ballots as kills", () => {
  const s = finished();
  const [a,b] = s.players.map(p => p.id);
  expect(E.awards(s)[0].why).toBe("survived to the end");
  Object.assign(s.reports, { 1: { visits: [], messages: Array(3).fill({ to: b, tag: "result" }), saves: [] } });
  expect(E.awards(s)[0].why).toBe("3 checks");
  Object.assign(s, { deaths: [
    { killers: [a] }, { killers: [a] }, { killers: [a], execution: true },
  ] });
  s.reports[1].saves.push({ target: b, by: a, how: "heal", cause: "attack" });
  expect(E.awards(s)[0].why).toBe("2 kills, 1 save");
  expect(publicView(s).result.awards[0].why).toBe("2 kills, 1 save");
});
