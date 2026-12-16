// The game's brain: it watches how the game is going and suggests, one at a time, what the Game Master could say to the
// table or run with them to keep the game interesting.
//
// Three kinds of tip:
//   say  — a line to read aloud. Built only from what the table already knows (who is alive, who died and what was
//          revealed, how everyone voted, the house rules), so reading one aloud never gives a secret away.
//   do   — something to run with the table: a short activity, or a change of pace (a timer, the ghost vote).
//          Also built only from public facts.
//   you  — for the Game Master's eyes only. These may use the secrets: who is close to winning, a Jester in danger.
// The split is structural: `say` and `do` tips are made from a public snapshot of the game, never from the game itself.
import E from "@/lib/engine/engine";
import type { Game } from "@/lib/engine/engine";

export type TipKind = "say" | "do" | "you";
export interface TipAction { label: string; key: string; value: string | number | boolean }
export interface Tip { id: string; kind: TipKind; text: string; score: number; action?: TipAction }

/* ---------- the public snapshot: everything here is known to every player ---------- */
interface Dead { id: string; name: string; role: string | null; team: string | null; ph: string; execution: boolean }
interface Pub {
  seed: string; phase: string; day: number; night: number;
  alive: { id: string; name: string }[]; dead: Dead[];
  votes: { day: number; round: number; votes: Record<string, string>; result: any; trial?: string }[];
  rules: { noKillN1: boolean; ghostVotes: boolean; dayTimer: number };
  ghostsLeft: string[]; // names of the dead who still hold their ghost vote (public: the vote is cast openly)
}
function publicFacts(s: Game): Pub {
  const nm = (id: string) => E.pname(s, id);
  return {
    seed: String(s.id || "g"), phase: s.phase, day: s.day, night: s.night,
    alive: s.players.filter(p => p.alive).map(p => ({ id: p.id, name: p.name })),
    dead: s.deaths.map((d: any) => {
      const role = d.publicRole || null; const r = role ? E.getRole(s, d.role) : null;
      return { id: d.id, name: nm(d.id), role, team: r ? r.team : null, ph: d.ph, execution: !!d.execution };
    }),
    votes: (s.votes || []).map((v: any) => ({ day: v.day, round: v.round, votes: v.votes || {}, result: v.result || {}, trial: v.trial })),
    rules: { noKillN1: !!s.config.noKillN1, ghostVotes: !!s.config.ghostVotes, dayTimer: +s.config.dayTimer || 0 },
    ghostsLeft: E.ghostsLeft(s).map(p => p.name),
  };
}

