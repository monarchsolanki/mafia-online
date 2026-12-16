// The role-cards page link: the possible-roles list and the house rules, carried in the link itself, so it needs no server
// and keeps working after the game. It never says which roles are decoys — they are just more cards, in the same order.
//   /roles#v1;r=bodyguard.doctor.godfather;h=vm-trial.tie-host.rd-1
// Custom roles (made on this device) also carry their text, in a base64 `c=` part, since other phones don't have them.
import E from "@/lib/engine/engine";
import type { Game, Role } from "@/lib/engine/engine";
import { ICONS } from "./icons";

export interface SheetRole { id: string; name: string; team: string; icon: string; short: string; desc: string; winText: string; abilities: string[]; custom?: boolean }
export interface Sheet { roles: SheetRole[]; rules: string[]; all: boolean }

const ID = /^[A-Za-z0-9_-]{1,48}$/;
const own = (o: unknown, k: string) => !!o && typeof o === "object" && Object.prototype.hasOwnProperty.call(o, k); // never "constructor", "__proto__"…
type Rules = Record<string, string>;

/** The settings that change how a game plays for everyone at the table, as short codes. */
function ruleCodes(s: Game, ids: string[]): Rules {
  const c = s.config; const has = (id: string) => ids.includes(id); const h: Rules = {};
  h.vm = c.voteMode === "trial" ? "trial" : c.voteThreshold === "majority" ? "majority" : "most";
  if (c.voteMode === "trial" && c.voteThreshold === "majority") h.th = "maj"; // a guilty verdict then needs more than half of every vote
  h.tie = ["random", "host", "revote"].includes(c.voteTie) ? c.voteTie : "none";
  h.rd = c.revealOnDeath ? "1" : "0";
  if (c.ghostVotes) h.gv = "1";
  if (+c.lastWords > 0) h.lw = String(Math.round(+c.lastWords));
  if (+c.dayTimer > 0) h.dt = String(Math.round(+c.dayTimer));
  if (has("godfather") && c.godfatherInnocent) h.gi = "1";
  if (has("doctor") && c.healRepeat === false) h.hr = "0";
  if (has("jester") && c.jesterEnds !== false) h.je = "1";
  if (c.noKillN1 && ids.some(id => { const r = E.getRole(s, id); return !!r && r.team === "mafia"; })) h.n1 = "0";
  return h;
}
/** The house rules in plain words, from the codes. Unknown codes are skipped, so an older link still reads cleanly. */
export function ruleLines(h: Rules): string[] {
  const out: string[] = [];
  if (h.vm === "trial") out.push("The town puts one player on trial at a time; everyone votes guilty or innocent.");
  if (h.vm === "trial" && h.th === "maj") out.push("A guilty verdict needs more than half of all the votes, not just more guilty than innocent.");
  else if (h.vm === "majority") out.push("An execution needs a majority of the votes.");
  else if (h.vm === "most") out.push("The player with the most votes is executed.");
  if (h.tie === "none") out.push("A tied vote means nobody is executed.");
  else if (h.tie === "random") out.push("A tie is broken at random.");
  else if (h.tie === "host") out.push("The Game Master breaks a tie.");
  else if (h.tie === "revote") out.push("A tie goes to a second vote between the tied players.");
  if (h.rd === "1") out.push("When a player dies, their role is revealed.");
  else if (h.rd === "0") out.push("When a player dies, their role stays secret.");
  if (h.gv === "1") out.push("Dead players keep one ghost vote for the rest of the game.");
  if (h.lw && /^\d+$/.test(h.lw)) out.push(`Last words: ${h.lw} seconds before an execution.`);
  if (h.dt && /^\d+$/.test(h.dt)) out.push(`Each day’s discussion lasts ${h.dt} minute${h.dt === "1" ? "" : "s"}.`);
  if (h.gi === "1") out.push("The Godfather looks innocent to the Police.");
  if (h.hr === "0") out.push("The Doctor can’t heal the same player two nights in a row.");
  if (h.je === "1") out.push("If the Jester is executed, the Jester wins and the game ends.");
  if (h.n1 === "0") out.push("The Mafia don’t kill on Night 1. They only wake up and see each other.");
  return out;
}

