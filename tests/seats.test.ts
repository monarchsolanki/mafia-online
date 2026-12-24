// The seating map: the order of the player list is the order round the table. The Game Master can change it in setup,
// by a swap or by "Move up", and every player keeps who they are. Once the game starts the seats are fixed, because the
// pass-around reveal and the Nosy Neighbour's answers go by them. A loaded group can save its new seats.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import Engine from "@/lib/engine/engine";
import { A, autoPool, undo } from "@/lib/client/store";
import { Online, publicView } from "@/lib/client/online";
import { Cloud } from "@/lib/client/cloud";
import * as act from "@/lib/client/actions";
import { memoryStore } from "@/lib/server/store";
import { handleRoom } from "@/lib/server/rooms";
import { tvSeatsOf } from "@/components/stage/TvSeats";
import { SeatKey } from "@/components/gm/Players";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const E: any = Engine;
const NAMES = ["Asha", "Dev", "Riya", "Kabir", "Isha", "Neha"];
const names = () => A.s.players.map(p => p.name);
const P = (n: string) => A.s.players.find(p => p.name === n)!;

function setup() {
  A.s = E.newGame(); NAMES.forEach(n => E.addPlayer(A.s, n)); A.s.setup.targetN = NAMES.length; autoPool(A.s);
  A.hist = []; A.ui.sheet = null; A.ui.overlay = null; A.groups = []; Cloud.host = null;
}
beforeEach(setup);
afterEach(() => { vi.restoreAllMocks(); Online.room = null; });

