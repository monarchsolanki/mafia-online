// Run the same contract in memory and through the REST adapter.
import { expect, test, vi } from "vitest";
import type { Store } from "@/lib/server/store";
import { handleRoom } from "@/lib/server/rooms";

export function willRoomSuite(label: string, makeStore: () => Store) {
  async function setup() {
    const store = makeStore();
    const post = (action: string, b: object) => handleRoom(store, "POST", { action }, b);
    const get = (action: string, q: Record<string, string>) => handleRoom(store, "GET", { action, ...q }, {});
    const host = await post("create", {});
    const { code } = host;
    const seat = "isha";
    const sync = (state: "alive" | "announced" | "cleaned" | "off" | "removed" = "alive", life = 0, game = "g1") => {
      const alive = state === "alive" || state === "off";
      const will = state === "alive" ? { game, life, open: true, max: 300 } : undefined;
      const seats = [{ id: "omar", name: "Omar" }];
      if (state !== "removed") seats.push({ id: seat, name: "Isha" });
      return post("sync", {
        ...host, seats, views: { isha: { game, alive, will }, omar: { game, alive: true } },
        publicView: { phase: "day", game, players: seats.map(p => ({ ...p, alive: p.id === seat ? alive : true })) },
        willDeaths: state === "announced" ? [{ game, seat, life }] : [],
      });
    };
    await sync();
    const claim = () => post("claim", { code, seatId: seat });
    const { token, pin } = await claim();
    const view = (t = token) => get("view", { code, seat, token: t });
    const read = (extra = {}) => post("readWill", { ...host, game: "g1", seat, life: 0, ...extra });
    const save = (body: string, rev = 1, extra = {}) => post("will", { code, seat, token, game: "g1", life: 0, body, rev, ...extra });
    const reset = () => post("resetSeat", { ...host, seatId: seat });
    return { store, post, get, host, code, seat, pin, token, sync, claim, view, read, save, reset };
  }
  test(label + ": wills belong to one seat, game and life. Only an announced death permits a host read", async () => {
    const r = await setup();
    const body = "  रात\n" + "🎭".repeat(294);
    expect([...body]).toHaveLength(300);
    expect((await r.view()).will).toEqual({ saved: null, closed: false });
    await expect(r.save(body, 1, { token: "wrong" })).rejects.toMatchObject({ status: 403 });
    for (const extra of [{ game: "g2" }, { life: 1 }]) await expect(r.save(body, 1, extra)).rejects.toMatchObject({ status: 409 });
    for (const extra of [{ rev: 0 }, { rev: 1.2 }, { body: 4 }, { body: body + "日" }]) await expect(r.save(body, 1, extra)).rejects.toMatchObject({ status: 400 });
    expect(await r.save(body, 2)).toEqual({ ok: true, rev: 2 });
    expect(await r.save(body, 2)).toEqual({ ok: true, rev: 2 });
    for (const rev of [1, 2]) await expect(r.save("late", rev)).rejects.toMatchObject({ status: 409 });
    expect((await r.view()).will.saved).toEqual({ rev: 2, body });
    const other = await r.post("claim", { code: r.code, seatId: "omar" });
    const spy = vi.spyOn(r.store, "getWill");
    await expect(r.read()).rejects.toMatchObject({ status: 403 });
    await r.sync("cleaned");
    await expect(r.read()).rejects.toMatchObject({ status: 403 });
    expect(spy).not.toHaveBeenCalled();
    await r.sync("announced");
    await expect(r.read({ hostSecret: "wrong" })).rejects.toMatchObject({ status: 403 });
    await expect(r.read({ life: 1 })).rejects.toMatchObject({ status: 403 });
    await expect(r.read({ game: "other" })).rejects.toMatchObject({ status: 403 });
    await expect(r.save("too late", 3)).rejects.toMatchObject({ status: 403 });
    expect(await r.read()).toEqual({ body });
    const outputs = [await r.view(), await r.get("view", { code: r.code, seat: "omar", token: other.token }),
      await r.get("stage", { code: r.code }), await r.post("status", r.host)];
    for (const output of outputs) expect(JSON.stringify(output)).not.toMatch(/🎭|_willLife|willDeaths/);
    await r.sync("alive"); // undo
    expect((await r.view()).will.saved).toEqual({ rev: 2, body });
    await r.save("", 3);
    expect((await r.view()).will.saved).toEqual({ rev: 3, body: "" });
    await r.sync("alive", 1);
    expect((await r.view()).will.saved).toBeNull();
    await r.save("New life", 1, { life: 1 });
    await r.sync("announced", 1);
    expect(await r.read({ life: 1 })).toEqual({ body: "New life" });
    await expect(r.read()).rejects.toMatchObject({ status: 403 });
    await r.sync("alive", 0, "rematch");
    expect((await r.view()).will.saved).toBeNull();
  });

  test(label + ": a PIN rejoin keeps the will, reset, removal and room close clear it", async () => {
    const r = await setup();
    await r.save("One");
    const moved = await r.post("rejoin", { code: r.code, seatId: r.seat, pin: r.pin });
    expect((await r.view(moved.token)).will.saved.body).toBe("One");
    await expect(r.view()).rejects.toMatchObject({ status: 403 });
    await r.reset();
    const next = await r.claim();
    expect((await r.view(next.token)).will.saved).toBeNull();
    await r.save("Two", 1, { token: next.token });
    await r.sync("removed");
    expect(await r.store.getWill(r.code, "g1", r.seat, 0)).toBeNull();
    await r.sync();
    await r.save("Three", 1, { token: (await r.claim()).token });
    await r.post("close", r.host);
    expect(await r.store.getWill(r.code, "g1", r.seat, 0)).toBeNull();
  });

  test(label + ": recheck eligibility at write time and after delayed private reads", async () => {
    const r = await setup();
    const original = r.store.saveWill.bind(r.store);
    r.store.saveWill = async (...args) => { await r.sync("announced"); return original(...args); };
    await expect(r.save("late")).rejects.toMatchObject({ status: 409 });
    expect(await r.read()).toEqual({ body: null });
    await r.sync();
    r.store.saveWill = original;
    await r.save("First");
    const get = r.store.getWill.bind(r.store);
    let replacement = "";
    r.store.getWill = async (...args) => {
      await r.reset();
      replacement = (await r.claim()).token;
      await r.save("Private", 1, { token: replacement });
      return get(...args);
    };
    await expect(r.view()).rejects.toMatchObject({ status: 403 });
    await r.sync("announced");
    r.store.getWill = async (...args) => { await r.sync("alive"); return get(...args); };
    await expect(r.read()).rejects.toMatchObject({ status: 403 });
    r.store.getWill = async () => { throw Error("temporary"); };
    expect((await r.view(replacement)).will).toEqual({ failed: true });
  });
}
