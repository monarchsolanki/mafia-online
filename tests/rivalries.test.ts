import { expect, test } from "vitest";
import E from "@/lib/engine/engine";
import { resultOf, type GameResult } from "@/lib/client/results";
import { rivalries, endRivalry } from "@/lib/client/rivalries";
import { playerView, publicView } from "@/lib/client/online";
import { memoryStore } from "@/lib/server/store";
import { saveItem, listItems } from "@/lib/server/library";

function game(names = ["Aman", "Riya", "Kabir", "Dev", "Isha"]) {
  const s = E.newGame();
  for (const name of names) E.addPlayer(s, name);
  s.players.forEach((p,i) => E.setRole(s, p, i === 0 ? "mafia" : "villager"));
  E.startGame(s);
  return s;
}
function finish(s: ReturnType<typeof game>) {
  E.endGame(s, { status: "over", faction: "town", reason: "Town won",
    winners: s.players.slice(1).map(p => ({ id: p.id, why: "Town" })) });
  return resultOf(s)!;
}
const old: GameResult = { faction: "town", players: [
  [" Riya ", "doctor", 1, 1], ["AMAN","police",1,0], ["Dev","survivor",1,1],
] };

test("older games count for duos and shared games, never as zero-event samples", () => {
  const s = game(["Aman", "Riya", "New"]);
  const [a,b] = s.players.map(p => p.id);
  s.votes.push({ votes: { [a]:b } });
  const rows = rivalries([{result:finish(s)}, {result:old}, {}]);
  expect(rows.map(r => [r.kind,r.count,r.games])).toEqual([["together",2,2],["duo",1,2],["votes",1,1]]);
  expect(rows[1].text).toContain("Aman");
  expect(rows[1].text).toContain("Riya");
  expect(rows[2].text).toContain("1 game");
});

test("count each hostile ballot, including trials and retained phone votes, but no execution kills", () => {
  const s = game();
  const [a,b,c,d] = s.players.map(p => p.id);
  s.votes.push({votes:{[a]:b,[b]:"skip"}}, {trial:b,votes:{[a]:"guilty",[c]:"innocent"}},
    {result:{target:b},votes:{[a]:"guilty"}}, {votes:{}});
  Object.assign(s, {deaths:[{id:b,killers:[a],execution:true}, {id:c,killers:[a,a,d,c]}, {id:d,killers:[]}]});
  const result = finish(s);
  expect(result.votesAgainst).toEqual([[0,1,3]]);
  expect(result.eliminations).toEqual([[0,2,1],[3,2,1]]);
  expect(rivalries([{result}]).find(r => r.kind === "votes")?.text).toContain("Aman voted against Riya 3 times");
  expect(playerView(s, s.players[0])).not.toHaveProperty("votesAgainst");
  expect(publicView(s).result).not.toHaveProperty("votesAgainst");
  expect(publicView(s).result).not.toHaveProperty("eliminations");
});

test("duplicate names are ambiguous, and the end line only mentions the current table", () => {
  const s = game(["Aman"," AMAN ","Riya","Lia"]);
  const result = finish(s);
  result.votesAgainst = [[0,2,10],[2,3,2]];
  const rows = rivalries([{result}]);
  expect(rows.every(r => !/aman/i.test(r.text))).toBe(true);
  expect(endRivalry(s, [{id:s.id,result}, {id:"other",result:old}])).toContain("Riya voted against Lia 2 times in 1 game");
  expect(rivalries([{result:old}], ["New","Riya"])).toEqual([]);
});

test("current game counts once even when already saved, and forced or live games get no line", () => {
  const s = game();
  expect(resultOf(s)).toBeUndefined();
  expect(endRivalry(s, [{id:"old", result:old}])).toBeUndefined();
  const result = finish(s);
  expect(endRivalry(s, [{id:s.id,result}])).toContain("1 game");
  s.result!.forced = true;
  expect(resultOf(s)).toBeUndefined();
  expect(endRivalry(s, [{id:"old",result:old}])).toBeUndefined();
});

test("winning teammates reflect conversions, not an independent who also won", () => {
  const s = game(["A","B","C"]);
  s.players[0].team = "cult";
  s.players[1].team = "cult";
  s.players[2].team = "neutral";
  E.endGame(s, {status:"over", faction:"cult", winners:s.players.map(p => ({id:p.id,why:"won"}))});
  expect(resultOf(s)?.winningTeam).toEqual([0,1]);
});

test("30-player results with all 870 vote pairs fit the host library and round trip", async () => {
  const s = game(Array.from({length:30}, (_,i) => "Player " + i));
  for (let offset = 1; offset < 30; offset++) {
    s.votes.push({votes:Object.fromEntries(s.players.map((p,i) => [p.id, s.players[(i+offset)%30].id]))});
  }
  const result = finish(s);
  expect(result.votesAgainst).toHaveLength(870);
  const store = memoryStore(), host = {id:"test",username:"test",displayName:"Test"};
  await saveItem(store,host,{kind:"game",name:"Long game",meta:{result},data:s});
  expect((await listItems(store,host))[0].meta.result).toEqual(result);
  await expect(saveItem(store,host,{kind:"group",name:"Large",meta:{junk:"x".repeat(4000)}})).rejects.toMatchObject({status:413});
  await expect(saveItem(store,host,{kind:"game",name:"Huge",meta:{junk:"x".repeat(16000)}})).rejects.toMatchObject({status:413});
});
