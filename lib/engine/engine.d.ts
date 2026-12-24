// Types for the rules engine (engine.js). The engine is plain JavaScript and owns every rule;
// these declarations describe the shapes the UI reads.

export type Team = "town" | "mafia" | "cult" | "vampire" | "solo" | "neutral";
export type Phase = "setup" | "reveal-done" | "night" | "dawn" | "day" | "ended";

export interface Ability {
  id: string;
  kind: string;
  uses?: number | "guessShots";
  executes?: number;
  nights?: "all" | "first" | "notFirst" | "even";
  viaFaction?: boolean;
  vig?: boolean;
  attack?: number;
}

export interface Role {
  id: string;
  name: string;
  team: Team;
  icon: string;
  tags: string[];
  short: string;
  desc: string;
  winText: string;
  def: number;
  rbImmune: boolean;
  ctrlImmune: boolean;
  trImmune: boolean;
  sus: boolean;
  clue: string;
  gun: boolean;
  w: number;
  diff: number;
  wake: number;
  abilities: Ability[];
  unique: boolean;
  custom?: boolean;
  appearsTown?: boolean;
  looksGuilty?: boolean;
  looksInnocent?: boolean; overlay?: boolean;
  hiddenMember?: boolean;
}

export interface Player {
  id: string;
  name: string;
  color: string;
  roleId: string | null;
  team: Team | null;
  alive: boolean;
  lock: boolean;
  fx: Record<string, any>;
  uses: Record<string, number>;
  meta: Record<string, any>;
}

export interface GameEvent { t: number; ph: string; type: string; text: string; secret?: boolean; to?: string }
export interface Death { id: string; ph: string; cause: string; killers: string[]; role: string; team: Team; publicRole: string | null; cleaned?: boolean; triggers: string[]; execution?: boolean; will?: string | null }
export interface WillKey { game: string; seat: string; life: number }
export interface WillView { game: string; life: number; open: boolean; max: number }
export interface ShownWill { seat: string; life: number; ph: string; body: string }
/** A role named in a private answer. team and icon draw its picture (older saves may lack them). */
export interface RoleRef { id: string; name: string; team?: string; icon?: string }
export interface Message { to: string; text: string; tag: string; about?: string; pointed?: string; roles?: RoleRef[]; subject?: string;
  /** the answer names one exact role: the subject "is" (checked tonight) or "was" (a body) that role */
  exact?: "is" | "was"; note?: string; newRole?: string;
  /** "family": a Sleeper just woke, and their card now lists the Mafia */
  card?: "family" }
