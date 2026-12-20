// After a player sends a night choice, their phone shows what it sent until the room next updates. That line must
// match what the room stores, so a Mafia kill never reads as "no action" and tempts the player to send it again.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect } from "vitest";
import E from "@/lib/engine/engine";
import { playerView, publicView, nightKeyOf } from "@/lib/client/online";
import { sentChoice, sentStatus } from "@/lib/client/sentChoice";
import { handleRoom } from "@/lib/server/rooms";
import { memoryStore } from "@/lib/server/store";

async function room() {
  const roles = ["godfather", "mafia", "doctor", "police", "villager", "villager"];
  const s: any = E.newGame();
  ["Rahul", "Priya", "Kabir", "Dev", "Isha", "Neha"].forEach(n => E.addPlayer(s, n));
  s.players.forEach((p: any, i: number) => E.setRole(s, p, roles[i]));
  s.setup.pool = {}; roles.forEach(r => { s.setup.pool[r] = (s.setup.pool[r] || 0) + 1; }); s.setup.dealt = true;
  s.initialRoles = s.players.map((p: any) => ({ id: p.id, roleId: p.roleId, team: p.team }));
  Object.assign(s.config, { phoneActions: "all", mafiaChat: "night" });
  E.startGame(s);
  const by = (n: string) => s.players.find((p: any) => p.name === n);
  const store = memoryStore();
  const call = (method: string, q: any, b?: any) => handleRoom(store, method, q || {}, b || {});
  const { code, hostSecret } = await call("POST", { action: "create" });
  const views: Record<string, any> = {}; for (const p of s.players) views[p.id] = playerView(s, p);
  await call("POST", { action: "sync" }, { code, hostSecret, version: Date.now(), seats: s.players.map((p: any) => ({ id: p.id, name: p.name })), views, publicView: publicView(s) });
  const tok: Record<string, string> = {};
  for (const n of ["Priya", "Kabir"]) tok[n] = (await call("POST", { action: "claim" }, { code, seatId: by(n).id })).token;
  const key = nightKeyOf(s);
  // Send a choice the way the phone does, then compare the phone's own record with the room's after a reload.
  async function send(n: string, stepKey: string, body: Record<string, any>) {
    const step = playerView(s, by(n)).night.steps.find((x: any) => x.key === stepKey);
    await call("POST", { action: "act" }, Object.assign({ code, seat: by(n).id, token: tok[n], nightKey: key, stepKey }, body));
    const mine = sentChoice(step, body, "now");
    const { sent } = await call("GET", { action: "view", code, seat: by(n).id, token: tok[n] });
    return { mine, stored: sent[stepKey] };
  }
  return { by, send };
}

describe("a sent night choice on the player's phone", () => {
  test("a Mafia kill reads as sent, not as no action, before and after the room updates", async () => {
    const { by, send } = await room();
    const { mine, stored } = await send("Priya", "mafia", { targets: [by("Kabir").id], opts: { carrier: by("Priya").id, strong: false } });
    expect(mine.ab).toBe(stored.ab);
    expect(sentStatus(mine)).toBe("Sent. Waiting for the Game Master.");
    expect(sentStatus(stored)).toBe("Sent. Waiting for the Game Master.");
  });

  test("an ability keeps its id, and passing reads as no action", async () => {
    const { by, send } = await room();
    const heal = await send("Kabir", by("Kabir").id, { ab: "heal", targets: [by("Dev").id] });
    expect(heal.mine).toMatchObject({ ab: heal.stored.ab, targets: heal.stored.targets });
    expect(sentStatus(heal.mine)).toBe("Sent. Waiting for the Game Master.");
    const pass = await send("Priya", "mafia", { pass: true });
    expect(pass.mine.ab).toBe(pass.stored.ab);
    expect(sentStatus(pass.mine)).toBe("Sent: no action tonight.");
  });
});
