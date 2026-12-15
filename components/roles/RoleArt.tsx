"use client";
// Original, animated illustrations for the role cards. Each role is a lit night scene (a rainy street, an office behind blinds,
// a full moon, candles, a stage, a foggy graveyard, a fire, a clinic), a backlit figure with the role's hat and props, and the
// role's sign glowing in neon. Drawn in SVG, so they're sharp at any size, weigh almost nothing and work offline. Animations
// only run while a picture is on screen, and never for anyone who has asked their device for less motion.
//
// A Game Master can swap in their own picture or short looping video for any role: put it in public/role-art/ named after
// the role's id (doctor.webp, godfather.mp4 …) — see docs/role-art.md.
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ICONS } from "@/lib/client/icons";

type Scene = "street" | "blinds" | "moon" | "candles" | "stage" | "fog" | "fire" | "clinic";
type Hat = "short" | "bald" | "fedora" | "flatcap" | "police" | "tophat" | "bowler" | "hood" | "peak" | "crown" | "tiara" | "cowboy" | "beret"
  | "beanie" | "witch" | "tricorn" | "jester" | "execution" | "hair" | "scarf" | "deerstalker" | "army" | "vamp";
type Fig = "bust" | "broad" | "slim" | "twins" | "wolf" | "sheep";
type X = "eyes" | "closed" | "cigar" | "stetho" | "collar" | "bowtie" | "tie" | "star" | "mask" | "theatre" | "bandana" | "binoculars" | "monocle"
  | "earpiece" | "glasses" | "rose" | "pearls" | "halo" | "wings" | "fangs" | "bandage" | "grin" | "eyepatch" | "qmarks" | "zzz" | "shush" | "axe"
  | "gun" | "magnifier" | "keys" | "lantern" | "watch" | "vial" | "match" | "cauldron" | "dice" | "gavel" | "telescope" | "frame" | "coffin" | "bow"
  | "heart" | "medal" | "envelope" | "note" | "orb" | "podium" | "bats" | "broom" | "thirdeye" | "sash" | "ghost" | "mug" | "arrows";
interface Art { sc: Scene; hat?: Hat; fig?: Fig; x?: X[] }

const ART: Record<string, Art> = {
  villager: { sc: "street", hat: "flatcap", x: ["mug"] },
  doctor: { sc: "clinic", hat: "short", x: ["stetho"] },
  police: { sc: "street", hat: "police", x: ["star"] },
  investigator: { sc: "blinds", hat: "fedora", x: ["magnifier"] },
  vigilante: { sc: "moon", hat: "cowboy", x: ["bandana", "gun"] },
  bodyguard: { sc: "street", hat: "short", fig: "broad", x: ["glasses", "earpiece"] },
  mayor: { sc: "stage", hat: "tophat", x: ["sash", "bowtie"] },
  jailkeeper: { sc: "blinds", hat: "police", x: ["keys"] },
  tracker: { sc: "fog", hat: "deerstalker", x: ["magnifier"] },
  lookout: { sc: "street", hat: "short", x: ["binoculars"] },
  watcher: { sc: "moon", hat: "short", x: ["telescope"] },
  escort: { sc: "blinds", hat: "hair", fig: "slim", x: ["pearls", "rose"] },
  veteran: { sc: "moon", hat: "army", x: ["medal", "gun"] },
  medium: { sc: "candles", hat: "scarf", fig: "slim", x: ["ghost"] },
  psychic: { sc: "candles", hat: "hair", fig: "slim", x: ["orb"] },
  gunsmith: { sc: "fire", hat: "flatcap", x: ["gun"] },
  oracle: { sc: "candles", hat: "hood", x: ["orb"] },
  goodguesser: { sc: "street", hat: "bowler", x: ["dice"] },
  transporter: { sc: "street", hat: "flatcap", x: ["arrows"] },
  spy: { sc: "blinds", hat: "fedora", x: ["earpiece", "binoculars"] },
  priest: { sc: "candles", hat: "short", x: ["collar"] },
  hunter: { sc: "moon", hat: "beanie", x: ["bow"] },
  cupid: { sc: "moon", hat: "hair", fig: "slim", x: ["wings", "heart"] },
  twin: { sc: "street", hat: "flatcap", fig: "twins" },
  prince: { sc: "stage", hat: "tiara", x: ["sash"] },
  marshal: { sc: "street", hat: "cowboy", x: ["star"] },
  neighbour: { sc: "street", hat: "short", x: ["mug"] },
  mortician: { sc: "fog", hat: "tophat", x: ["coffin"] },
  blacksheep: { sc: "moon", fig: "sheep" },
  tipster: { sc: "street", hat: "flatcap", x: ["note"] },
  accuser: { sc: "stage", hat: "bowler", x: ["gavel"] },
  saint: { sc: "candles", hat: "short", x: ["halo"] },
  mafia: { sc: "blinds", hat: "fedora", x: ["eyes", "tie"] },
  godfather: { sc: "blinds", hat: "fedora", fig: "broad", x: ["eyes", "rose", "cigar"] },
  mafioso: { sc: "street", hat: "fedora", x: ["eyes", "tie", "gun"] },
  strongman: { sc: "street", hat: "bald", fig: "broad", x: ["eyes"] },
  silencer: { sc: "blinds", hat: "fedora", x: ["eyes", "shush"] },
  silentmafia: { sc: "fog", hat: "hood", x: ["eyes"] },
  blackmailer: { sc: "blinds", hat: "bowler", x: ["eyes", "envelope"] },
  consort: { sc: "blinds", hat: "hair", fig: "slim", x: ["eyes", "pearls", "rose"] },
  consigliere: { sc: "candles", hat: "bowler", x: ["eyes", "monocle"] },
  mafiainv: { sc: "blinds", hat: "fedora", x: ["eyes", "magnifier"] },
  framer: { sc: "stage", hat: "beret", x: ["eyes", "frame"] },
  disguiser: { sc: "stage", hat: "short", x: ["theatre"] },
  janitor: { sc: "fog", hat: "flatcap", x: ["eyes", "broom"] },
  hypnotist: { sc: "stage", hat: "tophat", x: ["eyes", "watch"] },
  ambusher: { sc: "fog", hat: "hood", x: ["eyes", "bandana"] },
  poisoner: { sc: "candles", hat: "hair", fig: "slim", x: ["eyes", "vial"] },
  sleeper: { sc: "moon", hat: "fedora", x: ["closed", "zzz"] },
  sawbones: { sc: "clinic", hat: "short", x: ["eyes", "bandage", "stetho"] },
  evilguesser: { sc: "street", hat: "bowler", x: ["eyes", "dice"] },
  jester: { sc: "stage", hat: "jester", x: ["grin"] },
  executioner: { sc: "fog", hat: "execution", fig: "broad", x: ["eyes", "axe"] },
  survivor: { sc: "fog", hat: "beanie", x: ["lantern"] },
  guardian: { sc: "moon", hat: "hair", fig: "slim", x: ["wings", "halo"] },
  amnesiac: { sc: "fog", hat: "short", x: ["bandage", "qmarks"] },
  politician: { sc: "stage", hat: "tophat", x: ["bowtie", "podium"] },
  witch: { sc: "fire", hat: "witch", fig: "slim", x: ["eyes", "cauldron"] },
  pirate: { sc: "moon", hat: "tricorn", x: ["eyepatch"] },
  serialkiller: { sc: "blinds", hat: "hood", x: ["mask"] },
  arsonist: { sc: "fire", hat: "beanie", x: ["eyes", "match"] },
  werewolf: { sc: "moon", fig: "wolf", x: ["eyes"] },
  cultleader: { sc: "candles", hat: "peak", x: ["eyes", "thirdeye"] },
  cultist: { sc: "candles", hat: "hood", x: ["eyes"] },
  vampire: { sc: "moon", hat: "vamp", x: ["eyes", "fangs", "bats"] },
  drunk: { sc: "street", hat: "flatcap", x: ["closed"] },
};
// custom roles (and anything new) get a picture from their team
const BY_TEAM: Record<string, Art> = {
  town: { sc: "street", hat: "flatcap" }, mafia: { sc: "blinds", hat: "fedora", x: ["eyes", "tie"] }, neutral: { sc: "fog", hat: "hood" },
  cult: { sc: "candles", hat: "hood", x: ["eyes"] }, vampire: { sc: "moon", hat: "vamp", x: ["eyes", "fangs"] }, solo: { sc: "moon", hat: "hood", x: ["eyes"] },
};
export function artFor(id: string, team: string): Art { return (Object.prototype.hasOwnProperty.call(ART, id) && ART[id]) || BY_TEAM[team] || BY_TEAM.neutral; }