/** A role change mid-game. `night` is set when it happened while a night resolved: the player learns it with that night's results. */
export interface RoleNews { key: string; pid: string; from: string; fromTeam: Team; fromUses: Record<string, number>; fromMeta?: Record<string, any>; fromFake: string | null; to: string; toFake: string | null; text: string; night: number | null; ph: string; told?: boolean; at?: number }
export interface Report {
  night: number; deaths: Death[]; saves: { target: string; by: string | null; how: string; attacker?: string; cause: string }[];
  messages: Message[]; lines: string[]; publicNotes: string[]; visits: { from: string; to: string; kind: string }[]; cancelled: { actor: string; kind: string; why: string }[]; why?: string[];
  /** Every action at the end of the night (missing in games saved before the replay). `chosen` is what the player
   *  picked; `targets` is where it landed after a Transporter or Witch. `live` false: it was cancelled, see `why`. */
  acts?: ReportAct[];
}
/** One line of the after-game replay. `detail` lines (who voted for whom) are smaller, and dropped first when space runs out. */
export interface ReplayLine { text: string; tone: "attack" | "protect" | "act" | "check" | "block" | "change" | "death" | "save" | "quiet" | "vote"; detail?: boolean }
/** One night or day of the replay: key "N1" or "D1", label "Night 1" or "Day 1". */
export interface ReplayStep { key: string; label: string; lines: ReplayLine[] }
/** The night of the game. Ids in braces in a caption stand for players: screens fill in names or seat numbers. */
export interface NightScene {
  night: number;
  /** In seat order, with each player's role and life as that night began. `short` is unique at the table. */
  seats: { id: string; name: string; short: string; roleId: string; alive: boolean }[];
  /** In the order the engine resolved them. A swap or a control has both players in `to`; an ignite has none. */
  beats: { kind: string; from: string[]; to: string[]; effects: { id: string; outcome: SceneOutcome }[]; caption: string }[];
  /** Who died that night, and how. */
  dawn: { id: string; outcome: "died"; caption: string }[];
  compact?: true;
}
export type SceneOutcome = "done" | "blocked" | "saved" | "died" | "failed";
export interface ReportAct { actor: string; kind: string; chosen: string[]; targets: string[]; faction: string | null; live: boolean; inert: boolean; drunk: boolean; forced: boolean; why: string | null; immune?: boolean; tooLate?: true }
export interface Action { key: string; actor: string; ab: string; targets: string[]; opts: Record<string, any>; at?: number }
export interface WinCheck { status: "ongoing" | "over"; faction?: string; reason?: string; winners?: { id: string; why: string }[]; auto?: boolean; blockers?: string[] }
export interface Pending { id: string; type: "hunter" | "haunt" | "laststand"; actor: string; choices?: string[] }
/** Older saved reveals have only the labels and weight. Never infer a seat from a label. */
export interface RevealedBallot {
  from: string; to: string; w?: number;
  fromId?: string; toId?: string; kind?: "player" | "skip" | "guilty" | "innocent";
}
export interface DayState { nominees: string[]; votes: Record<string, string>; open: boolean; round: number; done: boolean; result: any; startedAt: number;
  reveal?: { key: string; round: number; ballots: RevealedBallot[]; outcome: string;
    /** The public seats at the lock (who was out, and any role already public). Missing on reveals saved before 2.4. */
    table?: { id: string; alive: boolean; role: string | null }[] }; lastWords?: { target: string; endsAt: number; total: number };
  trial?: { accused: string } | null; trials?: number; lastVerdict?: { accused: string; guilty: number | null; innocent: number | null; reason: string } | null; ballotEndsAt?: number | null; ballotTotal?: number;
  /** Set while the Game Master's phone reveals a locked-in result: no vote may change. */ locked?: boolean;
  /** Public count at opening, or zero for an ordinary vote. */ showdown?: number;
  /** The Game Master's tie-break for the locked-in result, if they made one. */ lockChoice?: string | null;
  /** Counts the ballots opened today, so each one has its own key. */ ballot?: number }

export interface Game {
  v: 1;
  id: string;
  createdAt: number;
  startedAt: number | null;
  endedAt: number | null;
  phase: Phase;
  night: number;
  day: number;
  players: Player[];
  customRoles: Record<string, Role>;
  setup: { style: string; pool: Record<string, number>; seed: number; autoRecommend?: boolean; poolTouched?: boolean; dealt?: boolean; revealed?: boolean; targetN?: number; disabled?: string[]; decoys?: number; /** The saved group the players were loaded from, so its seats can be saved back. */ group?: string };
  config: Record<string, any>;
  actions: Action[];
  dayState: DayState | null;
  pending: Pending[];
  scheduled: any[];
  deaths: Death[];
  events: GameEvent[];
  reports: Record<string, Report>;
  votes: any[];
  publicNotes: { ph: string; text: string }[];
  roleNews?: RoleNews[];
  winPrompt: WinCheck | null;
  lastWin?: WinCheck | null;
  lastStandDone?: boolean;
  result: { faction: string; factionName: string; reason: string; winners: { id: string; why: string }[]; forced?: boolean } | null;
  /** The host's remote for the replay on the TV, once the game has ended. A rematch starts without it. */
  replayTv?: { rev: number; playing: boolean; shift: number; done: boolean };
  /** The night the host chose to play back. Without it, the engine's best night plays. */
  sceneNight?: number;
  /** The afterlife's scores, kept once the room has closed the guesses at the end. Never the guesses themselves. */
  afterlife?: { scores: Record<string, AfterlifeScore> };
  /** The living players' ids as each night began, by night. Older games don't have it. */
  nightAlive?: Record<string, string[]>;
  executions: number;
  initialRoles: { id: string; roleId: string; team: Team; target?: string | null; fake?: string | null; drunk?: boolean }[];
  nightUi?: { night: number; visited: Record<string, string>; phone?: Record<string, { by: string; pass?: boolean; ab?: string; targets?: string[]; waiting?: boolean }> };
  lastAnnounce?: { n: number; format: string; custom?: string; alive?: number };
  /** How each dawn was read out, by night: "name", "cause", "role", "full" or "custom". */
  dawnFormats?: Record<string, string>;
}

