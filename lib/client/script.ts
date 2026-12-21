// What the Game Master says aloud at night and at dawn, built from the same steps the night console walks through.
// Every line is safe to read to a table with closed eyes: no names, and a role with no living holder is called exactly like any other.
// The calls stay word for word; the rest comes from the shared table of lines, so the TV says the same words.
import E from "@/lib/engine/engine";
import type { Game, NightStep } from "@/lib/engine/engine";
import { SCRIPT } from "./phrases";
import { CUSTOM_LIMIT, dawnWords, eyesClosed, nightFalls, type Announcement } from "./lines";

const FACTION_ASK: Record<string, string> = { mafia: "Choose tonight’s victim.", vampire: "Choose who to bite." };

function who(st: NightStep): string { return st.type === "faction" ? (st.faction === "mafia" ? "Mafia" : "Vampires") : st.title; }
function askFor(s: Game, st: NightStep): string {
  if (st.type === "faction") return st.rest ? "See who is with you. There is no kill tonight." : FACTION_ASK[st.faction || "mafia"];
  if (st.type === "player") { const ab = (st.abilities || []).find(a => a.ok) || (st.abilities || [])[0]; return (ab && SCRIPT[ab.kind]) || "What do you do tonight?"; }
  const r = E.getRole(s, st.key.replace(/^bluff:/, "")); const k = r && (r.abilities || []).find(a => !E.KINDS[a.kind].day && !a.viaFaction);
  return (k && SCRIPT[k.kind]) || "What do you do tonight?";
}
export function wakeLine(s: Game, st: NightStep): string { return `${who(st)}, wake up. ${askFor(s, st)}`; }
export function sleepLine(st: NightStep): string { return `${who(st)}, go back to sleep.`; }
export function openLine(s: Game): string { return nightFalls(s.id, s.night); }
export function closeLine(s: Game): string { return eyesClosed(s.id, s.night); }

/** Tonight's whole script, in calling order: one entry per step, plus the opening and the close. */
export function nightScript(s: Game): { key: string; who: string; wake: string; sleep: string }[] {
  return E.nightSteps(s).map(st => ({ key: st.key, who: who(st), wake: wakeLine(s, st), sleep: sleepLine(st) }));
}

/** The dawn announcement holding only what `format` makes public: what the TV gets, and what both screens read out. */
export function announcementOf(s: Game, n: number, format: string, custom?: string): Announcement {
  const a = E.dawnAnnouncement(s, n); const told = s.lastAnnounce && s.lastAnnounce.n === n ? s.lastAnnounce : null;
  const showRole = format === "role" || format === "full", showCause = format === "cause" || format === "full";
  return { day: n, custom: format === "custom" ? String(custom || "").slice(0, CUSTOM_LIMIT) : null,
    deaths: a.deaths.map(d => ({ name: d.name, role: showRole && !d.cleaned ? d.role : null, hidden: showRole && !!d.cleaned, cause: showCause ? d.cause : null })),
    notes: a.notes, alive: told && typeof told.alive === "number" ? told.alive : null };
}
/** The dawn announcement as spoken words, honouring the chosen announcement format. */
export function dawnLine(s: Game, n: number, format: string, custom?: string): string { return dawnWords(s.id, announcementOf(s, n, format, custom)); }