const TC: Record<string, string> = { town: "#7fd4a8", mafia: "#ff8a92", neutral: "#f2c46b", cult: "#c9a6ff", vampire: "#c9a6ff", solo: "#f2c46b" };
const SIL = "#050817", DETAIL = "#18214f", GOLD = "#f2d48a", PAPER = "#eee7d6", WARM = "#ffd49a";
const SC: Record<Scene, { light: string; lx: number; ly: number; rim: number[][]; sign: [number, number] }> = {
  street: { light: WARM, lx: 34, ly: 38, rim: [[-1.8, -0.6]], sign: [118, 9] },
  blinds: { light: "#dfe7ff", lx: 124, ly: 50, rim: [[1.8, -0.6]], sign: [9, 9] },
  moon: { light: "#e8eeff", lx: 120, ly: 40, rim: [[1.8, -0.7]], sign: [9, 9] },
  candles: { light: "#ffc27a", lx: 80, ly: 160, rim: [[-1.6, -0.3], [1.6, -0.3]], sign: [118, 9] },
  stage: { light: "#f3f5ff", lx: 80, ly: 6, rim: [[0, -1.9]], sign: [9, 9] },
  fog: { light: "#cfd8ff", lx: 34, ly: 30, rim: [[-1.8, -0.6]], sign: [118, 9] },
  fire: { light: "#ffa25c", lx: 80, ly: 168, rim: [[-1.6, -0.2], [1.6, -0.2]], sign: [9, 9] },
  clinic: { light: "#e6fff4", lx: 80, ly: 20, rim: [[0, -1.9]], sign: [9, 9] },
};