const b64 = (o: unknown) => { const b = new TextEncoder().encode(JSON.stringify(o)); let t = ""; b.forEach(x => { t += String.fromCharCode(x); }); return btoa(t).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const unb64 = (t: string) => { const bin = atob(t.replace(/-/g, "+").replace(/_/g, "/")); return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)))); };

/** The hash for this game's possible-roles list (with its decoys, unmarked). */
export function sheetHash(s: Game): string {
  const list = E.possibleRoles(s, s.setup.decoys || 0).map(r => r.id).filter(id => ID.test(id));
  const parts = ["v1", `r=${list.join(".")}`];
  const h = ruleCodes(s, list); const hs = Object.entries(h).map(([k, v]) => `${k}-${v}`).join(".");
  if (hs) parts.push(`h=${hs}`);
  const custom = list.filter(id => s.customRoles && s.customRoles[id]);
  if (custom.length) parts.push(`c=${b64(Object.fromEntries(custom.map(id => { const r = s.customRoles[id]; return [id, { n: r.name, t: r.team, s: r.short || "", d: r.desc || "", w: r.winText || "", i: r.icon || "" }]; })))}`);
  return "#" + parts.join(";");
}
export function sheetPath(s: Game): string { return "/roles" + sheetHash(s); }

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
function cardOf(r: Role, s: Game): SheetRole {
  return { id: r.id, name: r.name, team: r.team, icon: r.icon || "user", short: r.short || "", desc: r.desc || "", winText: r.winText || "",
    abilities: (r.abilities || []).map(a => E.describeAbility(s, { uses: {} }, a)) };
}
/** Reads a link's hash. Anything it can't read is dropped; no hash at all gives every role (a guide to the whole game). */
export function readSheet(hash: string): Sheet | null {
  const s = E.newGame(); const raw = (hash || "").replace(/^#/, "");
  if (!raw) return { roles: E.allRoles(s).filter((r: Role) => !r.overlay && r.id !== "drunk").map((r: Role) => cardOf(r, s)), rules: [], all: true };
  const parts: Record<string, string> = {};
  for (const p of raw.split(";")) { const i = p.indexOf("="); if (i > 0) parts[p.slice(0, i)] = p.slice(i + 1); }
  if (!parts.r) return null;
  let custom: Record<string, any> = {};
  if (parts.c) { try { const c = unb64(parts.c); if (c && typeof c === "object") custom = c; } catch { /* a damaged custom part: skip those roles */ } }
  const roles: SheetRole[] = []; const seen = new Set<string>();
  for (const id of parts.r.split(".").slice(0, 80)) {
    if (!ID.test(id) || seen.has(id)) continue; seen.add(id);
    const r = E.getRole(s, id) as Role | null;
    if (r && r.id === id) { roles.push(cardOf(r, s)); continue; }
    const c = own(custom, id) ? custom[id] : null; if (!c || typeof c !== "object") continue;
    const team = ["town", "mafia", "neutral", "cult", "vampire", "solo"].includes(c.t) ? c.t : "neutral";
    roles.push({ id, name: clip(c.n, 40) || "Custom role", team, icon: own(ICONS, clip(c.i, 24)) ? clip(c.i, 24) : "user", short: clip(c.s, 200), desc: clip(c.d, 600), winText: clip(c.w, 200), abilities: [], custom: true });
  }
  const h: Rules = {};
  for (const kv of (parts.h || "").split(".")) { const i = kv.indexOf("-"); if (i > 0) h[kv.slice(0, i)] = kv.slice(i + 1).slice(0, 12); }
  return roles.length ? { roles, rules: ruleLines(h), all: false } : null;
}