export interface NightStepAbility { id: string; kind: string; verb: string; target: string; ok: boolean; why?: string }
export interface NightStep {
  key: string; type: "faction" | "player" | "bluff"; wake: number; title: string; script: string;
  faction?: "mafia" | "vampire"; actors?: string[]; kind?: string; rest?: boolean; // rest: the Mafia only meet tonight (no kill on Night 1)
  actor?: string; roleId?: string; drunk?: boolean; abilities?: NightStepAbility[];
}

export interface PlayerCard {
  name: string; color: string; roleId?: string; roleName: string; icon: string; team: Team; teamName: string; short: string; desc: string; winText: string;
  abilities: string[]; teammates: { name: string; role: string; alive: boolean }[]; target: string | null; lover: string | null;
}

export interface PlayedGame { id?: string; at?: number; n?: number; roles: Record<string, number>; liked?: number; saved?: boolean; result?: { faction: string; players?: [string, string, number, number][] } }
export interface Award { id: string; title: string; ids: string[]; names: string[]; why: string }
/** A dead player's guesses for one life, as the room returns them when the game ends. `at` is the room's clock in ms. */
export interface AfterlifeGuess { seat: string; life: number; mafia: string[]; winner: "town" | "mafia" | "other" | null; rev?: number; at: number }
export interface AfterlifeScore { score: number; at: number }
export interface GameStory { headline: string; reason: string; faction: string; winners: string[]; players: number; nights: number; chapters: { label: string; lines: string[] }[]; highlights: string[] }
export interface Twist { add: string; remove: string; addName: string; removeName: string; short: string; why: string; balance: { score: number; label: string; fair: boolean } }