/* ---------- small helpers ---------- */
function hash(t: string): number { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
/** The same choice every time for this game and moment, so a tip doesn't change under the host's eyes. */
function pick<T>(list: T[], key: string): T { return list[hash(key) % list.length]; }
const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
/** A count at the start of a sentence, in words: "Two players…". */
function count(n: number): string { return WORDS[n] || String(n); }
function names(list: string[]): string { return list.length > 2 ? list.slice(0, -1).join(", ") + " and " + list[list.length - 1] : list.join(" and "); }

/* ---------- table activities: one a day, never the same two days running ---------- */
const ACTIVITIES = [
  "Point on three: everyone points at the player they suspect most. Each player pointed at gets 20 seconds to answer.",
  "Round the circle: each player names one person they trust and one they don’t. No speeches, just names.",
  "Hot seat: the most suspected player takes three questions from the town, then the vote opens.",
  "Silent minute: nobody speaks for 60 seconds. Watch faces. Then talk.",
  "Alibi round: each player describes their night in one sentence.",
  "Defend someone: each player must defend one other player. Nobody may defend themselves.",
  "Swap seats: everyone moves two seats to the left. New neighbours, new reads.",
  "Lightning round: 15 seconds each, no interruptions, going round the circle.",
];

const TRUST = 1; // the round of who-you-trust: Day 1's own tip is this activity
/** Which activity a day gets. Day 1 is the trust round; every later day picks one that differs from the day before. */
export function activityFor(seed: string, day: number): number {
  let prev = TRUST;
  for (let d = 2; d <= day; d++) { let i = hash(`${seed}:act${d}`) % ACTIVITIES.length; if (i === prev) i = (i + 1) % ACTIVITIES.length; prev = i; }
  return prev;
}

/* ---------- what to say: public facts only ---------- */
function sayTips(p: Pub): Tip[] {
  const out: Tip[] = []; const k = `${p.seed}:D${p.day}`;
  if (p.phase !== "day") return out;
  // last night
  const lastNight = p.dead.filter(d => d.ph === "N" + p.day);
  if (!lastNight.length) {
    if (p.day === 1 && p.rules.noKillN1) out.push({ id: "n1-quiet", kind: "say", score: 92, text: "Night 1 passed without blood, as the rules promised. The Mafia have seen each other’s faces. Now they’re sitting with you." });
    else out.push({ id: "quiet-night", kind: "say", score: 88, text: pick([
      "A quiet night. Nobody died. Somebody in this circle is very disappointed.",
      "Nobody died in the night. Too quiet. Who slept badly?",
      "Nobody died last night. Either someone was saved, or someone chose to wait. Which one worries you more?",
    ], k + "q") });
  } else if (lastNight.length === 1) {
    const d = lastNight[0];
    out.push({ id: "one-death", kind: "say", score: 90, text:
      !d.role ? `${d.name} did not wake up, and took their secrets with them. What did ${d.name} know?`
      : d.team === "town" ? pick([`${d.name} the ${d.role} did not wake up. The Mafia chose them for a reason. Who was afraid of ${d.name}?`, `${d.name}, the ${d.role}, is gone. Who gains the most with ${d.name} out of the way?`], k + "d")
      : d.team === "mafia" ? `${d.name} was Mafia, and didn’t survive the night. Someone in this town is fighting back in the dark.`
      : `${d.name} the ${d.role} is gone. Not everyone who kills in this town works for the Mafia.` });
  } else {
    out.push({ id: "many-deaths", kind: "say", score: 90, text: `${names(lastNight.map(d => d.name))} did not wake up. ${count(lastNight.length)} bodies in one night. One killer, or more?` });
  }
  // yesterday's vote
  const y = p.votes.filter(v => v.day === p.day - 1); const last = y[y.length - 1];
  if (last) {
    const r = last.result || {};
    if (r.type === "execute" && r.target) {
      const d = p.dead.find(x => x.id === r.target && x.execution);
      if (d) out.push({ id: "yesterday", kind: "say", score: 72, text:
        !d.role ? `Yesterday you executed ${d.name}. You’ll never know what ${d.name} was. Does anyone regret their vote?`
        : d.team === "town" ? `Yesterday you executed ${d.name}, the ${d.role}. Innocent. Everyone who voted for ${d.name}: one sentence each. Why?`
        : d.team === "mafia" ? `Yesterday’s vote caught a Mafia member: ${d.name}. Their friends heard every word you said. Who defended ${d.name} the longest?`
        : `Yesterday you executed ${d.name}, the ${d.role}. Not Mafia. The Mafia are still here.` });
    } else out.push({ id: "yesterday", kind: "say", score: 66, text: "Yesterday nobody was executed. The Mafia slept well because of it. Can the town afford another quiet vote?" });
    if (y.some(v => v.round > 1) || ["revote", "random", "host"].includes(r.type)) out.push({ id: "tie", kind: "say", score: 58, text: "Yesterday’s vote came down to a tie. Today: no fence-sitting." });
  }
  // the end is near
  if (p.alive.length === 3) out.push({ id: "final3", kind: "say", score: 96, text: "Three players left. The next vote decides everything. Each of you gets one minute. Then we vote." });
  else if (p.alive.length === 4) out.push({ id: "final4", kind: "say", score: 86, text: "Four players left. From here, one wrong vote can end the game." });
  // who hasn't been looked at, and who keeps drawing votes
  if (p.votes.length && p.alive.length > 3) {
    const got: Record<string, number> = {}; for (const a of p.alive) got[a.id] = 0;
    for (const v of p.votes) for (const t of Object.values(v.votes)) if (got[t] !== undefined) got[t]++;
    for (const v of p.votes) if (v.trial && got[v.trial] !== undefined) got[v.trial] += 2; // being put on trial counts as attention
    const untouched = p.alive.filter(a => got[a.id] === 0);
    if (untouched.length) { const a = pick(untouched, k + "u"); out.push({ id: "quiet-player", kind: "say", score: 60, text: `Nobody has voted against ${a.name} all game. ${a.name}: who worries you most, and why?` }); }
    const hot = p.alive.slice().sort((a, b) => got[b.id] - got[a.id])[0];
    if (hot && got[hot.id] >= 3) out.push({ id: "hot-player", kind: "say", score: 54, text: `${hot.name} has drawn ${got[hot.id]} votes so far and is still standing. ${hot.name}, make your case before anyone else does.` });
  }
  // two living players who always vote together
  if (p.votes.length >= 2) {
    const alive = new Set(p.alive.map(a => a.id)); let best: [string, string, number] | null = null;
    const ids = p.alive.map(a => a.id);
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      let same = 0, both = 0;
      for (const v of p.votes) { const a = v.votes[ids[i]], b = v.votes[ids[j]]; if (a === undefined || b === undefined) continue; both++; if (a === b) same++; }
      if (both >= 2 && same === both && (!best || both > best[2])) best = [ids[i], ids[j], both];
    }
    if (best && alive.has(best[0]) && alive.has(best[1])) { const a = p.alive.find(x => x.id === best![0])!.name, b = p.alive.find(x => x.id === best![1])!.name;
      out.push({ id: "pair", kind: "say", score: 52, text: `${a} and ${b} have voted the same way every time. Coincidence?` }); }
  }
  if (p.rules.ghostVotes && p.ghostsLeft.length) out.push({ id: "ghosts", kind: "say", score: 44, text: `To the dead: ${names(p.ghostsLeft)} still ${p.ghostsLeft.length === 1 ? "holds" : "hold"} one ghost vote. Use it today, or save it.` });
  return out;
}

