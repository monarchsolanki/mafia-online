// What the Game Master says aloud at night and at dawn, built from the same steps the night console walks through.
// Every line is safe to read to a table with closed eyes: no names, and a role with no living holder is called exactly like any other.
import E from "@/lib/engine/engine";
import type { Game, NightStep } from "@/lib/engine/engine";
import { SCRIPT } from "./phrases";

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
export function openLine(s: Game): string { return `Night ${s.night}. Everyone, close your eyes.`; }
export const CLOSE_LINE = "Everyone, keep your eyes closed.";

/** Tonight's whole script, in calling order: one entry per step, plus the opening and the close. */
export function nightScript(s: Game): { key: string; who: string; wake: string; sleep: string }[] {
  return E.nightSteps(s).map(st => ({ key: st.key, who: who(st), wake: wakeLine(s, st), sleep: sleepLine(st) }));
}

/** The dawn announcement as spoken words, honouring the chosen announcement format. */
export function dawnLine(s: Game, n: number, format: string, custom?: string): string {
  const head = `Everyone, wake up. Day ${n}.`;
  if (format === "custom") return `${head} ${custom || ""}`.trim();
  const ann = E.dawnAnnouncement(s, n);
  const showRole = format === "role" || format === "full", showCause = format === "cause" || format === "full";
  if (!ann.deaths.length) return `${head} The town wakes, and nobody died last night.${ann.notes.length ? " " + ann.notes.join(" ") : ""}`;
  const lines = ann.deaths.map(d => `${d.name} ${showCause && d.cause ? `was found dead — ${d.cause}` : "did not wake up"}.${showRole ? (d.cleaned ? " Their role is hidden." : d.role ? ` They were the ${d.role}.` : "") : ""}`);
  return `${head} ${ann.deaths.length === 1 ? "The town wakes to find one of its own gone." : "The town wakes to a terrible night."} ${lines.join(" ")}${ann.notes.length ? " " + ann.notes.join(" ") : ""}`;
}