declare const Engine: {
  KINDS: Record<string, { prio: number; visits: boolean; target: string; verb: string; info?: boolean; day?: boolean }>;
  CUSTOM_KINDS: string[];
  TEAM_INFO: Record<string, { name: string; side: "town" | "mafia" | "neutral" }>;
  CLUE_NAMES: Record<string, string>;
  LIB: Role[];
  LIBMAP: Record<string, Role>;
  DEFAULT_CONFIG: Record<string, any>;
  HYPNO_MSGS: string[];
  STYLES: Record<string, any>;
  STYLE_NAMES: Record<string, string>;
  COLORS: string[];
  clone<T>(o: T): T;
  uid(prefix?: string): string;
  shuffle<T>(a: T[]): T[];
  seeded(seed: number): () => number;
  setRng(fn: (() => number) | null): void;
  getRole(s: Game | null, id: string | null | undefined): Role;
  allRoles(s: Game | null): Role[];
  kindOf(ab: Ability): { target: string; verb: string; info?: boolean; day?: boolean };
  rolesInClue(s: Game, clue: string): string[];
  rolesInGame(s: Game): Set<string>;
  clueRoles(s: Game, shownId: string, key: string, hide?: string | null): { id: string; name: string }[];
  clueShown(s: Game, p: Player, ctx: { disguised: Set<string>; framed: Set<string> }, key: string): { id: string; hide: string | null };
  evilRole(r: Role): boolean;
  openTrial(s: Game, accused: string): Game;
  verdict(s: Game, v: "guilty" | "innocent"): Game;
  mayVote(s: Game, p: Player): boolean;
  ghostsLeft(s: Game): Player[];
  ghostSet(s: Game, id: string, used: boolean): Game;
  toldRole(s: Game, rec: Death): string | null;
  isInvestigator(s: Game, p: Player): boolean;
  awards(s: Game): Award[];
  story(s: Game): GameStory | null;
  /** What really happened, night by night and day by day. Empty until the game has ended with a result. */
  replay(s: Game): ReplayStep[];
  /** Every night that could be the night of the game, in order. Empty until the game has ended. */
  sceneNights(s: Game): number[];
  /** The night of the game: the highest score, a tie going to the later night. Null when no night can be picked. */
  bestNight(s: Game): number | null;
  /** The scene for night n. Null before the game has ended, or when that night can't be picked. */
  nightScene(s: Game, n: number): NightScene | null;
  /** A smaller scene for a room short of space: same kind on the same players becomes one beat, with shorter captions. */
  compactScene(sc: NightScene): NightScene;
  /** How many deaths the engine has recorded for a player: each life is guessed on its own. */
  afterlifeLife(s: Game, id: string): number;
  /** Whether a player has ever been shown the Mafia team, so they only guess who wins. */
  knewMafia(s: Game, id: string): boolean;
  /** Each dead player's score from their last life's guesses, once the game has ended with a winner. */
  afterlifeScores(s: Game, guesses: AfterlifeGuess[]): Record<string, AfterlifeScore>;
  seatList(pool: Record<string, number>): string[];
  drunkCards(pool: Record<string, number>): number;
  setDrunk(s: Game, pid: string, on: boolean): Game;
  drunkCandidates(s: Game): Player[];
  drunkFails(s: Game, pid: string, night?: number): boolean;
  basicPool(n: number, s?: Game | null): Record<string, number>;
  suggestTwists(s: Game | null, pool: Record<string, number>, history: PlayedGame[], n: number): Twist[];
  newGame(): Game;
  addPlayer(s: Game, name: string): Player;
  getP(s: Game, id: string): Player | undefined;
  pname(s: Game, id: string): string;
  setRole(s: Game, p: Player, roleId: string, opt?: { keepTeam?: boolean; keepMeta?: boolean }): void;
  poolList(pool: Record<string, number>): string[];
  assignRoles(s: Game, history?: ReadonlyMap<string, readonly string[]>): void;
  finalizeAssignment(s: Game): void;
  balanceOf(s: Game | null, pool: Record<string, number>): { score: number; label: string; counts: { town: number; mafia: number; neutral: number }; n: number; fair: boolean };
  recommend(n: number, style?: string, seed?: number, s?: Game | null, history?: PlayedGame[] | null): { pool: Record<string, number>; balance: any; seats: any; note?: string; tuned?: string };
  groupTune(s: Game | null, pool: Record<string, number>, n: number, history: PlayedGame[]): { pool: Record<string, number>; note: string };
  forYou(s: Game | null, n: number, history: PlayedGame[], seed?: number): { pool: Record<string, number>; balance: any; liked: string[]; fresh: string | null; note: string };
  tasteOf(history: PlayedGame[]): { taste: Record<string, number>; likedGames: number; rated: number; games: number; saved: number };
  seats(n: number, style: string): { mafia: number; neutral: number; killers: number; town: number };
  nightSteps(s: Game): NightStep[];
  nightAbilities(s: Game, p: Player): Ability[];
  dayAbilities(s: Game, p: Player): Ability[];
  abilityStatus(s: Game, p: Player, ab: Ability): { ok: boolean; why?: string };
  legalTargets(s: Game, actorId: string, abId: string, slot?: number, firstTarget?: string | null): { id: string; ok: boolean; why: string }[];
  defaultCarrier(s: Game, faction: string): string | null;
  setAction(s: Game, a: Action): Game;
  clearAction(s: Game, key: string): Game;
  resolveNight(s: Game): Game;
  processDeaths(s: Game, list: any[], tag: string, rep?: any): any;
  manualKill(s: Game, id: string, cause?: string): any;
  manualRevive(s: Game, id: string): void;
  manualSetRole(s: Game, id: string, roleId: string, team?: string | null): void;
  startGame(s: Game): Game;
  startNight(s: Game): Game;
  startDay(s: Game): Game;
  endDay(s: Game): Game;
  isSilenced(s: Game, p: Player): boolean;
  isBlackmailed(s: Game, p: Player): boolean;
  promptChoices(s: Game, q: Pending): string[];
  resolvePrompt(s: Game, qid: string, target: string | null): Game;
  mayorReveal(s: Game, id: string): Game;
  guessStatus(s: Game, p: Player): { ok: boolean; why?: string };
  guess(s: Game, actorId: string, targetId: string, roleId: string): { correct?: boolean; error?: string };
  accuseStatus(s: Game, p: Player): { ok: boolean; why?: string };
  accuse(s: Game, actorId: string, targetId: string, roleId: string): { correct?: boolean; error?: string };
  neighboursOf(s: Game, id: string): Player[];
  executedOn(s: Game, day: number): Record<string, any> | null;
  voteWeight(s: Game, p: Player): number;
  canVote(s: Game, p: Player): boolean;
  mayorMultiplier(s: Game): number;
  mayorRuleText(s: Game): string;
  mayorBonusLeft(s: Game, p: Player | undefined): boolean;
  mayorBonusSet(s: Game, id: string, used: boolean): Game;
  openVote(s: Game, nominees: string[]): Game;
  castVote(s: Game, voter: string, target: string | null): Game;
  tally(s: Game): { totals: Record<string, number>; result: any; totalW: number; cast: number; eligible: string[] };
  confirmVote(s: Game, choice?: string | null): Game;
  skipVote(s: Game): Game;
  cancelVote(s: Game): Game;
  quickExecute(s: Game, targetId: string): Game;
  evaluateWin(s: Game): WinCheck;
  voteControl(s: Game, faction: string): { mine: number; rest: number };
  sidesAlive(s: Game): string[];
  parityWinner(s: Game, sides: string[]): string | null;
  computeWinners(s: Game, faction: string): { id: string; why: string }[];
  afterChange(s: Game): void;
  dismissWin(s: Game): Game;
  endGame(s: Game, w?: WinCheck | null): Game;
  factionKey(p: Player): string;
  factionName(s: Game, key: string | undefined): string;
  teamLabel(p: Player): string;
  playerCard(s: Game, pid: string): PlayerCard;
  dawnAnnouncement(s: Game, n: number): { deaths: { name: string; role: string | null; cleaned?: boolean; cause: string | null }[]; notes: string[] };
  stats(s: Game): { nights: number; deaths: number; mafiaKills: number; townKills: number; saves: number; investigations: number; executions: number; voteRounds: number; duration: number; mvp: { id: string; name: string; score: number; why: string } | null; mostTargeted: { name: string; n: number } | null; mostKills: { name: string; n: number } | null };
  makeCustomRole(d: Record<string, any>): Role;
  addCustomRole(s: Game, r: Role): void;
  historyText(s: Game): string;
  describeAbility(s: Game, p: { uses: Record<string, number> } | Player, ab: Ability): string;
  effRole(s: Game, p: Player): Role;
  phaseTag(s: Game): string;
  log(s: Game, type: string, text: string, extra?: Record<string, any>): void;
  isEvil(s: Game, p: Player): boolean;
  appearance(s: Game, p: Player, ctx: any): any;
  isHidden(s: Game, p: Player): boolean;
  setupWarnings(s: Game, pool?: Record<string, number>): string[];
  moodOf(s: Game, pool: Record<string, number>): { clues: number; danger: number; deception: number; wildcards: number };
  explainPool(s: Game, pool: Record<string, number>): string[];
  swapOptions(s: Game, pool: Record<string, number>, id: string): { id: string; name: string; short: string; icon: string; team: Team; dw: number; inList: boolean; after: string }[];
  possibleRoles(s: Game, decoys: number): { id: string; name: string; team: Team; short: string; icon: string; decoy: boolean }[];
  stalemate(s: Game): { quietNights: number } | null;
  ackStalemate(s: Game): Game;
  restartGame(s: Game, mode: "same" | "reshuffle" | "setup", history?: ReadonlyMap<string, readonly string[]>): Game;
  describeAction(s: Game, a: Action): string;
  previewResult(s: Game, act: Action): { messages: string[]; about: string | null; pointed: string | null; roles: RoleRef[] | null; subject: string | null; exact: "is" | "was" | null; note: string | null; blocked: string | null };
  willView(s: Game, seat: string): WillView | null;
  pendingWills(s: Game): WillKey[];
  decideWill(s: Game, key: WillKey, body: string | null): boolean;
  shownWills(s: Game): ShownWill[];
  lockVote(s: Game, choice?: string | null): Game;
  unlockVote(s: Game): Game;
  showdown(s: Game): number;
  readonly WILL_LIMIT: number;
  exposedRole(s: Game, p: Player): string | null;
};
export default Engine;
