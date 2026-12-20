/* eslint-disable @typescript-eslint/no-explicit-any */
// What a player's phone remembers right after it sends a night choice, until the room next updates. It records the
// choice the way the room does (lib/server/rooms.ts, checkNightChoice): passing has no ability, a faction kill is
// the step's kind, and anything else is the ability chosen.

export interface SentChoice { ab: string | null; targets: string[]; opts: Record<string, unknown>; mine: true; at: string }

export function sentChoice(step: any, body: Record<string, any>, at: string): SentChoice {
  const ab = body.pass === true ? null : step && step.type === "faction" ? step.kind : body.ab || null;
  return { ab, targets: body.targets || [], opts: body.opts || {}, mine: true, at };
}

export function sentStatus(sent: { ab: string | null } | undefined): string {
  if (!sent) return "";
  return sent.ab === null ? "Sent: no action tonight." : "Sent. Waiting for the Game Master.";
}