/* ---------- what to run with the table: public facts only ---------- */
function doTips(p: Pub): Tip[] {
  const out: Tip[] = [];
  if (p.phase === "day") {
    if (p.day === 1) out.push({ id: "day1", kind: "do", score: 64, text: "Day 1 has little to go on. Go round the circle: everyone names one person they trust and one they don’t." });
    else out.push({ id: "activity", kind: "do", score: 48, text: ACTIVITIES[activityFor(p.seed, p.day)] });
    const dead = p.dead.length;
    if (!p.rules.ghostVotes && dead >= 2 && p.alive.length >= 4) out.push({ id: "ghost-on", kind: "do", score: 57, text: `${count(dead)} players are out already. Turn on the ghost vote: each of them gets one more vote, so they stay in the game.`, action: { label: "Turn on ghost vote", key: "ghostVotes", value: true } });
    if (!p.rules.dayTimer && p.day >= 2) out.push({ id: "timer", kind: "do", score: 36, text: "Set a discussion timer. A clock keeps the day moving and makes the vote feel urgent.", action: { label: "5-minute timer", key: "dayTimer", value: 5 } });
    else if (p.rules.dayTimer > 3 && p.day >= 5) out.push({ id: "timer-short", kind: "do", score: 38, text: `Day ${p.day}. Shorten the timer to 3 minutes and keep the energy up.`, action: { label: "3-minute timer", key: "dayTimer", value: 3 } });
  }
  if (p.phase === "night") {
    if (p.night <= 2) out.push({ id: "cover", kind: "do", score: 40, text: "While eyes are closed, ask everyone to tap their knees softly. It hides who is moving." });
    out.push({ id: "rhythm", kind: "do", score: 34, text: "Keep the same rhythm on every role, even one with nothing to do tonight, so nobody can time the calls." });
  }
  if (p.phase === "dawn") out.push({ id: "pause", kind: "do", score: 40, text: "Before you read the deaths, pause for three seconds. Let the silence do the work." });
  return out;
}

/* ---------- for the Game Master only: these may use the secrets ---------- */
function youTips(s: Game): Tip[] {
  const out: Tip[] = []; if (!["day", "night", "dawn"].includes(s.phase)) return out;
  const alive = s.players.filter(p => p.alive);
  const mafia = alive.filter(p => p.team === "mafia" && !E.isHidden(s, p)); const others = alive.length - mafia.length;
  if (mafia.length && others - mafia.length <= 1 && others > mafia.length) {
    out.push({ id: "parity", kind: "you", score: 82, text: s.phase === "night"
      ? `The Mafia win at dawn if their kill lands tonight (${mafia.length} Mafia, ${others} others).`
      : `One more innocent execution and the Mafia win (${mafia.length} Mafia, ${others} others). Give the town its full time today.` });
  }
  if (mafia.length === 1 && alive.length >= 5) out.push({ id: "last-mafia", kind: "you", score: 46, text: `Only ${mafia[0].name} is left of the Mafia. The town is close. A long, tense day suits this moment.` });
  if (s.phase === "day") {
    const ds = s.dayState;
    for (const j of alive.filter(p => p.roleId === "jester" && !p.meta.won)) {
      const onBallot = !!ds && ((ds.trial && ds.trial.accused === j.id) || (ds.open && (ds.nominees || []).includes(j.id)));
      out.push({ id: "jester:" + j.id, kind: "you", score: onBallot ? 78 : 30, text: `${j.name} is the Jester. If the town executes ${j.name}, the Jester wins${s.config.jesterEnds !== false ? " and the game ends" : ""}.` });
    }
    for (const x of alive.filter(p => p.roleId === "executioner" && !p.meta.won && p.meta.target)) {
      const t = E.getP(s, x.meta.target); if (t && t.alive) out.push({ id: "exe:" + x.id, kind: "you", score: 28, text: `${x.name} is the Executioner and wins if the town executes ${t.name}.` });
    }
    const rep = s.reports && s.reports[s.day];
    const saved = rep && rep.saves ? rep.saves.map((v: any) => E.getP(s, v.target)).filter((q: any) => q && q.alive) : [];
    if (saved.length) out.push({ id: "saved", kind: "you", score: 50, text: `${names(saved.map((q: any) => q.name))} ${saved.length === 1 ? "was" : "were"} attacked last night and survived. Telling the town “someone survived an attack” would give them hope. Your call.` });
  }
  return out;
}

/** Every tip for this moment, best first. */
export function brainTips(s: Game): Tip[] {
  if (!s || ["setup", "ended", "reveal", "reveal-done"].includes(s.phase)) return [];
  const p = publicFacts(s);
  return [...sayTips(p), ...doTips(p), ...youTips(s)].sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}
/** The moment the tips belong to: they start again from the best one each new day, night or dawn. */
export function brainKey(s: Game): string { return `${s.phase}:${s.day}:${s.night}`; }