describe("swapping seats in setup", () => {
  test("a swap is one undo step and every player keeps their id and role", () => {
    act.deal();
    expect(A.s.players.every(p => p.roleId)).toBe(true);
    const before = Object.fromEntries(A.s.players.map(p => [p.id, JSON.stringify(p)]));
    const steps = A.hist.length;
    expect(act.swapSeats(P("Dev").id, P("Isha").id)).toBe(true);
    expect(names()).toEqual(["Asha", "Isha", "Riya", "Kabir", "Dev", "Neha"]);
    for (const p of A.s.players) expect(JSON.stringify(p)).toBe(before[p.id]);
    expect(A.hist.length).toBe(steps + 1);
    undo();
    expect(names()).toEqual(NAMES);
  });
  test("swapping a seat with itself, or with a player who isn't there, changes nothing", () => {
    expect(act.swapSeats(P("Dev").id, P("Dev").id)).toBe(false);
    expect(act.swapSeats(P("Dev").id, "nobody")).toBe(false);
    expect(names()).toEqual(NAMES); expect(A.hist.length).toBe(0);
  });
  test("the TV's order and the Nosy Neighbour's neighbours follow a move made in setup", () => {
    act.swapSeats(P("Asha").id, P("Kabir").id);
    act.movePlayer(P("Neha").id, -1);
    const order = ["Kabir", "Dev", "Riya", "Asha", "Neha", "Isha"];
    expect(names()).toEqual(order);
    expect(publicView(A.s).players.map((p: any) => p.name)).toEqual(order);
    // Riya listens through the walls: her neighbours are now Dev and Asha.
    const roles = { Riya: "neighbour", Isha: "godfather" } as Record<string, string>;
    for (const p of A.s.players) E.setRole(A.s, p, roles[p.name] || "villager");
    E.startGame(A.s);
    E.setAction(A.s, { key: E.nightSteps(A.s).find((st: any) => st.roleId === "neighbour").key, actor: P("Riya").id, ab: "listen", targets: [], opts: {} });
    const night = A.s.night; const s = E.resolveNight(A.s);
    const heard = s.reports[night].messages.filter((m: any) => m.to === P("Riya").id).map((m: any) => m.text).join(" ");
    expect(heard).toContain("Of your neighbours Dev and Asha");
  });
  test("a phone that joined keeps its player after a swap", async () => {
    act.deal();
    const store = memoryStore();
    const post = (action: string, body = {}) => handleRoom(store, "POST", { action }, body);
    const { code, hostSecret } = await post("create");
    vi.spyOn(Online, "api").mockImplementation(post);
    Online.room = { code, hostSecret }; Online.cfg = { features: {} }; Online.lastSent = ""; Online.err = ""; Online.applied = {};
    await Online.push(true);
    const riya = P("Riya").id; const card = JSON.stringify(E.playerCard(A.s, riya));
    const { token } = await post("claim", { code, seatId: riya });
    act.swapSeats(riya, P("Asha").id);
    await Online.push(true);
    const view: any = await handleRoom(store, "GET", { action: "view", code, seat: riya, token }, {});
    expect(view.view.name).toBe("Riya");
    expect(JSON.stringify(view.view.card)).toBe(card);
    expect(view.view.card).toBeTruthy();
    const seats: any = await handleRoom(store, "GET", { action: "seats", code }, {});
    expect(seats.seats.find((x: any) => x.id === riya)).toMatchObject({ name: "Riya", claimed: true });
    // the TV's lobby lists the seats in the new order, with Riya still joined
    const stage: any = await handleRoom(store, "GET", { action: "stage", code }, {});
    expect(stage.seats.map((x: any) => x.name)).toEqual(["Riya", "Dev", "Asha", "Kabir", "Isha", "Neha"]);
    expect(stage.seats.find((x: any) => x.id === riya).joined).toBe(true);
    // Continue with the same players keeps the deal, and Riya's phone keeps her card after the next sync
    act.playersContinue();
    expect(A.s.setup.dealt).toBe(true);
    expect(A.s.players.every(p => p.roleId)).toBe(true);
    await Online.push(true);
    const after: any = await handleRoom(store, "GET", { action: "view", code, seat: riya, token }, {});
    expect(JSON.stringify(after.view.card)).toBe(card);
  });
  test("Continue after a swap keeps the deal, and the pass-around goes in the new seat order", () => {
    act.deal();
    const roles = A.s.players.map(p => [p.id, p.roleId]);
    act.swapSeats(P("Dev").id, P("Isha").id);
    act.playersContinue();
    expect(A.s.setup.dealt).toBe(true);
    expect(roles.every(([id, r]) => A.s.players.find(p => p.id === id)!.roleId === r)).toBe(true);
    act.revealAll();
    expect((A.ui.overlay as any).queue.map((id: string) => A.s.players.find(p => p.id === id)!.name)).toEqual(["Asha", "Isha", "Riya", "Kabir", "Dev", "Neha"]);
  });
  test("Continue that adds seats still deals again", () => {
    act.deal();
    act.targetSet(8);
    act.playersContinue();
    expect(A.s.players.length).toBe(8);
    expect(A.s.setup.dealt).toBe(false);
    expect(A.s.players.every(p => !p.roleId)).toBe(true);
  });
});

describe("the seats are fixed once the game starts", () => {
  test("neither a swap nor Move up changes the order after setup", () => {
    for (const p of A.s.players) E.setRole(A.s, p, p.name === "Isha" ? "godfather" : "villager");
    E.startGame(A.s);
    const steps = A.hist.length;
    expect(act.swapSeats(P("Dev").id, P("Isha").id)).toBe(false);
    act.movePlayer(P("Dev").id, -1);
    expect(names()).toEqual(NAMES);
    expect(A.hist.length).toBe(steps);
    expect(A.ui.toast).toBe("Seats can only change before the game starts.");
  });
});

