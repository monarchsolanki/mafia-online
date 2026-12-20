import type { WillView } from "@/lib/engine/engine";

export interface SavedWill { rev: number; body: string }
export type WillRead = { saved: SavedWill | null; closed?: boolean } | { failed: true };
export type WillEdit = SavedWill & Pick<WillView, "game" | "life">;

interface Draft extends SavedWill {
  state: "loading" | "ready" | "pending" | "retry" | "checking" | "conflict" | "blocked";
  other?: SavedWill;
}

type Change =
  | { type: "edit"; body: string }
  | { type: "read"; result: WillRead }
  | { type: "ack"; rev: number }
  | { type: "error"; rev: number; status: number }
  | { type: "load" | "keep" };

export function startDraft(result: WillRead): Draft {
  if ("failed" in result) return { state: "loading", rev: 0, body: "" };
  return { state: "ready", rev: result.saved?.rev ?? 0, body: result.saved?.body ?? "" };
}

export function willEdit(d: Draft, view: WillView): WillEdit | null {
  if (!view.open || (d.state !== "pending" && d.state !== "retry") || [...d.body].length > view.max) return null;
  return { game: view.game, life: view.life, rev: d.rev, body: d.body };
}

export function updateDraft(d: Draft, change: Change): Draft {
  switch (change.type) {
    case "edit":
      if (d.body === change.body || d.state === "loading" || d.state === "checking" || d.state === "conflict") return d;
      return { state: "pending", body: change.body, rev: d.rev + 1 };
    case "read": {
      const read = change.result;
      if ("failed" in read) return d;
      if (d.state === "loading") return startDraft(read);
      const saved = read.saved;
      if (!saved || saved.rev < d.rev || (d.other && saved.rev <= d.other.rev)) return d;
      if (d.state === "ready" && saved.rev === d.rev) return d;
      if (d.state === "ready" || saved.body === d.body) return startDraft(read);
      // A second tab or a PIN rejoin can race this draft. Keep both until
      // the writer chooses which to keep, even if the poll beats the 409.
      return { ...d, state: "conflict", other: saved };
    }
    case "ack":
      return d.rev === change.rev && !d.other ? { ...d, state: "ready" } : d;
    case "error":
      if (change.rev !== d.rev || (d.state !== "pending" && d.state !== "retry")) return d;
      if (change.status === 409) return { ...d, state: "checking" };
      if ([400, 403, 404].includes(change.status)) return { ...d, state: "blocked" };
      return { ...d, state: "retry" };
    case "load":
      return d.other ? startDraft({ saved: d.other }) : d;
    case "keep":
      return d.other ? { state: "pending", body: d.body, rev: d.other.rev + 1 } : d;
  }
}
