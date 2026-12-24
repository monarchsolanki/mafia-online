/* Omertà rules engine — pure game logic, no DOM. Works in browser and Node. */
'use strict';

/* ---------- utilities ---------- */
const clone = o => JSON.parse(JSON.stringify(o));
let _rng = Math.random;
const setRng = fn => { _rng = fn || Math.random; };
const rnd = n => Math.floor(_rng() * n);
const pick = a => a[rnd(a.length)];
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
let _uidc = 0;
const uid = (p = 'p') => p + Date.now().toString(36).slice(-4) + (++_uidc).toString(36) + Math.random().toString(36).slice(2, 5);
function seeded(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

/* ---------- ability kinds: resolution stage + defaults ---------- */
// prio: 1 detain/self-buff, 2 transport, 3 control, 4 roleblock/duel, 5 support, 6 attack, 7 information, 8 transformation
const KINDS = {
  jail:       { prio: 1, visits: false, target: 'other', verb: 'Jail' },
  alert:      { prio: 1, visits: false, target: 'self',  verb: 'Go on alert' },
  vest:       { prio: 1, visits: false, target: 'self',  verb: 'Wear a vest' },
  transport:  { prio: 2, visits: true,  target: 'two',   verb: 'Transport' },
  control:    { prio: 3, visits: true,  target: 'two',   verb: 'Control' },
  roleblock:  { prio: 4, visits: true,  target: 'other', verb: 'Roleblock' },
  duel:       { prio: 4, visits: true,  target: 'other', verb: 'Duel' },
  poison:     { prio: 5, visits: true,  target: 'other', verb: 'Poison' },
  frame:      { prio: 5, visits: true,  target: 'other', verb: 'Frame' },
  disguise:   { prio: 5, visits: true,  target: 'any',   verb: 'Disguise' },
  clean:      { prio: 5, visits: true,  target: 'other', verb: 'Clean' },
  douse:      { prio: 5, visits: true,  target: 'other', verb: 'Douse' },
  blackmail:  { prio: 5, visits: true,  target: 'other', verb: 'Blackmail' },
  silence:    { prio: 5, visits: true,  target: 'other', verb: 'Silence' },
  hypnotize:  { prio: 5, visits: false, target: 'other', verb: 'Hypnotize' },
  ambush:     { prio: 5, visits: true,  target: 'other', verb: 'Ambush at' },
  lovers:     { prio: 5, visits: false, target: 'two',   verb: 'Bind lovers' },
  heal:       { prio: 5, visits: true,  target: 'any',   verb: 'Heal' },
  guard:      { prio: 5, visits: true,  target: 'other', verb: 'Guard' },
  shield:     { prio: 5, visits: false, target: 'assigned', verb: 'Shield' },
  kill:       { prio: 6, visits: true,  target: 'other', verb: 'Attack' },
  rampage:    { prio: 6, visits: true,  target: 'any',   verb: 'Rampage at' },
  ignite:     { prio: 6, visits: false, target: 'none',  verb: 'Ignite' },
  factionKill:{ prio: 6, visits: true,  target: 'other', verb: 'Kill' },
  bite:       { prio: 6, visits: true,  target: 'other', verb: 'Bite' },
  checkSus:   { prio: 7, visits: true,  target: 'other', verb: 'Check', info: true },
  clue:       { prio: 7, visits: true,  target: 'other', verb: 'Investigate', info: true },
  checkRole:  { prio: 7, visits: true,  target: 'other', verb: 'Investigate', info: true },
  checkAlign: { prio: 7, visits: true,  target: 'other', verb: 'Investigate', info: true },
  checkGun:   { prio: 7, visits: true,  target: 'other', verb: 'Inspect', info: true },
  checkKiller:{ prio: 7, visits: true,  target: 'other', verb: 'Check', info: true },
  neighbours: { prio: 7, visits: false, target: 'none',  verb: 'Listen at the walls', info: true },
  autopsy:    { prio: 7, visits: false, target: 'none',  verb: 'Examine the body', info: true },
  tip:        { prio: 7, visits: false, target: 'none',  verb: 'Meet the contact', info: true },
  awaken:     { prio: 7, visits: false, target: 'other', verb: 'Seek the family', info: true },
  track:      { prio: 7, visits: true,  target: 'other', verb: 'Track', info: true },
  watch:      { prio: 7, visits: true,  target: 'other', verb: 'Watch', info: true },
  count:      { prio: 7, visits: true,  target: 'other', verb: 'Watch', info: true },
  spy:        { prio: 7, visits: false, target: 'none',  verb: 'Spy on the Mafia', info: true },
  psychic:    { prio: 7, visits: false, target: 'none',  verb: 'Receive a vision', info: true },
  medium:     { prio: 7, visits: false, target: 'dead',  verb: 'Contact', info: true },
  seekMafia:  { prio: 7, visits: false, target: 'other', verb: 'Point at', info: true },
  oracle:     { prio: 7, visits: false, target: 'other', verb: 'Mark', info: true },
  recruit:    { prio: 8, visits: true,  target: 'other', verb: 'Recruit' },
  remember:   { prio: 8, visits: false, target: 'dead',  verb: 'Remember' },
  revive:     { prio: 8, visits: false, target: 'deadTown', verb: 'Revive' },
  reveal:     { prio: 0, visits: false, target: 'self',  verb: 'Reveal', day: true },
  guess:      { prio: 0, visits: false, target: 'other', verb: 'Guess', day: true },
  accuse:     { prio: 0, visits: false, target: 'other', verb: 'Accuse', day: true },
};
// kinds a custom role may use
const CUSTOM_KINDS = ['heal','guard','roleblock','kill','checkSus','checkKiller','clue','checkRole','checkAlign','checkGun','track','watch','count','frame','disguise','blackmail','silence','vest','alert','douse','poison','medium'];

const TEAM_INFO = {
  town:    { name: 'Town',      side: 'town' },
  mafia:   { name: 'Mafia',     side: 'mafia' },
  cult:    { name: 'Cult',      side: 'neutral' },
  vampire: { name: 'Vampires',  side: 'neutral' },
  solo:    { name: 'Solo killer', side: 'neutral' },
  neutral: { name: 'Neutral',   side: 'neutral' },
};

const CLUE_NAMES = {
  weapons: 'Weapons', medicine: 'Medicine', paperwork: 'Paperwork', shadows: 'Shadows', watching: 'Watching',
  visitors: 'Visitors', whispers: 'Whispers', spirits: 'Spirits', survival: 'Survival', chaos: 'Chaos', common: 'Common folk',
};

/* ---------- role library ---------- */
// t: team, tags: filter categories, w: balance weight, wake: console order, def: base defense
function R(id, name, t, o) {
  return Object.assign({
    id, name, team: t, icon: 'mask', tags: [], short: '', desc: '', winText: '', def: 0, rbImmune: false, ctrlImmune: false, trImmune: false,
    sus: t === 'mafia', clue: 'common', gun: false, w: 0, diff: 1, minP: 5, wake: 90, abilities: [], knows: null, unique: false,
  }, o);
}
const WIN_TEXT = {
  town: 'Eliminate every Mafia member, killer and hostile faction.',
  mafia: 'Kill or out-vote everyone who opposes the Mafia.',
  cult: 'Make the Cult the last faction standing, or reach parity.',
  vampire: 'Make the Vampires the last faction standing, or reach parity.',
  solo: 'Be the last faction standing.',
};
const LIB = [
  /* ---- TOWN ---- */
  R('villager','Villager','town',{icon:'user',tags:['support'],w:1,short:'No ability. Your vote and your voice are your weapons.',desc:'You have no night ability. Listen, question, and vote out the killers.'}),
  R('doctor','Doctor','town',{icon:'cross',tags:['protective'],w:4,wake:60,clue:'medicine',short:'Heal one player each night.',desc:'Each night, heal one player. They gain Powerful defense tonight and any poison is cured. You may heal yourself once.',abilities:[{id:'heal',kind:'heal'}]}),
  R('police','Police','town',{icon:'badge',tags:['investigative','information'],w:6,wake:70,clue:'watching',short:'Point at a player: thumbs up if they are Mafia, thumbs down if not.',desc:'Each night, point at one player. The Game Master gives you a thumbs up if they are Mafia, and a thumbs down if they are not. A Framer can make an innocent look guilty, and a Disguiser can hide a Mafia member.',abilities:[{id:'inv',kind:'checkSus'}]}),
  R('investigator','Investigator','town',{icon:'search',tags:['investigative','information'],w:4,wake:71,clue:'paperwork',short:'Learn four roles your target could be.',desc:'Each night, investigate one player. You learn four roles they could be, all of them roles in this game. One of them is their role (unless a Disguiser or Framer got to them first), and never more than one of the four is an evil role.',abilities:[{id:'inv',kind:'clue'}]}),
  R('vigilante','Vigilante','town',{icon:'crosshair',tags:['killing'],w:4,wake:65,clue:'weapons',gun:true,short:'Shoot a player at night. 3 bullets.',desc:'From Night 2, you may shoot one player (Basic attack). You have 3 bullets. If you kill a Town member you will die of guilt the next night.',abilities:[{id:'shoot',kind:'kill',attack:1,uses:3,nights:'notFirst',vig:true}]}),
  R('bodyguard','Bodyguard','town',{icon:'shield',tags:['protective','killing'],w:3,wake:61,clue:'shadows',gun:true,short:'Guard a player and die in their place.',desc:'Each night, guard one other player. If they are attacked, you take the hit and strike back at the attacker with a Powerful attack.',abilities:[{id:'guard',kind:'guard'}]}),
  R('mayor','Mayor','town',{icon:'crown',tags:['support'],w:3,unique:true,clue:'paperwork',short:'Reveal yourself for extra votes (3, later 2).',desc:'Once during any day, you may reveal yourself. From then on your vote counts as 3 votes while more than 7 players are alive, then 2 votes, but Doctors can no longer heal you.',abilities:[{id:'reveal',kind:'reveal',uses:1}]}),
  R('jailkeeper','Jailkeeper','town',{icon:'lock',tags:['protective','roleblock','killing'],w:5,unique:true,wake:10,clue:'shadows',gun:true,short:'Jail a player: they are blocked and protected.',desc:'Each night, jail one player. Their action is cancelled and they gain Powerful defense. Twice per game you may execute your prisoner instead (Unstoppable). Executing a Town member costs you your remaining executions. A roleblock on you stops your jail — unless you are jailing that very roleblocker: then your jail wins and their block never happens.',abilities:[{id:'jail',kind:'jail',executes:2}]}),
  R('tracker','Tracker','town',{icon:'footprints',tags:['investigative','information'],w:3,wake:73,clue:'paperwork',short:'See who your target visited.',desc:'Each night, follow one player and learn whom they visited.',abilities:[{id:'track',kind:'track'}]}),
  R('lookout','Lookout','town',{icon:'eye',tags:['investigative','information'],w:3,wake:74,clue:'watching',short:'See who visited your target.',desc:'Each night, watch one house and learn the names of everyone who visited it.',abilities:[{id:'watch',kind:'watch'}]}),
  R('watcher','Watcher','town',{icon:'telescope',tags:['information'],w:2,wake:75,clue:'watching',short:'Count visitors; did the target go out?',desc:'Each night, watch one house. You learn how many visitors it received and whether its owner went out.',abilities:[{id:'count',kind:'count'}]}),
  R('escort','Escort','town',{icon:'ban',tags:['roleblock','support'],w:3,wake:25,rbImmune:true,clue:'visitors',short:'Roleblock a player for the night.',desc:'Each night, distract one player so their night action fails. You cannot be roleblocked. Beware: blocking a Serial Killer gets you attacked.',abilities:[{id:'block',kind:'roleblock'}]}),
  R('veteran','Veteran','town',{icon:'medal',tags:['killing','protective'],w:3,wake:20,rbImmune:true,ctrlImmune:true,trImmune:true,clue:'weapons',gun:true,short:'Go on alert and shoot every visitor.',desc:'Three times per game, go on alert: you gain Basic defense and shoot everyone who visits you (Powerful attack) — friend or foe.',abilities:[{id:'alert',kind:'alert',uses:3}]}),
  R('medium','Medium','town',{icon:'candle',tags:['information','support'],w:2,wake:77,clue:'whispers',short:'Speak with the dead.',desc:'Each night, contact a dead player and learn their true role, even if it was hidden. The Game Master may relay one yes/no question to them.',abilities:[{id:'seance',kind:'medium'}]}),
  R('psychic','Psychic','town',{icon:'sparkle',tags:['information'],w:3,wake:79,clue:'spirits',short:'Receive visions about who is evil.',desc:'You receive a vision each night. Odd nights: three names, at least one evil. Even nights: two names, at least one good.',abilities:[{id:'vision',kind:'psychic'}]}),
  R('gunsmith','Gunsmith','town',{icon:'gun',tags:['investigative','information'],w:3,wake:72,clue:'spirits',short:'Learn whether a player carries a weapon.',desc:'Each night, inspect one player to learn whether they have a killing ability. Framed players look armed.',abilities:[{id:'inspect',kind:'checkGun'}]}),
  R('oracle','Oracle','town',{icon:'orb',tags:['information'],w:2,wake:78,clue:'spirits',short:'If you die, your last mark is revealed.',desc:'Each night, mark one player. If you die, the role of the last player you marked is revealed to everyone.',abilities:[{id:'mark',kind:'oracle'}]}),
  R('goodguesser','Good Guesser','town',{icon:'dice',tags:['killing','chaos'],w:3,clue:'common',gun:true,diff:2,short:'Guess a player\'s role by day. Right: they die. Wrong: you die.',desc:'During the day, name a player and the exact role you think they hold. A correct guess kills them; a wrong guess kills you. Limited shots.',abilities:[{id:'guess',kind:'guess',uses:'guessShots'}]}),
  R('transporter','Transporter','town',{icon:'swap',tags:['support','chaos'],w:3,wake:15,rbImmune:true,ctrlImmune:true,clue:'visitors',diff:3,short:'Swap two players: every action on one hits the other.',desc:'Each night, pick two players (yourself included). Every action targeting one of them hits the other instead.',abilities:[{id:'swap',kind:'transport'}]}),
  R('spy','Spy','town',{icon:'ear',tags:['information'],w:3,wake:76,clue:'watching',diff:2,short:'Learn whom the Mafia visited.',desc:'Each night you overhear the Mafia and learn every player they visited.',abilities:[{id:'spy',kind:'spy'}]}),
  R('priest','Priest','town',{icon:'ankh',tags:['protective','support'],w:3,unique:true,wake:86,clue:'whispers',diff:2,short:'Revive one dead Town member.',desc:'Once per game, choose a dead Town member. They return to life at dawn.',abilities:[{id:'revive',kind:'revive',uses:1}]}),
  R('hunter','Hunter','town',{icon:'bow',tags:['killing'],w:2,clue:'weapons',gun:true,short:'When you die, take one player with you.',desc:'You have no night action. When you die — by night or by vote — you immediately shoot one player of your choice.',onDeath:'hunter'}),
  R('cupid','Cupid','town',{icon:'heart',tags:['chaos','support'],w:0,unique:true,wake:5,clue:'chaos',diff:2,short:'Night 1: bind two lovers. If one dies, both die.',desc:'On Night 1, bind two players as lovers (you may choose yourself). If one lover dies, the other dies of heartbreak.',abilities:[{id:'bind',kind:'lovers',uses:1,nights:'first'}]}),
  R('twin','Twin','town',{icon:'twins',tags:['support','information'],w:2,clue:'common',knows:'twin',short:'You know the other Twin — a guaranteed ally.',desc:'You start the game knowing who the other Twin is. You can trust each other completely.'}),
  R('prince','Prince','town',{icon:'tiara',tags:['protective'],w:2,unique:true,clue:'survival',short:'Survive your first execution.',desc:'The first time you are voted out, you survive and your role is revealed. The second time, you die.'}),
  R('marshal','Marshal','town',{icon:'star',tags:['investigative','information'],w:5,wake:70.5,clue:'watching',short:'Check a player: thumbs up if they are any kind of killer.',desc:'Each night, check one player. The Game Master gives you a thumbs up if they are a killer — Mafia, a Serial Killer, an Arsonist, a Werewolf or a Vampire — and a thumbs down if not. A Framer or a Black Sheep looks like a killer; a Disguiser or a Sleeper does not.',abilities:[{id:'check',kind:'checkKiller'}]}),
  R('neighbour','Nosy Neighbour','town',{icon:'home',tags:['information'],w:3,wake:79.5,clue:'whispers',diff:2,short:'Learn how many of the two players beside you are killers.',desc:'You hear everything through the walls. Each night you learn how many of your two living neighbours — the nearest living player on each side, in seating order — are killers: 0, 1 or 2. Frames, disguises and the Black Sheep fool you too.',abilities:[{id:'listen',kind:'neighbours'}]}),
  R('mortician','Mortician','town',{icon:'coffin',tags:['information'],w:2,wake:77.5,clue:'spirits',short:'Learn the true role of whoever the town executed.',desc:'Each night after an execution, you prepare the body and learn the true role of the player the town executed that day — even when roles stay hidden, and even if a Janitor was at work.',abilities:[{id:'autopsy',kind:'autopsy'}]}),
  R('blacksheep','Black Sheep','town',{icon:'sheep',tags:['chaos'],w:0,clue:'chaos',diff:2,looksGuilty:true,short:'Loyal to the Town, but every check says you are Mafia.',desc:'You are Town through and through, and you have no night power. But every check made on you — the Police, the Marshal, the Investigator, the Gunsmith and the rest — says you are armed Mafia. Your word is all you have.'}),
  R('tipster','Tipster','town',{icon:'note',tags:['information'],w:3,unique:true,wake:6,clue:'paperwork',short:'Night 1: two names. One is Mafia, one is Town.',desc:'On Night 1 your contact slips you two names. One of them is a Mafia member and the other is Town — but you are not told which is which. Disguises and frames do not touch a tip.',abilities:[{id:'tip',kind:'tip',nights:'first'}]}),
  R('accuser','Accuser','town',{icon:'gavel',tags:['support','information'],w:2,clue:'paperwork',diff:2,short:'Once, by day: name a player\'s exact role. Right, and they are exposed.',desc:'Once per game, during the day, publicly name a player and the exact role you believe they hold. Right: their role is exposed to everyone, and their ability fails the next night. Wrong: you lose your vote today and tomorrow.',abilities:[{id:'accuse',kind:'accuse',uses:1}]}),
  R('saint','Saint','town',{icon:'halo',tags:['chaos'],w:0,unique:true,clue:'survival',minP:7,short:'Town. If the town ever executes you, the Mafia win.',desc:'You are a good soul with no night power. The town must never vote you out: if you are executed, the Mafia win on the spot. Dying at night is fine — only the town\'s vote dooms them.'}),
  R('drunk','Drunk','town',{icon:'bottle',tags:['chaos'],w:-3,clue:'common',diff:3,overlay:true,short:'An extra card: one Town player is secretly drunk.',desc:'Not a seat of its own — add it on top of the role list (8 players, 9 roles). At the deal it lands on a Town player with a power role, who keeps their role and never learns they are drunk. Each night their action fails and their information is wrong 80% of the time. Only the Game Master knows; the final reveal shows it.'}),
  /* ---- MAFIA ---- */
  R('mafia','Mafia','mafia',{icon:'knife',tags:['killing'],w:-5,gun:true,knows:'mafia',short:'The rank-and-file killer. Can carry out the family\'s kill.',desc:'You know your fellow Mafia. Each night the family chooses one victim, and you may be the one who carries out the kill. If the Godfather dies and there is no Mafioso, you take over.'}),
  R('godfather','Godfather','mafia',{icon:'fedora',tags:['killing'],w:-6,unique:true,def:1,clue:'shadows',gun:true,knows:'mafia',short:'Leads the Mafia and survives a normal attack.',desc:'You lead the Mafia and have Basic defense, so a normal attack will not kill you. If you die, the Mafioso — or failing that, a Mafia member — takes your place. (House-rule option: the Godfather can fool the Police.)'}),
  R('mafioso','Mafioso','mafia',{icon:'knife',tags:['killing'],w:-5,clue:'weapons',gun:true,knows:'mafia',short:'The Godfather\'s chosen heir. First to carry out the kill, first in line to lead.',desc:'You are a Mafia member with two privileges: you carry out the kill by default, and if the Godfather dies you are promoted ahead of any plain Mafia.'}),
  R('strongman','Strongman','mafia',{icon:'fist',tags:['killing'],w:-6,clue:'shadows',gun:true,knows:'mafia',diff:2,short:'Twice per game, the Mafia kill becomes unstoppable.',desc:'When you carry out the Mafia kill, you may use a strong kill (twice per game) that pierces heals and jail.',abilities:[{id:'strong',kind:'kill',uses:2,viaFaction:true}]}),
  R('silencer','Silencer','mafia',{icon:'mute',tags:['support','chaos'],w:-6,wake:31,clue:'whispers',knows:'mafia',short:'Your target cannot vote tomorrow.',desc:'Each night, choose a player. They cannot vote during the next day.',abilities:[{id:'silence',kind:'silence'}]}),
  R('silentmafia','Silent Mafia','mafia',{icon:'hand',tags:['investigative','information'],w:-4,wake:42,rbImmune:true,ctrlImmune:true,hiddenMember:true,clue:'whispers',knows:null,diff:2,short:'On the Mafia\'s side but doesn\'t know them. Point each night — a thumbs up means Mafia.',desc:'You are on the Mafia\'s side, but you do not know who they are — and they do not know you. They may even kill you. Each night, point at one player: the Game Master gives a thumbs up only if that player is Mafia. Find the family, then back them in the vote.',winText:'Win with the Mafia. If every real Mafia member dies, you lose with them.',abilities:[{id:'seek',kind:'seekMafia'}]}),
  R('blackmailer','Blackmailer','mafia',{icon:'envelope',tags:['support'],w:-6,wake:32,clue:'whispers',knows:'mafia',short:'Your target cannot speak tomorrow.',desc:'Each night, blackmail one player. They may not speak during the next day, though they may still vote.',abilities:[{id:'bm',kind:'blackmail'}]}),
  R('consort','Mafia Roleblocker','mafia',{icon:'ban',tags:['roleblock','support'],w:-6,wake:30,rbImmune:true,clue:'visitors',knows:'mafia',short:'Blocks one player\'s night ability — usually a Town power role.',desc:'Each night, choose one player. Their night ability fails tonight. You cannot be roleblocked yourself. (Called the Consort in some rule sets.)',abilities:[{id:'block',kind:'roleblock'}]}),
  R('consigliere','Consigliere','mafia',{icon:'scroll',tags:['investigative','information'],w:-7,wake:39,clue:'paperwork',knows:'mafia',short:'Learn a player\'s exact role.',desc:'Each night, learn the exact role of one player.',abilities:[{id:'inv',kind:'checkRole'}]}),
  R('mafiainv','Mafia Investigator','mafia',{icon:'search',tags:['investigative','information'],w:-6,wake:40,clue:'watching',knows:'mafia',short:'Learn which faction a player belongs to.',desc:'Each night, learn whether one player is Town, Mafia, Neutral, Cult or Vampire.',abilities:[{id:'inv',kind:'checkAlign'}]}),
  R('framer','Framer','mafia',{icon:'frame',tags:['support','chaos'],w:-6,wake:33,clue:'chaos',knows:'mafia',short:'Make an innocent look guilty.',desc:'Each night, frame one player. Tonight the Police get a thumbs up on them, and every other check sees them as armed Mafia.',abilities:[{id:'frame',kind:'frame'}]}),
  R('disguiser','Disguiser','mafia',{icon:'mask',tags:['support','chaos'],w:-6,wake:34,clue:'medicine',knows:'mafia',diff:2,short:'Make a player look like a harmless Villager.',desc:'Each night, disguise one player (often a teammate). Tonight the Police get a thumbs down on them, and every other check sees a harmless Villager.',abilities:[{id:'disguise',kind:'disguise'}]}),
  R('janitor','Janitor','mafia',{icon:'broom',tags:['support','chaos'],w:-6,wake:35,clue:'whispers',knows:'mafia',short:'Hide the role of a player who dies tonight.',desc:'Each night, clean a player. If they die tonight, their role is hidden from everyone and revealed only to you. 3 cleans, spent only when the target dies.',abilities:[{id:'clean',kind:'clean',uses:3}]}),
  R('hypnotist','Hypnotist','mafia',{icon:'spiral',tags:['chaos','support'],w:-6,wake:36,clue:'visitors',knows:'mafia',diff:2,short:'Plant a false night message.',desc:'Each night, send one player a fake message such as "You were roleblocked" or "You were healed".',abilities:[{id:'hyp',kind:'hypnotize'}]}),
  R('ambusher','Ambusher','mafia',{icon:'dagger',tags:['killing'],w:-6,wake:38,clue:'weapons',gun:true,knows:'mafia',diff:2,short:'Lie in wait and kill a visitor.',desc:'Each night, wait outside a house. One non-Mafia visitor is attacked (Basic).',abilities:[{id:'ambush',kind:'ambush'}]}),
  R('poisoner','Poisoner','mafia',{icon:'vial',tags:['killing'],w:-6,wake:37,clue:'medicine',gun:true,knows:'mafia',diff:2,short:'Poison: the target dies at the end of the next night.',desc:'Each night, poison one player. They die at the end of the following night unless a Doctor heals them in time.',abilities:[{id:'poison',kind:'poison'}]}),
  R('sleeper','Sleeper','mafia',{icon:'moon',tags:['chaos','information'],w:-5,wake:42.5,clue:'common',gun:true,hiddenMember:true,looksInnocent:true,knows:null,diff:3,short:'A Mafia member asleep among the Town. Find the family to wake up.',desc:'You are Mafia, but you start asleep: you do not know the family and they do not know you — they may even kill you. Every check says you are a harmless Villager. Each night, seek one player. If they are Mafia, you wake: from the next night you know the family, they know you, and you share their kill.',winText:'Win with the Mafia.',abilities:[{id:'seek',kind:'awaken'}]}),
  R('sawbones','Sawbones','mafia',{icon:'bandage',tags:['protective','support'],w:-5,wake:41,clue:'medicine',knows:'mafia',short:'The family\'s back-alley medic. Patch one player each night.',desc:'Each night, patch up one player — usually a family member under suspicion. They survive a normal (Basic) attack tonight, though not a Powerful one, and any poison is cured. The house rules for the Doctor\'s self-heal and repeat heals apply to you too.',abilities:[{id:'patch',kind:'heal',level:1}]}),
  R('evilguesser','Evil Guesser','mafia',{icon:'dice',tags:['killing','chaos'],w:-6,clue:'common',gun:true,knows:'mafia',diff:2,short:'Guess roles by day. Right: they die. Wrong: you die.',desc:'During the day, name a player and the exact role you think they hold. A correct guess kills them; a wrong guess kills you.',abilities:[{id:'guess',kind:'guess',uses:'guessShots'}]}),
  /* ---- NEUTRAL ---- */
  R('jester','Jester','neutral',{icon:'jester',tags:['chaos'],w:-1,clue:'chaos',short:'Get yourself voted out.',desc:'You win if the town executes you, and the game ends right then with you as the winner. (If the Game Master turns that rule off, the game goes on and you haunt one of the players who voted for you: they die the next night.)',winText:'Be executed by the town\'s vote.',win:'jester'}),
  R('executioner','Executioner','neutral',{icon:'noose',tags:['chaos'],w:-2,def:1,clue:'survival',short:'Get your target executed.',desc:'You are given a Town target. Win by getting them executed. You have Basic defense. If your target dies another way, you become a Jester.',winText:'Get your target executed by vote.',win:'executioner'}),
  R('survivor','Survivor','neutral',{icon:'vest',tags:['protective'],w:0,wake:21,clue:'survival',short:'Just survive. 4 vests.',desc:'You win if you are alive at the end, whoever wins. Four times per game, wear a vest for Basic defense.',winText:'Be alive when the game ends.',win:'survivor',abilities:[{id:'vest',kind:'vest',uses:4}]}),
  R('guardian','Guardian Angel','neutral',{icon:'wings',tags:['protective'],w:1,wake:62,clue:'survival',diff:2,short:'Keep your assigned player alive.',desc:'You are given a target. Twice per game, shield them from anywhere (Powerful defense). You win if they are alive at the end, even if you are dead. If they die, you become a Survivor.',winText:'Your target is alive at the end.',win:'guardian',abilities:[{id:'shield',kind:'shield',uses:2}]}),
  R('amnesiac','Amnesiac','neutral',{icon:'cloud',tags:['chaos'],w:0,wake:85,clue:'survival',diff:2,short:'Take the role of a dead player.',desc:'Once per game, choose a dead player. You become their role and join their team.',winText:'Remember a role, then win with it.',win:'amnesiac',abilities:[{id:'remember',kind:'remember',uses:1}]}),
  R('politician','Politician','neutral',{icon:'podium',tags:['chaos'],w:-1,clue:'paperwork',appearsTown:true,diff:2,short:'Back the winning side of every vote.',desc:'You appear Town. You win if you are alive at the end and you voted for the executed player in at least half of all executions.',winText:'Be alive and on the right side of half the executions.',win:'politician'}),
  R('witch','Witch','neutral',{icon:'cauldron',tags:['chaos'],w:-3,wake:30.5,clue:'spirits',diff:3,short:'Control a player\'s action.',desc:'Each night, force one player to use their ability on a target you choose. You learn their role. If blocked on your turn, you control nobody and learn nothing. Witches act in call order. You win if you are alive and the Town does not win.',winText:'Be alive when the Town loses.',win:'witch',abilities:[{id:'control',kind:'control'}]}),
  R('pirate','Pirate','neutral',{icon:'skullbones',tags:['killing','chaos'],w:-3,wake:28,rbImmune:true,clue:'visitors',gun:true,diff:2,short:'Duel a player each night. Win two duels.',desc:'Each night, duel a player (not the same one twice in a row). The Game Master runs a quick rock-paper-scissors. Win and your target is roleblocked and plundered (Powerful attack). Two wins and you win.',winText:'Win two duels.',win:'pirate',abilities:[{id:'duel',kind:'duel'}]}),
  R('serialkiller','Serial Killer','solo',{icon:'knife',tags:['killing'],w:-7,wake:45,def:1,rbImmune:true,clue:'medicine',gun:true,short:'Kill one player every night.',desc:'Each night, attack one player (Basic). You have Basic defense and cannot be roleblocked — anyone who tries is attacked too.',retaliate:1,abilities:[{id:'kill',kind:'kill',attack:1}]}),
  R('arsonist','Arsonist','solo',{icon:'flame',tags:['killing','chaos'],w:-7,wake:46,def:1,clue:'shadows',gun:true,diff:2,short:'Douse players, then burn them all.',desc:'Each night, douse one player in gasoline or ignite everyone doused (Unstoppable). Anyone who visits you is doused. You have Basic defense.',abilities:[{id:'douse',kind:'douse'},{id:'ignite',kind:'ignite'}]}),
  R('werewolf','Werewolf','solo',{icon:'wolf',tags:['killing'],w:-8,wake:47,def:1,rbImmune:true,clue:'chaos',gun:true,diff:2,short:'On full moons, maul a house and every visitor.',desc:'On even nights (full moon), rampage at a house: its owner and every visitor suffer a Powerful attack. Stay home to maul your own visitors. You have Basic defense, and the Police give you a thumbs down — you are not Mafia.',retaliate:2,abilities:[{id:'rampage',kind:'rampage',attack:2,nights:'even'}]}),
  R('cultleader','Cult Leader','cult',{icon:'eye3',tags:['chaos'],w:-7,unique:true,wake:50,clue:'spirits',knows:'cult',diff:3,short:'Recruit players into your Cult.',desc:'Each night, recruit one player into the Cult. Mafia, killers, Vampires, jailed or protected players resist. If you die, your oldest follower takes over.',abilities:[{id:'recruit',kind:'recruit'}]}),
  R('cultist','Cultist','cult',{icon:'hood',tags:['chaos'],w:-3,clue:'common',knows:'cult',short:'A follower of the Cult.',desc:'You have joined the Cult. You know your fellow members. Help the Cult take over the town.'}),
  R('vampire','Vampire','vampire',{icon:'fang',tags:['killing','chaos'],w:-6,clue:'chaos',gun:true,knows:'vampire',diff:3,short:'Bite players to turn them into Vampires.',desc:'Each night the Vampires bite one player. Town and neutral targets become Vampires (up to the cap); others are attacked (Basic).'}),
];
LIB.forEach(r => { if (!r.winText) r.winText = WIN_TEXT[r.team] || ''; if (!r.win) r.win = r.team; });
const LIBMAP = Object.fromEntries(LIB.map(r => [r.id, r]));
const ORDER = LIB.map(r => r.id);

const hasOwn = (o, k) => !!o && typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
// own keys only: an id such as "constructor" or "__proto__" (from a shared link, an old save) is not a role
function getRole(s, id) { return (s && hasOwn(s.customRoles, id) && s.customRoles[id]) || (hasOwn(LIBMAP, id) && LIBMAP[id]) || null; }
function allRoles(s) { return LIB.concat(Object.values((s && s.customRoles) || {})); }
function abilityDef(s, roleId, abId) { const r = getRole(s, roleId); return r && r.abilities.find(a => a.id === abId); }
function kindOf(ab) { return KINDS[ab.kind] || {}; }
function rolesInClue(s, clue) { return allRoles(s).filter(r => r.clue === clue && r.id !== 'cultist').map(r => r.name); }
// Every role that exists in this game right now: dealt, converted into, or started as.
function rolesInGame(s) {
  const ids = new Set(); for (const p of s.players) if (p.roleId) ids.add(p.roleId);
  for (const r of s.initialRoles || []) ids.add(r.roleId);
  return ids;
}
function hashSeed(str) { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h || 7; }
// What an Investigator is told: four roles, all of them in this game, one of them the role the target shows.
// Never more than one evil role: if the target shows an evil role it is the only one, with Town and Neutral roles around it;
// if the target shows a good role, half the time one evil role from the game is mixed in as a decoy, so an evil name on the
// list does not prove guilt. `hide` keeps a role off the list (the real role of a disguised or framed player).
// Same inputs always give the same list, so the Game Master's preview equals the real result.
const CLUE_SIZE = 4, CLUE_DECOY_ODDS = 0.5;
function evilRole(r) { return ['mafia', 'cult', 'vampire', 'solo'].includes(r.team) || r.id === 'witch'; }
// A role named in a private answer, with what a card needs to draw it (its picture, team and icon).
function roleRef(r) { return { id: r.id, name: r.name, team: r.team, icon: r.icon }; }
// The extra a private answer carries when it names one exact role: the card shows that role's picture, not just its name.
// verb: 'is' (a living player checked tonight) or 'was' (a body). note: anything else the answer says, shown under the card.
function exactRole(r, subject, verb, note) { return r ? Object.assign({ roles: [roleRef(r)], subject, exact: verb }, note ? { note } : {}) : {}; }
function clueRoles(s, shownId, key, hide) {
  const inGame = rolesInGame(s);
  const lib = inGame.size ? allRoles(s).filter(r => inGame.has(r.id)) : allRoles(s).filter(r => r.id !== 'cultist');
  const shown = getRole(s, shownId);
  const rand = seeded(hashSeed(key));
  const others = lib.filter(r => r.id !== shownId && r.id !== hide);
  for (let i = others.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [others[i], others[j]] = [others[j], others[i]]; }
  const list = shown ? [shown] : [];
  if (!(shown && evilRole(shown)) && rand() < CLUE_DECOY_ODDS) { const decoy = others.find(evilRole); if (decoy) list.push(decoy); }
  for (const r of others) { if (list.length >= CLUE_SIZE) break; if (!evilRole(r) && !list.includes(r)) list.push(r); }
  return list.map(roleRef).sort((a, b) => a.name.localeCompare(b.name));
}
// The role an Investigator's check lands on: the real one, unless a Disguiser or Framer got there first.
function clueShown(s, p, ctx, key) {
  const inGame = [...rolesInGame(s)].map(id => getRole(s, id)).filter(Boolean);
  const rand = seeded(hashSeed(key + '|shown'));
  const choose = list => (list.length ? list[Math.floor(rand() * list.length)].id : null);
  const own = getRole(s, p.roleId) || {};
  if (ctx.disguised.has(p.id) || own.looksInnocent) { const good = inGame.filter(r => !evilRole(r) && r.id !== p.roleId); return { id: good.some(r => r.id === 'villager') ? 'villager' : choose(good) || 'villager', hide: p.roleId }; }
  if (ctx.framed.has(p.id) || own.looksGuilty) { const bad = inGame.filter(r => evilRole(r) && r.id !== p.roleId); return { id: choose(bad) || 'mafia', hide: p.roleId }; }
  return { id: p.roleId, hide: null };
}

/* ---------- configuration ---------- */
const DEFAULT_CONFIG = {
  fairDeal: true, revealOnDeath: true, showCause: true, selfHeal: 'once', healMode: 'all', doctorNotified: true,
  godfatherInnocent: false, nkSuspicious: false, shareRoles: false, cfgv: 5, mafiaBackup: false, promote: true,
  vigTown: 'guilt', vigNight1: false, noKillN1: false, exeFallback: 'jester', jesterHaunt: true, jesterEnds: true,
  showdown: true,
  voteMode: 'plurality', ghostVotes: false, ballotTimer: 0, healRepeat: true, lastStand: false, // day votes, dead players' one vote, Doctor repeats, the Mafia's last stand
  guessShots: 2, guessWrong: 'die', voteThreshold: 'plurality', voteTie: 'none', allowSkip: true, mayorWeight: 'auto', mayorOnce: false,
  parity: true, bluffDead: true, announceAmnesiac: true, convertCap: 4,
  dayTimer: 5, nightTimer: 0, godPin: '', stalemateCycles: 3, lastWords: 30, wills: false,
  phoneActions: 'off', mafiaChat: 'night', brain: true, // online rooms: night choices made on players' phones, and the silent faction chat
  afterlife: true, // online rooms: players who are out guess the Mafia and the winner on their phones
};
const HYPNO_MSGS = [
  'You were roleblocked!', 'You were attacked, but someone nursed you back to health!', 'You were transported to another location.',
  'You were doused in gasoline!', 'Someone attacked you, but a Bodyguard fought them off!', 'You were controlled by a Witch.',
];

/* ---------- game creation & players ---------- */
const COLORS = ['#e05a5a','#e0925a','#d9b44a','#8fbf5a','#4fb38f','#4aa8c9','#6b8de0','#9a7be0','#c86bc9','#e06b9a','#b08a6b','#7f9aa8'];
function newGame() {
  return {
    v: 1, id: uid('g'), createdAt: Date.now(), startedAt: null, endedAt: null,
    phase: 'setup', night: 0, day: 0, players: [], customRoles: {},
    setup: { style: 'basic', pool: {}, seed: 1, autoRecommend: true },
    config: clone(DEFAULT_CONFIG), actions: [], dayState: null, pending: [], scheduled: [], deaths: [], events: [],
    reports: {}, votes: [], publicNotes: [], winPrompt: null, result: null, executions: 0, initialRoles: [],
  };
}
function addPlayer(s, name) {
  const p = { id: uid('p'), name: String(name).trim().slice(0, 24) || 'Player', color: COLORS[s.players.length % COLORS.length], roleId: null, team: null, alive: true, fx: {}, uses: {}, meta: {}, lock: false };
  s.players.push(p); return p;
}
function getP(s, id) { return s.players.find(p => p.id === id); }
function pname(s, id) { const p = getP(s, id); return p ? p.name : '?'; }

/* ---------- role assignment ---------- */
function initUses(s, role) {
  const u = {};
  for (const ab of role.abilities || []) {
    if (ab.uses === 'guessShots') u[ab.id] = s.config.guessShots;
    else if (typeof ab.uses === 'number') u[ab.id] = ab.uses;
    if (ab.executes) u.execute = ab.executes;
  }
  return u;
}
function setRole(s, p, roleId, opt = {}) {
  const role = getRole(s, roleId); if (!role) throw new Error('Unknown role ' + roleId);
  p.roleId = roleId; if (!opt.keepTeam) p.team = role.team;
  p.uses = initUses(s, role);
  if (!opt.keepMeta) { const drunk = p.meta && p.meta.drunk; p.meta = { joined: s.night || 0 }; if (drunk) p.meta.drunk = true; } // the Drunk card stays with the player
  ensureRoleMeta(s, p);
}
// A role change in the middle of a game. The player has to be told and shown their new card, so every change is kept in
// s.roleNews: a night's changes reach the player with that night's results (the dawn), a day's at once. Both the Game
// Master's screen and the player's phone read it from there. `at` counts the deaths before the change, so the replay can
// tell a day's changes and deaths in the order they happened.
function changeRole(s, p, roleId, text, rep, opt = {}) {
  const from = p.roleId, fromTeam = p.team, fromUses = Object.assign({}, p.uses), fromMeta = Object.assign({}, p.meta), fromFake = p.roleId === 'drunk' ? p.meta.fake || null : null;
  setRole(s, p, roleId, opt); if (opt.team) p.team = opt.team;
  if (typeof text === 'function') text = text(p); // a Drunk is told the role they believe they have, never "Drunk"
  (s.roleNews = s.roleNews || []).push({ key: uid('rc'), pid: p.id, from, fromTeam, fromUses, fromMeta, fromFake, to: p.roleId, toFake: p.roleId === 'drunk' ? p.meta.fake || null : null, text, night: rep ? rep.night : null, ph: phaseTag(s), at: (s.deaths || []).length });
  if (rep) rep.messages.push({ to: p.id, text, tag: 'status', newRole: p.roleId });
}
const DRUNK_FAKES = ['doctor','police','investigator','lookout','tracker','gunsmith','bodyguard','escort','watcher'];
// any role change fills in what the role needs: Executioner/Guardian targets, the Drunk's believed role
function ensureRoleMeta(s, p) {
  const live = q => q.alive !== false && q.id !== p.id;
  if (p.roleId === 'executioner' && !(p.meta.target && getP(s, p.meta.target))) {
    const c = s.players.filter(q => live(q) && q.team === 'town' && !['mayor', 'jailkeeper'].includes(q.roleId)); const c2 = c.length ? c : s.players.filter(q => live(q) && q.team === 'town');
    p.meta.target = c2.length ? pick(c2).id : null;
  }
  if (p.roleId === 'guardian' && !(p.meta.target && getP(s, p.meta.target))) { const c = s.players.filter(live); p.meta.target = c.length ? pick(c).id : null; }
  if (p.roleId === 'drunk' && !p.meta.fake) p.meta.fake = pick(DRUNK_FAKES);
}
function poolList(pool) { const out = []; for (const id of ORDER.concat(Object.keys(pool).filter(k => !LIBMAP[k]))) { const n = pool[id] | 0; for (let i = 0; i < n; i++) out.push(id); } return out; }
// The Drunk is an extra card laid on top of a dealt role, not a seat: 8 players use 9 roles when one is the Drunk.
function seatList(pool) { return poolList(pool).filter(id => id !== 'drunk'); }
function drunkCards(pool) { return Math.max(0, (pool && pool.drunk) | 0); }
const DRUNK_ODDS = 0.8;
// A role the Drunk card can matter for: one with a night action (a Mayor, Prince or Twin has nothing to fail).
function actsAtNight(r) { return !!r && (r.abilities || []).some(a => KINDS[a.kind] && !KINDS[a.kind].day && !a.viaFaction); }
// Who can be made drunk at random: Town players whose role acts at night (never a Villager).
function drunkCandidates(s) { return s.players.filter(p => p.team === 'town' && p.roleId && !['villager', 'drunk'].includes(p.roleId) && actsAtNight(getRole(s, p.roleId))); }
/** Does this drunk player's action fail tonight? Seeded, so the Game Master can be told in advance. */
function drunkFails(s, pid, night) {
  const p = getP(s, pid); if (!p || !p.meta.drunk) return false;
  const odds = typeof s.config.drunkOdds === 'number' ? s.config.drunkOdds : DRUNK_ODDS;
  return seeded(hashSeed(`${s.id}|${night == null ? s.night : night}|${pid}|drunk`))() < odds;
}
function setDrunk(s, pid, on) {
  const p = getP(s, pid); if (!p) return s;
  if (on) p.meta.drunk = true; else delete p.meta.drunk;
  const ir = (s.initialRoles || []).find(x => x.id === pid); if (ir) { if (on) ir.drunk = true; else delete ir.drunk; }
  return s;
}
// Lays the Drunk cards. Players who already hold one (the Game Master moved it there) keep it; the rest are dealt at random.
function placeDrunks(s) {
  let k = drunkCards(s.setup.pool);
  const kept = s.players.filter(p => p.meta.drunk).slice(0, k);
  for (const p of s.players) if (!kept.includes(p)) delete p.meta.drunk;
  k -= kept.length; if (k <= 0) return;
  const cands = shuffle(drunkCandidates(s).filter(p => !kept.includes(p)));
  const town = s.players.filter(p => p.team === 'town' && !kept.includes(p) && !cands.includes(p));
  const fallback = shuffle(town.filter(p => p.roleId !== 'villager')).concat(shuffle(town.filter(p => p.roleId === 'villager')));
  for (const p of cands.concat(fallback)) { if (!k) break; p.meta.drunk = true; k--; }
}
// Start from a uniform shuffle. Swap only when neither recipient gets a new repeat.
// Keeping some repeats possible prevents past games from ruling out a secret role.
function softenRepeats(s, free, bag, history) {
  const killer = id => ['mafia', 'solo', 'cult', 'vampire'].includes(getRole(s, id)?.team);
  // Freeze the uniform draw for guests and ambiguous names, including locked names.
  const key = p => p.name.trim().toLowerCase();
  const counts = new Map();
  for (const p of s.players) counts.set(key(p), (counts.get(key(p)) || 0) + 1);
  const regulars = [];
  const avoid = free.map((p, index) => {
    const roles = history.get(key(p));
    if (!roles?.length || counts.get(key(p)) !== 1) return null;
    regulars.push(index);
    if (roles.length >= 2 && roles.slice(0, 2).every(killer)) return killer;
    if (roles[0] === 'villager') return id => id === 'villager';
    return null;
  });
  avoid.forEach((repeat, i) => {
    if (!repeat || !repeat(bag[i]) || _rng() < 0.15) return;
    const options = [];
    for (const j of regulars) {
      if (!repeat(bag[j]) && !avoid[j]?.(bag[i])) options.push(j);
    }
    if (options.length) {
      const j = pick(options);
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
  });
}
function assignRoles(s, history) {
  const list = seatList(s.setup.pool);
  if (list.length !== s.players.length) throw new Error(`Role count (${list.length}) must equal player count (${s.players.length}).`);
  const remaining = list.slice();
  for (const p of s.players) if (p.lock && p.roleId) { const i = remaining.indexOf(p.roleId); if (i >= 0) remaining.splice(i, 1); else p.lock = false; }
  const free = shuffle(s.players.filter(p => !(p.lock && p.roleId)));
  const bag = shuffle(remaining);
  if (s.config.fairDeal !== false && history?.size) softenRepeats(s, free, bag, history);
  free.forEach((p, i) => { p.roleId = bag[i]; });
  for (const p of s.players) if (p.meta) delete p.meta.drunk; // a fresh deal: the Drunk card is dealt again too
  finalizeAssignment(s);
}
function finalizeAssignment(s) {
  for (const p of s.players) { const r = p.roleId; p.alive = true; p.fx = {}; setRole(s, p, r); }
  for (const p of s.players) {
    if (p.roleId === 'executioner') { const c = s.players.filter(q => q.id !== p.id && q.team === 'town' && !['mayor','jailkeeper'].includes(q.roleId)); const c2 = c.length ? c : s.players.filter(q => q.id !== p.id && q.team === 'town'); p.meta.target = c2.length ? pick(c2).id : null; }
    if (p.roleId === 'guardian') { const c = s.players.filter(q => q.id !== p.id); p.meta.target = c.length ? pick(c).id : null; }
    if (p.roleId === 'drunk') { const fakes = ['doctor','police','investigator','lookout','tracker','gunsmith','bodyguard','escort','watcher']; p.meta.fake = pick(fakes); } // a Drunk dealt as a seat (older games)
  }
  placeDrunks(s);
  s.initialRoles = s.players.map(p => Object.assign({ id: p.id, roleId: p.roleId, team: p.team, target: p.meta.target || null, fake: p.meta.fake || null }, p.meta.drunk ? { drunk: true } : {}));
}

/* ---------- setup sanity warnings (advisory) ---------- */
function setupWarnings(s, pool) {
  pool = pool || s.setup.pool; const ids = seatList(pool); const w = [];
  const dc = drunkCards(pool); const townPower = ids.filter(id => { const r = getRole(s, id); return r && r.team === 'town' && id !== 'villager' && actsAtNight(r); }).length;
  if (dc && !townPower) w.push('The Drunk needs a Town role with a night action (a Doctor, Police and so on) to sit on — add one, or the card does nothing.');
  else if (dc > townPower) w.push(`There are more Drunk cards (${dc}) than Town roles with a night action (${townPower}); the rest do nothing.`);
  const roles = ids.map(id => getRole(s, id)).filter(Boolean);
  const has = id => ids.includes(id);
  const realMafia = roles.filter(r => r.team === 'mafia' && !r.hiddenMember).length;
  const threats = roles.filter(r => (r.team === 'mafia' && !r.hiddenMember) || ['solo', 'cult', 'vampire'].includes(r.team)).length;
  if (ids.length && !threats) w.push('No Mafia or killer is in the game, so the Town wins at once.');
  if (has('silentmafia') && !realMafia) w.push('The Silent Mafia needs at least one real Mafia member to find.');
  if (has('sleeper') && !realMafia) w.push('The Sleeper needs at least one real Mafia member to wake up to.');
  if (has('saint') && !roles.some(r => r.team === 'mafia')) w.push('The Saint only matters when there is a Mafia to hand the win to.');
  if (has('tipster') && !roles.some(r => r.team === 'mafia')) w.push('The Tipster needs a Mafia member to name.');
  if (ids.filter(x => x === 'twin').length === 1) w.push('A single Twin has nobody to know. Add Twins in pairs.');
  if (has('executioner') && !roles.some(r => r.team === 'town')) w.push('The Executioner needs a Town player as a target.');
  for (const r of roles) if (r.unique && ids.filter(x => x === r.id).length > 1 && !w.some(t => t.startsWith(r.name))) w.push(`${r.name} is meant to be unique — ${ids.filter(x => x === r.id).length} are in the list.`);
  if (ids.filter(x => x === 'vampire').length > s.config.convertCap) w.push('More starting Vampires than the size cap allows.');
  if (has('cultist') && !has('cultleader')) w.push('Cultists without a Cult Leader can never grow.');
  return w;
}

/* ---------- balance & recommender ---------- */
function balanceOf(s, pool) {
  let score = 0; const counts = { town: 0, mafia: 0, neutral: 0 };
  for (const id of poolList(pool)) { const r = getRole(s, id); if (!r) continue; score += r.w; if (!r.overlay) counts[TEAM_INFO[r.team].side]++; }
  const n = counts.town + counts.mafia + counts.neutral;
  const label = score > 6 ? 'Strongly Town-favored' : score > 3 ? 'Town-favored' : score >= -3 ? 'Fair' : score >= -6 ? 'Evil-favored' : 'Strongly evil-favored';
  return { score: Math.round(score * 10) / 10, label, counts, n, fair: Math.abs(score) <= 3 };
}
/* ---------- the composer's mood meters, and a role list read out in plain words ---------- */
const INFO_KINDS = ['checkSus', 'checkKiller', 'clue', 'checkRole', 'checkAlign', 'checkGun', 'track', 'watch', 'count', 'spy', 'psychic', 'medium', 'oracle', 'neighbours', 'autopsy', 'tip'];
const TRICK_KINDS = ['frame', 'disguise', 'clean', 'hypnotize', 'control', 'silence', 'blackmail'];
const EXTRA_GUNS = ['hunter', 'goodguesser', 'evilguesser', 'veteran', 'bodyguard', 'jailkeeper'];
const hasKind = (r, kinds) => (r.abilities || []).some(a => kinds.includes(a.kind));
// Four meters from 0 to 5: how much the Town can learn, how deadly the nights are, how much lies, and how many wildcards.
function moodOf(s, pool) {
  const roles = seatList(pool).map(id => getRole(s, id)).filter(Boolean); const n = Math.max(1, roles.length);
  const clues = roles.filter(r => r.team === 'town' && hasKind(r, INFO_KINDS)).length;
  const danger = (roles.some(r => r.team === 'mafia' && !r.hiddenMember) ? 1 : 0) + roles.filter(r => r.team === 'solo').length + (roles.some(r => r.team === 'vampire') ? 1 : 0)
    + 0.5 * roles.filter(r => r.team !== 'solo' && (hasKind(r, ['kill', 'rampage', 'ignite', 'ambush', 'poison', 'duel']) || EXTRA_GUNS.includes(r.id))).length;
  const deception = roles.filter(r => hasKind(r, TRICK_KINDS) || r.looksGuilty || r.looksInnocent || r.appearsTown || r.hiddenMember).length + drunkCards(pool)
    + (s && s.config && s.config.godfatherInnocent && roles.some(r => r.id === 'godfather') ? 1 : 0);
  const wild = roles.filter(r => !['town', 'mafia'].includes(r.team)).length + 0.5 * roles.filter(r => ['town', 'mafia'].includes(r.team) && (r.tags || []).includes('chaos')).length;
  const scale = (x, k) => Math.max(0, Math.min(5, Math.round(x / n * k)));
  return { clues: scale(clues, 18), danger: scale(danger, 22), deception: scale(deception, 20), wildcards: scale(wild, 16) };
}
function listNames(rs) { const u = [...new Set(rs.map(r => r.name))]; return u.length <= 1 ? u.join('') : u.slice(0, -1).join(', ') + ' and ' + u[u.length - 1]; }
// Why a role list plays the way it does, in a few plain sentences.
function explainPool(s, pool) {
  const roles = seatList(pool).map(id => getRole(s, id)).filter(Boolean); if (!roles.length) return [];
  const b = balanceOf(s, pool); const { town: t, mafia: m, neutral: nn } = b.counts; const out = [];
  const share = Math.round(m / Math.max(1, b.n) * 100);
  out.push(`${t} Town against ${m} Mafia${nn ? ` and ${nn} on their own` : ''}. The Mafia hold ${share}% of the seats${m === 0 ? '.' : share > 30 ? ' — more than the usual quarter, so the Town must find them fast.' : share < 20 ? ' — fewer than the usual quarter, so every Mafia member counts.' : ', close to the usual quarter.'}`);
  const info = roles.filter(r => r.team === 'town' && hasKind(r, INFO_KINDS)); const prot = roles.filter(r => r.team === 'town' && (r.tags || []).includes('protective'));
  if (!info.length && !prot.length) out.push('The Town has no power roles: only their votes and their reads.');
  else out.push(`The Town ${info.length ? `hunts with the ${listNames(info)}` : 'has no investigator, so it must read the table'}${prot.length ? `${info.length ? ' and protects' : ', but protects'} with the ${listNames(prot)}` : ''}.`);
  const mp = roles.filter(r => r.team === 'mafia' && r.id !== 'mafia');
  if (m) out.push(mp.length ? `The Mafia bring the ${listNames(mp)}.` : 'The Mafia are plain killers with no tricks.');
  const solo = roles.filter(r => !['town', 'mafia'].includes(r.team)); if (solo.length) out.push(`Playing for themselves: the ${listNames(solo)}.`);
  const sc = `${b.score > 0 ? '+' : b.score < 0 ? '−' : '±'}${Math.abs(b.score)}`;
  out.push({
    'Strongly Town-favored': `Overall: strongly Town-favored (${sc}). Expect the Town to win most games — add a Mafia support role, or swap an investigator for a Villager.`,
    'Town-favored': `Overall: leans Town (${sc}). Good for new players; a Framer or a Disguiser would even it out.`,
    'Fair': `Overall: fair (${sc}). Each side has a real chance.`,
    'Evil-favored': `Overall: leans evil (${sc}). Give the Town a Doctor or a Police, or take out a Mafia support role.`,
    'Strongly evil-favored': `Overall: strongly evil-favored (${sc}). The Town will struggle — add investigators and protection, or remove a killer.`,
  }[b.label]);
  return out;
}
// Roles that could replace `id` in a list: same side, closest in weight first, with the balance after the swap.
function swapOptions(s, pool, id) {
  const r = getRole(s, id); if (!r) return [];
  const side = TEAM_INFO[r.team].side; const have = new Set(Object.keys(pool).filter(k => pool[k] > 0)); const off = new Set((s && s.setup && s.setup.disabled) || []);
  return allRoles(s).filter(x => x.id !== id && !x.overlay && x.id !== 'cultist' && TEAM_INFO[x.team].side === side && !(x.unique && have.has(x.id)) && !off.has(x.id))
    .map(x => { const np = Object.assign({}, pool); np[id] = (np[id] || 0) - 1; if (np[id] <= 0) delete np[id]; np[x.id] = (np[x.id] || 0) + 1;
      return { id: x.id, name: x.name, short: x.short, icon: x.icon, team: x.team, dw: Math.round((x.w - r.w) * 10) / 10, inList: have.has(x.id), after: balanceOf(s, np).label }; })
    .sort((a, b) => Math.abs(a.dw) - Math.abs(b.dw) || a.name.localeCompare(b.name)).slice(0, 12);
}
// What the table may be told is in play: every dealt role (never the Drunk card) plus `decoys` roles that are not.
// The decoys are drawn once per game (seeded by the game), half good and half evil where possible, so the list never gives the game away.
function possibleRoles(s, decoys) {
  const pool = (s.setup && s.setup.pool) || {}; const real = [...new Set(seatList(pool))].map(id => getRole(s, id)).filter(Boolean);
  const have = new Set(real.map(r => r.id)); const n = Math.max(5, s.players.length || seatList(pool).length); const off = new Set((s.setup && s.setup.disabled) || []);
  const rand = seeded(hashSeed(`${s.id}|decoys`)); const mix = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const cand = allRoles(s).filter(r => !have.has(r.id) && !r.overlay && r.id !== 'cultist' && !r.custom && (r.minP || 5) <= n && !off.has(r.id));
  const good = mix(cand.filter(r => r.team === 'town')), evil = mix(cand.filter(r => r.team !== 'town'));
  const picked = []; for (let i = 0; picked.length < (decoys | 0) && (good.length || evil.length); i++) { const from = i % 2 ? evil : good; const r = from.shift() || (from === good ? evil : good).shift(); if (r) picked.push(r); }
  const order = { town: 0, mafia: 1 };
  return real.map(r => ({ r, decoy: false })).concat(picked.map(r => ({ r, decoy: true })))
    .sort((a, b) => ((order[a.r.team] ?? 2) - (order[b.r.team] ?? 2)) || a.r.name.localeCompare(b.r.name))
    .map(({ r, decoy }) => ({ id: r.id, name: r.name, team: r.team, short: r.short, icon: r.icon, decoy }));
}
const STYLES = {
  basic:    { town: ['doctor','police'], mafia: ['mafia'], objective: [], killers: [], villagerShare: 1 },
  beginner: { town: ['doctor','police','bodyguard'], mafia: ['mafia'], objective: ['jester'], killers: [], villagerShare: 0.5 },
  classic:  { town: ['doctor','police','vigilante','bodyguard','investigator','mayor','lookout','escort','veteran','tracker','medium','gunsmith','marshal'], mafia: ['godfather','mafia','silentmafia','consort','mafia','framer','janitor','blackmailer','consigliere'], objective: ['jester','survivor','executioner'], killers: ['serialkiller'], villagerShare: 0.4 },
  balanced: { town: ['doctor','police','bodyguard','investigator','lookout','vigilante','mayor','escort','jailkeeper','tracker','veteran','medium','gunsmith','psychic','transporter','spy','priest','watcher','marshal','mortician','tipster','neighbour'], mafia: ['godfather','mafia','consort','silentmafia','framer','janitor','blackmailer','consigliere','disguiser','silencer','ambusher','sawbones'], objective: ['jester','survivor','executioner','guardian','amnesiac'], killers: ['serialkiller','arsonist','werewolf'], villagerShare: 0.35 },
  chaos:    { town: ['doctor','police','transporter','vigilante','lookout','cupid','veteran','hunter','spy','escort','prince','oracle','goodguesser','psychic','priest','investigator','bodyguard','blacksheep','accuser','saint','neighbour'], mafia: ['godfather','mafia','silentmafia','poisoner','hypnotist','framer','disguiser','ambusher','strongman','evilguesser','silencer','sleeper','sawbones'], objective: ['jester','witch','pirate','executioner','amnesiac','politician'], killers: ['arsonist','werewolf','cultleader','serialkiller'], villagerShare: 0.3 },
  advanced: { town: ['doctor','police','investigator','jailkeeper','lookout','tracker','bodyguard','vigilante','mayor','escort','transporter','spy','priest','hunter','oracle','psychic','gunsmith','medium','watcher','goodguesser','prince','veteran','marshal','neighbour','mortician','tipster','accuser','blacksheep','saint'], mafia: ['godfather','mafia','consort','silentmafia','consigliere','framer','janitor','blackmailer','poisoner','disguiser','silencer','hypnotist','strongman','ambusher','evilguesser','mafiainv','sleeper','sawbones'], objective: ['jester','executioner','survivor','guardian','witch','pirate','politician','amnesiac'], killers: ['serialkiller','arsonist','werewolf','cultleader'], villagerShare: 0.3 },
};
STYLES.large = Object.assign({}, STYLES.advanced, { villagerShare: 0.38 });
const STYLE_NAMES = { foryou: 'For you', basic: 'Basic', beginner: 'Beginner', classic: 'Classic', balanced: 'Balanced', chaos: 'Chaos', advanced: 'Advanced', large: 'Large group' };
function seats(n, style) {
  const mafia = Math.max(1, Math.floor((n + 1) / 4));
  let neutral = n <= 6 ? 0 : n <= 10 ? 1 : n <= 15 ? 2 : n <= 20 ? 3 : n <= 25 ? 4 : 5;
  let killers = n >= 21 ? 2 : n >= 11 ? 1 : 0;
  if (style === 'beginner') { neutral = n >= 10 ? 1 : 0; killers = 0; }
  if (style === 'classic') { neutral = Math.min(neutral, n >= 8 ? (n >= 13 ? 2 : 1) : 0); killers = n >= 13 ? 1 : 0; }
  if (style === 'chaos') { neutral = n <= 5 ? 0 : n <= 8 ? 1 : neutral; killers = n >= 9 ? (n >= 20 ? 2 : 1) : 0; }
  if (style === 'large') { neutral = Math.max(neutral, n >= 12 ? 3 : neutral); }
  killers = Math.min(killers, neutral);
  const town = n - mafia - neutral;
  return { mafia, neutral, killers, town };
}
function rotate(list, keep, seed) {
  // keep the first `keep` items fixed; shuffle the rest deterministically by seed
  const head = list.slice(0, keep), tail = list.slice(keep);
  if (seed > 1) { const prev = _rng; _rng = seeded(seed * 7919); const t = shuffle(tail); _rng = prev; return head.concat(t); }
  return list.slice();
}
// The basic game: Mafia, Doctor, Police and Villagers only. About one Mafia per 3½–4 players (never a third of the table),
// a second Police from 13 players and a second Doctor from 16; between two Mafia counts, the one nearer a fair balance wins.
function basicPool(n, s = null) {
  const d = n >= 16 ? 2 : 1, p = n >= 13 ? 2 : 1;
  const cands = n <= 6 ? [1] : [Math.floor(n / 4), Math.floor(n / 4) + 1].filter(m => m >= 1 && m <= Math.floor((n - 1) / 3));
  const make = m => ({ mafia: m, doctor: d, police: p, villager: n - m - d - p });
  const best = cands.map(make).sort((a, b) => Math.abs(balanceOf(s, a).score) - Math.abs(balanceOf(s, b).score) || a.mafia - b.mafia)[0];
  return best;
}
function recommend(n, style = 'balanced', seed = 1, s = null, history = null) {
  n = Math.max(5, Math.min(40, n | 0));
  if (style === 'foryou') { const f = forYou(s, n, history || [], seed); const t = groupTune(s, f.pool, n, history); return { pool: t.pool, balance: balanceOf(s, t.pool), seats: null, note: f.note + (t.note ? ' ' + t.note : ''), tuned: t.note }; }
  if (style === 'basic') { const t = groupTune(s, basicPool(n, s), n, history); const pool = t.pool; return { pool, balance: balanceOf(s, pool), seats: { mafia: pool.mafia, neutral: 0, killers: 0, town: n - pool.mafia }, tuned: t.note }; }
  const st = STYLES[style] || STYLES.balanced; const seat = seats(n, style);
  const dis = new Set((s && s.setup && s.setup.disabled) || []);
  const en = l => l.filter(id => !dis.has(id));
  const townList = rotate(en(st.town), 2, seed), mafiaList = rotate(en(st.mafia), 2, seed), objList = rotate(en(st.objective).length ? en(st.objective) : ['survivor'], 1, seed), killList = rotate(en(st.killers), 0, seed);
  const pool = {};
  const add = (id, k = 1) => { pool[id] = (pool[id] || 0) + k; };
  // town
  let villagers = Math.round(seat.town * st.villagerShare);
  let power = seat.town - villagers;
  if (seat.town >= 3) power = Math.max(2, power);
  power = Math.min(power, townList.length); villagers = seat.town - power;
  townList.slice(0, power).forEach(id => add(id));
  if (villagers) add('villager', villagers);
  // mafia
  if (seat.mafia === 1) add('mafia');
  else { for (let i = 0; i < seat.mafia; i++) add(i < mafiaList.length ? mafiaList[i] : 'mafia'); }
  if (style === 'beginner') { delete pool.godfather; delete pool.mafioso; pool.mafia = seat.mafia; }
  // neutral
  for (let i = 0; i < seat.killers; i++) add(killList.length ? killList[i % killList.length] : objList[i % objList.length]);
  for (let i = 0; i < seat.neutral - seat.killers; i++) add(objList[i % objList.length]);
  for (const k of Object.keys(pool)) if (!pool[k]) delete pool[k];
  if (style === 'chaos' && n >= 8 && !dis.has('drunk')) pool.drunk = 1; // an extra card on top of a Town power role
  // tune toward the fair band
  const usedTown = () => Object.keys(pool).filter(id => LIBMAP[id] && LIBMAP[id].team === 'town' && id !== 'villager' && !LIBMAP[id].overlay);
  const DUPES = ['police','doctor','investigator','lookout','vigilante','bodyguard','tracker','escort'].filter(id => !dis.has(id));
  for (let it = 0; it < 40; it++) {
    const b = balanceOf(s, pool);
    const tol = style === 'chaos' ? 6 : 3;
    if (Math.abs(b.score) <= tol) break;
    if (b.score > tol) {
      const mafiaPlain = (pool.mafia || 0) > 1 ? 'mafia' : null; // always keep one plain Mafia
      const upgrade = mafiaList.find(id => !pool[id]);
      if (mafiaPlain && upgrade && style !== 'beginner') { pool.mafia--; if (!pool.mafia) delete pool.mafia; add(upgrade); continue; }
      const cand = usedTown().filter(id => !['doctor','police'].includes(id)).sort((a, b) => LIBMAP[b].w - LIBMAP[a].w)[0];
      if (cand) { pool[cand]--; if (!pool[cand]) delete pool[cand]; add('villager'); continue; }
      const obj = objList.find(id => !pool[id] && LIBMAP[id].w < 0);
      if (pool.villager && obj && style !== 'beginner') { pool.villager--; if (!pool.villager) delete pool.villager; add(obj); continue; }
      break;
    } else {
      const next = townList.find(id => !pool[id] && LIBMAP[id].w > 0) || (style !== 'beginner' && DUPES.find(id => (pool[id] || 0) < 2));
      if (pool.villager && next) { pool.villager--; if (!pool.villager) delete pool.villager; add(next); continue; }
      const sup = Object.keys(pool).find(id => LIBMAP[id] && LIBMAP[id].team === 'mafia' && LIBMAP[id].w <= -6 && id !== 'godfather' && id !== 'strongman');
      if (sup) { pool[sup]--; if (!pool[sup]) delete pool[sup]; add('mafia'); continue; }
      const killer = Object.keys(pool).find(id => LIBMAP[id] && ['solo','cult','vampire'].includes(LIBMAP[id].team));
      const obj = objList.find(id => !pool[id] && LIBMAP[id].w >= 0) || 'survivor';
      if (killer && style !== 'chaos') { pool[killer]--; if (!pool[killer]) delete pool[killer]; add(obj); continue; }
      if (pool.godfather && seat.mafia >= 2) { pool.godfather--; if (!pool.godfather) delete pool.godfather; add('mafia'); continue; }
      if (killer) { pool[killer]--; if (!pool[killer]) delete pool[killer]; add(obj); continue; }
      break;
    }
  }
  return { pool, balance: balanceOf(s, pool), seats: seat };
}

/* ---------- tonight's twist: change exactly one role ---------- */
// history: recent games, newest first, each { at, roles: { roleId: count } }. Suggests swapping one role in `pool` for a role the
// group has not played lately, keeping the same side of the table where it can and keeping the game fair. Ranked best first.
const FAMILIAR_FIRST = new Set(['bodyguard', 'jester', 'godfather', 'vigilante', 'investigator']);
const FAMILIAR = new Set([].concat(STYLES.beginner.town, STYLES.beginner.objective, STYLES.classic.town, STYLES.classic.mafia, STYLES.classic.objective));
// roles that only work in pairs or as a whole faction are not one-role swaps
const TWIST_SKIP = new Set(['villager', 'mafia', 'cultist', 'mafioso', 'vampire', 'cultleader', 'twin', 'drunk']);
function suggestTwists(s, pool, history, n) {
  pool = pool || {}; history = (history || []).filter(h => !h.saved).slice(0, 12); // saved setups were never played
  const dis = new Set((s && s.setup && s.setup.disabled) || []);
  const before = balanceOf(s, pool); const limit = Math.max(3, Math.abs(before.score));
  const lastPlayed = id => { const i = history.findIndex(h => h.roles && h.roles[id] > 0); return i < 0 ? Infinity : i; };
  const has = id => (pool[id] || 0) > 0;
  const killers = poolList(pool).filter(id => { const r = getRole(s, id); return r && ['solo', 'cult', 'vampire'].includes(r.team); }).length;
  const out = [];
  for (const r of allRoles(s)) {
    if (TWIST_SKIP.has(r.id) || has(r.id) || dis.has(r.id) || (r.minP || 5) > n || r.hiddenMember) continue;
    const side = TEAM_INFO[r.team] ? TEAM_INFO[r.team].side : 'neutral';
    let remove = null;
    if (side === 'town') remove = has('villager') ? 'villager' : null;
    else if (side === 'mafia') remove = (pool.mafia || 0) >= 2 ? 'mafia' : poolList(pool).find(id => id !== 'godfather' && getRole(s, id) && getRole(s, id).team === 'mafia') || null;
    else { // neutral: one killer at most, and only at bigger tables
      if (['solo', 'cult', 'vampire'].includes(r.team) && (killers >= 1 || n < 9)) continue;
      remove = (pool.villager || 0) >= 2 ? 'villager' : null;
    }
    if (!remove) continue;
    const next = Object.assign({}, pool); next[remove]--; if (!next[remove]) delete next[remove]; next[r.id] = (next[r.id] || 0) + 1;
    const after = balanceOf(s, next);
    if (Math.abs(after.score) > limit) continue;
    const ago = lastPlayed(r.id);
    const fresh = ago === Infinity ? 12 : ago; // games since it was last played
    const ease = (r.diff || 1) <= 2 ? 2 : 0; // easy to explain at the table
    const known = FAMILIAR_FIRST.has(r.id) ? 4 : FAMILIAR.has(r.id) ? 2 : 0; // well-known roles first
    out.push({ add: r.id, remove, balance: after, ago, score: fresh * 3 + ease + known - Math.abs(after.score) * 0.5 });
  }
  out.sort((a, b) => b.score - a.score || a.add.localeCompare(b.add));
  const played = history.length;
  return out.map(t => {
    const r = getRole(s, t.add), rm = getRole(s, t.remove);
    const why = !played ? 'Something new to try.' : t.ago === Infinity ? `You haven't played the ${r.name} in your last ${played} game${played === 1 ? '' : 's'}.` : `Last played ${t.ago === 0 ? 'last game' : `${t.ago + 1} games ago`}.`;
    return { add: t.add, remove: t.remove, addName: r.name, removeName: rm ? rm.name : t.remove, short: r.short, why, balance: t.balance };
  });
}

/* ---------- self-tuning balance: learn from who wins at this table size ---------- */
// history entries with a result: { n, result: { faction } }. When one side keeps winning at about this many players,
// move one seat between Mafia and Villager. Needs at least four finished games at a similar size.
function groupTune(s, pool, n, history) {
  const games = (history || []).filter(h => !h.saved && h.result && h.result.faction && h.n && Math.abs(h.n - n) <= 1).slice(0, 12);
  if (games.length < 4 || !pool) return { pool, note: '' };
  const mafiaWins = games.filter(h => h.result.faction === 'mafia').length, townWins = games.filter(h => h.result.faction === 'town').length;
  const rate = mafiaWins / games.length; const next = Object.assign({}, pool);
  const mafiaSeats = poolList(pool).filter(id => { const r = getRole(s, id); return r && r.team === 'mafia'; }).length;
  if (rate >= 0.65 && (next.mafia || 0) >= 1 && mafiaSeats >= 2) {
    next.mafia--; if (!next.mafia) delete next.mafia; next.villager = (next.villager || 0) + 1;
    return { pool: next, note: `Your Mafia won ${mafiaWins} of your last ${games.length} games at about ${n} players, so this uses one fewer Mafia.` };
  }
  if (rate <= 0.25 && townWins >= Math.ceil(games.length * 0.6) && (next.villager || 0) >= 2 && (mafiaSeats + 1) * 3 <= n) { // at most a third of the table
    next.villager--; next.mafia = (next.mafia || 0) + 1;
    return { pool: next, note: `Your Town won ${townWins} of your last ${games.length} games at about ${n} players, so this adds one more Mafia.` };
  }
  return { pool, note: '' };
}

/* ---------- "For you": a setup built from what the group enjoyed ---------- */
// history: newest first, { roles: {id: count}, liked: 1 (good game) | -1 (not for us) | 0/undefined (not rated) }, plus the
// host's saved setups as { roles, saved: true }. Every role gets a taste score: liked games pull it up, disliked games push it
// down, unrated games count a little, recent games count more, and roles played in each of the last few games get a small
// "tired of it" penalty. A saved setup counts like a loved game that never fades: the host kept it on purpose.
function tasteOf(history) {
  const taste = {}; let likedGames = 0, rated = 0;
  const saved = (history || []).filter(h => h.saved); history = (history || []).filter(h => !h.saved);
  for (const h of saved.slice(0, 30)) for (const id of Object.keys(h.roles || {})) if (h.roles[id] > 0) taste[id] = (taste[id] || 0) + 1.2;
  history.slice(0, 20).forEach((h, i) => {
    const w = Math.pow(0.85, i); const v = h.liked === 1 ? 1.5 : h.liked === -1 ? -2 : 0.3;
    if (h.liked === 1) likedGames++; if (h.liked === 1 || h.liked === -1) rated++;
    for (const id of Object.keys(h.roles || {})) taste[id] = (taste[id] || 0) + w * v;
  });
  for (const h of history.slice(0, 3)) for (const id of Object.keys(h.roles || {})) taste[id] = (taste[id] || 0) - 0.25;
  return { taste, likedGames, rated, games: history.length, saved: saved.length };
}
function swapIn(s, pool, id, n) {
  const r = getRole(s, id); if (!r) return null;
  const side = TEAM_INFO[r.team] ? TEAM_INFO[r.team].side : 'neutral';
  const killerTeams = ['solo', 'cult', 'vampire'];
  let remove = null;
  if (side === 'town') remove = (pool.villager || 0) >= 2 ? 'villager' : null;
  else if (side === 'mafia') remove = (pool.mafia || 0) >= 2 ? 'mafia' : null; // always keep one plain Mafia
  else {
    if (killerTeams.includes(r.team) && (n < 9 || poolList(pool).some(x => getRole(s, x) && killerTeams.includes(getRole(s, x).team)))) return null;
    remove = (pool.villager || 0) >= 2 ? 'villager' : null;
  }
  if (!remove) return null;
  const next = Object.assign({}, pool); next[remove]--; if (!next[remove]) delete next[remove]; next[id] = (next[id] || 0) + 1;
  return next;
}
function forYou(s, n, history, seed = 1) {
  n = Math.max(5, Math.min(40, n | 0)); history = history || [];
  let pool = basicPool(n, s);
  const { taste, likedGames, games, saved } = tasteOf(history);
  if (!games && !saved) return { pool, balance: balanceOf(s, pool), liked: [], fresh: null, note: 'The basic game for now. Rate a few games when they end and this learns what your group enjoys.' };
  const dis = new Set((s && s.setup && s.setup.disabled) || []);
  const fair = p => Math.abs(balanceOf(s, p).score) <= 3;
  const ok = id => !TWIST_SKIP.has(id) && !dis.has(id) && getRole(s, id) && (getRole(s, id).minP || 5) <= n;
  // 1. the roles the group enjoys, best first, up to about one in four seats
  const favourites = Object.keys(taste).filter(id => taste[id] > 0.4 && ok(id) && !['doctor', 'police'].includes(id)).sort((a, b) => taste[b] - taste[a]);
  const liked = [];
  for (const id of favourites) {
    if (liked.length >= Math.max(1, Math.floor(n / 4))) break;
    const next = swapIn(s, pool, id, n); if (next && fair(next)) { pool = next; liked.push(id); }
  }
  // 2. one fresh role the group hasn't played lately and hasn't disliked
  const fresh = suggestTwists(s, pool, history, n).filter(t => (taste[t.add] || 0) > -0.5);
  const pick = fresh.length ? fresh[(Math.max(1, seed) - 1) % fresh.length] : null;
  if (pick) { const next = swapIn(s, pool, pick.add, n) || (() => { const p = Object.assign({}, pool); p[pick.remove]--; if (!p[pick.remove]) delete p[pick.remove]; p[pick.add] = (p[pick.add] || 0) + 1; return p; })(); pool = next; }
  const names = ids => ids.map(id => getRole(s, id).name);
  const lk = names(liked);
  const from = [saved ? `your ${saved} saved setup${saved === 1 ? '' : 's'}` : '', likedGames ? `${likedGames} game${likedGames === 1 ? '' : 's'} you liked` : ''].filter(Boolean);
  const note = (from.length ? `From ${from.join(' and ')}` : `From your last ${games} game${games === 1 ? '' : 's'}`)
    + (lk.length ? `: your group enjoys the ${lk.length > 1 ? lk.slice(0, -1).join(', ') + ' and ' + lk[lk.length - 1] : lk[0]}.` : '.')
    + (pick ? ` New tonight: the ${pick.addName}.` : '');
  return { pool, balance: balanceOf(s, pool), liked: lk, fresh: pick ? pick.addName : null, note };
}

/* ---------- events ---------- */
function phaseTag(s) { return s.phase === 'night' ? 'N' + s.night : s.phase === 'setup' || s.phase === 'reveal' || s.phase === 'reveal-done' ? 'Setup' : 'D' + Math.max(1, s.day); }
function log(s, type, text, extra) { s.events.push(Object.assign({ t: Date.now(), ph: phaseTag(s), type, text }, extra || {})); }

const isHidden = (s, p) => { const r = getRole(s, p.roleId); return !!(r && r.hiddenMember && !(p.meta && p.meta.awake)); };
/* ---------- abilities availability ---------- */
function effRole(s, p) { return getRole(s, p.roleId === 'drunk' && p.meta.fake ? p.meta.fake : p.roleId); }
function nightAbilities(s, p) { const r = effRole(s, p); return (r.abilities || []).filter(a => !kindOf(a).day && !a.viaFaction && !(a.kind === 'awaken' && p.meta && p.meta.awake)); }
function dayAbilities(s, p) { const r = getRole(s, p.roleId); return (r.abilities || []).filter(a => kindOf(a).day); }
function abilityStatus(s, p, ab) {
  const N = s.night, k = kindOf(ab);
  if (!p.alive) return { ok: false, why: 'Dead' };
  const usesKey = ab.id;
  const isDrunk = p.roleId === 'drunk';
  if (!isDrunk && p.uses[usesKey] !== undefined && p.uses[usesKey] <= 0) return { ok: false, why: 'No uses left' };
  const nights = ab.vig && s.config.vigNight1 ? 'all' : ab.nights || 'all';
  if (nights === 'notFirst' && N <= 1) return { ok: false, why: 'Not on Night 1' };
  if (nights === 'first' && N !== 1) return { ok: false, why: 'Night 1 only' };
  if (nights === 'even' && N % 2 !== 0) return { ok: false, why: 'Only on full-moon (even) nights' };
  if (ab.kind === 'ambush' && noMafiaKill(s)) return { ok: false, why: 'No Mafia kill on Night 1' }; // house rule: the Mafia's own killers wait too
  if (k.target === 'dead' && !s.players.some(q => !q.alive)) return { ok: false, why: 'Nobody has died yet' };
  if (k.target === 'deadTown' && !s.players.some(q => !q.alive && q.team === 'town')) return { ok: false, why: 'No dead Town members' };
  if (ab.kind === 'recruit' && s.players.filter(q => q.alive && q.team === 'cult').length >= s.config.convertCap) return { ok: false, why: 'Cult is at the size cap' };
  if (ab.kind === 'shield' && (!p.meta.target || !getP(s, p.meta.target) || !getP(s, p.meta.target).alive)) return { ok: false, why: 'Target is dead' };
  if (ab.kind === 'autopsy' && !executedOn(s, N - 1)) return { ok: false, why: 'Nobody was executed yesterday' };
  return { ok: true };
}
function neighbourText(nb, n) {
  if (!nb.length) return 'There is nobody beside you to listen to.';
  const who = nb.map(q => q.name).join(' and ');
  if (nb.length === 1) return `Of your one neighbour, ${who}: ${n ? 'they are a killer' : 'they are not a killer'}.`;
  return `Of your neighbours ${who}: ${n === 0 ? 'neither is a killer' : n === 1 ? 'one is a killer' : 'both are killers'}.`;
}
// The death record of the player the town executed on a given day, if any.
function executedOn(s, day) { return day >= 1 ? s.deaths.slice().reverse().find(d => d.execution && d.ph === 'D' + day) || null : null; }
// The nearest living player on each side of a seat, in seating order (the order of the player list), wrapping round the table.
function neighboursOf(s, id) {
  const ring = s.players.filter(p => p.alive || p.id === id); const i = ring.findIndex(p => p.id === id);
  if (i < 0 || ring.length < 2) return [];
  if (ring.length === 2) return [ring[1 - i]];
  return [ring[(i - 1 + ring.length) % ring.length], ring[(i + 1) % ring.length]];
}

/* ---------- night console steps ---------- */
const CARRIER_PRIORITY = { mafioso: 1, strongman: 2, mafia: 3, godfather: 4 };
function defaultCarrier(s, faction) {
  const m = s.players.filter(p => p.alive && p.team === faction && !isHidden(s, p));
  if (!m.length) return null;
  return m.slice().sort((a, b) => (CARRIER_PRIORITY[a.roleId] || 9) - (CARRIER_PRIORITY[b.roleId] || 9))[0].id;
}
// House rule for small games: on Night 1 the Mafia only wake up and meet each other; their kill starts on Night 2.
function noMafiaKill(s) { return s.night === 1 && !!s.config.noKillN1; }
function nightSteps(s) {
  // The host can show the Witch a role card immediately. Call blockers first, including saved custom roles.
  const hasWitch = s.players.some(p => p.roleId === 'witch');
  const wake = r => hasWitch && r.custom && (r.abilities || []).some(a => a.kind === 'roleblock') ? LIBMAP.consort.wake : r.wake;
  const steps = [];
  const alive = s.players.filter(p => p.alive);
  for (const f of ['mafia', 'vampire']) {
    const m = alive.filter(p => p.team === f && !isHidden(s, p));
    if (!m.length) continue;
    if (f === 'mafia' && noMafiaKill(s)) { steps.push({ key: f, type: 'faction', faction: f, wake: 29, title: 'The Mafia', actors: m.map(p => p.id), kind: 'factionKill', rest: true, script: 'Mafia, wake up. See who is with you. There is no kill tonight.' }); continue; }
    steps.push({ key: f, type: 'faction', faction: f, wake: f === 'mafia' ? 29 : 52, title: f === 'mafia' ? 'The Mafia' : 'The Vampires', actors: m.map(p => p.id), kind: f === 'mafia' ? 'factionKill' : 'bite', script: f === 'mafia' ? 'Mafia, wake up. Choose tonight\'s victim and who carries out the kill.' : 'Vampires, wake up. Choose who to bite.' });
  }
  for (const p of alive) {
    const abs = nightAbilities(s, p);
    if (!abs.length) continue;
    const r = effRole(s, p);
    steps.push({ key: p.id, type: 'player', actor: p.id, roleId: r.id, wake: wake(r), title: r.name, drunk: p.roleId === 'drunk',
      abilities: abs.map(ab => Object.assign({ id: ab.id, kind: ab.kind, verb: kindOf(ab).verb, target: kindOf(ab).target }, abilityStatus(s, p, ab))),
      script: `${r.name}, wake up.` });
  }
  if (s.config.bluffDead) {
    const seen = new Set();
    for (const ir of s.initialRoles || []) {
      if (seen.has(ir.roleId)) continue; seen.add(ir.roleId);
      const r = getRole(s, ir.roleId); if (!r) continue;
      const hasNight = (r.abilities || []).some(a => !kindOf(a).day && !a.viaFaction);
      if (!hasNight) continue;
      const holders = s.players.filter(p => (p.roleId === 'drunk' ? p.meta.fake : p.roleId) === ir.roleId && p.alive);
      if (!holders.length) steps.push({ key: 'bluff:' + r.id, type: 'bluff', wake: wake(r), title: r.name, script: `Call the ${r.name} as usual and wait a few seconds — every holder is dead.` });
    }
  }
  steps.sort((a, b) => a.wake - b.wake);
  return steps;
}

/* ---------- target legality ---------- */
function legalTargets(s, actorId, abId, slot = 0, firstTarget = null) {
  const out = [];
  let kind, tgt, faction = null, actor = getP(s, actorId);
  if (abId === 'factionKill' || abId === 'bite') { kind = abId; tgt = 'other'; faction = abId === 'factionKill' ? 'mafia' : 'vampire'; }
  else { const ab = nightAbilities(s, actor).concat(dayAbilities(s, actor)).find(a => a.id === abId); if (!ab) return out; kind = ab.kind; tgt = kindOf(ab).target; }
  for (const p of s.players) {
    let ok = true, why = '';
    const self = actor && p.id === actor.id;
    if (tgt === 'dead') { ok = !p.alive; why = ok ? '' : 'Alive'; }
    else if (tgt === 'deadTown') { ok = !p.alive && p.team === 'town'; why = p.alive ? 'Alive' : ok ? '' : 'Not Town'; }
    else if (!p.alive) { ok = false; why = 'Dead'; }
    else if (faction && p.team === faction && !isHidden(s, p)) { ok = false; why = 'Teammate'; }
    else if (tgt === 'other' && self) { ok = false; why = 'Cannot target self'; }
    else if (tgt === 'two') {
      if (kind === 'control' && slot === 0 && self) { ok = false; why = 'Cannot control self'; }
      if (slot === 1 && firstTarget === p.id) { ok = false; why = 'Already chosen'; }
    }
    if (ok && kind === 'heal' && self) {
      const sh = s.config.selfHeal; if (sh === 'never' || (sh === 'once' && (actor.meta.selfHeals || 0) >= 1)) { ok = false; why = sh === 'never' ? 'Self-heal disabled' : 'Self-heal used'; }
    }
    if (ok && kind === 'heal' && !self && p.fx.revealed && p.roleId === 'mayor') { ok = false; why = 'Revealed Mayor cannot be healed'; }
    if (ok && kind === 'heal' && s.config.healRepeat === false && actor.meta.lastHeal === p.id && actor.meta.lastHealNight === s.night - 1) { ok = false; why = 'Healed last night'; }
    if (ok && kind === 'duel' && actor.meta.lastDuel === p.id && actor.meta.lastDuelNight === s.night - 1) { ok = false; why = 'Dueled last night'; }
    if (ok && kind === 'transport' && p.id !== actorId && getRole(s, p.roleId).trImmune) { ok = false; why = 'Cannot be transported'; }
    out.push({ id: p.id, ok, why });
  }
  return out;
}

/* ---------- recording actions ---------- */
function setAction(s, a) {
  // a: {key, actor, ab, targets, opts}
  s.actions = s.actions.filter(x => x.key !== a.key);
  s.actions.push(Object.assign({ targets: [], opts: {}, at: Date.now() }, a));
  log(s, 'action', describeAction(s, a), { secret: true });
  return s;
}
function describeAction(s, a) {
  const tnames = (a.targets || []).map(t => pname(s, t)).join(' & ');
  if (a.key === 'mafia' || a.key === 'vampire') return `${a.key === 'mafia' ? 'Mafia' : 'Vampires'} (carried out by ${pname(s, a.actor)}): ${a.key === 'mafia' ? 'kill' : 'bite'} → ${tnames}${a.opts && a.opts.strong ? ' (strong kill)' : ''}`;
  const p = getP(s, a.actor); const r = p ? effRole(s, p) : null; const ab = p ? nightAbilities(s, p).find(x => x.id === a.ab) : null;
  const verb = ab ? (KINDS[ab.kind].verb || ab.kind).toLowerCase() : a.ab;
  return `${pname(s, a.actor)}${r ? ` (${r.name}${p.roleId === 'drunk' ? ', Drunk' : ''})` : ''}: ${verb}${tnames ? ' → ' + tnames : ''}${a.opts && a.opts.execute ? ' (execute)' : ''}`;
}
function clearAction(s, key) { s.actions = s.actions.filter(x => x.key !== key); return s; }

/* ---------- appearance for investigations ---------- */
function isEvil(s, p) { return ['mafia', 'cult', 'vampire', 'solo'].includes(p.team) || p.roleId === 'witch'; }
function teamLabel(p) { return { town: 'Town', mafia: 'Mafia', cult: 'Cult', vampire: 'Vampire', solo: 'Neutral', neutral: 'Neutral' }[p.team] || 'Neutral'; }
function appearance(s, p, ctx) {
  const role = getRole(s, p.roleId);
  if (ctx.disguised.has(p.id)) return { sus: false, killer: false, clue: 'common', align: 'Town', gun: false, roleName: 'Villager', roleId: 'villager' };
  if (ctx.framed.has(p.id) || role.looksGuilty) return { sus: true, killer: true, clue: 'chaos', align: 'Mafia', gun: true, roleName: role.name, roleId: role.id };
  if (role.looksInnocent) return { sus: false, killer: false, clue: 'common', align: 'Town', gun: false, roleName: 'Villager', roleId: 'villager' };
  // Police: thumbs up only for the Mafia (Godfather and Silent Mafia included). Options below are house rules.
  const explicit = role.custom && typeof role.sus === 'boolean';
  let sus = explicit ? role.sus : p.team === 'mafia';
  if (!explicit && p.roleId === 'godfather' && s.config.godfatherInnocent) sus = false;
  if (!explicit && s.config.nkSuspicious && (p.team === 'solo' || p.team === 'vampire')) sus = p.roleId !== 'werewolf' || s.night % 2 === 0;
  let align = role.appearsTown ? 'Town' : teamLabel(p);
  // the Marshal: any killer — the Mafia (as the Police see them) or a solo killer or Vampire
  const killer = explicit ? role.sus : (sus || p.team === 'solo' || p.team === 'vampire');
  return { sus, killer, clue: role.clue, align, gun: !!role.gun || (role.abilities || []).some(a => ['kill','rampage','ignite'].includes(a.kind)), roleName: role.name, roleId: role.id };
}

/* ---------- night resolution ---------- */
// All Witches share a wake time, so nightSteps calls them in seat order. The host can show
// each answer immediately. A later redirect can only change the outcome of a turn still to come.
function planControls(s, acts, jailed) {
  const controls = new Map(acts.filter(a => a.live && a.kind === 'control' && !a.inert && a.targets[0] && a.targets[1])
    .map(a => [a.actor, a]));
  const results = new Map(), stopped = new Map();
  if (!controls.size) return { results, stopped };
  const exposed = id => getP(s, id).fx.exposedNight === s.night;
  const blocks = a => a.live && !exposed(a.actor) &&
    ((a.kind === 'roleblock' && !a.inert) || (a.kind === 'duel' && a.opts.won));

  for (const [seat, { id: actor }] of s.players.entries()) {
    const control = controls.get(actor);
    if (!control || exposed(actor)) continue;
    if (acts.some(a => a.targets[0] === actor && blocks(a))) {
      stopped.set(actor, 'they were blocked when their turn came');
      continue;
    }
    const [target, destination] = control.targets;
    const player = getP(s, target);
    if (jailed.has(target) || getRole(s, player.roleId).ctrlImmune) {
      results.set(actor, { target, failed: true });
      continue;
    }

    // A later Witch has not chosen yet at preview time. The first Witch can direct their
    // first target if they act, but cannot manufacture a second target or rewrite a past turn.
    if (player.roleId === 'witch') {
      const later = s.players.indexOf(player) > seat;
      const next = later && controls.get(target);
      if (next) next.targets[0] = destination;
      const note = later ? `If they use control, their first target is ${pname(s, destination)}.` : 'Their turn has already passed.';
      results.set(actor, { target, destination, forced: !!next, note });
      continue;
    }

    let action = acts.find(a => a.actor === target && a.live && !a.faction && a.targets.length && kindOf(a.ab).target !== 'self');
    const existing = !!action;
    if (!action) {
      const ab = nightAbilities(s, player).find(q => ['other','any'].includes(kindOf(q).target) && abilityStatus(s, player, q).ok);
      if (ab) {
        const drunk = drunkFails(s, target, s.night);
        action = { key: target, actor: target, ab, kind: ab.kind, targets: [destination], opts: {},
          live: true, forced: true, inert: player.roleId === 'drunk' || drunk, drunk };
      }
    }
    // Check before changing the blocker's choice, including when they originally passed.
    if (action && destination === actor && blocks(action)) {
      stopped.set(actor, 'this would have sent a block back onto themselves');
      continue;
    }
    if (action) {
      if (existing) action.targets[0] = destination;
      else acts.push(action);
    }
    results.set(actor, { target, destination, forced: !!action });
  }
  return { results, stopped };
}

function resolveNight(s0) {
  const s = clone(s0); const N = s.night; const cfg = s.config;
  const rep = { night: N, deaths: [], saves: [], messages: [], lines: [], publicNotes: [], visits: [], cancelled: [], why: [] };
  const explain = t => { rep.lines.push(t); rep.why.push(t); }; // for the Game Master: why something did not happen
  const msg = (to, text, tag = 'info', extra) => rep.messages.push(Object.assign({ to, text, tag }, extra || {}));
  const line = t => rep.lines.push(t);
  const P = id => getP(s, id);
  const nm = id => pname(s, id);
  const aliveAtStart = new Set(s.players.filter(p => p.alive).map(p => p.id));

  // 0. validate & normalize. A drunk player's action fails (and their information is wrong) 80% of the time; the roll is
  // seeded by game, night and player, so the Game Master's preview always matches the real result.
  const drunkTonight = id => drunkFails(s, id, N);
  const acts = [];
  for (const a of s.actions) {
    if (a.key === 'mafia' || a.key === 'vampire') {
      if (a.key === 'mafia' && noMafiaKill(s)) { explain('No Mafia kill on Night 1 (house rule).'); continue; }
      const c = P(a.actor);
      if (!c || !c.alive || c.team !== a.key || isHidden(s, c) || !a.targets[0]) continue;
      const dr = drunkTonight(a.actor);
      acts.push({ key: a.key, actor: a.actor, kind: a.key === 'mafia' ? 'factionKill' : 'bite', targets: a.targets.slice(), orig: a.targets.slice(), opts: a.opts || {}, faction: a.key, live: true, inert: dr, drunk: dr });
      continue;
    }
    const p = P(a.actor); if (!p || !aliveAtStart.has(p.id)) continue;
    const ab = nightAbilities(s, p).find(x => x.id === a.ab); if (!ab) continue;
    const st = abilityStatus(s, p, ab); if (!st.ok) { line(`${p.name}'s ${ab.id} was invalid: ${st.why}`); continue; }
    const k = kindOf(ab);
    if (k.target === 'self') a.targets = [p.id];
    if (k.target === 'assigned') a.targets = [p.meta.target];
    if (['other','any','two','dead','deadTown'].includes(k.target) && !a.targets.filter(Boolean).length) continue;
    if (ab.kind === 'heal' && cfg.healRepeat === false && p.meta.lastHeal === a.targets[0] && p.meta.lastHealNight === N - 1) { explain(`${p.name} cannot heal ${nm(a.targets[0])} two nights in a row.`); continue; }
    const dr = drunkTonight(p.id);
    acts.push({ key: a.key, actor: p.id, ab, kind: ab.kind, targets: a.targets.slice(), orig: a.targets.slice(), opts: a.opts || {}, live: true, inert: p.roleId === 'drunk' || dr, drunk: dr });
  }
  for (const a of acts.filter(x => x.drunk)) {
    const verb = a.faction ? (a.faction === 'mafia' ? 'Mafia kill' : 'Vampire bite') : ((KINDS[a.kind] || {}).verb || a.kind).toLowerCase();
    explain(`${nm(a.actor)} is drunk: their ${verb}${a.targets[0] ? ' on ' + a.targets.filter(Boolean).map(nm).join(' & ') : ''} did nothing tonight${kindOf(a.ab || {}).info ? ', and their information is wrong' : ''}.`);
  }
  const WHY = { roleblocked: 'they were roleblocked', jailed: 'they were in jail', exposed: 'the Accuser exposed them yesterday', 'carried out the faction action': null };
  const cancel = (act, why, detail) => {
    if (!act.live) return; act.live = false; act.why = why; rep.cancelled.push({ actor: act.actor, kind: act.kind, why });
    const fac = acts.find(x => x.faction && x.actor === act.actor);
    const reason = why === 'carried out the faction action' ? `they carried out the ${fac && fac.faction === 'vampire' ? 'Vampire bite' : 'Mafia kill'} instead` : (WHY[why] || why);
    const verb = act.faction ? (act.faction === 'mafia' ? 'Mafia kill' : 'Vampire bite') : ((KINDS[act.kind] || {}).verb || act.kind).toLowerCase();
    const tn = act.targets.filter(Boolean).map(nm).join(' & ');
    explain(`${nm(act.actor)}'s ${verb}${tn ? ' on ' + tn : ''} did not happen — ${detail || reason}.`);
  };
  const actsBy = id => acts.filter(x => x.actor === id && x.live);
  const roleOf = id => getRole(s, P(id).roleId);
  // carriers forfeit their own ability
  for (const f of acts.filter(x => x.faction)) for (const own of acts.filter(x => x.actor === f.actor && !x.faction)) cancel(own, 'carried out the faction action');

  const night = { jailed: new Set(), blocked: new Set(), defense: {}, guards: {}, framed: new Set(), disguised: new Set(), clean: {}, ambush: [], healers: {}, conv: [] };
  const grant = (id, level, src, by) => { (night.defense[id] = night.defense[id] || []).push({ level, src, by, left: src === 'heal' && cfg.healMode === 'one' ? 1 : Infinity }); };
  const attacks = [];

  // 1. detain & self-buffs. A roleblock on the Jailkeeper stops the jail, unless the Jailkeeper is jailing that very
  // roleblocker: then the jail wins, the roleblocker sits in the cell and the block never happens.
  for (const a of acts.filter(x => x.live && x.kind === 'jail' && !x.inert)) {
    const t = a.targets[0];
    const blocker = acts.find(b => b.live && b.kind === 'roleblock' && !b.inert && b.targets[0] === a.actor && b.actor !== t);
    if (blocker) {
      night.blocked.add(a.actor);
      msg(a.actor, 'Someone occupied your night. You were roleblocked!', 'status');
      line(`${nm(blocker.actor)} roleblocked ${nm(a.actor)}.`);
      cancel(a, 'roleblocked');
      continue;
    }
    night.jailed.add(t); grant(t, 2, 'jail', a.actor);
    msg(t, 'You were jailed tonight. Your action was cancelled, and you were protected.', 'status');
    line(`${nm(a.actor)} jailed ${nm(t)}.`);
    if (a.opts.execute && (P(a.actor).uses.execute || 0) > 0) {
      P(a.actor).uses.execute--;
      attacks.push({ from: a.actor, to: t, level: 3, direct: false, cause: 'executed by the Jailkeeper', src: 'execute' });
      if (P(t).team === 'town') { P(a.actor).uses.execute = 0; msg(a.actor, 'You executed a Town member. You can no longer execute.', 'status'); }
    }
  }
  for (const t of night.jailed) for (const a of acts.filter(x => x.actor === t)) cancel(a, 'jailed');
  for (const a of acts.filter(x => x.live && (x.kind === 'alert' || x.kind === 'vest'))) {
    const p = P(a.actor); if (!a.inert) grant(p.id, 1, a.kind, p.id);
    line(`${p.name} ${a.kind === 'alert' ? 'went on alert' : 'wore a vest'}.`);
  }
  const alerted = new Set(acts.filter(x => x.live && x.kind === 'alert' && !x.inert).map(x => x.actor));

  // 2. transport
  for (const a of acts.filter(x => x.live && x.kind === 'transport')) {
    const [x, y] = a.targets; if (!x || !y || x === y) continue;
    if (a.inert) continue;
    if ([x, y].some(id => id !== a.actor && roleOf(id).trImmune)) { line(`Transport of ${nm(x)} and ${nm(y)} failed (immune).`); continue; }
    for (const b of acts) {
      if (b === a || !b.live || ['jail','alert','vest','ignite','spy','psychic','medium','remember','revive','seekMafia'].includes(b.kind)) continue;
      b.targets = b.targets.map(t => t === x ? y : t === y ? x : t);
    }
    msg(x, 'You were transported to another location.', 'status'); msg(y, 'You were transported to another location.', 'status');
    line(`${nm(a.actor)} swapped ${nm(x)} and ${nm(y)}.`);
  }

  // 3. Only committed controls produce a private answer, a visit or a forced action.
  const controls = planControls(s, acts, night.jailed);
  for (const [actor, { target, destination, forced, failed, note: timing }] of controls.results) {
    if (failed) { msg(actor, `Your control over ${nm(target)} failed.`, 'result'); line(`Witch control on ${nm(target)} failed.`); continue; }
    const note = timing || (forced ? `You forced them to target ${nm(destination)}.` : 'They had no ability to control.');
    msg(actor, `${nm(target)} is the ${roleOf(target).name}. ${note}`, 'result', exactRole(roleOf(target), nm(target), 'is', note));
    if (forced) msg(target, 'You were controlled by a Witch.', 'status');
    line(`Witch ${nm(actor)} controlled ${nm(target)}${forced ? ' onto ' + nm(destination) : ' (no ability)'}.`);
  }

  // 4. roleblock & duel
  const block = (action, why) => {
    const t = action.targets[0], by = action.actor;
    if (controls.results.has(t)) {
      // A redirected block still visits. A winning duel still attacks. Neither undoes a private answer.
      action.tooLate = true;
      line(`${nm(by)} reached ${nm(t)} too late to stop their control.`);
      return;
    }
    if (night.jailed.has(t) || (night.blocked.has(t) && why !== 'duel')) return; // jailed, or already blocked (e.g. a Jailkeeper stopped in step 1)
    const tr = roleOf(t);
    if (tr.rbImmune && why !== 'duel') {
      const ret = tr.retaliate && (P(t).roleId !== 'werewolf' || N % 2 === 0) ? tr.retaliate : 0;
      if (ret) { attacks.push({ from: t, to: by, level: ret, direct: true, cause: `attacked by the ${tr.name} they tried to block`, src: 'retaliate' }); line(`${nm(by)} tried to block ${nm(t)} and was attacked.`); }
      else explain(`${nm(t)} is immune to ${nm(by)}'s roleblock.`);
      return;
    }
    night.blocked.add(t);
    for (const b of acts.filter(x => x.actor === t && x.live)) cancel(b, 'roleblocked');
    msg(t, 'Someone occupied your night. You were roleblocked!', 'status');
    line(`${nm(by)} roleblocked ${nm(t)}.`);
  };
  for (const p of s.players.filter(x => x.alive && x.fx.exposedNight === N && !night.jailed.has(x.id))) {
    night.blocked.add(p.id);
    for (const b of acts.filter(x => x.actor === p.id && x.live)) cancel(b, 'exposed');
  }
  for (const a of acts.filter(x => x.live && x.kind === 'roleblock' && !x.inert)) block(a, 'rb');
  for (const a of acts.filter(x => x.live && x.kind === 'duel')) {
    const t = a.targets[0]; const pir = P(a.actor);
    pir.meta.lastDuel = t; pir.meta.lastDuelNight = N;
    if (night.jailed.has(t)) { msg(a.actor, `${nm(t)} was not home. No duel.`, 'result'); continue; }
    if (a.opts.won) {
      pir.meta.duelWins = (pir.meta.duelWins || 0) + 1;
      block(a, 'duel');
      attacks.push({ from: a.actor, to: t, level: 2, direct: true, cause: 'plundered by the Pirate', src: 'plunder' });
      msg(a.actor, `You won the duel against ${nm(t)} (${pir.meta.duelWins}/2).`, 'result'); line(`Pirate ${pir.name} won the duel against ${nm(t)}.`);
    } else { msg(a.actor, `You lost the duel against ${nm(t)}.`, 'result'); msg(t, 'A Pirate challenged you to a duel — and lost.', 'status'); line(`Pirate ${pir.name} lost the duel against ${nm(t)}.`); }
  }
  // The block may have moved away after the Witch's turn, or the Witch tried to block
  // themselves. Keep the original decision without sending a duplicate block notice.
  for (const a of acts) if (a.live && a.kind === 'control' && controls.stopped.has(a.actor)) {
    cancel(a, 'roleblocked', controls.stopped.get(a.actor));
    msg(a.actor, 'Someone occupied your night. You were roleblocked!', 'status');
  }
  // backup carrier
  for (const f of ['mafia', 'vampire']) {
    const fa = acts.find(x => x.faction === f);
    if (!fa || fa.live || !cfg.mafiaBackup) continue;
    const alt = s.players.find(p => p.alive && p.team === f && !isHidden(s, p) && p.id !== fa.actor && !night.jailed.has(p.id) && !night.blocked.has(p.id));
    if (alt) {
      fa.actor = alt.id; fa.live = true; fa.why = ''; fa.drunk = drunkTonight(alt.id); fa.inert = fa.drunk; // the new carrier's own luck
      for (const own of acts.filter(x => x.actor === alt.id && !x.faction)) cancel(own, 'carried out the faction action');
      explain(`${alt.name} carried out the ${f === 'mafia' ? 'Mafia kill' : 'Vampire bite'} instead${fa.drunk ? ' — but is drunk, and it did nothing tonight' : ''}.`);
    }
  }

  // 5. support & manipulation (poison/frames first, heals last so heals cure poison)
  for (const a of acts.filter(x => x.live && kindOf(x.ab || {}).prio === 5 && !['heal','guard','shield'].includes(x.kind))) {
    const t = a.targets[0]; if (a.inert) continue;
    const tp = P(t); if (!tp) continue;
    switch (a.kind) {
      case 'frame': night.framed.add(t); line(`${nm(a.actor)} framed ${nm(t)}.`); break;
      case 'disguise': night.disguised.add(t); line(`${nm(a.actor)} disguised ${nm(t)}.`); break;
      case 'clean': night.clean[t] = a.actor; line(`${nm(a.actor)} prepared to clean ${nm(t)}.`); break;
      case 'douse': a.immune = tp.roleId === 'arsonist'; if (!a.immune) { tp.fx.doused = true; line(`${nm(a.actor)} doused ${nm(t)}.`); } break;
      case 'poison': if (tp.alive) { tp.fx.poison = { night: N + 1, by: a.actor }; msg(t, 'You feel sick. You have been poisoned!', 'status'); line(`${nm(a.actor)} poisoned ${nm(t)}.`); } break;
      case 'blackmail': tp.fx.blackmailed = N; msg(t, 'You were blackmailed. You may not speak tomorrow.', 'status'); line(`${nm(a.actor)} blackmailed ${nm(t)}.`); break;
      case 'silence': tp.fx.silenced = N; msg(t, 'You were silenced. You may not vote tomorrow.', 'status'); line(`${nm(a.actor)} silenced ${nm(t)}.`); break;
      case 'hypnotize': msg(t, a.opts.msg || HYPNO_MSGS[0], 'status'); line(`${nm(a.actor)} hypnotized ${nm(t)}: "${a.opts.msg || HYPNO_MSGS[0]}".`); break;
      case 'ambush': night.ambush.push({ by: a.actor, at: t }); line(`${nm(a.actor)} lay in wait at ${nm(t)}'s house.`); break;
      case 'lovers': {
        const [x, y] = a.targets; if (!x || !y || x === y) break;
        P(x).fx.lover = y; P(y).fx.lover = x; P(a.actor).uses[a.ab.id] = 0;
        msg(x, `You are in love with ${nm(y)}. If one of you dies, so does the other.`, 'status'); msg(y, `You are in love with ${nm(x)}. If one of you dies, so does the other.`, 'status');
        line(`Cupid bound ${nm(x)} and ${nm(y)} as lovers.`); break;
      }
    }
  }
  for (const a of acts.filter(x => x.live && ['heal','guard','shield'].includes(x.kind))) {
    const t = a.targets[0]; const tp = P(t);
    if (tp && a.kind === 'heal') { P(a.actor).meta.lastHeal = t; P(a.actor).meta.lastHealNight = N; } // for the no-repeat rule
    if (tp && a.drunk && a.kind === 'heal' && t === a.actor) P(a.actor).meta.selfHeals = (P(a.actor).meta.selfHeals || 0) + 1; // looks spent, like a real one
    if (!tp || a.inert) continue;
    if (a.kind === 'heal') {
      if (tp.fx.revealed && tp.roleId === 'mayor' && t !== a.actor) { line(`${nm(a.actor)} could not heal the revealed Mayor.`); continue; }
      if (t === a.actor) P(a.actor).meta.selfHeals = (P(a.actor).meta.selfHeals || 0) + 1;
      grant(t, a.ab.level || 2, 'heal', a.actor); (night.healers[t] = night.healers[t] || []).push(a.actor);
      if (tp.fx.poison) { delete tp.fx.poison; msg(t, P(a.actor).roleId === 'doctor' ? 'A Doctor cured your poison.' : 'Someone cured your poison.', 'status'); line(`${nm(a.actor)} cured ${nm(t)}'s poison.`); }
      line(`${nm(a.actor)} healed ${nm(t)}.`);
    } else if (a.kind === 'guard') { (night.guards[t] = night.guards[t] || []).push(a.actor); line(`${nm(a.actor)} guarded ${nm(t)}.`); }
    else { grant(t, 2, 'shield', a.actor); if (tp.fx.poison) delete tp.fx.poison; line(`Guardian Angel ${nm(a.actor)} shielded ${nm(t)}.`); }
  }

  // visits
  const visits = [];
  for (const a of acts.filter(x => x.live)) {
    const vis = a.faction ? true : kindOf(a.ab).visits;
    if (!vis) continue;
    const ts = a.kind === 'control' ? [a.targets[0]] : a.targets;
    for (const t of ts) if (t && t !== a.actor && P(t)) visits.push({ from: a.actor, to: t, kind: a.kind });
  }
  rep.visits = visits;
  const visitorsOf = id => [...new Set(visits.filter(v => v.to === id).map(v => v.from))];
  for (const p of s.players.filter(p => p.alive && p.roleId === 'arsonist')) for (const v of visitorsOf(p.id)) if (P(v).roleId !== 'arsonist') P(v).fx.doused = true;

  // 6. attacks
  for (const a of acts.filter(x => x.live)) {
    if (a.inert) continue;
    if (a.kind === 'factionKill') {
      const c = P(a.actor); let level = 1;
      if (a.opts.strong && c.roleId === 'strongman' && (c.uses.strong || 0) > 0) { level = 3; c.uses.strong--; }
      attacks.push({ from: a.actor, to: a.targets[0], level, direct: true, cause: 'killed by the Mafia', src: 'mafia', faction: 'mafia' });
    } else if (a.kind === 'bite') {
      const t = P(a.targets[0]); const vamps = s.players.filter(p => p.alive && p.team === 'vampire').length;
      if (['town','neutral'].includes(t.team) && vamps < cfg.convertCap) night.conv.push({ type: 'bite', by: a.actor, to: t.id });
      else attacks.push({ from: a.actor, to: t.id, level: 1, direct: true, cause: 'bitten by a Vampire', src: 'bite' });
    } else if (a.kind === 'kill') {
      const r = roleOf(a.actor);
      attacks.push({ from: a.actor, to: a.targets[0], level: a.ab.attack || 1, direct: true, cause: `killed by the ${r.name}`, src: a.ab.vig ? 'vig' : 'kill' });
    } else if (a.kind === 'rampage') {
      const t = a.targets[0];
      if (t !== a.actor) attacks.push({ from: a.actor, to: t, level: 2, direct: true, cause: 'mauled by the Werewolf', src: 'rampage' });
      for (const v of visitorsOf(t)) if (v !== a.actor) attacks.push({ from: a.actor, to: v, level: 2, direct: false, cause: 'mauled by the Werewolf', src: 'rampage' });
      line(`Werewolf ${nm(a.actor)} rampaged at ${nm(t)}'s house.`);
    } else if (a.kind === 'ignite') {
      const burn = s.players.filter(p => p.alive && p.fx.doused && p.id !== a.actor);
      for (const p of burn) attacks.push({ from: a.actor, to: p.id, level: 3, direct: false, cause: 'burned by the Arsonist', src: 'ignite' });
      line(`Arsonist ${nm(a.actor)} ignited ${burn.length} doused player(s).`);
    }
  }
  for (const v of alerted) for (const vis of visitorsOf(v)) attacks.push({ from: v, to: vis, level: 2, direct: false, cause: 'shot by the Veteran', src: 'veteran' });
  for (const am of night.ambush) {
    const victim = visitorsOf(am.at).filter(v => v !== am.by && (P(v).team !== 'mafia' || isHidden(s, P(v)))).sort((x, y) => s.players.findIndex(p => p.id === x) - s.players.findIndex(p => p.id === y))[0];
    if (victim) attacks.push({ from: am.by, to: victim, level: 1, direct: false, cause: 'ambushed by the Mafia', src: 'ambush' });
  }
  for (const sc of s.scheduled.filter(x => x.night === N)) attacks.push({ from: sc.source || null, to: sc.target, level: 3, direct: false, cause: sc.cause, src: sc.type });
  s.scheduled = s.scheduled.filter(x => x.night !== N);
  for (const p of s.players.filter(p => p.alive && p.fx.poison && p.fx.poison.night === N)) { attacks.push({ from: p.fx.poison.by, to: p.id, level: 3, direct: false, cause: 'poisoned', src: 'poison' }); delete p.fx.poison; }

  const died = new Map(); const usedGuard = new Set(); const vigKills = [];
  const queue = attacks.slice();
  let guardSafety = 0;
  while (queue.length && guardSafety++ < 500) {
    const a = queue.shift(); const T = P(a.to);
    if (!T || !aliveAtStart.has(T.id)) continue;
    if (died.has(T.id)) { const d = died.get(T.id); if (a.from && !d.killers.includes(a.from)) d.killers.push(a.from); d.causes.push(a.cause); continue; }
    if (a.direct && !a.noIntercept) {
      const g = (night.guards[T.id] || []).find(b => !usedGuard.has(b) && b !== a.from);
      if (g) {
        usedGuard.add(g);
        queue.push({ from: a.from, to: g, level: a.level, direct: false, noIntercept: true, cause: a.cause.replace(/^(\w+)/, '$1') + ' while guarding', src: a.src });
        if (a.from) queue.push({ from: g, to: a.from, level: 2, direct: false, noIntercept: true, cause: 'killed by a Bodyguard', src: 'bodyguard' });
        msg(T.id, 'You were attacked, but a Bodyguard fought them off!', 'status');
        rep.saves.push({ target: T.id, by: g, how: 'bodyguard', attacker: a.from, cause: a.cause });
        line(`Bodyguard ${nm(g)} intercepted the attack on ${T.name}.`);
        continue;
      }
    }
    const base = Math.max(roleOf(T.id).def || 0, T.roleId === 'executioner' ? 1 : 0);
    const granted = (night.defense[T.id] || []).filter(d => d.left > 0);
    const best = Math.max(base, ...granted.map(d => d.level), 0);
    if (a.level > best) {
      died.set(T.id, { killers: a.from ? [a.from] : [], causes: [a.cause], src: a.src });
      if (a.src === 'vig' && T.team === 'town') vigKills.push(a.from);
      line(`${T.name} was ${a.cause}.`);
    } else {
      let how = 'defense', by = null;
      if (base >= a.level) { how = 'defense'; msg(T.id, 'Someone attacked you, but your defense was too strong.', 'status'); }
      else {
        const src = granted.filter(d => d.level >= a.level).sort((x, y) => (x.left === Infinity) - (y.left === Infinity))[0];
        if (src) { if (src.left !== Infinity) src.left--; how = src.src; by = src.by; }
        if (how === 'heal') { msg(T.id, 'You were attacked, but someone nursed you back to health!', 'status'); if (cfg.doctorNotified) msg(by, `Your target ${T.name} was attacked tonight — and you saved them.`, 'result'); }
        else if (how === 'jail') msg(T.id, 'You were attacked in jail, but survived.', 'status');
        else if (how === 'shield') msg(T.id, 'You were attacked, but your Guardian Angel protected you!', 'status');
        else msg(T.id, 'Someone attacked you, but your defense was too strong.', 'status');
      }
      if (a.from && ['mafia','kill','vig','bite'].includes(a.src)) msg(a.from, `Your target ${T.name} survived the attack.`, 'result');
      rep.saves.push({ target: T.id, by, how, attacker: a.from, cause: a.cause });
      line(`${T.name} survived an attack (${a.cause}) — ${how === 'defense' ? 'their own defense' : how}${by ? ' by ' + nm(by) : ''}.`);
    }
  }

  // 7. information (delivered even if the investigator died tonight)
  const ctx = night;
  const rndName = () => { const al = s.players.filter(p => p.alive); return al.length ? pick(al).name : 'nobody'; };
  for (const a of acts.filter(x => x.live && kindOf(x.ab || {}).info)) {
    const t = a.targets[0]; const tp = t ? P(t) : null; const me = a.actor;
    // the player is told about the one they pointed at; a Transporter or Witch can swap who was really checked
    const shownId = a.orig && a.orig[0] && P(a.orig[0]) && kindOf(a.ab).target !== 'dead' ? a.orig[0] : t;
    const shown = { name: shownId ? nm(shownId) : '' }; const det = { about: t, pointed: shownId };
    const say = text => msg(me, text, 'result', det);
    if (a.drunk) {
      // drunk tonight: a confident answer that is wrong, worded exactly like a real one
      const prevRng = _rng; _rng = seeded(hashSeed(`${s.id}|${N}|${me}|${t}|${a.kind}|wrong`));
      const ap = tp ? appearance(s, tp, ctx) : null;
      const others = excl => s.players.filter(p => p.alive && !excl.includes(p.id));
      const inGame = [...rolesInGame(s)].map(id => getRole(s, id)).filter(r => r && r.id !== 'drunk');
      const otherRole = notId => { const c = inGame.filter(r => r.id !== notId); return c.length ? pick(c) : getRole(s, 'villager'); };
      switch (a.kind) {
        case 'checkSus': say(!ap.sus ? `Thumbs up — ${shown.name} is Mafia.` : `Thumbs down — ${shown.name} is not Mafia.`); break;
        case 'seekMafia': msg(me, tp.team !== 'mafia' ? `Thumbs up: ${tp.name} is Mafia.` : `No thumbs up for ${tp.name}.`, 'result'); break;
        case 'checkGun': say(`${shown.name} ${!ap.gun ? 'carries a weapon' : 'is unarmed'}.`); break;
        case 'clue': { const fake = otherRole(tp.roleId); const list = clueRoles(s, fake.id, `${N}|${me}|${t}|drunk`, tp.roleId); msg(me, `${shown.name} could be: ${list.map(r => r.name).join(', ')}.`, 'result', Object.assign({}, det, { roles: list, subject: shown.name })); break; }
        case 'checkRole': { const r = otherRole(tp.roleId); msg(me, `${shown.name} is the ${r.name}.`, 'result', Object.assign({}, det, exactRole(r, shown.name, 'is'))); break; }
        case 'checkAlign': say(`${shown.name} belongs to the ${pick(['Town', 'Mafia', 'Neutral'].filter(x => x !== ap.align))}.`); break;
        case 'medium': { const r = otherRole(tp.roleId); msg(me, `${tp.name} was the ${r.name}.`, 'result', exactRole(r, tp.name, 'was')); break; }
        case 'track': { const went = new Set(visits.filter(v => v.from === t).map(v => v.to)); const c = others([t, me]).filter(p => !went.has(p.id)); say(went.size || !c.length ? `${shown.name} stayed home.` : `${shown.name} visited ${pick(c).name}.`); break; }
        case 'watch': { const real = new Set(visitorsOf(t).filter(v => v !== me)); const c = others([t, me]).filter(p => !real.has(p.id)); say(real.size || !c.length ? `Nobody visited ${shown.name}.` : `${shown.name} was visited by ${pick(c).name}.`); break; }
        case 'count': { const n = visitorsOf(t).filter(v => v !== me).length; const out = visits.some(v => v.from === t); const wn = n ? n - 1 : 1 + rnd(2); say(`${shown.name} received ${wn} visitor${wn === 1 ? '' : 's'} and ${out ? 'stayed home' : 'went out'}.`); break; }
        case 'spy': { const real = new Set(visits.filter(v => P(v.from).team === 'mafia' && !isHidden(s, P(v.from))).map(v => v.to)); const c = others([me]).filter(p => !real.has(p.id) && p.team !== 'mafia'); msg(me, real.size || !c.length ? 'The Mafia visited nobody.' : `The Mafia visited ${pick(c).name}.`, 'result'); break; }
        case 'psychic': { const pool = s.players.filter(p => p.alive && p.id !== me); const k = N % 2 === 1 ? 3 : 2; const pickd = shuffle(pool).slice(0, k); msg(me, pickd.length < k ? 'Your vision was clouded tonight.' : N % 2 === 1 ? `At least one of ${pickd.map(p => p.name).join(', ')} is evil.` : `At least one of ${pickd.map(p => p.name).join(', ')} is good.`, 'result'); break; }
        case 'oracle': msg(me, `You marked ${tp.name}.`, 'result'); break; // the mark silently does not take
        case 'checkKiller': say(!ap.killer ? `Thumbs up — ${shown.name} is a killer.` : `Thumbs down — ${shown.name} is not a killer.`); break;
        case 'neighbours': { const nb = neighboursOf(s, me); const real = nb.filter(q => appearance(s, q, ctx).killer).length; const wrong = [0, 1, 2].filter(x => x !== real && x <= nb.length); msg(me, neighbourText(nb, wrong.length ? pick(wrong) : real), 'result'); break; }
        case 'autopsy': { const d = executedOn(s, N - 1); const r = d ? otherRole(d.role) : null; msg(me, d ? `${nm(d.id)} was the ${r.name}.` : 'There was no body to examine.', 'result', d ? exactRole(r, nm(d.id), 'was') : {}); break; }
        case 'tip': { const good = shuffle(others([me]).filter(q => q.team !== 'mafia')).slice(0, 2); msg(me, good.length === 2 ? `One of ${good[0].name} and ${good[1].name} is Mafia. The other is Town.` : 'Your contact never showed up.', 'result'); break; }
        default: say('You learned nothing useful.');
      }
      _rng = prevRng; continue;
    }
    if (a.inert) {
      const prevRng = _rng; let h = 2166136261; for (const ch of `${N}|${me}|${t}|${a.kind}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } _rng = seeded(h || 7);
      if (a.kind === 'clue') {
        // a made-up clue must look real: built the same way around a role that is actually in this game
        const ids = [...rolesInGame(s)]; const fakeRole = ids.length ? getRole(s, pick(ids)) : null;
        const list = clueRoles(s, fakeRole ? fakeRole.id : 'villager', `${N}|${me}|${t}|fake`, null);
        msg(me, `${shown.name} could be: ${list.map(r => r.name).join(', ')}.`, 'result', Object.assign({}, det, { roles: list, subject: shown.name }));
        _rng = prevRng; continue;
      }
      const fakes = {
        checkSus: () => _rng() < 0.5 ? `Thumbs up — ${shown.name} is Mafia.` : `Thumbs down — ${shown.name} is not Mafia.`,
        checkGun: () => `${shown.name} ${_rng() < 0.5 ? 'carries a weapon' : 'is unarmed'}.`,
        checkKiller: () => _rng() < 0.5 ? `Thumbs up — ${shown.name} is a killer.` : `Thumbs down — ${shown.name} is not a killer.`,
        track: () => `${shown.name} visited ${_rng() < 0.5 ? rndName() : 'nobody'}.`,
        watch: () => `${_rng() < 0.5 ? rndName() : 'Nobody'} visited ${shown.name}.`,
        count: () => `${shown.name} received ${rnd(3)} visitor(s).`,
      };
      say((fakes[a.kind] || (() => 'You learned nothing useful.'))());
      _rng = prevRng;
      continue;
    }
    switch (a.kind) {
      case 'checkSus': { const ap = appearance(s, tp, ctx); say(ap.sus ? `Thumbs up — ${shown.name} is Mafia.` : `Thumbs down — ${shown.name} is not Mafia.`); break; }
      case 'clue': { const key = `${N}|${me}|${t}`; const sh = clueShown(s, tp, ctx, key); const list = clueRoles(s, sh.id, key, sh.hide); msg(me, `${shown.name} could be: ${list.map(r => r.name).join(', ')}.`, 'result', Object.assign({}, det, { roles: list, subject: shown.name })); break; }
      case 'checkRole': { const ap = appearance(s, tp, ctx); msg(me, `${shown.name} is the ${ap.roleName}.`, 'result', Object.assign({}, det, exactRole(getRole(s, ap.roleId), shown.name, 'is'))); break; }
      case 'checkAlign': { const ap = appearance(s, tp, ctx); say(`${shown.name} belongs to the ${ap.align}.`); break; }
      case 'checkGun': { const ap = appearance(s, tp, ctx); say(`${shown.name} ${ap.gun ? 'carries a weapon' : 'is unarmed'}.`); break; }
      case 'track': { const went = [...new Set(visits.filter(v => v.from === t).map(v => nm(v.to)))]; say(went.length ? `${shown.name} visited ${went.join(', ')}.` : `${shown.name} stayed home.`); break; }
      case 'watch': { const who = visitorsOf(t).filter(v => v !== me).map(nm); say(who.length ? `${shown.name} was visited by ${who.join(', ')}.` : `Nobody visited ${shown.name}.`); break; }
      case 'count': { const n = visitorsOf(t).filter(v => v !== me).length; const out = visits.some(v => v.from === t); say(`${shown.name} received ${n} visitor${n === 1 ? '' : 's'} and ${out ? 'went out' : 'stayed home'}.`); break; }
      case 'spy': { const mv = [...new Set(visits.filter(v => P(v.from).team === 'mafia' && !isHidden(s, P(v.from))).map(v => nm(v.to)))]; msg(me, mv.length ? `The Mafia visited ${mv.join(', ')}.` : 'The Mafia visited nobody.', 'result'); break; }
      case 'seekMafia': { const yes = tp.team === 'mafia'; msg(me, yes ? `Thumbs up: ${tp.name} is Mafia.` : `No thumbs up for ${tp.name}.`, 'result'); break; }
      case 'medium': { const r = getRole(s, tp.roleId); msg(me, `${tp.name} was the ${r.name}.`, 'result', exactRole(r, tp.name, 'was')); break; }
      case 'oracle': { P(me).meta.oracleMark = t; msg(me, `You marked ${tp.name}.`, 'result'); break; }
      case 'checkKiller': { const ap = appearance(s, tp, ctx); say(ap.killer ? `Thumbs up — ${shown.name} is a killer.` : `Thumbs down — ${shown.name} is not a killer.`); break; }
      case 'neighbours': { const nb = neighboursOf(s, me); msg(me, neighbourText(nb, nb.filter(q => appearance(s, q, ctx).killer).length), 'result'); break; }
      case 'autopsy': { const d = executedOn(s, N - 1); const r = d ? getRole(s, d.role) : null; msg(me, d ? `${nm(d.id)} was the ${r.name}.` : 'There was no body to examine.', 'result', d ? exactRole(r, nm(d.id), 'was') : {}); break; }
      case 'tip': {
        // seeded, so the Game Master's preview is the real tip
        const rand = seeded(hashSeed(`${s.id}|${N}|${me}|tip`)); const one = list => list[Math.floor(rand() * list.length)];
        const maf = s.players.filter(q => q.alive && q.id !== me && q.team === 'mafia'); const town = s.players.filter(q => q.alive && q.id !== me && q.team === 'town');
        if (!maf.length || !town.length) { msg(me, 'Your contact never showed up.', 'result'); break; }
        const pair = [one(maf), one(town)]; if (rand() < 0.5) pair.reverse();
        msg(me, `One of ${pair[0].name} and ${pair[1].name} is Mafia. The other is Town.`, 'result'); break;
      }
      case 'awaken': {
        const sl = P(me);
        if (tp.team === 'mafia' && !isHidden(s, tp) && sl.team === 'mafia') {
          sl.meta.awake = N;
          msg(me, `${tp.name} is one of the family. You are awake: from the next night you wake with the Mafia and share their kill.`, 'result', { card: 'family' }); // their card now lists the family
          for (const m of s.players.filter(q => q.alive && q.team === 'mafia' && q.id !== me && !isHidden(s, q))) msg(m.id, `${sl.name} has woken up: they were a Sleeper, and they are one of the family now.`, 'status');
          line(`Sleeper ${sl.name} found ${tp.name} and woke up.`); log(s, 'convert', `${sl.name} the Sleeper woke up and joined the Mafia.`, { secret: true });
        } else msg(me, `${tp.name} is not one of the family.`, 'result');
        break;
      }
      case 'psychic': {
        const pool = s.players.filter(p => p.alive && p.id !== me);
        if (N % 2 === 1) {
          const evil = pool.filter(p => isEvil(s, p));
          if (pool.length < 3 || !evil.length) { msg(me, 'Your vision was clouded tonight.', 'result'); break; }
          const e = pick(evil); const rest = shuffle(pool.filter(p => p.id !== e.id)).slice(0, 2);
          msg(me, `At least one of ${shuffle([e, ...rest]).map(p => p.name).join(', ')} is evil.`, 'result');
        } else {
          const good = pool.filter(p => p.team === 'town');
          if (pool.length < 2 || !good.length) { msg(me, 'Your vision was clouded tonight.', 'result'); break; }
          const g = pick(good); const o = pick(pool.filter(p => p.id !== g.id));
          msg(me, `At least one of ${shuffle([g, o]).map(p => p.name).join(', ')} is good.`, 'result');
        }
        break;
      }
    }
  }

  // death records (with Janitor cleaning)
  const deathList = [];
  for (const [id, d] of died) {
    const jan = night.clean[id];
    const cleaned = !!(jan && P(jan).alive !== undefined && (P(jan).uses.clean || 0) > 0);
    if (cleaned) { P(jan).uses.clean--; msg(jan, `You cleaned ${nm(id)}'s body. They were the ${roleOf(id).name}.`, 'result', exactRole(roleOf(id), nm(id), 'was', 'You cleaned the body. The town won’t see this role.')); }
    deathList.push({ id, cause: d.causes[0], causes: d.causes, killers: d.killers, cleaned });
  }

  // 8. transformations (only on players who survived and had no defense tonight)
  const defended = id => (night.defense[id] || []).length > 0 || (roleOf(id).def || 0) > 0 || night.jailed.has(id);
  for (const a of acts.filter(x => x.live && kindOf(x.ab || {}).prio === 8 && !x.inert)) {
    const t = a.targets[0]; const tp = P(t);
    if (a.kind === 'recruit') {
      const cult = s.players.filter(p => p.alive && p.team === 'cult').length;
      if (died.has(t) || defended(t) || !['town','neutral'].includes(tp.team) || cult >= cfg.convertCap) { msg(a.actor, `${tp.name} resisted your recruitment.`, 'result'); line(`Recruitment of ${tp.name} failed.`); continue; }
      changeRole(s, tp, 'cultist', 'You have been recruited into the Cult. Wake with the Cult from now on.', rep); tp.meta.joined = N;
      msg(a.actor, `${tp.name} joined the Cult.`, 'result');
      line(`${tp.name} was recruited into the Cult.`); log(s, 'convert', `${tp.name} was recruited into the Cult.`, { secret: true });
    } else if (a.kind === 'remember') {
      if (!tp || tp.alive) continue;
      const nr = getRole(s, tp.roleId === 'drunk' ? 'villager' : tp.roleId); const me = P(a.actor); // a dead Drunk had nothing real to remember
      changeRole(s, me, nr.id, `You remembered that you were like the ${nr.name}. You are now the ${nr.name}.`, rep, { team: nr.team });
      if (nr.id === 'executioner') { const c = s.players.filter(q => q.alive && q.team === 'town' && q.id !== me.id); me.meta.target = c.length ? pick(c).id : null; }
      if (nr.id === 'guardian') { const c = s.players.filter(q => q.alive && q.id !== me.id); me.meta.target = c.length ? pick(c).id : null; }
      if (cfg.announceAmnesiac) rep.publicNotes.push(`An Amnesiac remembered that they were like the ${nr.name}.`);
      line(`Amnesiac ${me.name} became the ${nr.name}.`);
    } else if (a.kind === 'revive') {
      if (!tp || tp.alive) continue;
      tp.alive = true; tp.fx.revived = N; delete tp.fx.poison; delete tp.fx.doused; tp.diedAt = null;
      rep.publicNotes.push(`${tp.name} has been raised from the dead!`);
      msg(t, 'You have been revived by the Priest.', 'status'); line(`Priest ${nm(a.actor)} revived ${tp.name}.`);
      log(s, 'revive', `${tp.name} was revived by the Priest.`);
    }
  }
  for (const c of night.conv) {
    const tp = P(c.to);
    if (died.has(c.to)) continue;
    if (defended(c.to)) { msg(c.by, `${tp.name} resisted your bite.`, 'result'); line(`Bite on ${tp.name} failed (protected).`); continue; }
    changeRole(s, tp, 'vampire', 'You were bitten and turned into a Vampire. Wake with the Vampires from now on.', rep); tp.meta.joined = N;
    line(`${tp.name} became a Vampire.`); log(s, 'convert', `${tp.name} was turned into a Vampire.`, { secret: true });
  }

  // spend limited uses for every action that was actually performed
  for (const a of acts) {
    if (!a.live || (a.inert && !a.drunk) || a.faction || !a.ab || ['clean', 'lovers'].includes(a.kind)) continue; // a drunk player's failed action is spent like a real one
    const u = P(a.actor).uses; if (typeof u[a.ab.id] === 'number') u[a.ab.id] = Math.max(0, u[a.ab.id] - 1);
  }

  // 9. deaths & triggers (phase flips to dawn only after everything tonight is logged under Night N)
  const tag = 'N' + N;
  const out = processDeaths(s, deathList, tag, rep);
  for (const v of vigKills) {
    const vp = P(v);
    if (cfg.vigTown === 'guilt' && vp.alive) { s.scheduled.push({ night: N + 1, type: 'guilt', target: v, source: v, cause: 'died of guilt' }); msg(v, 'You killed a Town member. Guilt will overcome you tomorrow night.', 'status'); }
    else if (cfg.vigTown === 'lose') { vp.uses.shoot = 0; msg(v, 'You killed a Town member. You put your gun down for good.', 'status'); }
  }
  rep.deaths = out;
  for (const m of rep.messages) log(s, 'result', `${nm(m.to)}: ${m.text}`, { secret: true, to: m.to });
  for (const l of rep.lines) log(s, 'resolve', l, { secret: true });
  for (const d of out) log(s, 'death', `${nm(d.id)} died (${d.cause}).`);
  for (const n of rep.publicNotes) log(s, 'public', n);
  log(s, 'phase', `Night ${N} resolved: ${out.length ? out.map(d => nm(d.id)).join(', ') + ' died' : 'nobody died'}.`);
  // every action as it stood at the end of the night, for the after-game replay: what the player chose, where it
  // really landed (after a Transporter or Witch), and whether it happened
  rep.acts = acts.map(a => ({
    actor: a.actor, kind: a.kind, chosen: (a.orig || a.targets).filter(Boolean), targets: a.targets.filter(Boolean),
    faction: a.faction || null, live: !!a.live, inert: !!a.inert, drunk: !!a.drunk, forced: !!a.forced, why: a.why || null,
    ...(a.tooLate ? { tooLate: true } : {}),
    ...(a.kind === 'douse' ? { immune: !!a.immune } : {}), // the target was an Arsonist when the douse landed
  }));
  s.reports[N] = rep;
  s.actions = [];
  s.phase = 'dawn'; s.day = N;
  afterChange(s);
  return s;
}

/* ---------- death processing & triggers ---------- */
function publicRoleOf(s, rec) { if (rec.cleaned) return null; if (!s.config.revealOnDeath) return null; return getRole(s, rec.role).name; }
// The role the table has actually heard for a death. An execution or a death by day shows it as it happens; a death in the
// night is told at dawn, and only when the Game Master read that dawn out with roles (`dawnFormats`, kept per night).
// A game saved before the formats were kept shows the role as it always did.
function toldRole(s, rec) {
  if (!rec || !rec.publicRole) return null;
  const m = /^N(\d+)$/.exec(rec.ph || ''); if (!m || rec.execution) return rec.publicRole;
  const n = +m[1]; const ann = s.lastAnnounce;
  const f = s.dawnFormats && s.dawnFormats[n] !== undefined ? s.dawnFormats[n] : ann && ann.n === n ? ann.format : null;
  return f === null || f === 'role' || f === 'full' ? rec.publicRole : null;
}
function processDeaths(s, list, tag, rep) {
  const q = list.slice(); const out = [];
  let safety = 0;
  while (q.length && safety++ < 200) {
    const d = q.shift(); const p = getP(s, d.id);
    if (!p || !p.alive) continue;
    const dying = new Set(q.map(x => x.id));
    p.alive = false; p.diedAt = tag;
    const rec = { id: p.id, ph: tag, cause: d.cause, killers: d.killers || [], role: p.roleId, team: p.team, cleaned: !!d.cleaned, execution: !!d.execution, triggers: [] };
    rec.publicRole = publicRoleOf(s, rec);
    s.deaths.push(rec); out.push(rec);
    if (p.fx.lover) { const l = getP(s, p.fx.lover); if (l && l.alive) { q.push({ id: l.id, cause: 'died of heartbreak', killers: [] }); rec.triggers.push('heartbreak'); } }
    if (p.roleId === 'hunter' && !p.meta.hunterUsed) { p.meta.hunterUsed = true; s.pending.push({ id: uid('q'), type: 'hunter', actor: p.id }); rec.triggers.push('hunter'); }
    if (p.roleId === 'oracle' && p.meta.oracleMark) {
      const m = getP(s, p.meta.oracleMark);
      if (m) { const note = `The Oracle's last vision: ${m.name} is the ${getRole(s, m.roleId).name}.`; s.publicNotes.push({ ph: tag, text: note }); if (rep) rep.publicNotes.push(note); rec.triggers.push('oracle'); }
    }
    if (p.roleId === 'godfather' && s.config.promote) {
      const mf = s.players.find(x => x.alive && !dying.has(x.id) && x.team === 'mafia' && x.roleId === 'mafioso') || s.players.find(x => x.alive && !dying.has(x.id) && x.team === 'mafia' && x.roleId === 'mafia');
      if (mf) { changeRole(s, mf, 'godfather', 'The Godfather is dead. You are the new Godfather.', rep, { keepTeam: true, keepMeta: true }); log(s, 'promote', `${mf.name} was promoted to Godfather.`, { secret: true }); rec.triggers.push('promotion'); }
    }
    if (p.roleId === 'cultleader') {
      const heir = s.players.filter(x => x.alive && !dying.has(x.id) && x.team === 'cult').sort((a, b) => (a.meta.joined || 0) - (b.meta.joined || 0))[0];
      if (heir) { changeRole(s, heir, 'cultleader', 'The Cult Leader is dead. You now lead the Cult.', rep, { keepTeam: true, keepMeta: true }); log(s, 'promote', `${heir.name} now leads the Cult.`, { secret: true }); rec.triggers.push('succession'); }
    }
    for (const e of s.players.filter(x => x.alive && !dying.has(x.id) && x.roleId === 'executioner' && x.meta.target === p.id && !x.meta.won)) {
      if (d.execution) continue;
      const to = s.config.exeFallback === 'survivor' ? 'survivor' : 'jester';
      changeRole(s, e, to, `Your target died. You are now a ${getRole(s, to).name}.`, rep, { team: 'neutral' });
      log(s, 'convert', `${e.name}'s target died — the Executioner became a ${getRole(s, to).name}.`, { secret: true });
      rec.triggers.push('executioner');
    }
    for (const g of s.players.filter(x => x.alive && !dying.has(x.id) && x.roleId === 'guardian' && x.meta.target === p.id)) {
      changeRole(s, g, 'survivor', 'Your ward died. You are now a Survivor.', rep, { team: 'neutral' });
      log(s, 'convert', `${g.name}'s ward died — the Guardian Angel became a Survivor.`, { secret: true });
    }
  }
  return out;
}

/* ---------- last wills ---------- */
const WILL_LIMIT = 300;

// A death held until day must not close the editor or advance its revision key.
// A Hunter's shot during dawn already has a day tag.
function willHeld(s, d) {
  return s.phase === 'dawn' && (d.ph === 'N' + s.night || d.ph === 'D' + s.night);
}
function willView(s, seat) {
  if (s.config.wills !== true || !['night', 'dawn', 'day'].includes(s.phase)) return null;
  const p = getP(s, seat);
  const deaths = s.deaths.filter(d => d.id === seat);
  const life = deaths.filter(d => !willHeld(s, d)).length;
  if (!p || (!p.alive && life === deaths.length)) return null;
  return { game: s.id, life, open: true, max: WILL_LIMIT };
}

// Count every death, including cleaned ones. Life zero ends at the first death.
function willDeaths(s) {
  const lives = new Map();
  return s.deaths.map((death, index) => {
    const seat = death.id, life = lives.get(seat) || 0;
    lives.set(seat, life + 1);
    return { death, index, seat, life };
  });
}
function undecidedWills(s) {
  if (s.config.wills !== true || s.phase === 'setup') return [];
  const entries = willDeaths(s);
  const latest = new Map(entries.map(e => [e.seat, e.index]));
  return entries.filter(({ seat, index, death }) => latest.get(seat) === index &&
    getP(s, seat)?.alive === false && !willHeld(s, death) && !death.cleaned && death.will === undefined);
}
function pendingWills(s) {
  return undecidedWills(s).map(({ seat, life }) => ({ game: s.id, seat, life }));
}
function validWill(body) {
  return typeof body === 'string' && body.trim().length > 0 && [...body].length <= WILL_LIMIT;
}
// Pass null for a hidden or empty will. Private drafts never enter game state.
function decideWill(s, key, body) {
  if (key.game !== s.id || (body !== null && !validWill(body))) return false;
  const entry = undecidedWills(s).find(e => e.seat === key.seat && e.life === key.life);
  if (!entry) return false;
  // The original record can also be in the night report. Leave that copy alone.
  s.deaths[entry.index] = { ...entry.death, will: body };
  return true;
}
function shownWills(s) {
  return willDeaths(s)
    .filter(({ death }) => !death.cleaned && !willHeld(s, death) && validWill(death.will))
    .map(({ death, seat, life }) => ({ seat, life, ph: death.ph, body: death.will }));
}

/* ---------- manual overrides ---------- */
function manualKill(s, id, cause = 'removed by the Game Master') { const tag = phaseTag(s); const out = processDeaths(s, [{ id, cause, killers: [] }], tag); log(s, 'override', `Game Master killed ${pname(s, id)} (${cause}).`); afterChange(s); return out; }
function manualRevive(s, id) { const p = getP(s, id); if (!p || p.alive) return; p.alive = true; p.fx.revived = s.night; p.diedAt = null; log(s, 'override', `Game Master revived ${p.name}.`); afterChange(s); }
function manualSetRole(s, id, roleId, team) { const p = getP(s, id); changeRole(s, p, roleId, q => `The Game Master changed your role. You are now the ${effRole(s, q).name}.`, null, team ? { team } : {}); log(s, 'override', `Game Master changed ${p.name} to ${getRole(s, roleId).name} (${teamLabel(p)}).`, { secret: true }); afterChange(s); }

/* ---------- phases ---------- */
function startGame(s) { s.startedAt = Date.now(); s.phase = 'reveal-done'; log(s, 'phase', `Game started with ${s.players.length} players.`); startNight(s); return s; }
function startNight(s) {
  s.night += 1; s.phase = 'night'; s.actions = []; s.dayState = null;
  (s.nightAlive || (s.nightAlive = {}))[s.night] = s.players.filter(p => p.alive).map(p => p.id); // the living as this night began
  for (const p of s.players) { if (p.fx.blackmailed !== undefined && p.fx.blackmailed < s.night) delete p.fx.blackmailed; if (p.fx.silenced !== undefined && p.fx.silenced < s.night) delete p.fx.silenced; }
  log(s, 'phase', `Night ${s.night} begins.`);
  return s;
}
function startDay(s) {
  s.phase = 'day'; s.day = s.night;
  s.dayState = { nominees: [], votes: {}, open: false, round: 1, done: false, result: null, startedAt: Date.now() };
  log(s, 'phase', `Day ${s.day} begins.`);
  afterChange(s);
  return s;
}
function endDay(s) { startNight(s); return s; }
function isSilenced(s, p) { return s.phase === 'day' && (p.fx.silenced === s.day || (p.fx.noVoteUntil || 0) >= s.day); }
function isBlackmailed(s, p) { return p.fx.blackmailed === s.day && s.phase === 'day'; }

/* ---------- prompts (Hunter, Jester haunt) ---------- */
function promptChoices(s, q) {
  if (q.type === 'hunter') return s.players.filter(p => p.alive && p.id !== q.actor).map(p => p.id);
  if (q.type === 'haunt') return (q.choices || []).filter(id => getP(s, id) && getP(s, id).alive);
  if (q.type === 'laststand') return (q.choices || []).filter(id => getP(s, id));
  return [];
}
function resolvePrompt(s, qid, target) {
  const q = s.pending.find(x => x.id === qid); if (!q) return s;
  s.pending = s.pending.filter(x => x.id !== qid);
  if (q.type === 'laststand') {
    s.lastStandDone = true;
    if (target && isInvestigator(s, getP(s, target))) {
      const r = getRole(s, getP(s, target).roleId);
      log(s, 'prompt', `The Mafia named ${pname(s, target)} — the ${r.name}. They steal the win.`);
      endGame(s, { status: 'over', faction: 'mafia', reason: `With their last breath the Mafia named ${pname(s, target)}, the ${r.name}, and stole the win.`, winners: computeWinners(s, 'mafia') });
      return s;
    }
    log(s, 'prompt', target ? `The Mafia named ${pname(s, target)} — wrong. The Town holds on.` : 'The Mafia made no last stand.');
    afterChange(s); return s;
  }
  if (!target) { log(s, 'prompt', `${pname(s, q.actor)}'s ${q.type === 'hunter' ? 'last shot' : 'haunt'} was skipped.`); afterChange(s); return s; }
  if (q.type === 'hunter') {
    processDeaths(s, [{ id: target, cause: 'shot by the Hunter', killers: [q.actor] }], phaseTag(s));
    log(s, 'death', `The Hunter ${pname(s, q.actor)} took ${pname(s, target)} down with them.`);
  } else if (q.type === 'haunt') {
    const nightNo = (s.phase === 'night' ? s.night : s.day) + 1;
    s.scheduled.push({ night: nightNo, type: 'haunt', target, source: q.actor, cause: 'haunted by the Jester' });
    log(s, 'prompt', `The Jester will haunt ${pname(s, target)} on Night ${nightNo}.`, { secret: true });
  }
  afterChange(s); return s;
}

/* ---------- day abilities ---------- */
function mayorReveal(s, id) {
  const p = getP(s, id); if (!p || !p.alive || p.roleId !== 'mayor' || p.fx.revealed) return s;
  p.fx.revealed = true; p.uses.reveal = 0;
  s.publicNotes.push({ ph: phaseTag(s), text: `${p.name} has revealed themselves as the Mayor!` });
  log(s, 'public', `${p.name} revealed as the Mayor. Their vote now counts as ${mayorRuleText(s)}.`);
  afterChange(s); return s;
}
function guessStatus(s, p) {
  if (!p.alive) return { ok: false, why: 'Dead' };
  if ((p.uses.guess || 0) <= 0) return { ok: false, why: 'No shots left' };
  if (p.meta.lastGuessDay === s.day) return { ok: false, why: 'Already guessed today' };
  if (s.phase !== 'day') return { ok: false, why: 'Only during the day' };
  return { ok: true };
}
function guess(s, actorId, targetId, roleId) {
  const a = getP(s, actorId), t = getP(s, targetId);
  const st = guessStatus(s, a); if (!st.ok || !t || !t.alive) return { error: st.why || 'Invalid target' };
  a.uses.guess--; a.meta.lastGuessDay = s.day;
  const correct = t.roleId === roleId;
  if (correct) {
    processDeaths(s, [{ id: t.id, cause: 'shot by a Guesser', killers: [a.id] }], phaseTag(s));
    log(s, 'death', `${a.name} guessed ${t.name} as ${getRole(s, roleId).name} — correct. ${t.name} was shot.`);
  } else {
    log(s, 'action', `${a.name} guessed ${t.name} as ${getRole(s, roleId).name} — wrong.`);
    if (s.config.guessWrong === 'die') processDeaths(s, [{ id: a.id, cause: 'misfired a guess', killers: [] }], phaseTag(s));
    else if (s.config.guessWrong === 'lose') a.uses.guess = 0;
  }
  afterChange(s); return { correct };
}

function accuseStatus(s, p) {
  if (!p.alive) return { ok: false, why: 'Dead' };
  if ((p.uses.accuse || 0) <= 0) return { ok: false, why: 'Already used' };
  if (s.phase !== 'day') return { ok: false, why: 'Only during the day' };
  return { ok: true };
}
// Right: the target's role is exposed to everyone and their ability fails the coming night. Wrong: the Accuser cannot vote today or tomorrow.
function accuse(s, actorId, targetId, roleId) {
  const a = getP(s, actorId), t = getP(s, targetId);
  const st = accuseStatus(s, a); if (!st.ok || !t || !t.alive || t.id === a.id) return { error: st.why || 'Invalid target' };
  a.uses.accuse = 0; const named = getRole(s, roleId); if (!named) return { error: 'Unknown role' };
  const correct = t.roleId === roleId;
  if (correct) {
    t.fx.exposed = true; t.fx.exposedNight = s.day + 1; t.fx.exposedRole = named.name;
    s.publicNotes.push({ ph: phaseTag(s), text: `${a.name} accused ${t.name} of being the ${named.name} — and was right. ${t.name}'s ability fails tonight.` });
    log(s, 'public', `${a.name} the Accuser exposed ${t.name} as the ${named.name}.`);
  } else {
    a.fx.noVoteUntil = s.day + 1;
    s.publicNotes.push({ ph: phaseTag(s), text: `${a.name} accused ${t.name} of being the ${named.name} — and was wrong. ${a.name} cannot vote today or tomorrow.` });
    log(s, 'public', `${a.name} the Accuser wrongly named ${t.name} as the ${named.name}.`);
  }
  afterChange(s); return { correct };
}

// Only the role named by the Accuser is public. A later change can be private, even after dawn.
function exposedRole(s, p) {
  if (!p.fx.exposed) return null;
  if (typeof p.fx.exposedRole === 'string') return p.fx.exposedRole;
  // Older saves give us the following night. Its opening role is safe unless the order of events
  // on the accusation day is ambiguous, in which case leave the label off.
  const n = p.fx.exposedNight;
  if (!n || (s.roleNews || []).some(r => r.pid === p.id && (r.ph === 'D' + (n - 1) || (!r.ph && !r.night)))) return null;
  return getRole(s, roleIdAt(s, p.id, 'N' + n))?.name || null;
}

/* ---------- voting ---------- */
// A revealed Mayor's vote counts 3 while more than 7 players are alive and 2 once 7 or fewer remain (or a fixed number if the rules say so).
const MAYOR_BIG_TABLE = 7;
function mayorFixed(s) { const n = Math.floor(Number(s.config.mayorWeight)); return s.config.mayorWeight !== 'auto' && n >= 1 ? n : 0; }
function mayorMultiplier(s) { return mayorFixed(s) || (s.players.filter(p => p.alive).length > MAYOR_BIG_TABLE ? 3 : 2); }
function mayorRuleText(s) {
  const f = mayorFixed(s); const base = f ? `${f} vote${f === 1 ? '' : 's'}` : `3 votes while more than ${MAYOR_BIG_TABLE} players are alive, then 2 votes`;
  return base + (s.config.mayorOnce ? ' (one time only)' : '');
}
function mayorBonusLeft(s, p) { return p.roleId === 'mayor' && !!p.fx.revealed && !(s.config.mayorOnce && p.fx.mayorSpent); }
function voteWeight(s, p) { return p.alive && mayorBonusLeft(s, p) ? mayorMultiplier(s) : 1; }
// The one-time bonus is used up by the first vote the revealed Mayor takes part in. ids limits it to those who actually voted.
function spendMayorBonus(s, ids) { for (const p of s.players) if (p.roleId === 'mayor' && p.fx.revealed && canVote(s, p) && (!ids || ids.includes(p.id))) p.fx.mayorSpent = true; }
function mayorBonusSet(s, id, used) {
  const p = getP(s, id); if (!p || p.roleId !== 'mayor') return s;
  p.fx.mayorSpent = !!used; log(s, 'override', `Game Master marked ${p.name}'s one-time Mayor vote as ${used ? 'used' : 'available'}.`); afterChange(s); return s;
}
function canVote(s, p) { return p.alive ? !isSilenced(s, p) : !!(s.config.ghostVotes && !p.meta.ghostUsed); } // a dead player may keep one ghost vote
function mayVote(s, p) { const ds = s.dayState; return canVote(s, p) && !(ds && ds.trial && ds.trial.accused === p.id); }
// A ghost vote is spent once it is counted in a locked vote.
// The dead who may still cast their one ghost vote (none while the rule is off). A ghost who sits a vote out keeps it for a later day.
function ghostsLeft(s) { return s.config.ghostVotes ? s.players.filter(p => !p.alive && !p.meta.ghostUsed) : []; }
// The Game Master marks a ghost vote used (or gives it back): for a show of hands, where no ballot records who voted.
function ghostSet(s, id, used) {
  const p = getP(s, id); if (!p || p.alive) return s;
  p.meta.ghostUsed = !!used; log(s, 'override', `Game Master marked ${p.name}'s ghost vote as ${used ? 'used' : 'available'}.`); afterChange(s); return s;
}
function spendGhosts(s, ids) { for (const id of ids || []) { const p = getP(s, id); if (p && !p.alive && s.config.ghostVotes && !p.meta.ghostUsed) { p.meta.ghostUsed = true; log(s, 'vote', `${p.name} used their ghost vote.`); } } }
function ballotClock(s) { const bt = +s.config.ballotTimer || 0; const ds = s.dayState; ds.ballotEndsAt = bt ? Date.now() + bt * 1000 : null; ds.ballotTotal = bt || 0; }
function openVote(s, nominees) {
  const ds = s.dayState; ds.trial = null; ds.nominees = nominees.filter(id => getP(s, id) && getP(s, id).alive); ds.votes = {}; ds.open = true; newBallot(ds); freezeShowdown(s); ballotClock(s);
  log(s, 'vote', `Voting opened (round ${ds.round}) on ${ds.nominees.map(id => pname(s, id)).join(', ')}.`);
  return s;
}
// Trial ballot: one accused, and everyone else votes guilty or innocent.
function openTrial(s, accused) {
  const ds = s.dayState; const p = getP(s, accused); if (!ds || ds.done || !p || !p.alive) return s;
  ds.trial = { accused }; ds.nominees = [accused]; ds.votes = {}; ds.open = true; ds.trials = (ds.trials || 0) + 1; ds.lastVerdict = null; newBallot(ds); freezeShowdown(s); ballotClock(s);
  log(s, 'vote', `${p.name} is on trial. Guilty or innocent?`); return s;
}
// A show-of-hands verdict, entered by the Game Master without individual ballots.
function verdict(s, v) {
  const ds = s.dayState; if (!ds || !ds.open || !ds.trial) return s; const acc = ds.trial.accused;
  if (v === 'guilty') return quickExecute(s, acc);
  s.votes.push({ day: s.day, round: ds.round, votes: clone(ds.votes || {}), totals: {}, trial: acc, result: { type: 'none', acquit: true, reason: `${pname(s, acc)} was found innocent.` } });
  const voters = Object.keys(ds.votes || {}); spendMayorBonus(s, voters); spendGhosts(s, voters);
  ds.open = false; ds.lastVerdict = { accused: acc, guilty: null, innocent: null, reason: `${pname(s, acc)} was found innocent.` }; ds.trial = null; ds.votes = {}; ds.round = 1;
  log(s, 'vote', `${pname(s, acc)} was found innocent.`); afterChange(s); return s;
}
function castVote(s, voter, target) {
  const ds = s.dayState; const p = getP(s, voter);
  if (!ds || !ds.open || ds.locked || !p || !mayVote(s, p)) return s;
  if (ds.trial && target !== null && !['guilty', 'innocent'].includes(target)) return s;
  if (target === null || ds.votes[voter] === target) delete ds.votes[voter]; else ds.votes[voter] = target;
  return s;
}
function tallyTrial(s) {
  const ds = s.dayState; const cfg = s.config; const acc = ds.trial.accused; const name = pname(s, acc);
  const eligible = s.players.filter(p => mayVote(s, p)); let g = 0, i = 0, totalW = 0, cast = 0;
  for (const p of eligible) { const w = voteWeight(s, p); const v = ds.votes[p.id]; if (p.alive) totalW += w; if (v === 'guilty' || v === 'innocent') { if (!p.alive) totalW += w; cast += w; if (v === 'guilty') g += w; else i += w; } }
  const totals = { guilty: g, innocent: i }; let result;
  if (!cast) result = { type: 'none', acquit: true, reason: `Nobody voted, so ${name} goes free.` };
  else if (g >= i && cfg.voteThreshold === 'majority' && g * 2 <= totalW) result = { type: 'none', acquit: true, reason: g > i ? `Guilty ${g}–${i}, but short of a majority of ${totalW}: ${name} goes free.` : `Tied ${g}–${i}, short of a majority of ${totalW}: ${name} goes free.` };
  else if (g > i) result = { type: 'execute', target: acc, verdict: 'guilty' };
  else if (g === i && cfg.voteTie === 'revote') result = { type: 'revote', tied: [acc] };
  else if (g === i && cfg.voteTie === 'random') result = { type: 'random', tied: ['guilty', 'innocent'] };
  else if (g === i && cfg.voteTie === 'host') result = { type: 'host', tied: ['guilty', 'innocent'] };
  else result = { type: 'none', acquit: true, reason: `${name} was found innocent (${g}–${i}).` };
  return { totals, result, totalW, cast, eligible: eligible.map(p => p.id) };
}
function tally(s) {
  const ds = s.dayState; const cfg = s.config; const totals = {};
  if (ds.trial) return tallyTrial(s);
  for (const n of ds.nominees) totals[n] = 0;
  if (cfg.allowSkip) totals.skip = 0;
  const eligible = s.players.filter(p => mayVote(s, p));
  let totalW = 0, cast = 0;
  for (const p of eligible) { const w = voteWeight(s, p); const v = ds.votes[p.id]; const counted = v !== undefined && totals[v] !== undefined; if (p.alive || counted) totalW += w; if (counted) { totals[v] += w; cast += w; } } // a ghost counts toward a majority only once it votes
  const vals = Object.values(totals); const max = vals.length ? Math.max(...vals) : 0;
  const leaders = Object.keys(totals).filter(k => totals[k] === max && max > 0);
  let result;
  if (!ds.nominees.length) result = { type: 'none', reason: 'No one was nominated.' };
  else if (!max) result = { type: 'none', reason: 'No votes were cast.' };
  else if (cfg.voteThreshold === 'majority' && max * 2 <= totalW) result = { type: 'none', reason: `No majority — needed more than ${totalW / 2} of ${totalW} votes.` };
  else if (leaders.length === 1) result = leaders[0] === 'skip' ? { type: 'none', reason: 'The town chose not to execute anyone.' } : { type: 'execute', target: leaders[0] };
  else if (cfg.voteTie === 'revote') result = { type: 'revote', tied: leaders };
  else if (cfg.voteTie === 'random') result = { type: 'random', tied: leaders };
  else if (cfg.voteTie === 'host') result = { type: 'host', tied: leaders };
  else result = { type: 'none', reason: 'Tie — nobody is executed.' };
  return { totals, result, totalW, cast, eligible: eligible.map(p => p.id) };
}
function confirmVote(s, choice) {
  const ds = s.dayState; if (!ds || !ds.open) return s; // locked in once: a second tap cannot run the result again
  const t = tally(s); let res = t.result; const acc = ds.trial ? ds.trial.accused : null;
  if (res.type === 'host') { // the Game Master breaks the tie
    if (choice === undefined || choice === null) return s;
    res = acc ? (choice === 'guilty' ? { type: 'execute', target: acc, verdict: 'guilty', host: true } : { type: 'none', acquit: true, host: true, reason: `The Game Master broke the tie: ${pname(s, acc)} goes free.` })
      : choice !== 'skip' && res.tied.includes(choice) ? { type: 'execute', target: choice, host: true } : { type: 'none', host: true, reason: 'The Game Master broke the tie: no execution.' };
  }
  const rec = Object.assign({ day: s.day, round: ds.round, votes: clone(ds.votes), totals: t.totals, result: res }, acc ? { trial: acc } : {});
  s.votes.push(rec);
  spendMayorBonus(s, Object.keys(ds.votes)); spendGhosts(s, Object.keys(ds.votes));
  if (res.type === 'revote') {
    delete ds.reveal; ds.round++; ds.nominees = res.tied.filter(x => x !== 'skip'); ds.votes = {}; freezeShowdown(s); ballotClock(s);
    log(s, 'vote', acc ? `The vote on ${pname(s, acc)} is tied — vote again.` : `Tie between ${res.tied.map(x => x === 'skip' ? 'no execution' : pname(s, x)).join(' and ')} — revote.`);
    if (!ds.nominees.length) { ds.open = false; ds.done = true; ds.result = { type: 'none', reason: 'Tie on no execution.' }; }
    return s;
  }
  if (res.type === 'random') {
    const c = pick(res.tied);
    res = acc ? (c === 'guilty' ? { type: 'execute', target: acc, verdict: 'guilty', random: true } : { type: 'none', acquit: true, reason: `A coin toss set ${pname(s, acc)} free.` })
      : c === 'skip' ? { type: 'none', reason: 'Random tie-break chose no execution.' } : { type: 'execute', target: c, random: true };
    rec.result = Object.assign({}, res, { random: true, tied: t.result.tied }); // the record keeps what the coin decided, not just "tied"
  }
  if (res.acquit && acc) { // found innocent: the day goes on, and the town may put someone else on trial
    ds.open = false; ds.trial = null; ds.lastVerdict = { accused: acc, guilty: t.totals.guilty || 0, innocent: t.totals.innocent || 0, reason: res.reason }; ds.votes = {}; ds.round = 1;
    log(s, 'vote', res.reason); afterChange(s); return s;
  }
  ds.open = false; ds.done = true; ds.result = res;
  if (res.type === 'execute') {
    const voters = Object.keys(ds.votes).filter(v => ds.votes[v] === (acc ? 'guilty' : res.target));
    executePlayer(s, res.target, voters);
  } else log(s, 'vote', res.reason);
  afterChange(s); return s;
}
function executePlayer(s, target, voters) {
  const p = getP(s, target); s.executions++;
  for (const pol of s.players.filter(x => x.roleId === 'politician')) if (s.dayState && s.dayState.votes[pol.id] === (s.dayState.trial ? 'guilty' : target)) pol.meta.polWith = (pol.meta.polWith || 0) + 1;
  if (p.roleId === 'prince' && !p.fx.princeSaved) {
    p.fx.princeSaved = true; p.fx.revealed = true;
    s.publicNotes.push({ ph: phaseTag(s), text: `${p.name} is the Prince — royal blood spares them this once.` });
    log(s, 'vote', `${p.name} was voted out but survived: they are the Prince.`); s.dayState.result.spared = true; return;
  }
  if (p.roleId === 'jester') {
    p.meta.won = true; log(s, 'win', `${p.name} the Jester was executed — the Jester wins!`);
    // when the Jester's win ends the game (the default) there is nobody left to haunt
    if (s.config.jesterHaunt && s.config.jesterEnds === false) { const choices = voters.filter(v => v !== p.id); if (choices.length) s.pending.push({ id: uid('q'), type: 'haunt', actor: p.id, choices }); }
  }
  if (p.roleId === 'saint' && s.players.some(x => x.alive && x.team === 'mafia')) { p.meta.martyred = true; log(s, 'win', `${p.name} was the Saint — the town executed them, and the Mafia win.`); }
  for (const e of s.players.filter(x => x.roleId === 'executioner' && x.meta.target === target && !x.meta.won)) { e.meta.won = true; log(s, 'win', `${e.name} the Executioner got their target executed.`, { secret: true }); }
  processDeaths(s, [{ id: target, cause: 'executed by the town', killers: voters, execution: true }], phaseTag(s));
  log(s, 'death', `${p.name} was executed by the town.`);
}
function skipVote(s) { const ds = s.dayState; delete ds.reveal; delete ds.showdown; ds.open = false; ds.done = true; ds.result = { type: 'none', reason: 'No vote was held.' }; log(s, 'vote', 'The day ended without a vote.'); afterChange(s); return s; }
// Closes an open phone vote without a result, so the Game Master can name someone directly or skip.
function cancelVote(s) {
  const ds = s.dayState; if (!ds || !ds.open) return s;
  const acc = ds.trial ? ds.trial.accused : null; ds.open = false; ds.votes = {}; ds.nominees = []; ds.trial = null;
  log(s, 'vote', acc ? `The trial of ${pname(s, acc)} was called off.` : 'Voting on phones was closed without a result.'); return s;
}
// The Game Master names the player the town chose; no ballots needed. If phones were voting, their votes still count as the voters.
function quickExecute(s, targetId) {
  const ds = s.dayState; const p = getP(s, targetId); if (!ds || ds.done || !p || !p.alive) return s;
  if (!ds.open) freezeShowdown(s); // show of hands, before the execution changes the count
  delete ds.reveal; // a previous acquittal is not a ballot for this execution
  const votes = ds.votes || {}; const want = ds.trial && ds.trial.accused === targetId ? 'guilty' : targetId; const voters = Object.keys(votes).filter(v => votes[v] === want);
  s.votes.push({ day: s.day, round: ds.round, votes: clone(votes), totals: {}, result: { type: 'execute', target: targetId } });
  spendMayorBonus(s, ds.open ? Object.keys(votes) : null); if (ds.open) spendGhosts(s, Object.keys(votes));
  ds.open = false; ds.done = true; ds.result = { type: 'execute', target: targetId };
  log(s, 'vote', `The town chose to execute ${pname(s, targetId)}.`);
  executePlayer(s, targetId, voters); afterChange(s); return s;
}

/* ---------- win engine ---------- */
function factionKey(p) { return p.team === 'solo' ? 'solo:' + p.id : p.team; }
function factionName(s, key) {
  if (!key) return '';
  if (key === 'draw') return 'Nobody';
  if (key.startsWith('solo:')) { const p = getP(s, key.slice(5)); return p ? `${p.name} the ${getRole(s, p.roleId).name}` : 'A solo killer'; }
  return { town: 'The Town', mafia: 'The Mafia', cult: 'The Cult', vampire: 'The Vampires', neutral: 'Neutrals' }[key] || key;
}
// The Mafia's last stand (house rule): when the Town has removed every threat, the fallen Mafia may name the town's investigator.
// Right, and the Mafia steal the win; wrong, and the Town wins. Investigators are Town roles that check a player at night.
const INVESTIGATIVE = ['checkSus', 'checkKiller', 'clue', 'checkRole', 'checkAlign', 'tip'];
function isInvestigator(s, p) { const r = p && getRole(s, p.roleId); return !!r && p.team === 'town' && (r.abilities || []).some(a => INVESTIGATIVE.includes(a.kind)); }
function lastStandDue(s, w) {
  return w.status === 'over' && w.faction === 'town' && !!s.config.lastStand && !s.lastStandDone && s.players.some(p => p.team === 'mafia') && s.players.some(p => isInvestigator(s, p));
}
// An executed Jester wins alone and the game is over, whoever is still alive. House rule `jesterEnds` (on unless switched off).
function jesterWinner(s) { return s.config.jesterEnds === false ? null : s.players.find(p => p.roleId === 'jester' && p.meta.won) || null; }
// The votes one side controls, against everyone else's. Members who know each other vote together; a Sleeper still asleep
// (or a Silent Mafia) does not know the Mafia, so their vote is nobody's to count on. A revealed Mayor counts extra, and a dead
// player who still has a ghost vote can still use it.
function voteControl(s, F) {
  let mine = 0, rest = 0;
  for (const p of s.players) {
    const votes = p.alive ? voteWeight(s, p) : (s.config.ghostVotes && !p.meta.ghostUsed ? 1 : 0);
    if (!votes) continue;
    if (factionKey(p) === F && !isHidden(s, p)) mine += votes; else rest += votes;
  }
  return { mine, rest };
}
// The sides still in the game. Independents (Jester, Executioner, Survivor, Witch …) never stand in a side's way: they win or
// lose on their own goals. Hidden Mafia members with no real Mafia left can do nothing, so they do not hold the game up either.
function sidesAlive(s) {
  const alive = s.players.filter(p => p.alive);
  const realMafia = alive.some(p => p.team === 'mafia' && !isHidden(s, p));
  return [...new Set(alive.filter(p => p.team !== 'neutral' && !(p.team === 'mafia' && isHidden(s, p) && !realMafia)).map(factionKey))];
}
// Parity: the one killing side left beside the Town wins once it controls the vote, as nothing can then stop it.
function parityWinner(s, sides) {
  if (!s.config.parity || sides.length < 2) return null;
  const killing = sides.filter(k => k !== 'town'); if (killing.length !== 1) return null;
  const v = voteControl(s, killing[0]); return v.mine >= v.rest ? killing[0] : null;
}
function evaluateWin(s) {
  const jw = jesterWinner(s);
  if (jw) { const faction = 'solo:' + jw.id; return { status: 'over', faction, reason: `${jw.name} the Jester got the town to execute them.`, winners: computeWinners(s, faction), auto: true }; }
  const saint = s.players.find(p => p.roleId === 'saint' && p.meta.martyred);
  if (saint) return { status: 'over', faction: 'mafia', reason: `The town executed ${saint.name} — the Saint. The Mafia win.`, winners: computeWinners(s, 'mafia'), auto: true };
  const alive = s.players.filter(p => p.alive); const blockers = sidesAlive(s);
  let faction = null, reason = '';
  if (!blockers.length) { faction = 'draw'; reason = alive.length ? 'Only independent players remain.' : 'Everyone is dead.'; }
  else if (blockers.length === 1) { faction = blockers[0]; reason = `${factionName(s, faction)} ${faction === 'town' ? 'eliminated every threat' : 'is the last faction standing'}.`; }
  else { faction = parityWinner(s, blockers); if (faction) reason = `${factionName(s, faction)} reached parity and controls the vote.`; }
  if (!faction) return { status: 'ongoing', blockers };
  return { status: 'over', faction, reason, winners: computeWinners(s, faction) };
}
function computeWinners(s, faction) {
  const out = []; const ex = s.executions;
  for (const p of s.players) {
    const why = [];
    if (faction !== 'draw' && factionKey(p) === faction) why.push(factionName(s, faction));
    const r = p.roleId;
    if (r === 'jester' && p.meta.won) why.push('Executed as the Jester');
    if (r === 'executioner' && p.meta.won) why.push('Target executed');
    if (r === 'survivor' && p.alive) why.push('Survived');
    if (r === 'guardian' && p.meta.target && getP(s, p.meta.target) && getP(s, p.meta.target).alive) why.push('Ward survived');
    if (r === 'witch' && p.alive && faction !== 'town') why.push('Town lost');
    if (r === 'politician' && p.alive && (ex === 0 || (p.meta.polWith || 0) * 2 >= ex)) why.push('Backed the winning votes');
    if (r === 'pirate' && (p.meta.duelWins || 0) >= 2) why.push('Won two duels');
    const role = getRole(s, r); if (role && role.custom && role.win === 'survivor' && p.alive) why.push('Survived');
    if (why.length) out.push({ id: p.id, why: why.join(' · ') });
  }
  return out;
}
const winKey = w => w ? w.faction + '|' + (w.winners || []).length : '';
function afterChange(s) {
  if (['ended', 'setup', 'reveal'].includes(s.phase)) return;
  const w = evaluateWin(s); s.lastWin = w;
  if (w.status === 'over' && w.auto) { endGame(s, w); return; } // the Jester's win is declared at once, not offered as a choice
  // a Hunter's last shot can still change who wins: it is taken first, then the win is offered
  if (w.status === 'over' && s.pending.some(q => q.type === 'hunter')) { s.winPrompt = null; return; }
  if (lastStandDue(s, w)) {
    if (!s.pending.some(q => q.type === 'laststand')) {
      const fallen = s.deaths.slice().reverse().find(d => getP(s, d.id) && getP(s, d.id).team === 'mafia'); const any = s.players.find(p => p.team === 'mafia');
      s.pending.push({ id: uid('q'), type: 'laststand', actor: fallen ? fallen.id : any.id, choices: s.players.filter(p => p.team !== 'mafia').map(p => p.id) });
      log(s, 'phase', 'The last of the Mafia has fallen. Their last stand: name the town\'s investigator to steal the win.');
    }
    s.winPrompt = null; return;
  }
  if (w.status === 'ongoing') { s.winPrompt = null; return; }
  if (s.winDismissed !== winKey(w) + '|' + s.players.filter(p => p.alive).length) s.winPrompt = w;
}
function stalemate(s) {
  const k = s.config.stalemateCycles; if (!k || ['setup', 'reveal', 'ended'].includes(s.phase)) return null;
  if (evaluateWin(s).status !== 'ongoing') return null;
  const last = s.deaths.length ? parseInt(String(s.deaths[s.deaths.length - 1].ph).slice(1), 10) || 0 : 0;
  const since = Math.max(last, s.stalemateAck || 0);
  const quiet = s.night - since;
  return quiet >= k ? { quietNights: quiet, since: last } : null;
}
function ackStalemate(s) { s.stalemateAck = s.night; log(s, 'override', 'Game Master chose to play on through a stalemate.'); return s; }
function dismissWin(s) { const w = s.winPrompt; if (!w) return s; s.winDismissed = winKey(w) + '|' + s.players.filter(p => p.alive).length; s.winPrompt = null; log(s, 'override', `Game Master kept playing despite: ${factionName(s, w.faction)} wins.`); return s; }
function endGame(s, w) {
  w = w || evaluateWin(s);
  let forced = false;
  if (w.status !== 'over') { const f = 'draw'; forced = true; w = { status: 'over', faction: f, reason: 'The Game Master ended the game.', winners: computeWinners(s, f) }; }
  s.phase = 'ended'; s.endedAt = Date.now(); s.winPrompt = null;
  s.result = { faction: w.faction, factionName: factionName(s, w.faction), reason: w.reason, winners: w.winners };
  if (forced) s.result.forced = true; // stopped before anyone won: kept out of group stats and self-tuning
  log(s, 'win', `${s.result.factionName} ${w.faction === 'draw' ? 'wins — no faction prevailed' : String(w.faction).startsWith('solo:') ? 'wins' : 'win'}. ${w.reason}`);
  return s;
}

/* ---------- live answer preview (what the God signals at night) ---------- */
// Everything that can change an information result (jail, transport, control, roleblock, frame, disguise)
// wakes before the information roles, so a dry run with the actions recorded so far gives the real answer.
function previewResult(s0, act) {
  const s = clone(s0); setAction(s, act); const prev = _rng; _rng = seeded(97);
  try {
    const r = resolveNight(s); const rep = r.reports[s0.night] || { messages: [], cancelled: [] };
    const blocked = rep.cancelled.find(c => c.actor === act.actor);
    const res = rep.messages.filter(m => m.to === act.actor && m.tag === 'result');
    return { messages: res.map(m => m.text), about: res[0] ? res[0].about : null, pointed: res[0] ? res[0].pointed : null, roles: res[0] && res[0].roles ? res[0].roles : null, subject: res[0] && res[0].subject ? res[0].subject : null, exact: res[0] && res[0].exact ? res[0].exact : null, note: res[0] && res[0].note ? res[0].note : null, blocked: blocked ? blocked.why : null };
  } finally { _rng = prev; }
}

/* ---------- restart ---------- */
// mode 'same': same players and dealt roles, back to Night 1 · 'reshuffle': same role list, new secret roles · 'setup': same players, roles cleared
function restartGame(old, mode, history) {
  const s = newGame();
  s.config = clone(old.config); s.customRoles = clone(old.customRoles || {});
  Object.assign(s.setup, { style: old.setup.style, pool: clone(old.setup.pool), poolTouched: !!old.setup.poolTouched, seed: old.setup.seed || 1, targetN: old.players.length, disabled: (old.setup.disabled || []).slice() });
  for (const p of old.players) s.players.push({ id: p.id, name: p.name, color: p.color, roleId: null, team: null, alive: true, fx: {}, uses: {}, meta: {}, lock: false });
  // the roles actually dealt are the source of truth for every restart
  if (old.initialRoles && old.initialRoles.length === old.players.length) {
    const pool = {}; for (const ir of old.initialRoles) pool[ir.roleId] = (pool[ir.roleId] || 0) + 1;
    const dc = Math.max(drunkCards(old.setup.pool), old.initialRoles.filter(ir => ir.drunk).length); if (dc) pool.drunk = dc; // the Drunk is a card, not a dealt role
    s.setup.pool = pool;
  }
  if (mode === 'reshuffle' && seatList(s.setup.pool).length !== s.players.length) throw new Error('The role list no longer matches the players. Use Back to setup instead.');
  if (mode === 'same') {
    const init = old.players.length && old.initialRoles && old.initialRoles.length === old.players.length ? old.initialRoles : null;
    if (!init) throw new Error('This game has no dealt roles to replay.');
    for (const ir of init) { const p = getP(s, ir.id); p.roleId = ir.roleId; }
    for (const p of s.players) setRole(s, p, p.roleId);
    for (const ir of init) { const p = getP(s, ir.id); p.team = ir.team; if (ir.target && getP(s, ir.target)) p.meta.target = ir.target; if (ir.fake) p.meta.fake = ir.fake; if (ir.drunk) p.meta.drunk = true; }
    s.initialRoles = clone(init); s.setup.dealt = true; s.setup.revealed = true;
    log(s, 'phase', 'Game restarted with the same players and roles.');
    startGame(s);
  } else if (mode === 'reshuffle') {
    // Setup locks belong to one deal. The old roles may already be public.
    assignRoles(s, history); s.setup.dealt = true; s.setup.revealed = false;
    log(s, 'phase', 'Game restarted: roles reshuffled.');
  } else log(s, 'phase', 'Back to setup with the same players.');
  return s;
}

/* ---------- safe views ---------- */
function describeAbility(s, p, ab) {
  const k = kindOf(ab); const u = p && p.uses ? p.uses[ab.id] : undefined;
  let txt = k.verb || ab.kind; if (k.day) txt += ' (day)';
  if (ab.nights === 'first') txt += ' · Night 1 only'; if (ab.nights === 'even') txt += ' · full-moon nights'; if (ab.nights === 'notFirst' && !s.config.vigNight1) txt += ' · from Night 2';
  if (typeof u === 'number') txt += ` · ${u} left`;
  return txt;
}
// Everything a player may legitimately see on their own card. Nothing else.
function playerCard(s, pid) {
  const p = getP(s, pid); if (!p) return null;
  const fake = p.roleId === 'drunk' ? getRole(s, p.meta.fake) : null;
  const r = fake || getRole(s, p.roleId);
  const team = fake ? 'town' : p.team;
  const desc = r.id === 'mayor' ? `Once during any day, you may reveal yourself. From then on your vote counts as ${mayorRuleText(s)}, but Doctors can no longer heal you.` : r.desc;
  const card = { name: p.name, color: p.color, roleId: r.id, roleName: r.name, icon: r.icon, team, teamName: TEAM_INFO[team] ? TEAM_INFO[team].name : 'Neutral', short: r.short, desc, winText: r.winText,
    abilities: (r.abilities || []).filter(a => !a.viaFaction || true).map(a => describeAbility(s, fake ? { uses: initUses(s, r) } : p, a)), teammates: [], target: null, lover: null };
  const knows = (fake ? r.hiddenMember : isHidden(s, p)) ? null : r.knows || (['mafia', 'cult', 'vampire'].includes(team) ? team : null);
  if (!fake && knows) {
    const mates = knows === 'twin' ? s.players.filter(q => q.id !== p.id && q.roleId === 'twin') : s.players.filter(q => q.id !== p.id && q.team === team && !isHidden(s, q));
    card.teammates = mates.map(q => ({ name: q.name, role: knows === 'twin' ? 'Twin' : getRole(s, q.roleId).name, alive: q.alive }));
  }
  if (!fake && p.meta.target && ['executioner', 'guardian'].includes(p.roleId)) { const t = getP(s, p.meta.target); card.target = t ? t.name : null; }
  if (p.fx.lover) card.lover = pname(s, p.fx.lover);
  return card;
}
const PUBLIC_CAUSE = c => c ? c.replace(/ while guarding$/, '') : '';
function dawnAnnouncement(s, N) {
  const rep = s.reports[N]; if (!rep) return { deaths: [], notes: [] };
  return {
    deaths: rep.deaths.map(d => ({ name: pname(s, d.id), role: d.publicRole, cleaned: d.cleaned, cause: s.config.showCause ? PUBLIC_CAUSE(d.cause) : null })),
    notes: rep.publicNotes.slice(),
  };
}

/* ---------- statistics ---------- */
// A ballot counts once, independent of its weight, round or whether its author was alive.
function awards(s) {
  if (s.phase !== 'ended' || !s.result || s.result.forced) return [];
  // A later conversion records the side the player was on before it.
  const teamAt = (player, day) => (s.roleNews || []).find(change =>
    change.pid === player.id && Number(change.ph?.slice(1)) > day
  )?.fromTeam || player.team;
  const counts = new Map(s.players.map(p => [p.id, {
    player: p, survived: 0, saved: 0, sharp: 0, received: 0, wrong: 0,
  }]));
  const killer = team => ['mafia', 'solo', 'cult', 'vampire'].includes(team);
  for (const report of Object.values(s.reports)) {
    for (const { target, by } of report.saves) {
      if (counts.has(target)) counts.get(target).survived++;
      if (by !== target && counts.has(by)) counts.get(by).saved++;
    }
  }
  let rounds = 0;
  for (const ballot of s.votes) {
    const entries = Object.entries(ballot.votes || {});
    if (entries.length) rounds++;
    for (const [id, choice] of entries) {
      const voter = counts.get(id);
      if (choice === 'skip' || choice === 'innocent') continue;
      const target = counts.get(choice === 'guilty' ? ballot.trial || ballot.result?.target : choice);
      if (!voter || !target) continue;
      target.received++;
      const from = teamAt(voter.player, ballot.day);
      const to = teamAt(target.player, ballot.day);
      if (!killer(from) && killer(to)) voter.sharp++;
      if (from === 'town' && to === 'town') voter.wrong++;
    }
  }

  const out = [];
  const awarded = new Set();
  const add = (id, title, players, why) => {
    if (players.length && players.length <= 3 && out.length < 5) {
      if (id !== 'mvp' && id !== 'sixth') players.forEach(p => awarded.add(p.id));
      out.push({ id, title, ids: players.map(p => p.id), names: players.map(p => p.name), why });
    }
  };
  const eligible = () => [...counts.values()].filter(r => !awarded.has(r.player.id));
  const best = (key, title, minimum, explain) => {
    const rows = eligible();
    const n = Math.max(0, ...rows.map(r => r[key]));
    if (n >= minimum) add(key, title, rows.filter(r => r[key] === n).map(r => r.player), explain(n));
  };
  const mvp = stats(s).mvp;
  if (mvp) add('mvp', 'MVP', [mvp], mvp.why);
  const sixth = sixthSense(s);
  // the reason never carries the score: the award reaches every screen, and each score stays on its own player's phone
  if (sixth) add('sixth', 'Sixth sense', sixth.players, 'Best predictions from the afterlife');
  best('survived', 'Lucky survivor', 1, n => n === 1 ? 'survived an attack' : `survived ${n} attacks`);
  best('saved', 'Lifesaver', 1, n => n === 1 ? 'saved someone once' : `saved others ${n} times`);
  best('sharp', 'Sharp eye', 2, n => `${n} votes against the killer side`);
  best('received', 'Public enemy', 3, n => `received ${n} votes`);
  if (rounds >= 2) add('untouchable', 'Untouchable', eligible().filter(r => r.player.alive && !r.received).map(r => r.player), 'survived without a vote against them');
  best('wrong', 'Barking up the wrong tree', 3, n => `${n} votes against fellow Town players`);
  return out;
}

/* ---------- the afterlife: dead players' guesses ---------- */
// Once a death has been announced, that player's phone may guess who the Mafia are and who wins. The room keeps the
// guesses, and the Game Master's phone passes them in when the game ends. Each life is guessed on its own, so a player
// brought back and killed again starts fresh: a life is the number of deaths recorded for the player.
function afterlifeLife(s, id) { return (s.deaths || []).filter(d => d.id === id).length; }
// A player who has ever been shown the Mafia team already knows half the answer, so they only guess who wins. That covers
// a Mafia role dealt knowing the team, a role changed into one and a Sleeper who woke up, each once the player has been
// told (a night's news reaches the phone when the day starts). The Silent Mafia and a sleeping Sleeper never saw the team.
function knewMafia(s, id) {
  const p = getP(s, id); if (!p) return false;
  const upTo = s.phase === 'day' || s.phase === 'ended' ? s.day : Math.max(0, s.night - 1);
  const told = n => n == null || n <= upTo;
  const changes = (s.roleNews || []).filter(r => r.pid === id);
  const first = changes[0], dealt = (s.initialRoles || []).find(x => x.id === id);
  const start = dealt || (first ? { roleId: first.from, team: first.fromTeam } : { roleId: p.roleId, team: p.team });
  // each role the player has held: its team, its meta (the Sleeper's waking) as it stood then, and whether they were told
  const held = [{ roleId: start.roleId, team: start.team, meta: first ? first.fromMeta : p.meta, told: true }];
  changes.forEach((r, i) => {
    const next = changes[i + 1];
    held.push(Object.assign(next ? { roleId: next.from, team: next.fromTeam, meta: next.fromMeta } : { roleId: p.roleId, team: p.team, meta: p.meta }, { told: told(r.night) }));
  });
  return held.some(h => {
    const r = getRole(s, h.roleId);
    if (!h.told || h.team !== 'mafia' || !r) return false;
    return !r.hiddenMember || !!(h.meta && h.meta.awake && told(h.meta.awake));
  });
}
const AFTERLIFE_WINNERS = ['town', 'mafia', 'other'];
// Scores at the end of a game: +1 for each Mafia member named (the team when the game ended), -1 for each wrong name and
// +2 for the right winner. A draw, a solo, Cult or Vampire win are all "other". Only a player dead at the end scores, with
// the guesses from their last life; a player who guessed nothing has no score. A game stopped before anyone won scores
// nothing, like the other awards. `at` (the room's clock) settles a tie for Sixth sense.
function afterlifeScores(s, guesses) {
  const out = {};
  if (s.phase !== 'ended' || !s.result || s.result.forced || s.config.afterlife === false) return out;
  const f = s.result.faction, winner = f === 'town' || f === 'mafia' ? f : 'other';
  for (const g of guesses || []) {
    const p = g && getP(s, g.seat);
    if (!p || p.alive || g.life !== afterlifeLife(s, p.id)) continue;
    const named = knewMafia(s, p.id) ? [] : [...new Set(g.mafia || [])].filter(x => x !== p.id && getP(s, x));
    const picked = AFTERLIFE_WINNERS.includes(g.winner) ? g.winner : null;
    if (!named.length && !picked) continue;
    const score = named.reduce((n, x) => n + (getP(s, x).team === 'mafia' ? 1 : -1), 0) + (picked === winner ? 2 : 0);
    out[p.id] = { score, at: Number(g.at) || 0 };
  }
  return out;
}
// The best score once the guesses have closed: at least 1 point. On a tie, whoever's last change came first settled their
// guesses with less to go on, so they win; if that is tied too, the award is shared.
function sixthSense(s) {
  const scores = (s.afterlife && s.afterlife.scores) || {};
  const rows = Object.entries(scores).map(([id, r]) => ({ p: getP(s, id), score: r.score, at: r.at })).filter(r => r.p);
  const top = Math.max(0, ...rows.map(r => r.score));
  if (top < 1) return null;
  const best = rows.filter(r => r.score === top), first = Math.min(...best.map(r => r.at));
  return { score: top, players: best.filter(r => r.at === first).map(r => r.p) };
}

function stats(s) {
  const killsBy = {}, savesBy = {}, targeted = {}, infoBy = {};
  let saves = 0, investigations = 0;
  for (const rep of Object.values(s.reports)) {
    for (const sv of rep.saves) { saves++; if (sv.by) savesBy[sv.by] = (savesBy[sv.by] || 0) + 1; }
    for (const v of rep.visits) targeted[v.to] = (targeted[v.to] || 0) + 1;
    for (const m of rep.messages) if (m.tag === 'result') { investigations++; infoBy[m.to] = (infoBy[m.to] || 0) + 1; }
  }
  for (const d of s.deaths) for (const k of d.killers) if (!d.execution) killsBy[k] = (killsBy[k] || 0) + 1;
  const initTeam = id => ((s.initialRoles || []).find(x => x.id === id) || {}).team;
  const top = obj => { const e = Object.entries(obj).sort((a, b) => b[1] - a[1])[0]; return e ? { id: e[0], name: pname(s, e[0]), n: e[1] } : null; };
  const winners = new Set(((s.result && s.result.winners) || []).map(w => w.id));
  const score = id => (killsBy[id] || 0) * 3 + (savesBy[id] || 0) * 3 + (infoBy[id] || 0) + (getP(s, id).alive ? 2 : 0);
  const explain = p => {
    const count = (n, word) => n ? n + ' ' + word + (n === 1 ? '' : 's') : '';
    const actions = [count(killsBy[p.id], 'kill'), count(savesBy[p.id], 'save'), count(infoBy[p.id], 'check')];
    return actions.filter(Boolean).join(', ') || (p.alive ? 'survived to the end' : winners.has(p.id) ? 'won after elimination' : 'tied for the top score');
  };
  const pool = s.players.filter(p => winners.has(p.id)); const mvp = (pool.length ? pool : s.players).slice().sort((a, b) => score(b.id) - score(a.id))[0];
  return {
    nights: s.night, days: s.day, deaths: s.deaths.length, executions: s.executions,
    mafiaKills: s.deaths.filter(d => d.cause === 'killed by the Mafia').length,
    townKills: s.deaths.filter(d => !d.execution && d.killers.some(k => initTeam(k) === 'town')).length,
    saves, investigations, voteRounds: s.votes.length,
    mostTargeted: top(targeted), mostKills: top(killsBy), mvp: mvp ? { id: mvp.id, name: mvp.name, score: score(mvp.id), why: explain(mvp) } : null,
    duration: s.startedAt ? ((s.endedAt || Date.now()) - s.startedAt) : 0,
  };
}

/* ---------- the story of the game, for the shareable card ---------- */
// Chapters by night and day (who died and how, who was saved, who the town executed), then the highlights: the MVP,
// the Doctor's saves, the deadliest player, a Jester's trick. Every role is public by now: the game is over.
function story(s) {
  if (!s.result) return null;
  const r = s.result; const nm = id => pname(s, id);
  const roleAt = id => { const ir = (s.initialRoles || []).find(x => x.id === id); const p = getP(s, id); const rr = getRole(s, (ir && ir.roleId) || (p && p.roleId)); return rr ? rr.name : 'Unknown'; };
  const cap = t => (t ? t[0].toUpperCase() + t.slice(1) : t);
  const saveWord = { heal: 'healed', bodyguard: 'guarded', jail: 'jailed', shield: 'shielded', vest: 'wore a vest and survived', alert: 'stood on alert and survived' };
  // causes are written for "X was …" ("killed by the Mafia"), except a few ("died of guilt") and the Game Master's own words
  const fate = cause => { const c = String(cause || '').trim(); if (!c) return 'died'; if (/^died\b/i.test(c)) return c; if (/^misfired\b/i.test(c)) return `${c} and died`;
    return /^(killed|shot|executed|ambushed|bitten|burned|haunted|mauled|plundered|poisoned|attacked|removed|lynched|stabbed|eaten|struck|hanged|murdered|drowned)\b/i.test(c) ? `was ${c}` : `died (${c})`; };
  const chapters = [];
  for (let n = 1; n <= Math.max(s.night, s.day); n++) {
    const rep = s.reports[n]; const night = [];
    if (rep) {
      for (const d of s.deaths.filter(x => x.ph === 'N' + n)) night.push(`${nm(d.id)} (${roleAt(d.id)}) ${fate(d.cause)}.`);
      for (const sv of rep.saves) {
        if (sv.by && sv.by !== sv.target && ['heal', 'bodyguard', 'jail', 'shield'].includes(sv.how)) night.push(`${nm(sv.by)} (${roleAt(sv.by)}) ${saveWord[sv.how]} ${nm(sv.target)}, who survived an attack.`);
        else if (sv.how === 'vest' || sv.how === 'alert') night.push(`${nm(sv.target)} ${saveWord[sv.how]} the night.`);
      }
      if (!night.length) night.push('A quiet night. Nobody died.');
      chapters.push({ label: `Night ${n}`, lines: night });
    }
    const day = [];
    for (const d of s.deaths.filter(x => x.ph === 'D' + n)) day.push(d.execution ? `The town executed ${nm(d.id)} (${roleAt(d.id)}).` : `${nm(d.id)} (${roleAt(d.id)}) ${fate(d.cause)}.`);
    for (const v of s.votes.filter(x => x.day === n && x.result && x.result.spared)) day.push(`${nm(v.result.target)} was voted out — and survived as the Prince.`);
    if (n <= s.day && !day.length) day.push('The town argued, and spared everyone.');
    if (n <= s.day) chapters.push({ label: `Day ${n}`, lines: day });
  }
  const st = stats(s); const highlights = [];
  const jester = (r.winners || []).find(w => getP(s, w.id) && getP(s, w.id).roleId === 'jester');
  if (jester) highlights.push(`${nm(jester.id)} the Jester fooled the town into an execution.`);
  if (st.mvp) highlights.push(`MVP: ${st.mvp.name} (${roleAt(st.mvp.id)}).`);
  const healer = {}; for (const rep of Object.values(s.reports)) for (const sv of rep.saves) if (sv.by && sv.how === 'heal') healer[sv.by] = (healer[sv.by] || 0) + 1;
  const topHeal = Object.entries(healer).sort((a, b) => b[1] - a[1])[0];
  if (topHeal) highlights.push(`${nm(topHeal[0])} the ${roleAt(topHeal[0])} saved ${topHeal[1]} ${topHeal[1] === 1 ? 'life' : 'lives'}.`);
  if (st.mostKills && st.mostKills.n >= 2) highlights.push(`Deadliest: ${st.mostKills.name} (${roleAt(st.mostKills.id)}) with ${st.mostKills.n} kills.`);
  return {
    headline: `${r.factionName} ${r.faction === 'draw' || String(r.faction).startsWith('solo:') ? 'wins' : 'win'}.`, reason: r.reason, faction: r.faction,
    winners: (r.winners || []).map(w => nm(w.id)), players: s.players.length, nights: s.night, chapters, highlights: highlights.map(cap),
  };
}

/* ---------- after-game replay: "What really happened" ---------- */
// Plain sentences, night by night and day by day, built only from what the game saved: night reports, deaths, votes and
// role changes. Never the Mafia chat or the Game Master's raw log. Only once the game has ended, when every role is public.
const REPLAY_VERB = {
  jail: 'jailed {0}', alert: 'went on alert', vest: 'wore a vest', transport: 'swapped {0} and {1}', control: 'made {0} target {1}',
  roleblock: 'roleblocked {0}', duel: 'challenged {0} to a duel', poison: 'poisoned {0}', frame: 'framed {0}', disguise: 'disguised {0}',
  clean: "got ready to clean {0}'s body", douse: 'doused {0}', blackmail: 'blackmailed {0}', silence: 'silenced {0}', hypnotize: 'hypnotized {0}',
  ambush: "lay in wait at {0}'s house", lovers: 'made {0} and {1} lovers', heal: 'healed {0}', guard: 'guarded {0}', shield: 'shielded {0}',
  kill: 'attacked {0}', rampage: "rampaged at {0}'s house", ignite: 'set fire to every doused player', factionKill: 'carried out the Mafia kill on {0}',
  bite: 'bit {0}', checkSus: 'checked {0}', clue: 'investigated {0}', checkRole: 'investigated {0}', checkAlign: 'investigated {0}',
  checkGun: 'inspected {0}', checkKiller: 'checked whether {0} is a killer', neighbours: 'listened at the walls', autopsy: 'examined the body',
  tip: 'met their contact', awaken: "looked for the family at {0}'s house", track: 'tracked {0}', watch: "watched {0}'s house",
  count: "watched {0}'s house", spy: 'spied on the Mafia', psychic: 'received a vision', medium: 'spoke to {0} beyond the grave',
  seekMafia: 'pointed at {0}', oracle: 'marked {0}', recruit: 'recruited {0}', remember: 'remembered who {0} was', revive: 'revived {0}',
  reveal: 'revealed themselves', guess: "guessed {0}'s role", accuse: 'accused {0}',
};
const REPLAY_ATTACK = ['factionKill', 'bite', 'kill', 'rampage', 'ignite', 'poison', 'ambush', 'douse'];
const REPLAY_PROTECT = ['heal', 'guard', 'shield', 'jail', 'vest', 'alert'];
// the same wording as story()'s own, copied so that story() stays exactly as it is
function deathPhrase(cause) {
  const c = String(cause || '').trim(); if (!c) return 'died'; if (/^died\b/i.test(c)) return c; if (/^misfired\b/i.test(c)) return `${c} and died`;
  return /^(killed|shot|executed|ambushed|bitten|burned|haunted|mauled|plundered|poisoned|attacked|removed|lynched|stabbed|eaten|struck|hanged|murdered|drowned)\b/i.test(c) ? `was ${c}` : `died (${c})`;
}
// N1 < D1 < N2 < D2 …; anything else (Setup) ranks 0
const phaseRank = ph => { const m = /^([ND])(\d+)$/.exec(ph || ''); return m ? +m[2] * 2 - (m[1] === 'N' ? 1 : 0) : 0; };
// the role a player held during phase ph: the role they left at their first change during or after it, else their role now
function roleIdAt(s, pid, ph) {
  const r = phaseRank(ph);
  const ch = r ? (s.roleNews || []).find(e => e.pid === pid && phaseRank(e.ph || (e.night ? 'N' + e.night : '')) >= r) : null;
  return ch ? ch.from : (getP(s, pid) || {}).roleId;
}
function roleNameFor(s, pid, roleId) {
  const role = getRole(s, roleId); const name = role ? role.name : 'Unknown';
  const ir = (s.initialRoles || []).find(x => x.id === pid);
  return ir && ir.drunk ? `drunk ${name}` : name;
}
function roleAt(s, pid, ph) { return roleNameFor(s, pid, roleIdAt(s, pid, ph)); }
// a death names the role the player died as, which the death record keeps; older records fall back to the phase's role
const deadWho = (s, d, ph) => `${pname(s, d.id)} (${d.role ? roleNameFor(s, d.id, d.role) : roleAt(s, d.id, ph)})`;
const changeLine = (s, e) => { const from = getRole(s, e.from), to = getRole(s, e.to); return `${pname(s, e.pid)} (${from ? from.name : 'Unknown'}) became ${article(to ? to.name : 'Unknown')}.`; };
const article = w => (/^[aeiou]/i.test(w) ? 'an ' : 'a ') + w;
function replayNight(s, n) {
  const rep = s.reports[n]; const ph = 'N' + n; const nm = id => pname(s, id);
  const who = id => `${nm(id)} (${roleAt(s, id, ph)})`;
  const fill = (k, ids, nmx) => (REPLAY_VERB[k] || k).replace(/\{(\d)\}/g, (_, i) => (ids[+i] ? nmx(ids[+i]) : 'someone'));
  const told = id => rep.messages.filter(m => m.to === id && m.tag === 'result').map(m => m.text);
  const att = [], pro = [], oth = [], chk = [], blk = [], chg = [], out = [];
  const L = (arr, text, tone) => arr.push({ text, tone });
  const roleObj = id => getRole(s, roleIdAt(s, id, ph)) || {};
  const sameIds = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

  // one sentence per action; returns [section, text] or null when the action is told elsewhere (a why line)
  const sentence = a => {
    const k = a.kind; const t = a.targets || []; const c = a.chosen || t; const msgs = told(a.actor);
    const tn = x => (x === a.actor ? 'themselves' : nm(x)); const names = ids => ids.map(tn).join(' and ');
    const moved = !a.forced && c.length && !sameIds(c, t);
    if (a.faction) {
      const head = a.faction === 'vampire' ? `The Vampires sent ${who(a.actor)} to bite ${names(c)}` : `The Mafia sent ${who(a.actor)} after ${names(c)}`;
      const resisted = a.faction === 'vampire' && msgs.some(m => /resisted your bite/.test(m)) ? `, who resisted` : '';
      return [att, moved ? `${head}, but they reached ${names(t)} instead${resisted}.` : `${head}${resisted}.`];
    }
    let text;
    if (k === 'roleblock') {
      const tr = roleObj(t[0]);
      const jailed = (rep.acts || []).some(j => j.kind === 'jail' && j.live && !j.inert && j.targets[0] === t[0]);
      if (a.tooLate) text = `reached ${tn(t[0])} too late to stop their control`;
      else if (jailed) text = `tried to roleblock ${tn(t[0])}, who was in jail`;
      else if (tr.rbImmune) { if (!(tr.retaliate && (roleIdAt(s, t[0], ph) !== 'werewolf' || n % 2 === 0))) return null; text = `tried to roleblock ${tn(t[0])} and was attacked`; }
    } else if (k === 'transport') {
      if (t.some(x => x !== a.actor && roleObj(x).trImmune)) text = `tried to swap ${names(t)}, but one of them can't be moved`;
    } else if (k === 'control') {
      if (msgs.some(m => /control over .* failed/.test(m))) text = `tried to control ${tn(t[0])}, but it failed`;
      else if (msgs.some(m => /turn has already passed/.test(m))) text = `tried to control ${tn(t[0])} after their turn`;
      else if (msgs.some(m => /If they use control/.test(m))) text = `chose ${tn(t[1])} as ${tn(t[0])}'s first target if they used control`;
      else if (msgs.some(m => /no ability to control/.test(m))) text = `controlled ${tn(t[0])}, who had nothing to use`;
    } else if (k === 'duel') {
      if (msgs.some(m => /was not home/.test(m))) text = `challenged ${tn(t[0])} to a duel, but they weren't home`;
      else if (msgs.some(m => /^You won the duel/.test(m))) text = `won a duel against ${tn(t[0])}`;
      else if (msgs.some(m => /^You lost the duel/.test(m))) text = `lost a duel against ${tn(t[0])}`;
    } else if (k === 'recruit') {
      if (!msgs.some(m => /joined the Cult/.test(m))) text = `tried to recruit ${tn(t[0])}${msgs.some(m => /resisted/.test(m)) ? ', who resisted' : ''}`;
    } else if (k === 'remember') {
      if (!rep.messages.some(m => m.to === a.actor && m.newRole)) text = `tried to remember who ${tn(t[0])} was`;
    } else if (k === 'douse') {
      // the report says whether the target was an Arsonist when it landed; an older report has only the night's role
      if (a.immune !== undefined ? a.immune : roleIdAt(s, t[0], ph) === 'arsonist') text = `tried to douse ${tn(t[0])}, but an Arsonist can't be doused`;
    } else if (k === 'revive') {
      if (!rep.messages.some(m => m.to === t[0] && /revived/.test(m.text))) text = `tried to revive ${tn(t[0])}`;
    }
    if (!text) text = moved ? `set out to ${((KINDS[k] || {}).verb || k).toLowerCase()} ${names(c)}, but reached ${names(t)} instead` : fill(k, t, tn);
    if (a.tooLate && k === 'duel') text += ', too late to stop their control';
    if (a.forced) text += ', forced by the Witch';
    const info = (KINDS[k] || {}).info;
    if (info) { const q = msgs; return [chk, `${who(a.actor)} ${text}${q.length ? `: told "${q.join(' ')}"` : '.'}`]; }
    return [REPLAY_ATTACK.includes(k) ? att : REPLAY_PROTECT.includes(k) ? pro : oth, `${who(a.actor)} ${text}.`];
  };
  const toneOf = arr => (arr === att ? 'attack' : arr === pro ? 'protect' : arr === chk ? 'check' : 'act');

  if (rep.acts) {
    for (const a of rep.acts) {
      if (!a.live) continue; // cancelled: told by its why line
      if (a.inert) {
        if (!a.drunk) { const v = ((KINDS[a.kind] || {}).verb || a.kind).toLowerCase(); L(blk, `${who(a.actor)}'s ${v}${a.targets.length ? ' on ' + a.targets.map(nm).join(' and ') : ''} did nothing: they were the Drunk.`, 'block'); }
        continue; // a drunk player's action is told by its why line
      }
      const r = sentence(a); if (r) L(r[0], r[1], toneOf(r[0]));
    }
  } else {
    // saved before the replay: rebuild from the visits, which hold only actions that went ahead
    const seen = new Map();
    for (const v of rep.visits || []) { const key = v.from + '|' + v.kind; if (!seen.has(key)) seen.set(key, { actor: v.from, kind: v.kind, targets: [], faction: v.kind === 'factionKill' ? 'mafia' : v.kind === 'bite' ? 'vampire' : null }); seen.get(key).targets.push(v.to); }
    for (const a of seen.values()) {
      if (roleIdAt(s, a.actor, ph) === 'drunk' || drunkFails(s, a.actor, n)) continue;
      a.chosen = a.targets; const r = sentence(a); if (r) L(r[0], r[1], toneOf(r[0]));
    }
  }
  if (rep.why) { for (const w of rep.why) L(blk, w, 'block'); } // the engine's own reasons, word for word
  else {
    for (const c of rep.cancelled || []) {
      const v = ((KINDS[c.kind] || {}).verb || c.kind).toLowerCase();
      const why = { roleblocked: 'they were roleblocked', jailed: 'they were in jail', exposed: 'the Accuser exposed them', 'carried out the faction action': 'they carried out the faction kill instead' }[c.why] || c.why;
      L(blk, `${who(c.actor)}'s ${v} didn't happen: ${why}.`, 'block');
    }
  }
  for (const e of nightNews(s, ph)) L(chg, changeLine(s, e), 'change');
  const deaths = s.deaths.filter(d => d.ph === ph);
  for (const d of deaths) L(out, `${deadWho(s, d, ph)} ${deathPhrase(d.cause)}.`, 'death');
  const SAVED_BY = { heal: 'healed by', bodyguard: 'guarded by', jail: 'jailed by', shield: 'shielded by' };
  const SAVED_SELF = { heal: 'they healed themselves', vest: 'they wore a vest', alert: 'they were on alert' };
  for (const sv of rep.saves || []) {
    const how = sv.by && sv.by !== sv.target && SAVED_BY[sv.how] ? `${SAVED_BY[sv.how]} ${who(sv.by)}` : SAVED_SELF[sv.how] || 'their own defense held';
    L(out, `${who(sv.target)} survived an attack: ${how}.`, 'save');
  }
  if (!deaths.length) L(out, 'Nobody died.', 'quiet');
  return [...att, ...pro, ...oth, ...chk, ...blk, ...chg, ...out];
}
const nightNews = (s, ph) => (s.roleNews || []).filter(x => (x.ph || (x.night ? 'N' + x.night : '')) === ph);
// a night the Game Master ended before resolving it has no report: show only what already happened in it
function unresolvedNight(s, n) {
  const ph = 'N' + n; const lines = [];
  for (const e of nightNews(s, ph)) lines.push({ text: changeLine(s, e), tone: 'change' });
  for (const d of s.deaths.filter(x => x.ph === ph)) lines.push({ text: `${deadWho(s, d, ph)} ${deathPhrase(d.cause)}.`, tone: 'death' });
  if (lines.length && n === s.night) lines.push({ text: 'The game ended before morning.', tone: 'quiet' });
  return lines;
}
function replayDay(s, n) {
  const ph = 'D' + n; const nm = id => pname(s, id);
  const seat = id => { const i = s.players.findIndex(p => p.id === id); return i < 0 ? 1e9 : i; };
  const label = t => (t === 'skip' ? 'no execution' : nm(t));
  const lines = []; const L = (text, tone, detail) => lines.push(detail ? { text, tone, detail: true } : { text, tone });
  const deaths = s.deaths.filter(d => d.ph === ph);
  for (const note of (s.publicNotes || []).filter(x => x.ph === ph && !/ is the Prince/.test(x.text))) L(note.text, 'act');
  for (const rec of s.votes.filter(v => v.day === n)) {
    const ballots = rec.votes || {}; const voters = Object.keys(ballots).sort((a, b) => seat(a) - seat(b));
    const res = rec.result || {}; const totals = rec.totals || {};
    const counted = Object.keys(totals).length > 0; // a phone vote the app tallied; empty for a show of hands
    const values = Object.values(ballots);
    // the accused: a trial record names them; a guilty verdict by show of hands keeps only its guilty/innocent ballots
    const accused = rec.trial || (values.length && values.every(v => v === 'guilty' || v === 'innocent') ? res.target : null);
    if (accused) {
      const by = side => voters.filter(v => ballots[v] === side);
      const g = by('guilty'), i = by('innocent');
      if (counted) L(`Trial of ${nm(accused)}: guilty ${totals.guilty || 0}, innocent ${totals.innocent || 0}.`, 'vote');
      else L(`Trial of ${nm(accused)}, by show of hands.${voters.length ? ` Ballots on phones: guilty ${g.length}, innocent ${i.length}.` : ''}`, 'vote');
      const parts = [g.length ? `Guilty: ${g.map(nm).join(', ')}.` : '', i.length ? `Innocent: ${i.map(nm).join(', ')}.` : ''].filter(Boolean);
      if (parts.length) L(parts.join(' '), 'vote', true);
    } else {
      const count = {}; // the tally with the Mayor's weight when the app counted it, else one per ballot
      if (counted) for (const [k, v] of Object.entries(totals)) { if (v > 0) count[k] = v; }
      else for (const v of values) count[v] = (count[v] || 0) + 1;
      const order = Object.keys(count).sort((a, b) => count[b] - count[a]);
      // the top five keep the line readable on a phone or TV; the voter lines below still name everyone
      const tally = order.slice(0, 5).map(k => `${label(k)} ${count[k]}`).join(', ') + (order.length > 5 ? `, and ${order.length - 5} more` : '');
      if (counted) { if (order.length) L(`Vote${rec.round > 1 ? `, round ${rec.round}` : ''}: ${tally}.`, 'vote'); }
      else if (res.type === 'execute') L(`By show of hands: ${nm(res.target)}.${order.length ? ` Ballots on phones: ${tally}.` : ''}`, 'vote');
      else if (order.length) L(`Ballots on phones: ${tally}.`, 'vote');
      for (const k of order) { const vs = voters.filter(v => ballots[v] === k); if (vs.length) L(`${label(k)[0].toUpperCase() + label(k).slice(1)}: ${vs.map(nm).join(', ')}.`, 'vote', true); }
    }
    if (res.type === 'revote') L(accused ? 'Tied: vote again.' : 'A tie: vote again.', 'vote');
    else if (res.type === 'execute') {
      if (res.host) L('The Game Master broke the tie.', 'vote'); else if (res.random) L('A coin toss broke the tie.', 'vote');
      if (!deaths.some(d => d.id === res.target && d.execution)) L(`${nm(res.target)} was voted out, but survived as the Prince.`, 'vote');
    } else L(res.reason || 'Nobody was executed.', 'vote');
  }
  const news = (s.roleNews || []).filter(x => x.ph === ph); const told = new Set();
  for (const d of deaths) {
    // a change goes before the deaths that came after it (e.g. an Executioner who became a Jester before being executed);
    // an older game without that count puts a player's change before their own death
    const g = s.deaths.indexOf(d);
    for (const e of news) if (!told.has(e) && (e.at !== undefined ? e.at <= g : e.pid === d.id)) { told.add(e); L(changeLine(s, e), 'change'); }
    L(d.execution ? `The town executed ${deadWho(s, d, ph)}.` : `${deadWho(s, d, ph)} ${deathPhrase(d.cause)}.`, 'death');
  }
  for (const e of news) if (!told.has(e)) L(changeLine(s, e), 'change');
  if (!lines.length) {
    const cutShort = n === s.day && s.dayState && !s.dayState.done; // the Game Master ended the game before the vote
    L(cutShort ? 'The game ended before the town voted.' : 'The town argued, and spared everyone.', 'quiet');
  }
  return lines;
}
// A day is in the replay only if it really started: a later night, a vote, a death or a public event that day, or the
// day the game ended in. A game that ends at dawn has no day after its last night.
function dayHappened(s, n) {
  const ph = 'D' + n;
  return n < s.night || (n === s.day && !!s.dayState) || s.votes.some(v => v.day === n) || s.deaths.some(d => d.ph === ph)
    || (s.publicNotes || []).some(x => x.ph === ph) || (s.roleNews || []).some(x => x.ph === ph);
}
function replay(s) {
  if (s.phase !== 'ended' || !s.result) return [];
  const steps = [];
  for (let n = 1; n <= Math.max(s.night || 0, s.day || 0); n++) {
    if (s.reports && s.reports[n]) steps.push({ key: 'N' + n, label: 'Night ' + n, lines: replayNight(s, n) });
    else { const lines = unresolvedNight(s, n); if (lines.length) steps.push({ key: 'N' + n, label: 'Night ' + n, lines }); }
    if (dayHappened(s, n)) steps.push({ key: 'D' + n, label: 'Day ' + n, lines: replayDay(s, n) });
  }
  return steps;
}

/* ---------- the night of the game ---------- */
// After the game, the engine picks the night the table will argue about and turns it into a scene that the TV, the phones
// and the video all draw: who sat where, what happened in the order the night resolved, and who died at dawn. A caption has
// player ids in braces where the names go ("{p3} healed {p5}"), so each screen fills in names or seat numbers. A caption
// never carries a check's answer, which can name other players: the full replay keeps those.
const SCENE_WEIGHT = { save: 16, conversion: 8, kill: 4, redirect: 2, block: 2, check: 1 };
// the team a player was on during phase ph: the team they left at their first change during or after it, else their team now
function teamIdAt(s, pid, ph) {
  const r = phaseRank(ph);
  const ch = r ? (s.roleNews || []).find(e => e.pid === pid && phaseRank(e.ph || (e.night ? 'N' + e.night : '')) >= r) : null;
  return ch ? ch.fromTeam : (getP(s, pid) || {}).team;
}
// What a night is worth: saves count most, then conversions, kills, redirects and blocks, and a check on a Mafia member a
// little. Only a resolved night with its actions recorded counts, so a game saved before the replay has no night of the game.
function nightScore(s, n) {
  const rep = s.reports && s.reports[n]; if (!rep || !Array.isArray(rep.acts)) return 0;
  const ph = 'N' + n; const W = SCENE_WEIGHT;
  let score = (rep.saves || []).length * W.save;
  score += (s.roleNews || []).filter(e => e.night === n && (getRole(s, e.to) || {}).team !== e.fromTeam).length * W.conversion;
  score += s.deaths.filter(d => d.ph === ph).length * W.kill;
  for (const a of rep.acts) {
    if (!a.live || a.inert) continue;
    if (a.kind === 'transport' || (a.kind === 'control' && controlForced(rep, a))) score += W.redirect;
    else if (a.kind === 'roleblock' || a.kind === 'jail') score += W.block;
    else if ((KINDS[a.kind] || {}).info && a.targets[0] && teamIdAt(s, a.targets[0], ph) === 'mafia') score += W.check;
  }
  return score;
}
// a Witch's control redirected someone: it forced an action, or set a later Witch's first target and that Witch used control
function controlForced(rep, a) {
  const told = (rep.messages || []).filter(m => m.to === a.actor && m.tag === 'result').map(m => m.text);
  if (told.some(m => /You forced them to target/.test(m))) return true;
  return told.some(m => /If they use control/.test(m)) && (rep.messages || []).some(m => m.to === a.targets[0] && /controlled by a Witch/.test(m.text));
}
/** Every night that could be the night of the game, in order. Empty until the game has ended. */
function sceneNights(s) {
  if (s.phase !== 'ended' || !s.result) return [];
  const out = []; for (let n = 1; n <= (s.night || 0); n++) if (nightScore(s, n) > 0) out.push(n);
  return out;
}
/** The night of the game: the highest score, a tie going to the later night. Null when no night can be picked. */
function bestNight(s) {
  let best = null, top = 0;
  for (const n of sceneNights(s)) { const v = nightScore(s, n); if (v >= top) { best = n; top = v; } }
  return best;
}
// A short label for each seat that's unique at the table: the first name, then an initial, then the seat number
function sceneShorts(s) {
  const words = p => String(p.name || '').trim().split(/\s+/).filter(Boolean);
  const cut = t => { const a = Array.from(t); return a.length > 10 ? a.slice(0, 10).join('') : t; };
  const key = t => t.toLocaleLowerCase();
  const tally = list => { const m = new Map(); for (const t of list) m.set(key(t), (m.get(key(t)) || 0) + 1); return m; };
  const first = s.players.map(p => cut(words(p)[0] || '?'));
  let c = tally(first);
  const second = first.map((t, i) => { if (c.get(key(t)) < 2) return t; const w = words(s.players[i]); return w.length > 1 ? t + ' ' + Array.from(w[w.length - 1])[0].toUpperCase() : t; });
  c = tally(second);
  const used = new Set();
  return second.map((t, i) => {
    let out = c.get(key(t)) < 2 ? t : `${first[i]} ${i + 1}`;
    if (used.has(key(out))) out = `#${i + 1}`;
    used.add(key(out)); return out;
  });
}
// alive as night n began. Games kept the living at each night's start; older ones are rebuilt from the deaths and the latest
// revival, which happened during night rv (rank 2rv - 1) or day rv (rank 2rv)
function aliveAtNight(s, p, n) {
  const kept = s.nightAlive && s.nightAlive[n];
  if (Array.isArray(kept)) return kept.includes(p.id);
  const mine = s.deaths.filter(d => d.id === p.id);
  const before = mine.filter(d => phaseRank(d.ph) < 2 * n - 1);
  if (!before.length) return true;
  const rv = p.fx && p.fx.revived;
  if (!rv || rv >= n) return false;
  const last = phaseRank(before[before.length - 1].ph);
  if (last !== 2 * rv) return last < 2 * rv;
  // died on the day of the revival: brought back after that death, unless it was the one they ended the game with
  return p.alive || mine.length > before.length;
}
// "tried to …" wording, where KINDS' own verb doesn't read well before a target
const SCENE_BASE = {
  factionKill: 'carry out the Mafia kill on {0}', awaken: "look for the family at {0}'s house", lovers: 'make {0} and {1} lovers', control: 'control {0}',
  ambush: "lie in wait at {0}'s house", rampage: "rampage at {0}'s house", watch: "watch {0}'s house", count: "watch {0}'s house", ignite: 'set fire to every doused player',
};
const SCENE_ATTACKS = { factionKill: 'killed by the Mafia', bite: 'bitten by a Vampire', rampage: 'mauled by the Werewolf', ignite: 'burned by the Arsonist', alert: 'shot by the Veteran',
  ambush: 'ambushed by the Mafia', duel: 'plundered by the Pirate', jail: 'executed by the Jailkeeper', guard: 'killed by a Bodyguard' };
// The causes the engine writes itself, naming only built-in roles. Anything else, such as the Game Master's own words or a
// custom role's name, could name a player, so the scene says only "died".
let sceneCauses = null;
function sceneCause(cause) {
  if (!sceneCauses) {
    const fixed = ['killed by the Mafia', 'killed by a Bodyguard', 'bitten by a Vampire', 'mauled by the Werewolf', 'burned by the Arsonist', 'shot by the Veteran',
      'ambushed by the Mafia', 'poisoned', 'executed by the Jailkeeper', 'plundered by the Pirate', 'haunted by the Jester', 'shot by the Hunter', 'shot by a Guesser',
      'died of heartbreak', 'died of guilt', 'removed by the Game Master'];
    for (const r of LIB) fixed.push(`killed by the ${r.name}`, `attacked by the ${r.name} they tried to block`);
    sceneCauses = new Set(fixed.flatMap(c => [c, c + ' while guarding']));
  }
  return sceneCauses.has(String(cause || '')) ? deathPhrase(cause) : 'died';
}
const slot = id => '{' + id + '}';
function sceneFill(t, ids, self) { return t.replace(/\{(\d)\}/g, (_, i) => (ids[+i] ? (ids[+i] === self ? 'themselves' : slot(ids[+i])) : 'someone')); }
// "{a}", "{a} and {b}", "{a}, {b} and {c}", "{a}, {b}, {c} and 2 others"
function sceneActors(ids, max) {
  const p = ids.map(slot);
  if (p.length <= max) return p.length < 2 ? p.join('') : p.slice(0, -1).join(', ') + ' and ' + p[p.length - 1];
  const rest = p.length - max;
  return p.slice(0, max).join(', ') + ` and ${rest} other${rest === 1 ? '' : 's'}`;
}
function scenePast(kind, to, self) {
  if (kind === 'rampage' && to[0] && to[0] === self) return 'rampaged at home';
  return sceneFill(REPLAY_VERB[kind] || kind, to, self);
}
function sceneTry(kind, ids, self) {
  const t = SCENE_BASE[kind] || (((KINDS[kind] || {}).verb || kind).toLowerCase() + ['{0}', '{1}'].slice(0, ids.length).map(x => ' ' + x).join('').replace('} {', '} and {'));
  return 'tried to ' + sceneFill(t, ids, self);
}
/** The scene for night n, or null before the game has ended or when that night can't be picked. */
function nightScene(s, n) {
  n = Number(n);
  if (s.phase !== 'ended' || !s.result || !(nightScore(s, n) > 0)) return null;
  const rep = s.reports[n]; const ph = 'N' + n;
  const shorts = sceneShorts(s);
  const seats = s.players.map((p, i) => ({ id: p.id, name: p.name, short: shorts[i], roleId: roleIdAt(s, p.id, ph), alive: aliveAtNight(s, p, n) }));
  const seatOf = id => { const i = s.players.findIndex(p => p.id === id); return i < 0 ? 1e9 : i; };
  const dead = s.deaths.filter(d => d.ph === ph); const saves = rep.saves || [];
  const told = id => (rep.messages || []).filter(m => m.to === id && m.tag === 'result').map(m => m.text);
  const roleObj = id => getRole(s, roleIdAt(s, id, ph)) || {};
  const diedBy = (t, by) => dead.some(d => d.id === t && (d.killers || []).includes(by));
  const savedFrom = (t, by) => saves.some(v => v.target === t && v.attacker === by);
  const savedBy = (t, by) => saves.some(v => v.target === t && v.by === by);
  const jailed = t => rep.acts.some(j => j.kind === 'jail' && j.live && !j.inert && j.targets[0] === t);
  const sameIds = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const rank = k => (k === 'alert' || k === 'vest' ? 1.5 : k === 'duel' ? 4.5 : ['heal', 'guard', 'shield'].includes(k) ? 5.5 : (KINDS[k] || {}).prio || 9);
  const BLOCK_WHY = { roleblocked: 'blocked', jailed: 'in jail', exposed: 'exposed' };

  // the outcome at one target, and the sentence after the actor, for an action that went ahead
  const landed = (a, t) => {
    const k = a.kind, msgs = told(a.actor);
    if (['factionKill', 'bite', 'kill', 'rampage', 'duel', 'ambush'].includes(k)) {
      if (diedBy(t, a.actor)) return 'died';
      if (savedFrom(t, a.actor)) return 'saved';
      if (k === 'bite' && msgs.some(m => /resisted your bite/.test(m))) return 'saved';
      if (k === 'duel' && msgs.some(m => /was not home|^You lost the duel/.test(m))) return 'failed';
    }
    if (['heal', 'guard', 'shield', 'jail'].includes(k)) {
      if (k === 'jail' && diedBy(t, a.actor)) return 'died';
      if (savedBy(t, a.actor)) return 'saved';
    }
    if ((k === 'vest' || k === 'alert') && savedBy(t, a.actor)) return 'saved';
    if (k === 'roleblock' && (a.tooLate || jailed(t) || roleObj(t).rbImmune)) return 'failed';
    if (k === 'transport' && (a.targets || []).some(x => x !== a.actor && roleObj(x).trImmune)) return 'failed';
    if (k === 'control' && !controlForced(rep, a)) return 'failed';
    if (k === 'douse' && (a.immune !== undefined ? a.immune : roleIdAt(s, t, ph) === 'arsonist')) return 'failed';
    if (k === 'recruit' && !msgs.some(m => /joined the Cult/.test(m))) return 'failed';
    if (k === 'remember' && !(rep.messages || []).some(m => m.to === a.actor && m.newRole)) return 'failed';
    if (k === 'revive' && !(rep.messages || []).some(m => m.to === t && /revived/.test(m.text))) return 'failed';
    return 'done';
  };
  const failedText = (a, to) => {
    const k = a.kind, t = to[0], self = a.actor, msgs = told(a.actor), x = sceneFill('{0}', to, self);
    if (k === 'roleblock') return a.tooLate ? `reached ${x} too late to stop their control` : jailed(t) ? `tried to roleblock ${x}, who was in jail` : `tried to roleblock ${x}, who can't be blocked`;
    if (k === 'transport') return `tried to swap ${sceneFill('{0} and {1}', to, self)}, but one of them can't be moved`;
    if (k === 'control') {
      if (msgs.some(m => /turn has already passed/.test(m))) return `tried to control ${x} after their turn`;
      if (msgs.some(m => /no ability to control/.test(m))) return `controlled ${x}, who had nothing to use`;
      if (msgs.some(m => /If they use control/.test(m))) return `chose ${sceneFill('{1}', to, self)} as ${x}'s first target if they used control`;
      return `tried to control ${x}, but it failed`;
    }
    if (k === 'duel') return msgs.some(m => /was not home/.test(m)) ? `challenged ${x} to a duel, but they weren't home` : `lost a duel against ${x}`;
    if (k === 'recruit') return `tried to recruit ${x}, who resisted`;
    if (k === 'remember') return `tried to remember who ${x} was`;
    if (k === 'revive') return `tried to revive ${x}`;
    if (k === 'douse') return `tried to douse ${x}, but an Arsonist can't be doused`;
    return sceneTry(k, to, self) + ', but it failed';
  };

  const beats = [];
  const acts = rep.acts.filter(a => a.live || a.why !== 'carried out the faction action')
    .map((a, i) => ({ a, i })).sort((x, y) => rank(x.a.kind) - rank(y.a.kind)
      || (x.a.kind === 'control' && y.a.kind === 'control' ? seatOf(x.a.actor) - seatOf(y.a.actor) : 0) || x.i - y.i).map(x => x.a);
  for (const a of acts) {
    const k = a.kind, kd = KINDS[k] || {};
    const to = ['self', 'none'].includes(kd.target) ? [] : (a.targets || []).filter(Boolean);
    const at = to.length ? (k === 'control' ? to.slice(0, 1) : to) : [a.actor];
    let outcome = null, rest;
    if (!a.live) { outcome = 'blocked'; rest = `${sceneTry(k, to, a.actor)}, but was ${BLOCK_WHY[a.why] || 'stopped'}`; }
    else if (a.inert) { outcome = 'failed'; rest = `${sceneTry(k, to, a.actor)}, but was ${a.drunk ? 'drunk' : 'the Drunk'}`; }
    const effects = at.map(t => ({ id: t, outcome: outcome || landed(a, t) }));
    if (!outcome) {
      const chosen = (a.chosen || to).filter(Boolean);
      const fail = effects.length && effects.every(e => e.outcome === 'failed');
      if (fail) rest = failedText(a, to);
      else if (k === 'duel') rest = `won a duel against ${sceneFill('{0}', to, a.actor)}`;
      else if (!a.forced && chosen.length && to.length && !sameIds(chosen, to)) rest = `set out to ${sceneTry(k, chosen, a.actor).slice(9)}, but reached ${to.map(t => sceneFill('{0}', [t], a.actor)).join(' and ')} instead`;
      else rest = scenePast(k, to, a.actor);
      // everyone else this action reached: a rampage's visitors, an ignite's doused players, a Veteran's visitors, a Bodyguard's attacker
      const cause = k === 'kill' ? (c => /^killed by the /.test(c) && !/^killed by the Mafia/.test(c)) : SCENE_ATTACKS[k] ? (c => c === SCENE_ATTACKS[k] || c === SCENE_ATTACKS[k] + ' while guarding') : null;
      const seen = new Set(effects.map(e => e.id));
      const add = (t, o) => { if (!seen.has(t)) { seen.add(t); effects.push({ id: t, outcome: o }); } };
      if (cause) {
        for (const d of dead) if ((d.killers || []).includes(a.actor) && cause(String(d.cause || ''))) add(d.id, 'died');
        for (const v of saves) if (v.attacker === a.actor && cause(String(v.cause || ''))) add(v.target, 'saved');
      }
      if (k === 'roleblock') for (const d of dead) if (d.id === a.actor && /they tried to block$/.test(String(d.cause || ''))) add(d.id, 'died');
    }
    if (a.forced) rest += ', forced by the Witch';
    const key = [k, to.join(','), JSON.stringify(effects), rest].join('|');
    const same = beats.find(b => b.key === key);
    if (same) same.from.push(a.actor);
    else beats.push({ key, kind: k, from: [a.actor], to, effects, rest });
  }
  const out = beats.map(b => {
    const from = b.from.slice().sort((x, y) => seatOf(x) - seatOf(y));
    return { kind: b.kind, from, to: b.to, effects: b.effects, caption: `${sceneActors(from, 3)} ${b.rest}` };
  });
  const dawn = dead.map(d => ({ id: d.id, outcome: 'died', caption: `${slot(d.id)} ${sceneCause(d.cause)}` }));
  return { night: n, seats, beats: out, dawn };
}
/** A smaller scene for a room that's short of space: each caption names one player before "and N others". Every beat keeps its
 *  outcomes and its wording, so a blocked or failed action never reads as one that worked. */
function compactScene(sc) {
  if (!sc) return sc;
  const beats = sc.beats.map(b => {
    const lead = sceneActors(b.from, 3) + ' ';
    const caption = b.caption.startsWith(lead) ? `${sceneActors(b.from, 1)} ${b.caption.slice(lead.length)}` : b.caption;
    return { kind: b.kind, from: b.from.slice(), to: b.to.slice(), effects: b.effects.map(e => ({ ...e })), caption };
  });
  return { ...sc, compact: true, beats };
}

/* ---------- custom roles ---------- */
function makeCustomRole(d) {
  const id = 'c_' + String(d.name || 'role').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 16) + (d.idSuffix || '');
  const abilities = [];
  if (d.kind && d.kind !== 'none') {
    const ab = { id: 'act', kind: d.kind };
    if (d.uses > 0) ab.uses = d.uses | 0;
    if (d.kind === 'kill') ab.attack = Math.max(1, Math.min(3, d.attack | 0 || 1));
    if (d.nights && d.nights !== 'all') ab.nights = d.nights;
    abilities.push(ab);
  }
  const team = ['town', 'mafia', 'solo', 'neutral'].includes(d.team) ? d.team : 'town';
  const sideW = { town: 2, mafia: -6.5, solo: -7, neutral: 0 }[team];
  return R(id, String(d.name || 'Custom role').slice(0, 28), team, {
    custom: true, icon: d.icon || 'star', tags: d.tags || [], short: d.short || d.desc || '', desc: d.desc || '', def: Math.max(0, Math.min(3, d.def | 0)), rbImmune: !!d.rbImmune,
    sus: d.sus === undefined ? undefined : !!d.sus, clue: d.clue || 'common', gun: d.kind === 'kill', w: typeof d.w === 'number' ? d.w : sideW, wake: 80, abilities,
    knows: team === 'mafia' ? 'mafia' : null, win: d.win || team, winText: d.winText || WIN_TEXT[team] || (d.win === 'survivor' ? 'Be alive when the game ends.' : ''),
  });
}
function addCustomRole(s, def) { const r = def.id ? def : makeCustomRole(def); s.customRoles[r.id] = r; return r; }

/* ---------- locking a ballot ---------- */
// Each ballot opened gets its own number, so a vote cast on a cancelled ballot can never count in the next one.
function newBallot(ds) { delete ds.reveal; delete ds.locked; delete ds.lockChoice; ds.ballot = (ds.ballot || 0) + 1; }
// Once the Game Master locks in a result, the ballots can't change: the reveal, the last words and the execution all
// use the same votes. Unlocked just before the result is carried out, or if the Game Master cancels the execution.
// The lock keeps the Game Master's tie-break too, so a reload carries out exactly the result that was announced.
function lockVote(s, choice) { const ds = s.dayState; if (ds && ds.open) { ds.locked = true; ds.lockChoice = choice == null ? null : choice; } return s; }
function unlockVote(s) { const ds = s.dayState; if (ds) { delete ds.locked; delete ds.lockChoice; } return s; }

/* ---------- export ---------- */
function historyText(s) {
  const lines = [`OMERTÀ — game log`, `Players: ${s.players.map(p => `${p.name} (${getRole(s, p.roleId) ? getRole(s, p.roleId).name : '?'})`).join(', ')}`, ''];
  let ph = '';
  for (const e of s.events) { if (e.ph !== ph) { ph = e.ph; lines.push('', ph === 'Setup' ? 'SETUP' : (ph[0] === 'N' ? 'NIGHT ' : 'DAY ') + ph.slice(1)); } const d = new Date(e.t); lines.push(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} — ${e.text}`); }
  if (s.result) lines.push('', `RESULT: ${s.result.factionName} — ${s.result.reason}`, 'Winners: ' + s.result.winners.map(w => pname(s, w.id)).join(', '));
  return lines.join('\n');
}

// The table knows how many players are alive when voting opens. Never consult eligibility, sides or pending prompts.
function freezeShowdown(s) {
  const count = s.players.filter(p => p.alive).length;
  s.dayState.showdown = s.phase === 'day' && s.config.showdown !== false && count <= 4 ? count : 0;
}
function showdown(s) {
  const ds = s.dayState;
  if (!ds || !ds.showdown || (!ds.open && !ds.done) || ds.result?.spared) return 0;
  if (s.phase === 'day') return ds.showdown;
  return s.phase === 'ended' && !s.result?.forced && ds.result?.type === 'execute' ? ds.showdown : 0;
}

const Engine = {
  KINDS, CUSTOM_KINDS, TEAM_INFO, CLUE_NAMES, LIB, LIBMAP, DEFAULT_CONFIG, HYPNO_MSGS, STYLES, STYLE_NAMES, COLORS,
  clone, uid, shuffle, seeded, setRng, getRole, allRoles, kindOf, rolesInClue, rolesInGame, clueRoles, clueShown, evilRole, basicPool, suggestTwists, forYou, tasteOf, seatList, drunkCards, setDrunk, drunkCandidates, drunkFails, groupTune, story, newGame, addPlayer, getP, pname, setRole, poolList,
  assignRoles, finalizeAssignment, balanceOf, recommend, seats, nightSteps, nightAbilities, dayAbilities, abilityStatus, legalTargets,
  defaultCarrier, setAction, clearAction, resolveNight, processDeaths, manualKill, manualRevive, manualSetRole, startGame, startNight,
  startDay, endDay, isSilenced, isBlackmailed, promptChoices, resolvePrompt, mayorReveal, guessStatus, guess, accuseStatus, accuse, neighboursOf, executedOn, voteWeight, canVote, ghostsLeft, ghostSet, toldRole,
  mayorMultiplier, mayorRuleText, mayorBonusLeft, mayorBonusSet,
  openVote, openTrial, verdict, mayVote, isInvestigator, castVote, tally, confirmVote, skipVote, cancelVote, quickExecute, evaluateWin, computeWinners, afterChange, voteControl, sidesAlive, parityWinner, dismissWin, endGame, factionKey,
  factionName, teamLabel, playerCard, dawnAnnouncement, stats, makeCustomRole, addCustomRole, historyText, describeAbility, effRole,
  phaseTag, log, isEvil, appearance, isHidden, setupWarnings, moodOf, explainPool, swapOptions, possibleRoles, stalemate, ackStalemate, restartGame, describeAction, previewResult,
  awards, replay, sceneNights, bestNight, nightScene, compactScene,
  afterlifeLife, knewMafia, afterlifeScores,
  willView, pendingWills, decideWill, shownWills, WILL_LIMIT,
  lockVote, unlockVote, showdown,
  exposedRole,
};
export default Engine;