describe("saving the seats of a group", () => {
  const group = { id: "g1", name: "Friday table", players: NAMES.slice() };
  test("loading a group brings its seats back", () => {
    A.groups = [{ ...group, players: ["Neha", "Asha", "Dev", "Riya", "Kabir", "Isha"] }];
    act.loadGroup(0);
    expect(names()).toEqual(["Neha", "Asha", "Dev", "Riya", "Kabir", "Isha"]);
  });
  test("Save seats is offered only when the loaded group's players have moved, and changes only their order", async () => {
    A.groups = [{ ...group }, { id: "g2", name: "Other", players: ["Ana", "Bo"] }];
    act.loadGroup(0);
    expect(act.seatsToSave()).toBe(null);
    act.swapSeats(P("Asha").id, P("Neha").id);
    expect(act.seatsToSave()?.id).toBe("g1");
    await act.saveSeats();
    const g = A.groups.find(x => x.id === "g1")!;
    expect(g).toMatchObject({ id: "g1", name: "Friday table", players: ["Neha", "Dev", "Riya", "Kabir", "Isha", "Asha"] });
    expect(A.groups.length).toBe(2);
    expect(A.groups.find(x => x.id === "g2")).toEqual({ id: "g2", name: "Other", players: ["Ana", "Bo"] });
    expect(act.seatsToSave()).toBe(null);
  });
  test("Save seats isn't offered once a name changes, or for players that weren't loaded", () => {
    A.groups = [{ ...group }];
    expect(act.seatsToSave()).toBe(null); // typed in, not loaded
    act.loadGroup(0);
    act.swapSeats(P("Asha").id, P("Neha").id);
    act.renamePlayer(P("Dev").id, "Devika");
    expect(act.seatsToSave()).toBe(null);
  });
  test("Save these names still makes a new group", () => {
    A.groups = [{ ...group }];
    act.loadGroup(0);
    act.swapSeats(P("Asha").id, P("Neha").id);
    act.saveGroup();
    expect(A.groups.length).toBe(2);
    expect(A.groups.find(x => x.id === "g1")!.players).toEqual(NAMES);
  });
  test("a group saved before seats loads exactly as before", () => {
    const old = { id: "g0", name: "Old", players: ["Ana", "Bo", "Cy", "Di"] };
    A.groups = [JSON.parse(JSON.stringify(old))];
    act.loadGroup(0);
    expect(names()).toEqual(old.players);
    expect(A.groups[0]).toEqual(old);
  });
});

describe("what the TV gets", () => {
  test("a swap adds no field to the TV's view", () => {
    const keys = (pv: any) => JSON.stringify([Object.keys(pv).sort(), pv.players.map((p: any) => Object.keys(p).sort())]);
    const before = keys(publicView(A.s));
    act.swapSeats(P("Dev").id, P("Isha").id);
    expect(keys(publicView(A.s))).toBe(before);
  });
});

describe("the TV's seats", () => {
  const ps = [
    { id: "a", name: "Asha", alive: false, role: "Villager" }, // announced death
    { id: "b", name: "Dev", alive: true, role: "Godfather" }, // exposed by the Accuser
    { id: "c", name: "Riya", alive: true, role: null },
  ];
  test("at night every seat shows only its name", () => {
    expect(tvSeatsOf({ phase: "night", players: ps }, ps)).toEqual([{ id: "a", name: "Asha" }, { id: "b", name: "Dev" }, { id: "c", name: "Riya" }]);
  });
  test("by day the out seats and announced roles show again", () => {
    const day = tvSeatsOf({ phase: "day", players: ps, vote: { trial: { id: "c" } } }, ps);
    expect(day[0]).toMatchObject({ out: true, role: "Villager" });
    expect(day[1]).toMatchObject({ out: false, role: "Godfather" });
    expect(day[2]).toMatchObject({ lit: true });
  });
});

describe("markers on the Game Master's seats", () => {
  test("a doused player shows in the key under the table, by seat number", () => {
    for (const p of A.s.players) E.setRole(A.s, p, p.name === "Isha" ? "godfather" : "villager");
    E.startGame(A.s);
    P("Riya").fx.doused = true;
    const html = renderToStaticMarkup(createElement(SeatKey));
    expect(html).toContain("Riya");
    expect(html).toContain("Doused");
    expect(html).toContain(">3<");
    expect(html).not.toContain("Asha");
  });
  test("with no markers there is no key", () => {
    expect(renderToStaticMarkup(createElement(SeatKey))).toBe("");
  });
});