/* a small seeded random, so every role's rain, windows and timings are its own but the same on every phone */
function seeded(seed: string) {
  let h = 2166136261; for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => { h += 0x6d2b79f5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pivot = (x: number, y: number): CSSProperties => ({ transformBox: "view-box", transformOrigin: `${x}px ${y}px` });

/* ---------- the figure: a head-and-shoulders silhouette in a coat ---------- */
const BODY = "M14 150C16 136 26 126 46 121C56 118.5 64 117 72 116L80 126L88 116C96 117 104 118.5 114 121C134 126 144 136 146 150Z";
const NECK = "M70 100Q72 112 73 118L87 118Q88 112 90 100Z";
const HATS: Record<Hat, { sil: string; band?: string; gold?: string }> = {
  short: { sil: "M64.5 86C63 72 70 67.5 80 67.5C90 67.5 97 72 95.5 86C92 78 86 76 80 76.5C74 76 68 78 64.5 86Z" },
  bald: { sil: "" },
  fedora: { sil: "M50 79C58 74 102 74 110 79C104 83 56 83 50 79ZM63 78C62 68 64 61 69 59C74 61 86 61 91 59C96 61 98 68 97 78Z", band: "M63.2 74.5H96.8L97 78H63Z" },
  flatcap: { sil: "M62 84C60 72 70 64 82 65C94 66 100 72 99 80C106 81 110 84 108 86C96 87 76 86 62 84Z", band: "M64 80C76 78 90 78 99 80" },
  police: { sil: "M62 80L59 68C66 63 94 63 101 68L98 80ZM62 79H98L99 80C90 87 70 87 62 80Z", gold: "M80 68.5a2.6 2.6 0 1 0 .01 0Z" },
  tophat: { sil: "M56 80C62 76.5 98 76.5 104 80C98 83 62 83 56 80ZM64 79L65 47C72 45.5 88 45.5 95 47L96 79Z", band: "M64.5 72H95.5L95.7 78H64.3Z" },
  bowler: { sil: "M58 80C64 77 96 77 102 80C96 83 64 83 58 80ZM64 79C63 64 70 58 80 58C90 58 97 64 96 79Z", band: "M64 75H96V78.5H64Z" },
  hood: { sil: "M50 124C52 104 54 84 60 72C66 62 74 58 80 58C86 58 94 62 100 72C106 84 108 104 110 124Z" },
  peak: { sil: "M48 124C50 104 54 84 62 70C68 58 76 48 80 40C84 48 92 58 98 70C106 84 110 104 112 124Z" },
  crown: { sil: "M64.5 86C63 72 70 67.5 80 67.5C90 67.5 97 72 95.5 86C92 78 86 76 80 76.5C74 76 68 78 64.5 86Z", gold: "M64 77L63 62L71 69L80 57L89 69L97 62L96 77Z" },
  tiara: { sil: "M64.5 86C63 72 70 67.5 80 67.5C90 67.5 97 72 95.5 86C92 78 86 76 80 76.5C74 76 68 78 64.5 86Z", gold: "M68 74L68 66L73.5 70L80 62.5L86.5 70L92 66L92 74Z" },
  cowboy: { sil: "M44 77C52 85 108 85 116 77C110 80.5 50 80.5 44 77ZM64 80C63 70 66 62 72 60C76 63 84 63 88 60C94 62 97 70 96 80Z", band: "M64.6 75H95.4V78.5H64.6Z" },
  beret: { sil: "M61 80C58 70 70 63 86 65C98 67 104 74 99 79C90 80 72 81 61 80ZM79 62H82V65H79Z" },
  beanie: { sil: "M63 84C62 68 70 62 80 62C90 62 98 68 97 84ZM80 55.5a4.5 4.5 0 1 0 .01 0Z", band: "M62.6 79.5H97.4V84.5H62.6Z" },
  witch: { sil: "M44 82C54 77 106 77 116 82C106 86 54 86 44 82ZM63 81C68 66 74 52 82 40C86 36 92 36 96 40C92 42 88 46 88 52C92 62 96 72 97 81Z", band: "M64.6 75H95.6L96.4 79H63.8Z" },
  tricorn: { sil: "M64 76C64 64 96 64 96 76ZM50 80C60 70 70 66 80 68C90 66 100 70 110 80C100 77 92 78 80 83C68 78 60 77 50 80Z", gold: "M52 79.5C62 72 70 69 80 70.5C90 69 98 72 108 79.5" },
  jester: { sil: "M62 84C70 74 90 74 98 84C90 80 70 80 62 84ZM66 80C56 72 46 66 40 72C46 70 54 74 62 84ZM74 76C74 62 80 52 88 46C84 54 84 64 86 76ZM94 80C104 72 114 66 120 72C114 70 106 74 98 84Z" },
  execution: { sil: "M62 112C60 96 62 76 70 62C74 56 78 50 80 48C82 50 86 56 90 62C98 76 100 96 98 112Z" },
  hair: { sil: "M60 96C56 74 66 66 80 66C94 66 104 74 100 96C101 108 104 118 110 124H50C56 118 59 108 60 96ZM64 84C66 72 78 68 92 72C84 72 74 76 66 88Z" },
  scarf: { sil: "M62 92C60 72 70 65 80 65C90 65 100 72 98 92C98 100 96 106 94 110H66C64 106 62 100 62 92ZM96 104a5 5 0 1 0 .01 0ZM98 112l6 10-8-2Z" },
  deerstalker: { sil: "M62 84C62 70 70 64 80 64C90 64 98 70 98 84L104 86L98 88C86 87 74 87 62 88L56 86ZM76 62L80 58L84 62Z" },
  army: { sil: "M63 82V68H97V80L105 83C96 86 70 86 63 82Z", band: "M63 78H97" },
  vamp: { sil: "M64.5 88C63 72 70 68 80 68C90 68 97 72 95.5 88C92 80 86 78 80 84C74 78 68 80 64.5 88ZM58 124L48 82L68 110ZM102 124L112 82L92 110Z" },
};

function Eyes({ tc, pos }: { tc: string; pos: [number, number][] }) {
  return (<g className="ra-blink">{pos.map(([x, y], i) => <g key={i}><ellipse cx={x} cy={y} rx={4.2} ry={2.6} fill={tc} opacity={0.22} /><ellipse cx={x} cy={y} rx={2.3} ry={1.15} fill={tc} /></g>)}</g>);
}

/** The props and details drawn over (or behind) the figure. */
function extra(k: X, tc: string, light: string, r: () => number, eyePos: [number, number][]): { back?: ReactNode; front?: ReactNode } {
  const d = (n: number): CSSProperties => ({ animationDelay: `-${(r() * n).toFixed(2)}s` });
  switch (k) {
    case "eyes": return { front: <Eyes tc={tc} pos={eyePos} /> };
    case "closed": return { front: <g stroke={tc} strokeWidth={1.2} fill="none" strokeLinecap="round" opacity={0.85}><path d="M70.5 90Q74 92.5 77.5 90" /><path d="M82.5 90Q86 92.5 89.5 90" /></g> };
    case "cigar": return { front: <g><rect x={86} y={99} width={13} height={2.8} rx={1.2} fill="#3a2a2a" /><circle className="ra-glow" cx={99.4} cy={100.4} r={1.7} fill="#ff7a3c" style={d(3)} />
      <path className="ra-smoke" style={d(5)} d="M100 97C96 90 104 86 100 79C97 73 103 69 100 62" stroke="#cfd6ff" strokeOpacity={0.45} strokeWidth={1.8} fill="none" strokeLinecap="round" /></g> };
    case "stetho": return { front: <g stroke={tc} strokeWidth={1.7} fill="none" strokeLinecap="round"><path d="M71 117C64 128 66 140 74 142" /><path d="M89 117C96 128 94 136 88 140" /><circle cx={74} cy={144.5} r={3.4} fill={SIL} /></g> };
    case "collar": return { front: <rect x={76.3} y={113} width={7.4} height={4.6} rx={1} fill="#eef2ff" /> };
    case "bowtie": return { front: <path d="M72.5 119L80 122L87.5 119V125.5L80 122.6L72.5 125.5Z" fill={tc} /> };
    case "tie": return { front: <path d="M78.4 122H81.6L83.2 142L80 146.5L76.8 142Z" fill={tc} opacity={0.85} /> };
    case "star": return { front: <path className="ra-glint" style={d(4)} d="M63 130.5L64.6 134.2L68.6 134.5L65.5 137L66.5 141L63 138.8L59.5 141L60.5 137L57.4 134.5L61.4 134.2Z" fill={GOLD} /> };
    case "mask": return { front: <g><ellipse cx={80} cy={90} rx={12.6} ry={16.2} fill="#e8ecf7" /><ellipse cx={75} cy={88} rx={2.8} ry={2.1} fill={SIL} /><ellipse cx={85} cy={88} rx={2.8} ry={2.1} fill={SIL} />
      <g className="ra-blink"><circle cx={75} cy={88} r={0.9} fill={tc} /><circle cx={85} cy={88} r={0.9} fill={tc} /></g><g fill={SIL}><circle cx={77} cy={99} r={0.7} /><circle cx={80} cy={100} r={0.7} /><circle cx={83} cy={99} r={0.7} /></g></g> };
    case "theatre": return { front: <g><path d="M63.5 84C70 79.5 76 81.5 80 86C84 81.5 90 79.5 96.5 84C96.5 92.5 88 96.5 80 92C72 96.5 63.5 92.5 63.5 84Z" fill={tc} /><ellipse cx={73} cy={87} rx={3} ry={1.9} fill={SIL} /><ellipse cx={87} cy={87} rx={3} ry={1.9} fill={SIL} />
      <path d="M96 90L106 114" stroke={tc} strokeWidth={1.8} strokeLinecap="round" /></g> };
    case "bandana": return { front: <path d="M63.5 95.5C72 100 88 100 96.5 95.5L94.5 104C88 112.5 72 112.5 65.5 104Z" fill={tc} opacity={0.8} /> };
    case "binoculars": return { front: <g><rect x={65} y={83} width={13} height={11} rx={3.5} fill="#0c1238" stroke={tc} strokeWidth={0.8} /><rect x={82} y={83} width={13} height={11} rx={3.5} fill="#0c1238" stroke={tc} strokeWidth={0.8} /><rect x={77} y={86} width={6} height={4} fill="#0c1238" />
      <g className="ra-glint" style={d(4)}><circle cx={71.5} cy={88.5} r={3} fill="none" stroke="#dfe7ff" strokeWidth={0.9} /><circle cx={88.5} cy={88.5} r={3} fill="none" stroke="#dfe7ff" strokeWidth={0.9} /></g></g> };
    case "monocle": return { front: <g><circle className="ra-glint" style={d(4)} cx={86} cy={90} r={4.4} fill="#ffffff" fillOpacity={0.12} stroke={GOLD} strokeWidth={1.2} /><path d="M90 93C94 101 92 110 88 117" stroke={GOLD} strokeWidth={0.8} strokeDasharray="1.5 1.2" fill="none" /></g> };
    case "earpiece": return { front: <g><circle cx={96} cy={92} r={1.4} fill={tc} /><path d="M96.5 93.5C100 100 99 108 94 116" stroke={tc} strokeWidth={0.9} fill="none" opacity={0.85} /></g> };
    case "glasses": return { front: <g><path d="M65.5 86H94.5V88.6C93.5 93.6 86 93.6 84.2 88.6H75.8C74 93.6 66.5 93.6 65.5 88.6Z" fill="#0b0f2a" stroke={tc} strokeWidth={0.6} /><path className="ra-glint" style={d(4)} d="M68.5 88.2H72.5M86.5 88.2H90.5" stroke="#dfe7ff" strokeWidth={1} strokeLinecap="round" /></g> };
    case "rose": return { front: <g><path d="M62 140L66 133" stroke="#3f8f5a" strokeWidth={1.2} /><path d="M63.6 137.6C61 137 60 135 60.5 134C62 134.4 63.4 135.6 63.6 137.6Z" fill="#3f8f5a" /><circle cx={66.5} cy={131.5} r={3.8} fill="#ff5c6c" /><path d="M65 131C66.5 129.5 68.5 130.5 68 132.3C67.4 133.8 65.4 133.3 65.6 131.8" stroke="#a3213a" strokeWidth={0.7} fill="none" /></g> };
    case "pearls": { const pts = Array.from({ length: 9 }, (_, i) => { const t = i / 8; return [70 + t * 20, 117 + Math.sin(t * Math.PI) * 5.5]; }); return { front: <g fill="#f3f0ff">{pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={1.25} />)}</g> }; }
    case "halo": return { front: <g className="ra-glow" style={d(4)}><ellipse cx={80} cy={60} rx={15} ry={4} fill="none" stroke="#ffe3a3" strokeWidth={6} strokeOpacity={0.22} /><ellipse cx={80} cy={60} rx={15} ry={4} fill="none" stroke="#ffe3a3" strokeWidth={1.8} /></g> };
    case "wings": { const w = "M60 122C40 110 26 92 22 68C32 78 38 81 45 83C39 89 41 95 49 99C43 103 47 109 57 111Z"; return { back: <g>
      <g className="ra-flap" style={{ ...pivot(60, 118), ...d(3) }}><path d={w} fill={tc} fillOpacity={0.28} stroke={tc} strokeWidth={1} /></g>
      <g transform="translate(160 0) scale(-1 1)"><g className="ra-flap" style={{ ...pivot(60, 118), ...d(3) }}><path d={w} fill={tc} fillOpacity={0.28} stroke={tc} strokeWidth={1} /></g></g></g> }; }
    case "fangs": return { front: <g fill="#f4f6ff"><path d="M76.6 101L78 105.2L79.4 101Z" /><path d="M80.6 101L82 105.2L83.4 101Z" /></g> };
    case "bandage": return { front: <g transform="rotate(-14 80 78)"><rect x={65} y={75} width={30} height={4.6} rx={1.2} fill={PAPER} /><path d="M72 75.4V79.2M78 75.4V79.2M84 75.4V79.2" stroke="#c9bfa6" strokeWidth={0.6} /></g> };
    case "grin": return { front: <g fill={tc}><path d="M71.5 97Q80 107 88.5 97Q80 102 71.5 97Z" /><path d="M74 86.5L76 89L74 91.5L72 89Z" /><path d="M86 86.5L88 89L86 91.5L84 89Z" /></g> };
    case "eyepatch": return { front: <g><path d="M63 83.5L97 94" stroke={tc} strokeWidth={0.8} opacity={0.6} /><ellipse cx={74.5} cy={89.5} rx={3.6} ry={3} fill="#000" stroke={tc} strokeWidth={0.7} /><g className="ra-blink"><ellipse cx={86} cy={90} rx={2.2} ry={1.1} fill={tc} /></g></g> };
    case "qmarks": return { front: <g fill={tc} fontFamily="Georgia, serif" fontWeight={700}>{[[104, 66, 15], [52, 74, 11], [112, 92, 9]].map(([x, y, s], i) => <text key={i} className="ra-bob" style={d(3)} x={x} y={y} fontSize={s}>?</text>)}</g> };
    case "zzz": return { front: <g fill={tc} fontFamily="Georgia, serif" fontStyle="italic" fontWeight={700}>{[[100, 70, 9], [108, 60, 12], [118, 47, 15]].map(([x, y, s], i) => <text key={i} className="ra-bob" style={{ animationDelay: `-${i * 0.9}s` }} x={x} y={y} fontSize={s}>z</text>)}</g> };
    case "shush": return { front: <g><ellipse cx={80} cy={113} rx={7.5} ry={5.5} fill={SIL} stroke={tc} strokeWidth={0.8} /><rect x={78.2} y={93} width={3.6} height={18} rx={1.8} fill={SIL} stroke={tc} strokeWidth={0.8} /></g> };
    case "axe": return { front: <g transform="translate(160 0) scale(-1 1)"><path d="M119 150L127 62" stroke="#2c2538" strokeWidth={3.4} strokeLinecap="round" /><path d="M121 60C133 54 143 63 141 78C135 74 129 74 124.5 78Z" fill="#c9cfe6" /><path className="ra-glint" style={d(4)} d="M128 60C135 59 139 64 139.5 70" stroke="#ffffff" strokeWidth={1} fill="none" /></g> };
    case "gun": return { front: <g transform="translate(0 14)"><path d="M106 96V66.5H111.4V79.5L114.6 81.5V91L111.6 97.5L106.6 104Z" fill={SIL} stroke={tc} strokeWidth={1} strokeLinejoin="round" />
      <path className="ra-smoke" style={d(5)} d="M108.7 64C106 58 111 54 108 48C106 44 110 40 108 35" stroke="#cfd6ff" strokeOpacity={0.4} strokeWidth={1.6} fill="none" strokeLinecap="round" /></g> };
    case "magnifier": return { front: <g><path d="M118.5 123.5L130 137" stroke="#3a2f2a" strokeWidth={4} strokeLinecap="round" /><circle cx={111} cy={115} r={10} fill="#dfe7ff" fillOpacity={0.12} stroke={tc} strokeWidth={2.2} />
      <path className="ra-glint" style={d(4)} d="M105 110.5C107 108 110 107.4 112.5 108" stroke="#ffffff" strokeWidth={1.4} fill="none" strokeLinecap="round" /></g> };
    case "keys": return { front: <g className="ra-sway" style={{ ...pivot(114, 108), ...d(5) }}><path d="M114 104V111" stroke={GOLD} strokeWidth={1} /><circle cx={114} cy={117} r={6} fill="none" stroke={GOLD} strokeWidth={1.4} />
      {[[-5, 1, 14], [0, 3, 15], [5, 1, 13]].map(([dx, dy, len], i) => <g key={i} transform={`translate(${114 + dx} ${121 + dy}) rotate(${dx * 2.2})`} fill="none" stroke={GOLD} strokeWidth={1.3}><circle cx={0} cy={2.2} r={2.2} /><path d={`M0 4.4V${len}M0 ${len - 3}H2.6M0 ${len - 0.6}H2.2`} /></g>)}</g> };
    case "lantern": return { front: <g><circle className="ra-glow" style={d(3)} cx={118} cy={128} r={20} fill={WARM} fillOpacity={0.18} /><path d="M118 108V113M112 113H124" stroke="#2b2440" strokeWidth={1.8} />
      <path d="M113 111C113 105 123 105 123 111" stroke="#2b2440" strokeWidth={1.4} fill="none" /><path d="M110 115H126L123 110.5H113Z" fill="#2b2440" />
      <rect x={111.5} y={115} width={13} height={17} rx={2} fill={WARM} fillOpacity={0.8} stroke="#2b2440" strokeWidth={1.4} /><g className="ra-flame" style={d(1)}><path d="M118 129C115.8 126.4 116.2 122.6 118 119C119.8 122.6 120.2 126.4 118 129Z" fill="#fff1c4" /></g>
      <path d="M114.6 115V132M121.4 115V132" stroke="#2b2440" strokeWidth={0.7} /><rect x={110} y={131.5} width={16} height={3.4} rx={1} fill="#2b2440" /></g> };
    case "watch": return { front: <g className="ra-swing" style={{ ...pivot(80, 117), ...d(3) }}><path d="M80 117V136" stroke={GOLD} strokeWidth={0.9} strokeDasharray="1.4 1" /><circle cx={80} cy={142} r={6.4} fill={GOLD} /><circle cx={80} cy={142} r={4.6} fill="#fff7e0" />
      <path d="M80 142V139M80 142L82.2 143.4" stroke="#3a2a10" strokeWidth={0.8} strokeLinecap="round" /></g> };
    case "vial": return { front: <g><circle className="ra-glow" style={d(3)} cx={116} cy={128} r={13} fill="#8dff9e" fillOpacity={0.16} /><path d="M113 112H119V117L123.5 125C125 128 123 132 119.5 132H112.5C109 132 107 128 108.5 125L113 117Z" fill="#dfe7ff" fillOpacity={0.15} stroke="#cfe0ff" strokeWidth={1} />
      <path d="M109.4 125.2H122.6C124 128 122.6 131 119.5 131H112.5C109.4 131 108 128 109.4 125.2Z" fill="#8dff9e" opacity={0.85} />{[0, 1, 2].map(i => <circle key={i} className="ra-rise" style={{ animationDuration: "2.6s", animationDelay: `-${i * 0.9}s` }} cx={113 + i * 3} cy={127} r={0.9} fill="#d9ffe0" />)}<rect x={112.2} y={109.5} width={7.6} height={3} rx={1} fill="#9a7a55" /></g> };
    case "match": return { front: <g><circle className="ra-glow" style={d(3)} cx={117} cy={95} r={18} fill="#ffb347" fillOpacity={0.2} /><path d="M110 142L116.4 104" stroke="#d9b48a" strokeWidth={2.4} strokeLinecap="round" /><circle cx={116.7} cy={102.5} r={2.2} fill="#7a2a1a" />
      <g className="ra-flame" style={d(1)}><path d="M117 100C112 96 113.5 89 117 83C120.5 89 122 96 117 100Z" fill="#ffb347" /><path d="M117 99C115 96.5 115.6 92.5 117 89.5C118.4 92.5 119 96.5 117 99Z" fill="#fff0b3" /></g></g> };
    case "cauldron": return { front: <g><ellipse className="ra-glow" style={d(3)} cx={80} cy={121} rx={34} ry={14} fill="#7dff9a" fillOpacity={0.2} /><path d="M52 150C48 132 55 122 80 122C105 122 112 132 108 150Z" fill="#05060f" stroke={tc} strokeWidth={0.9} />
      <ellipse cx={80} cy={122.5} rx={27} ry={5} fill="#7dff9a" opacity={0.8} />{[0, 1, 2, 3].map(i => <circle key={i} className="ra-rise" style={{ animationDuration: "3s", animationDelay: `-${i * 0.75}s` }} cx={68 + i * 8} cy={120} r={1.6 + (i % 2)} fill="#c8ffd3" />)}</g> };
    case "dice": return { front: <g>{[[108, 118, 0], [124, 126, 1]].map(([x, y, i]) => <g key={i} transform={`translate(${x} ${y})`}><g className="ra-tilt" style={{ animationDelay: `-${i * 1.3}s` }}>
      <rect x={-7} y={-7} width={14} height={14} rx={3} fill={PAPER} /><g fill="#1b1530">{(i ? [[-3.5, -3.5], [3.5, 3.5], [0, 0]] : [[-3.5, -3.5], [3.5, -3.5], [-3.5, 3.5], [3.5, 3.5]]).map(([a, b], j) => <circle key={j} cx={a} cy={b} r={1.3} />)}</g></g></g>)}</g> };
    case "gavel": return { front: <g className="ra-tap" style={{ ...pivot(118, 140), ...d(2) }}><path d="M118 140L106 106" stroke="#7a5a3a" strokeWidth={3} strokeLinecap="round" /><rect x={96} y={98} width={20} height={10} rx={2.5} transform="rotate(-19 106 103)" fill="#9a7348" stroke={GOLD} strokeWidth={0.8} /></g> };
    case "telescope": return { front: <g><path d="M98 120L131 77L137 82L104 125Z" fill={SIL} stroke={tc} strokeWidth={1} strokeLinejoin="round" /><path d="M128 74L139 83" stroke={tc} strokeWidth={3} strokeLinecap="round" />
      <circle className="ra-glint" style={d(4)} cx={134} cy={78} r={2.2} fill="#dfe7ff" /></g> };
    case "frame": return { front: <g transform="rotate(7 117 122)"><rect x={102} y={104} width={30} height={36} rx={1.5} fill="#dfe7ff" fillOpacity={0.08} stroke={GOLD} strokeWidth={2.6} />
      <circle cx={117} cy={117} r={4.5} fill={tc} opacity={0.75} /><path d="M108 136C109 128 113 125 117 125C121 125 125 128 126 136Z" fill={tc} opacity={0.75} /></g> };
    case "coffin": return { front: <g><path d="M112 150L106 124L114 110H130L138 124L132 150Z" fill="#0a0d26" stroke={tc} strokeWidth={1} /><path d="M122 118V140M116 125H128" stroke={tc} strokeWidth={1.2} opacity={0.8} /></g> };
    case "bow": return { back: <g><path d="M38 60C18 92 18 118 38 150" stroke="#c9a77a" strokeWidth={2.6} fill="none" strokeLinecap="round" /><path d="M38 60L38 150" stroke="#e6e9f5" strokeWidth={0.6} opacity={0.6} /></g> };
    case "heart": return { front: <g><path d="M104 64L128 80" stroke={GOLD} strokeWidth={1.2} /><path d="M126 78.6L130 81.4L125.6 81.8Z" fill={GOLD} /><g transform="translate(115 71)"><g className="ra-beat">
      <path d="M0 6C-7 1 -9 -4 -6 -6.6C-3.6 -8.6 -1 -7.4 0 -5.2C1 -7.4 3.6 -8.6 6 -6.6C9 -4 7 1 0 6Z" fill={tc} /></g></g></g> };
    case "medal": return { front: <g><path d="M60 124H68L66 132H62Z" fill={tc} /><circle className="ra-glint" style={d(4)} cx={64} cy={136} r={4} fill={GOLD} /><path d="M64 133.6L64.8 135.3L66.6 135.5L65.3 136.7L65.6 138.5L64 137.6L62.4 138.5L62.7 136.7L61.4 135.5L63.2 135.3Z" fill="#b98a2a" /></g> };
    case "envelope": return { front: <g transform="rotate(-8 120 124)"><g className="ra-bob" style={d(3)}><rect x={106} y={114} width={28} height={19} rx={1.5} fill={PAPER} /><path d="M106 114.5L120 125L134 114.5" stroke="#bdb29a" strokeWidth={1} fill="none" />
      <circle cx={120} cy={125.5} r={3.2} fill="#c8324a" /></g></g> };
    case "note": return { front: <g transform="rotate(9 118 122)"><rect x={107} y={108} width={20} height={26} rx={1} fill={PAPER} /><path d="M110.5 115H123.5M110.5 119.5H123.5M110.5 124H119" stroke="#9c927c" strokeWidth={1} /><path d="M110.5 128.5H118" stroke={tc} strokeWidth={1.4} /></g> };
    case "orb": return { front: <g><path d="M68 150L72 141H88L92 150Z" fill="#2a2140" /><circle className="ra-glow" style={d(3)} cx={80} cy={132} r={20} fill={tc} fillOpacity={0.2} /><circle cx={80} cy={132} r={12.5} fill={tc} fillOpacity={0.22} stroke={tc} strokeWidth={1.2} />
      <g className="ra-spin" style={{ animationDuration: "7s" }}><path d="M73 132C75 126 85 126 87 132C85 137 77 136 76 132C76 129 82 128 83 132" stroke="#ffffff" strokeOpacity={0.75} strokeWidth={1} fill="none" strokeLinecap="round" /></g></g> };
    case "podium": return { front: <g><path d="M80 124L86 106" stroke="#3a3550" strokeWidth={1.6} /><ellipse cx={87} cy={104} rx={2.6} ry={3.6} fill="#3a3550" stroke={tc} strokeWidth={0.6} />
      <path d="M46 150L52 123H108L114 150Z" fill="#0b0f2c" stroke={tc} strokeWidth={1} /><path d="M80 129.5L81.6 133.2L85.6 133.5L82.5 136L83.5 140L80 137.8L76.5 140L77.5 136L74.4 133.5L78.4 133.2Z" fill={GOLD} /></g> };
    case "bats": return { front: <g>{[[0, 0, 1], [-16, 10, 0.7], [-30, -4, 0.55]].map(([dx, dy, s], i) => <g key={i} className="ra-fly" style={{ animationDelay: `-${(i * 2.6 + r() * 2).toFixed(2)}s` }}>
      <g transform={`translate(${dx} ${30 + dy}) scale(${s})`}><g className="ra-flutter"><path d="M0 0C-3 -4 -7 -4 -10 -1C-7 -1 -6 1 -5 3C-3 1 -1 1 0 2C1 1 3 1 5 3C6 1 7 -1 10 -1C7 -4 3 -4 0 0Z" fill={SIL} /></g></g></g>)}</g> };
    case "broom": return { front: <g><path d="M112 64L122 140" stroke="#bfa27a" strokeWidth={2.6} strokeLinecap="round" /><path d="M113.5 136H130.5L137 150H107Z" fill="#a88a5c" /><path d="M115 140L112 150M121 140V150M127 140L131 150" stroke="#7d6640" strokeWidth={0.8} /></g> };
    case "thirdeye": return { front: <g className="ra-glow" style={d(4)}><path d="M73 74C76.5 70 83.5 70 87 74C83.5 78 76.5 78 73 74Z" fill="none" stroke={tc} strokeWidth={1.3} /><circle cx={80} cy={74} r={1.8} fill={tc} /></g> };
    case "sash": return { front: <path d="M50 124L58 121L110 150H97Z" fill={tc} opacity={0.8} /> };
    case "ghost": return { front: <g className="ra-bob" style={d(3)}><path d="M112 104C112 92 130 92 130 104V122L126.5 119L123 122L119.5 119L116 122L112 119Z" fill="#e6ecff" opacity={0.55} />
      <circle cx={118} cy={104} r={1.4} fill={SIL} /><circle cx={124} cy={104} r={1.4} fill={SIL} /></g> };
    case "mug": return { front: <g><path d="M108 120H124V136C124 139 122 141 119 141H113C110 141 108 139 108 136Z" fill={PAPER} /><path d="M124 124C129 124 129 133 124 133" stroke={PAPER} strokeWidth={2} fill="none" />
      {[0, 1].map(i => <path key={i} className="ra-smoke" style={{ animationDelay: `-${i * 2.4}s` }} d={`M${112 + i * 6} 117C${110 + i * 6} 112 ${115 + i * 6} 109 ${112 + i * 6} 104`} stroke="#e6ecff" strokeOpacity={0.5} strokeWidth={1.4} fill="none" strokeLinecap="round" />)}</g> };
    case "arrows": return { front: <g transform="translate(116 114)"><g className="ra-spin"><path d="M-9 -3A9.5 9.5 0 0 1 7 -6.5" stroke={tc} strokeWidth={2} fill="none" strokeLinecap="round" /><path d="M8.6 -10.4L8.4 -4.2L2.6 -6.4Z" fill={tc} />
      <path d="M9 3A9.5 9.5 0 0 1 -7 6.5" stroke={tc} strokeWidth={2} fill="none" strokeLinecap="round" /><path d="M-8.6 10.4L-8.4 4.2L-2.6 6.4Z" fill={tc} /></g></g> };
  }
}

/* ---------- the scenes ---------- */
function scene(sc: Scene, u: string, light: string, tc: string, r: () => number): { back: ReactNode; front?: ReactNode } {
  const d = (n: number): CSSProperties => ({ animationDelay: `-${(r() * n).toFixed(2)}s` });
  switch (sc) {
    case "street": {
      const wins: ReactNode[] = [];
      const blocks = [[96, 112, 62], [112, 132, 46], [132, 160, 70]];
      for (const [x0, x1, top] of blocks) for (let y = top + 6; y < 140; y += 10) for (let x = x0 + 3; x < x1 - 3; x += 7) {
        const v = r(); if (v < 0.42) wins.push(<rect key={`${x}-${y}`} className={v < 0.12 ? "ra-win" : undefined} style={v < 0.12 ? d(7) : undefined} x={x} y={y} width={3.4} height={4.6} fill={WARM} opacity={0.6} />);
      }
      const drops = Array.from({ length: 22 }, () => [r() * 175 - 5, r() * 150]);
      const rain = drops.map(([x, y], i) => <path key={i} d={`M${x.toFixed(1)} ${y.toFixed(1)}l-1.6 7`} />);
      return {
        back: <g><path d="M96 150V62H112V46H132V70H160V150Z" fill="#0b1236" />{wins}
          <path d="M20 150V38H22.6V150Z" fill="#0a0f2c" /><path d="M21.3 40C21 31 28 28 34 31" stroke="#0a0f2c" strokeWidth={2} fill="none" /><path d="M29.5 30H38.5L36 36.5H32Z" fill="#0a0f2c" />
          <g className="ra-flick" style={d(6)}><path d="M30 37H38L76 150H-8Z" fill={light} opacity={0.09} /><circle cx={34} cy={38} r={14} fill={light} opacity={0.22} /><circle cx={34} cy={37.5} r={2.6} fill="#fff6dc" /></g>
          <rect y={141} width={160} height={9} fill={light} opacity={0.05} /></g>,
        front: <g stroke="#c9d4ff" strokeOpacity={0.35} strokeWidth={0.8} strokeLinecap="round"><g className="ra-rain">{rain}<g transform="translate(0 -150)">{rain}</g></g></g>,
      };
    }
    case "blinds": {
      const slats = Array.from({ length: 10 }, (_, i) => <rect key={i} x={98} y={12 + i * 8.2} width={52} height={4.6} fill="#dfe7ff" opacity={0.4} />);
      const stripes = Array.from({ length: 6 }, (_, i) => <path key={i} d={`M${60 + i * 14} 0H${66 + i * 14}L${10 + i * 14} 150H${4 + i * 14}Z`} />);
      return {
        back: <g><rect x={96} y={10} width={56} height={86} fill="#1b2a66" /><g fill={WARM} opacity={0.7}>{[[104, 70], [112, 62], [126, 74], [140, 66], [146, 80], [118, 84]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={0.9} />)}</g>
          {slats}<rect x={96} y={10} width={56} height={86} fill="none" stroke="#060a20" strokeWidth={3} /><path d="M124 10V96" stroke="#060a20" strokeWidth={1.6} />
          <g fill={light} opacity={0.05}><g className="ra-sweep" style={d(10)}>{stripes}</g></g></g>,
      };
    }
    case "moon": return {
      back: <g><g fill="#ffffff">{Array.from({ length: 12 }, (_, i) => <circle key={i} className="ra-twinkle" style={d(3)} cx={r() * 160} cy={r() * 70} r={0.5 + r() * 0.5} />)}</g>
        <circle className="ra-glow" style={d(4)} cx={120} cy={40} r={42} fill={light} fillOpacity={0.13} /><circle cx={120} cy={40} r={22} fill="#eef2ff" />
        <g fill="#d9e0f6" opacity={0.55}><circle cx={128} cy={33} r={4.5} /><circle cx={131} cy={46} r={2.4} /><circle cx={113} cy={51} r={2.8} /></g>
        <g className="ra-drift" style={d(16)}><g fill="#34418a" opacity={0.6}><ellipse cx={100} cy={68} rx={22} ry={3.4} /><ellipse cx={112} cy={65} rx={11} ry={3} /><ellipse cx={40} cy={24} rx={16} ry={2.8} /></g></g>
        <path d="M0 150V112L14 104L28 112V100H34V94H38V100H42V112L56 106L66 112V150ZM118 150V108H124V100H128V108L140 102L152 110H160V150Z" fill="#0a1034" /></g>,
    };
    case "candles": {
      const cs = [[16, 28], [28, 18], [134, 22], [146, 32]];
      return {
        back: <g><path d="M52 150V58C52 34 108 34 108 58V150" fill="none" stroke={tc} strokeOpacity={0.12} strokeWidth={2} /></g>,
        front: <g>{cs.map(([x, h], i) => <g key={i}><circle className="ra-glow" style={d(3)} cx={x} cy={150 - h - 6} r={13} fill="#ffb04a" fillOpacity={0.22} /><rect x={x - 3.2} y={150 - h} width={6.4} height={h} rx={1} fill="#efe6d2" opacity={0.92} />
          <path d={`M${x} ${150 - h}V${150 - h - 2}`} stroke="#2a2030" strokeWidth={0.8} /><g transform={`translate(${x} ${150 - h - 2})`}><g className="ra-flame" style={d(1)}><path d="M0 0C-3 -3.6 -2 -8.6 0 -12C2 -8.6 3 -3.6 0 0Z" fill="#ffcf6b" /><path d="M0 -1C-1.4 -3 -1 -6 0 -8C1 -6 1.4 -3 0 -1Z" fill="#fff4c9" /></g></g></g>)}</g>,
      };
    }
    case "stage": return {
      back: <g><g className="ra-sway" style={{ ...pivot(80, 0), ...d(5) }}><path d="M70 0H90L126 150H34Z" fill={light} opacity={0.13} /></g><ellipse cx={80} cy={150} rx={50} ry={9} fill={light} opacity={0.12} />
        <g fill="#2a0f2e"><path d="M0 0H28C22 40 32 82 22 150H0Z" /><path d="M160 0H132C138 40 128 82 138 150H160Z" /></g><g stroke="#45184a" strokeWidth={1.2} fill="none"><path d="M9 4C6 50 14 100 8 150M18 4C14 50 22 100 16 150" /><path d="M151 4C154 50 146 100 152 150M142 4C146 50 138 100 144 150" /></g>
        <path d="M0 0H160V9C140 17 120 9 100 15C80 9 60 17 40 11C24 17 10 11 0 15Z" fill="#33123a" />
        <g fill={light}>{[[54, 40], [104, 30], [96, 70], [62, 86]].map(([x, y], i) => <circle key={i} className="ra-bob" style={d(3)} cx={x} cy={y} r={0.8} opacity={0.5} />)}</g></g>,
    };
    case "fog": return {
      back: <g><circle className="ra-glow" style={d(4)} cx={34} cy={30} r={22} fill={light} fillOpacity={0.14} /><circle cx={34} cy={30} r={9} fill="#dfe6ff" opacity={0.75} />
        <path d="M0 52C10 50 18 44 24 36M14 46C20 46 26 50 30 56M0 70C8 66 12 60 14 52" stroke="#0a0f2c" strokeWidth={2.4} fill="none" strokeLinecap="round" />
        <g fill="#0a0f2c"><path d="M6 150V124C6 114 24 114 24 124V150Z" /><path d="M136 150V110H140V118H148V122H140V150Z" /><path d="M146 150V130C146 124 158 124 158 130V150Z" /></g></g>,
      front: <g fill="#c8d2ff"><g className="ra-drift" style={d(16)}><ellipse cx={40} cy={142} rx={60} ry={9} opacity={0.1} /><ellipse cx={130} cy={138} rx={50} ry={7} opacity={0.09} /></g>
        <g className="ra-drift slow" style={d(26)}><ellipse cx={90} cy={148} rx={80} ry={8} opacity={0.12} /></g></g>,
    };
    case "fire": return {
      back: <g><g fill="#1a1030" opacity={0.6}><g className="ra-drift slow" style={d(20)}><ellipse cx={40} cy={18} rx={40} ry={9} /><ellipse cx={120} cy={26} rx={44} ry={8} /></g></g></g>,
      front: <g><g className="ra-flame" style={{ animationDuration: "1.3s", ...d(1) }}><path d="M0 150V138C8 128 12 134 18 126C24 134 28 120 36 128C42 136 48 124 56 132C62 140 68 132 74 138V150ZM86 150V136C92 128 98 136 104 126C110 132 116 122 124 130C130 136 136 124 144 132C150 138 154 128 160 134V150Z" fill="#ff7a3c" opacity={0.85} /></g>
        <path d="M0 150V144C10 138 20 144 30 140C40 146 50 140 60 144V150ZM96 150V144C108 140 118 146 130 141C140 146 150 140 160 144V150Z" fill="#ffd27a" opacity={0.7} />
        <g fill="#ffb36b">{Array.from({ length: 9 }, (_, i) => <circle key={i} className="ra-rise" style={{ animationDuration: `${3 + r() * 2}s`, ...d(5) }} cx={r() * 160} cy={140 - r() * 20} r={0.6 + r() * 0.8} />)}</g></g>,
    };
    case "clinic": return {
      back: <g><g stroke="#ffffff" strokeOpacity={0.035}>{Array.from({ length: 15 }, (_, i) => <path key={"v" + i} d={`M${i * 11} 0V150`} />)}{Array.from({ length: 14 }, (_, i) => <path key={"h" + i} d={`M0 ${i * 11}H160`} />)}</g>
        <g className="ra-sway" style={{ ...pivot(80, 0), ...d(5) }}><path d="M80 0V16" stroke="#0a0f2c" strokeWidth={1.2} /><path d="M64 28L96 28L130 150H30Z" fill={light} opacity={0.1} /><path d="M69 18H91L97 28H63Z" fill="#0a0f2c" /><ellipse cx={80} cy={28.5} rx={14} ry={2} fill="#f4fff9" opacity={0.85} /></g></g>,
    };
  }
}

/** One figure (two for the Twins), with its rim light, details and props. */
function Figure({ a, tc, rim, r }: { a: Art; tc: string; rim: number[][]; r: () => number }) {
  const fig = a.fig || "bust"; const hat = a.hat ? HATS[a.hat] : HATS.short;
  const eyePos: [number, number][] = fig === "wolf" ? [[72, 91], [88, 91]] : [[74, 90], [86, 90]];
  const xs = (a.x || []).map(k => extra(k, tc, "", r, eyePos));
  let shape: ReactNode;
  if (fig === "wolf") {
    shape = <><path d={BODY} /><path d="M56 124L62 115L66 124L72 115L78 124L84 115L90 124L96 115L102 124L104 128H56Z" /><path d="M80 129L74 123L71 113L62 109L51 113L57 103L48 98L57 92L56 78L52 56L68 71L80 69L92 71L108 56L104 78L103 92L112 98L103 103L109 113L98 109L89 113L86 123Z" /></>;
  } else if (fig === "sheep") {
    shape = <>{[[42, 140, 16], [60, 132, 14], [80, 130, 15], [100, 132, 14], [118, 140, 16], [30, 150, 12], [130, 150, 12]].map(([x, y, rr], i) => <circle key={i} cx={x} cy={y} r={rr} />)}
      {[[68, 80, 9], [80, 74, 10], [92, 80, 9], [66, 92, 8], [94, 92, 8], [80, 86, 10]].map(([x, y, rr], i) => <circle key={"h" + i} cx={x} cy={y} r={rr} />)}
      <ellipse cx={80} cy={100} rx={9.5} ry={13} /><ellipse cx={63} cy={96} rx={7} ry={3} transform="rotate(25 63 96)" /><ellipse cx={97} cy={96} rx={7} ry={3} transform="rotate(-25 97 96)" /></>;
  } else {
    const w = fig === "broad" ? 1.12 : fig === "slim" ? 0.9 : 1;
    shape = <><g transform={w !== 1 ? `translate(80 0) scale(${w} 1) translate(-80 0)` : undefined}><path d={BODY} /></g><path d={NECK} /><ellipse cx={80} cy={88} rx={15.5} ry={19} />
      <ellipse cx={64.5} cy={90} rx={3} ry={5.5} /><ellipse cx={95.5} cy={90} rx={3} ry={5.5} />{hat.sil && <path d={hat.sil} />}</>;
  }
  const human = fig !== "wolf" && fig !== "sheep";
  return (<>
    {xs.map((x, i) => x.back && <g key={"b" + i}>{x.back}</g>)}
    {rim.map(([dx, dy], i) => <g key={"r" + i} transform={`translate(${dx} ${dy})`} fill={tc} opacity={0.95}>{shape}</g>)}
    <g fill={SIL}>{shape}</g>
    {human && <g>
      <path d="M72.5 116.5L80 133L87.5 116.5L84.6 116.2L80 125L75.4 116.2Z" fill={DETAIL} />
      <path d="M72.5 116.5L64 135L74 132L80 150M87.5 116.5L96 135L86 132L80 150" stroke={DETAIL} strokeWidth={1} fill="none" />
      {hat.band && <path d={hat.band} fill={DETAIL} stroke={DETAIL} strokeWidth={0.6} />}
      {(a.hat === "hood" || a.hat === "peak") && <ellipse cx={80} cy={92} rx={11.5} ry={14.5} fill="#000207" stroke={tc} strokeOpacity={0.25} strokeWidth={0.8} />}
      {a.hat === "execution" && <><path d="M70 88C72 85 76 85 78 88C76 90 72 90 70 88ZM82 88C84 85 88 85 90 88C88 90 84 90 82 88Z" fill="#000" /></>}
      {hat.gold && <path d={hat.gold} fill={a.hat === "tricorn" ? "none" : GOLD} stroke={GOLD} strokeWidth={a.hat === "tricorn" ? 1 : 0.4} />}
      {a.hat === "jester" && <g fill={GOLD}>{[[40, 72], [88, 46], [120, 72]].map(([x, y], i) => <g key={i} transform={`translate(${x} ${y})`}><g className="ra-sway" style={{ ...pivot(0, -3), animationDuration: "1.4s", animationDelay: `-${i * 0.4}s` }}><circle cx={0} cy={0} r={3.2} /></g></g>)}</g>}
    </g>}
    {fig === "sheep" && <g fill="#e9eefc"><circle cx={76} cy={98} r={1.2} /><circle cx={84} cy={98} r={1.2} /></g>}
    {fig === "wolf" && <g><path d="M57 62L66 73L60 76ZM103 62L94 73L100 76Z" fill={DETAIL} /><path d="M76 104L80 112L84 104" stroke={tc} strokeOpacity={0.35} strokeWidth={0.8} fill="none" /><ellipse cx={80} cy={124} rx={3.2} ry={2.2} fill="#000" stroke={tc} strokeOpacity={0.4} strokeWidth={0.6} /></g>}
    {xs.map((x, i) => x.front && <g key={"f" + i}>{x.front}</g>)}
  </>);
}

/** Is this element on screen? Animations and videos only run while it is. */
function useOnScreen<T extends Element>(off?: boolean) {
  const ref = useRef<T>(null); const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current; if (off || !el) return;
    if (typeof IntersectionObserver === "undefined") { setOn(true); return; }
    const io = new IntersectionObserver(es => setOn(es.some(e => e.isIntersecting)), { rootMargin: "60px" }); io.observe(el); return () => io.disconnect();
  }, [off]);
  return [ref, on] as const;
}

