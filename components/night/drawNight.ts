import type { NightScene, Role } from "@/lib/engine/engine";
import { frameAt, nightMs, ring } from "@/lib/client/nightPlayback";
import { ICONS } from "@/lib/client/icons";

const gold = "#ffda92", ice = "#95d9ff", mint = "#7af1cb", rose = "#ff869c", ink = "#fff6ef";
const icons: Record<string, string> = {
  factionKill: "knife", kill: "dagger", duel: "bow", bite: "fang", rampage: "wolf", ignite: "flame",
  douse: "vial", poison: "vial", control: "cauldron", roleblock: "ban", transport: "swap", guard: "shield",
  heal: "cross", shield: "shield", jail: "lock", vest: "vest", alert: "gun", revive: "ankh", lovers: "heart",
  recruit: "hood", track: "footprints", watch: "eye", count: "telescope", ambush: "crosshair",
  frame: "frame", disguise: "mask", clean: "broom", blackmail: "envelope", silence: "mute", hypnotize: "spiral",
  checkGun: "gun", checkKiller: "dagger", neighbours: "ear", autopsy: "coffin", tip: "note", awaken: "sun",
  spy: "ear", psychic: "orb", medium: "candle", seekMafia: "fedora", oracle: "eye3", remember: "book",
};
export const roleOf = (roles: Record<string, Role>, id: string) => Object.hasOwn(roles, id) ? roles[id] : undefined;
export type Pictures = Map<string, HTMLImageElement>;
type Point = { x: number; y: number };

