import E, { type Game, type WillKey } from "@/lib/engine/engine";

type Context = { game: Game; room: string };
type Review = { key: WillKey; body: string };
type Request = Context & { key: WillKey; review: Review | null };

function pending(game: Game, key: WillKey) {
  return E.pendingWills(game).some(k => k.game === key.game && k.seat === key.seat && k.life === key.life);
}

// Called with a death from a successful announcement sync. Keep one private reply
// in memory, outside the game and its undo history. Undo replaces the game object.
export function createWillReader(context: () => Context | null) {
  let active: Request | null = null;
  function syncContext() {
    const now = context();
    if (active && (active.game !== now?.game || active.room !== now.room || !pending(now.game, active.key))) active = null;
    return now;
  }
  function current() {
    syncContext();
    return active?.review ?? null;
  }

  async function read(key: WillKey, fetchWill: (key: WillKey) => Promise<{ body?: unknown }>) {
    const now = syncContext();
    if (!now || active || !pending(now.game, key)) return "skipped";
    const request: Request = { ...now, key, review: null };
    active = request;
    try {
      const { body } = await fetchWill(key);
      syncContext();
      if (active !== request) return "skipped";
      if (body !== null && (typeof body !== "string" || [...body].length > E.WILL_LIMIT)) throw Error("Couldn’t read the will. Try again.");
      if (!body?.trim()) {
        // An explicit empty answer is final. A failed request must stay pending.
        E.decideWill(now.game, key, null);
        return "empty";
      }
      request.review = { key, body };
      return "ready";
    } catch (error) {
      syncContext();
      if (active !== request) return "skipped";
      throw error;
    } finally {
      if (active === request && !request.review) active = null;
    }
  }

  function decide(key: WillKey, body: string | null) {
    const review = current();
    if (!active || !review || review.key !== key || (body !== null && body !== review.body)) return false;
    const done = E.decideWill(active.game, key, body);
    active = null;
    return done;
  }

  return { read, current, decide, clear(seat?: string) { if (!seat || active?.key.seat === seat) active = null; } };
}