export interface ArtProps { id: string; team: string; icon: string; name: string; src?: string | null; still?: boolean; className?: string; banner?: boolean }

/** The picture for a role: the Game Master's own picture or video when there is one, otherwise our illustration. */
export function RoleArt({ id, team, icon, name, src, still, className, banner }: ArtProps) {
  const [ref, on] = useOnScreen<HTMLDivElement>(still);
  const vid = useRef<HTMLVideoElement>(null);
  useEffect(() => { const v = vid.current; if (!v) return; if (on) { const p = v.play(); if (p) p.catch(() => { /* autoplay refused: the first frame stays */ }); } else v.pause(); }, [on]);
  const cls = `ra-box${on && !still ? " play" : ""}${className ? " " + className : ""}`;
  if (typeof src === "string" && src) return (
    <div ref={ref} className={cls}>
      {/\.(webm|mp4)$/i.test(src) ? <video ref={vid} src={src} muted loop playsInline preload="metadata" aria-label={`${name} — picture`} /> : <img className="ra-photo" src={src} alt={`${name} — picture`} loading="lazy" decoding="async" />}
    </div>
  );
  return <div ref={ref} className={cls}><Illustration id={id} team={team} icon={icon} name={name} banner={banner} /></div>;
}

function Illustration({ id, team, icon, name, banner }: { id: string; team: string; icon: string; name: string; banner?: boolean }) {
  const u = "ra" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const a = artFor(id, team); const tc = TC[team] || TC.neutral; const S = SC[a.sc]; const r = seeded(id);
  const sc = scene(a.sc, u, S.light, tc, r);
  const glyph = (Object.prototype.hasOwnProperty.call(ICONS, icon) && ICONS[icon]) || ICONS.star;
  const figs = a.fig === "twins" ? [[-30, 0.98], [30, 0.98]] : [[0, 1.22]]; // the figure fills the frame like a portrait
  const flick: CSSProperties = { animationDelay: `-${(r() * 6).toFixed(2)}s`, color: tc };
  return (
    <svg className="ra" viewBox={banner ? "0 3 160 128" : "0 0 160 150"} preserveAspectRatio="xMidYMid slice" role="img" aria-label={`${name} — illustration`}>
      <defs>
        <linearGradient id={u + "s"} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0a1033" /><stop offset="1" stopColor="#172361" /></linearGradient>
        <radialGradient id={u + "g"} gradientUnits="userSpaceOnUse" cx={S.lx} cy={S.ly} r={120}><stop offset="0" stopColor={S.light} stopOpacity={0.42} /><stop offset="1" stopColor={S.light} stopOpacity={0} /></radialGradient>
        <radialGradient id={u + "v"} cx="0.5" cy="0.45" r="0.75"><stop offset="0.62" stopColor="#000" stopOpacity={0} /><stop offset="1" stopColor="#000" stopOpacity={0.5} /></radialGradient>
      </defs>
      <rect width={160} height={150} fill={`url(#${u}s)`} />
      <rect width={160} height={150} fill={tc} opacity={0.06} />
      <rect width={160} height={150} fill={`url(#${u}g)`} />
      {sc.back}
      <g transform={`translate(${S.sign[0]} ${S.sign[1]}) scale(1.3)`}>
        <rect x={-3.5} y={-3.5} width={31} height={31} rx={7} fill="#060a20" fillOpacity={0.6} stroke={tc} strokeOpacity={0.3} strokeWidth={0.7} />
        <g className="ra-flick" style={flick} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <g stroke={tc} strokeWidth={4.2} strokeOpacity={0.22} dangerouslySetInnerHTML={{ __html: glyph }} />
          <g stroke={tc} strokeWidth={1.7} dangerouslySetInnerHTML={{ __html: glyph }} />
          <g stroke="#ffffff" strokeOpacity={0.65} strokeWidth={0.55} dangerouslySetInnerHTML={{ __html: glyph }} />
        </g>
      </g>
      {figs.map(([dx, s], i) => (
        <g key={i} transform={`translate(${80 + dx} 150) scale(${s}) translate(-80 -150)`}>
          <Figure a={a} tc={tc} rim={S.rim} r={seeded(id + i)} />
        </g>
      ))}
      {sc.front}
      <rect width={160} height={150} fill={`url(#${u}v)`} />
    </svg>
  );
}
