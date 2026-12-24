// What the narrator says aloud, in a few wordings for each moment. Shared by the Game Master's phone and the TV.
// Pure, and built only from public facts: the game's id, the night or day number, the dawn announcement as the TV
// gets it, and how many players were alive when it was read. So both screens say the same words, reading a line again
// or undoing a step gives the same line, and no wording is used two nights running. The calls ("Mafia, wake up.")
// never vary, because players act on them with their eyes closed, so they stay in `script.ts`.

/** The dawn announcement, holding only what the format the Game Master chose makes public. */
export interface Announcement {
  day: number;
  /** The Game Master's own words, or null when they read the deaths out. */
  custom: string | null;
  deaths: { name: string; role: string | null; hidden?: boolean; cause: string | null }[];
  notes: string[];
  /** Players alive when the day was announced, or null for a game saved before it was kept. */
  alive?: number | null;
}

/** The longest custom announcement read out, on both screens. */
export const CUSTOM_LIMIT = 600;
/** The Game Master's own words as every screen shows and reads them: trimmed, and cut at the limit. */
export const customText = (raw: unknown): string => String(raw ?? "").trim().slice(0, CUSTOM_LIMIT).trimEnd();
/** True when the Game Master wrote their own announcement, even an empty one. Then no screen lists the deaths. */
export const ownWords = (a: { custom?: string | null } | null | undefined): boolean => !!a && typeof a.custom === "string";
/** What a dawn scene shows: the Game Master's own words (perhaps none), or the deaths. Never both. */
export function dawnScene(a: Announcement): { deaths: Announcement["deaths"]; custom: string | null } {
  return ownWords(a) ? { deaths: [], custom: customText(a.custom) } : { deaths: a.deaths, custom: null };
}

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve",
  "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen", "Twenty"];
const count = (n: number) => WORDS[n] || String(n);

export const LINES = {
  firstNight: () => ["Night 1 begins. Everyone, close your eyes.", "The first night falls. Night 1. Everyone, close your eyes.",
    "The town goes to sleep for the first time. Night 1. Close your eyes."],
  night: (n: number) => [`Night ${n}. Everyone, close your eyes.`, `The town goes quiet. Night ${n}. Close your eyes.`,
    `Night ${n} falls. Everyone, close your eyes.`, `The streets are empty. Night ${n}. Close your eyes.`],
  eyesClosed: () => ["Everyone, keep your eyes closed.", "Keep your eyes closed, everyone.", "Eyes stay closed. Morning is coming."],
  wake: (day: number) => [`Everyone, wake up. Day ${day}.`, `Morning comes. Day ${day}. Everyone, open your eyes.`, `Day ${day}. Everyone, wake up.`],
  quiet: () => ["A quiet night. Nobody died.", "The town wakes, and nobody died last night.", "Nobody died last night."],
  oneDeath: () => ["The town wakes to find one of its own gone.", "One chair is empty this morning.", "Not everyone woke up."],
  manyDeaths: (k: number) => ["The town wakes to a terrible night.", `${count(k)} chairs are empty this morning.`, "It was a deadly night."],
  left: (k: number) => (k === 1 ? ["One player is left.", "Only one player is left."] : [`${count(k)} of you remain.`, `${count(k)} players are left.`]),
  vote: () => ["The vote is open. Vote on your phones.", "Time to vote. Use your phones.", "Voting is open. Make your choice on your phone."],
  trial: (name: string) => [`${name} is on trial. Vote on your phones.`, `${name} is on trial. Guilty or innocent? Vote on your phones.`,
    `${name} stands accused. Vote on your phones.`],
  decided: () => ["The town has decided.", "The votes are in.", "It’s decided."],
  showdown: (n: number) => [`${count(n)} ${n === 1 ? "player" : "players"} left. This vote could decide everything.`],
  over: () => ["The game is over.", "That’s the end of the game.", "It’s over."],
};

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
/** One of `options`: the same for the same game, moment and number, and a different one for the next number. */
export function pick(game: string, moment: string, n: number, options: readonly string[]): string {
  return options[(hash(`${game}:${moment}`) + Math.max(0, Math.floor(n || 0))) % options.length];
}

export const nightFalls = (game: string, night: number) => night <= 1 ? pick(game, "night1", 0, LINES.firstNight()) : pick(game, "night", night, LINES.night(night));
export const eyesClosed = (game: string, night: number) => pick(game, "eyes", night, LINES.eyesClosed());

/** The dawn announcement as spoken words. */
export function dawnWords(game: string, a: Announcement): string {
  const head = pick(game, "wake", a.day, LINES.wake(a.day));
  if (ownWords(a)) { const own = customText(a.custom); return own ? `${head} ${own}` : head; }
  const notes = a.notes && a.notes.length ? " " + a.notes.join(" ") : "";
  if (!a.deaths.length) return `${head} ${pick(game, "quiet", a.day, LINES.quiet())}${notes}`;
  const k = a.deaths.length;
  const intro = k === 1 ? pick(game, "one", a.day, LINES.oneDeath()) : pick(game, "many", a.day, LINES.manyDeaths(k));
  const lines = a.deaths.map(d => `${d.name} ${d.cause ? `was found dead — ${d.cause}` : "did not wake up"}.${d.hidden ? " Their role is hidden." : d.role ? ` They were the ${d.role}.` : ""}`);
  const left = typeof a.alive === "number" && a.alive > 0 ? " " + pick(game, "left", a.day, LINES.left(a.alive)) : "";
  return `${head} ${intro} ${lines.join(" ")}${notes}${left}`;
}

export const voteOpens = (game: string, day: number, trialName: string | null) =>
  trialName ? pick(game, "trial", day, LINES.trial(trialName)) : pick(game, "vote", day, LINES.vote());
export const decided = (game: string, day: number) => pick(game, "decided", day, LINES.decided());
export const gameOver = (game: string) => pick(game, "over", 0, LINES.over());
export const showdownLine = (n: number) => LINES.showdown(n)[0];