// Rasterize the app's own artwork once per role, rather than parsing SVG on every frame.
export function loadPictures(container: HTMLElement, scene: NightScene, redraw: () => void) {
  const pictures: Pictures = new Map();
  const load = (id: string, xml: string) => {
    const image = new Image();
    image.onload = () => { pictures.set(id, image); redraw(); };
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
  };
  container.querySelectorAll<SVGSVGElement>("[data-role] svg.ra").forEach(svg => {
    const id = svg.closest<HTMLElement>("[data-role]")!.dataset.role!;
    const copy = svg.cloneNode(true) as SVGElement;
    copy.setAttribute("width", "320"); copy.setAttribute("height", "300");
    load(id, new XMLSerializer().serializeToString(copy));
  });
  const symbols = new Set(["moon", "sun", "skull", "shield", "ban", "search"]);
  for (const b of scene.beats) symbols.add(icons[b.kind] || "search");
  for (const symbol of symbols) {
    load("#" + symbol, '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + ICONS[symbol] + '</svg>');
  }
  return pictures;
}

// The same timeline and painting routine drive a portrait phone and a wide TV.
export function drawNight(ctx: CanvasRenderingContext2D, scene: NightScene, pictures: Pictures,
  library: Record<string, Role>, elapsed: number, reduced: boolean, family: string, wide: boolean) {
  const w = wide ? 1760 : 720, h = wide ? 840 : 1080;
  const { beat, index, dead, progress, dawn, victim, caption, announcement } = frameAt(scene, elapsed, reduced);
  const { distance, radius, points } = ring(scene.seats.length);
  const positions = new Map(scene.seats.map((s, i) => [s.id, points[i]]));
  const seat = (id: string) => scene.seats.find(s => s.id === id);
  const effects = new Map(beat?.effects.map(e => [e.id, e.outcome]));
  const stopped = beat?.effects[0]?.outcome === "blocked" || beat?.effects[0]?.outcome === "failed";
  const action = beat ? icons[beat.kind] || "search" : dawn ? "sun" : "moon";
  const tint = stopped ? rose : !beat ? gold : ["heal", "guard", "shield", "revive"].includes(beat.kind) ? mint :
    ["kill", "factionKill", "rampage", "ignite", "bite", "ambush"].includes(beat.kind) ? rose : ice;
  const time = reduced ? 0 : elapsed / 1000;
  const arrived = !!beat && progress >= 0.62;

  function disc(x: number, y: number, r: number, color: string, stroke = 0) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    if (stroke) { ctx.strokeStyle = color; ctx.lineWidth = stroke; ctx.stroke(); }
    else { ctx.fillStyle = color; ctx.fill(); }
  }
  function text(str: string, x: number, y: number, size: number, max: number, color = ink, weight = 700) {
    ctx.font = weight + " " + size + "px " + family;
    ctx.fillStyle = color;
    ctx.fillText(str, x, y, max);
  }
  function symbol(key: string, x: number, y: number, r: number, color: string) {
    disc(x, y, r, "#121631");
    disc(x, y, r, color, 3);
    const glyph = pictures.get("#" + key);
    if (glyph) ctx.drawImage(glyph, x - r * .65, y - r * .65, r * 1.3, r * 1.3);
  }
  function portrait(id: string, p: Point, r: number, border: string) {
    const player = seat(id);
    if (!player) return;
    const picture = pictures.get(player.roleId);
    ctx.save();
    disc(p.x, p.y, r, "#252944");
    ctx.clip();
    if (picture) {
      if (dead.has(id)) ctx.filter = "grayscale(1)";
      ctx.drawImage(picture, p.x - r, p.y - r, r * 2, r * 2);
    } else text("?", p.x, p.y, r, r);
    if (dead.has(id)) disc(p.x, p.y, r, "#10122699");
    ctx.restore();
    disc(p.x, p.y, r, border, border === "#7e84ad" ? 2 : 4);
  }

  ctx.save();
  ctx.scale(ctx.canvas.width / w, ctx.canvas.height / h);
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#0b1032"); sky.addColorStop(.6, "#202458"); sky.addColorStop(1, "#141433");
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  if (!beat && !dawn) {
    ctx.fillStyle = "#41457e";
    ctx.globalAlpha = .65 * (1 - progress);
    ctx.fillRect(0, 0, w, h);
  } else if (dawn) {
    ctx.globalAlpha = Math.min(1, progress * 3);
    const light = ctx.createLinearGradient(0, 0, 0, h);
    light.addColorStop(0, "#201739"); light.addColorStop(.68, "#7c3855"); light.addColorStop(1, "#422039");
    ctx.fillStyle = light; ctx.fillRect(0, 0, w, h);
  }
  for (let i = 1; i < 128; i++) {
    ctx.globalAlpha = .36 + .28 * Math.sin(i + time * 1.6);
    disc(i * 397 % w, i * i * 79 % h, i % 5 ? 1 : 2, "#f7dcff");
  }
  ctx.globalAlpha = 1;

  ctx.save();
  ctx.translate(wide ? 442 : 360, wide ? 420 : 426);
  if (wide) ctx.scale(1.13, 1.13);
  disc(0, 0, distance, "#080e2999");
  for (const r of [distance, distance - radius - 21, distance - radius - 29]) disc(0, 0, r, "#d3c8fa45", 1.7);
  for (let i = 0; i < 60; i++) {
    const a = Math.PI * i / 30, r = distance - radius - 25;
    disc(Math.sin(a) * r, Math.cos(a) * r, i % 5 ? 1.1 : 3, "#f4d7a090");
  }
  if (victim) {
    portrait(victim, { x: 0, y: -36 }, 81, rose);
    symbol("skull", 0, 50, 24, rose);
    text(seat(victim)?.name || "", 0, 112, 39, 292);
  } else if (!beat) {
    symbol(action, 0, -38, 44, gold);
    text(dawn ? "Dawn" : "Night " + scene.night, 0, 56, 55, 300);
  }

  // A curved route for each actor and target. A blocked action fades halfway.
  function route(a: Point, b: Point) {
    const t = Math.min(1, progress / .62) * (stopped ? .5 : 1);
    const x = (a.x + b.x) * .31 + (b.y - a.y) * .09;
    const y = (a.y + b.y) * .31 - (b.x - a.x) * .09;
    const at = (u: number, v: number, c: number) => (1 - t) ** 2 * u + 2 * (1 - t) * t * c + t * t * v;
    const px = at(a.x, b.x, x), py = at(a.y, b.y, y);
    ctx.save();
    if (stopped && !reduced) ctx.globalAlpha = Math.max(0, 1 - Math.max(0, progress - .65) * 3);
    ctx.beginPath(); ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(a.x + t * (x - a.x), a.y + t * (y - a.y), px, py);
    ctx.lineCap = "round"; ctx.strokeStyle = tint; ctx.lineWidth = 5;
    ctx.shadowBlur = 16; ctx.shadowColor = tint;
    if (stopped) ctx.setLineDash([12, 12]);
    ctx.stroke(); ctx.restore();
    if (t < .5) symbol(action, px, py, 21, tint);
    else if (!stopped || !arrived) symbol(action, atMid(a.x, b.x, x), atMid(a.y, b.y, y), 21, tint);
  }
  function atMid(u: number, v: number, c: number) { return (u + 2 * c + v) / 4; }
  if (beat) {
    const destinations = beat.to.length ? beat.to : beat.effects.map(e => e.id).filter(id => !beat.from.includes(id));
    if (!destinations.length) symbol(stopped ? "ban" : action, 0, 0, 46, tint);
    for (const source of beat.from) for (const target of destinations) {
      const a = positions.get(source), b = positions.get(target);
      if (a && b) route(a, b);
    }
    if (arrived) {
      // Show the result separately from the action. A kill aimed at someone
      // who survived must read differently from a successful kill.
      const saved = beat.effects.find(e => e.outcome === "saved");
      const killed = beat.effects.find(e => e.outcome === "died");
      if (stopped || saved || killed) {
        const color = saved ? mint : rose;
        const mark = stopped ? "ban" : saved ? "shield" : "skull";
        const label = stopped ? (beat.effects[0].outcome === "blocked" ? "Blocked" : "Failed") : saved ? "Saved" : "Died";
        const focus = stopped ? beat.from[0] : (saved || killed)!.id;
        ctx.save();
        ctx.globalAlpha = Math.min(1, (progress - .62) * 12);
        disc(0, 0, 138, "#090f30ee");
        disc(0, 0, 138, color + "77", 2);
        symbol(mark, 0, -64, 36, color);
        text(label, 0, 17, 46, 240, color);
        text(seat(focus)?.name || "", 0, 76, 32, 206);
        ctx.restore();
      }
    }
  }

  scene.seats.forEach((s, i) => {
    const p = points[i], actor = beat?.from.includes(s.id), effect = effects.get(s.id);
    const color = actor ? gold : effect || beat?.to.includes(s.id) ? tint : "#7e84ad";
    if (actor || effect || beat?.to.includes(s.id)) {
      disc(p.x, p.y, radius + 7 + Math.sin(time * 4) * 2, color + "87", 3);
    }
    portrait(s.id, p, radius, color);
    const label = scene.seats.length > 20 ? String(i + 1) : s.short;
    const labelW = Math.min(145, radius * 2.65);
    ctx.font = "650 " + Math.min(28, radius * .7) + "px " + family;
    const actual = Math.min(labelW, ctx.measureText(label).width + 12);
    const labelY = p.y + radius;
    ctx.fillStyle = "#0a102e";
    ctx.beginPath(); ctx.roundRect(p.x - actual / 2, labelY - 14, actual, 28, 9); ctx.fill();
    text(label, p.x, labelY, Math.min(28, radius * .7), labelW - 8, actor ? gold : ink, 650);
    if (dead.has(s.id)) symbol("skull", p.x, p.y - 3, radius * .59, rose);
    else if (arrived && effect === "saved") symbol("shield", p.x, p.y - 4, radius * .76, mint);
    else if (arrived && stopped && actor) symbol("ban", p.x, p.y - 4, radius * .65, rose);
  });
  ctx.restore();

  const cx = wide ? 1290 : 360;
  const title = wide && dawn ? "Dawn" : "Night " + scene.night;
  text(title, wide ? cx : 132, wide ? 104 : 54, wide ? 82 : 46, wide ? 740 : 206);
  const actor = beat && seat(beat.from[0]);
  const role = actor && roleOf(library, actor.roleId)?.name;
  const count = beat ? (index + 1) + " / " + scene.beats.length : dawn ? "Dawn" : "Night of the game";
  if (wide) {
    const ids = beat ? [...new Set([beat.from[0], ...beat.to])].slice(0, 3) : [];
    if (!ids.length) symbol(action, cx, 310, 82, gold);
    ids.forEach((id, i) => {
      const x = cx + (i - (ids.length - 1) / 2) * 240;
      portrait(id, { x, y: 285 }, 84, i ? tint : gold);
      text(seat(id)?.name || "", x, 407, 32, 220);
      if (i) symbol(action, x - 120, 285, 27, tint);
    });
    text(beat ? count + (role ? "   ·   " + role : "") : "Night of the game", cx, 493, 32, 710, tint);
  } else {
    text(count, 536, 54, 30, 290, gold, 580);
    if (beat) {
      symbol(action, cx, 821, 29, tint);
      if (role) text(role, cx, 884, 30, 640, tint);
    }
  }
  // Break long captions at word boundaries and keep the entire text in frame.
  let size = wide ? 60 : 43;
  const width = wide ? 760 : 660;
  let lines: string[];
  do {
    ctx.font = "700 " + size + "px " + family;
    lines = [""];
    for (const word of caption.split(" ")) {
      const last = lines.length - 1, candidate = (lines[last] + " " + word).trim();
      if (lines[last] && ctx.measureText(candidate).width > width) lines.push(word);
      else lines[last] = candidate;
    }
    if (lines.length * size * 1.1 <= (wide ? 213 : 135)) break;
    size -= 2;
  } while (size >= 18);
  lines.forEach((line, i) => text(line, cx, (wide ? 630 : beat ? 973 : 917) + (i - (lines.length - 1) / 2) * size * 1.1, size, width));
  const bar = wide ? 740 : 636;
  ctx.fillStyle = "#ffffff38"; ctx.fillRect(cx - bar / 2, h - 39, bar, 5);
  ctx.fillStyle = tint;
  ctx.fillRect(cx - bar / 2, h - 39, bar * Math.min(1, reduced ? (index + 2) / (scene.beats.length + 2) : elapsed / nightMs(scene)), 5);
  ctx.restore();
  return announcement;
}
