import type { NightScene } from "@/lib/engine/engine";

export function captionFor(scene: NightScene, template: string, hideNames = false) {
  return template.replace(/\{([^{}]+)\}/g, (_, id) => {
    const index = scene.seats.findIndex(seat => seat.id === id);
    if (index < 0) return "someone";
    return hideNames ? "Seat " + (index + 1) : scene.seats[index].name;
  });
}

const OPEN = 3000;
export function nightMs(scene: NightScene) {
  return Math.max(20_000, Math.min(40_000, OPEN + scene.beats.length * 3000 + 5000 + scene.dawn.length * 1200));
}

// A counter-kill belongs to the guard/alert in the report, but the visitor's
// action may be later in the animation. Move only the visual effect, never
// the action itself. A successful revival starts a new life.
function playbackBeats({ beats }: NightScene) {
  const lastAction = new Map<string, number>();
  const result = beats.slice();
  for (let i = beats.length - 1; i >= 0; i--) {
    const beat = beats[i];
    for (const effect of beat.effects) {
      const { id, outcome } = effect;
      if (beat.kind === "revive" && outcome === "done") lastAction.delete(id);
      const later = lastAction.get(id);
      if (outcome !== "died" || later === undefined) continue;
      result[i] = { ...result[i], effects: result[i].effects.filter(e => e !== effect) };
      const target = result[later];
      if (!target.effects.some(e => e.id === id && e.outcome === "died")) {
        result[later] = { ...target, effects: [...target.effects, effect] };
      }
    }
    for (const id of beat.from) if (!lastAction.has(id)) lastAction.set(id, i);
  }
  return result;
}

// The same position always produces the same frame, even after a seek or resume.
export function frameAt(scene: NightScene, elapsed: number, reduced = false, hideNames = false) {
  const length = nightMs(scene);
  const time = Math.min(length, Math.max(0, elapsed));
  const dawnAt = scene.beats.length ? length - Math.min(12_000, 5000 + scene.dawn.length * 1200) : OPEN;
  const step = scene.beats.length ? (time - OPEN) / (dawnAt - OPEN) * scene.beats.length : 0;
  const dawn = time >= dawnAt;
  const index = dawn ? scene.beats.length : time < OPEN ? -1 : Math.floor(step);
  const beats = playbackBeats(scene);
  const beat = beats[index];
  const progress = reduced ? 1 : beat ? step - index : dawn ? (time - dawnAt) / (length - dawnAt) : time / OPEN;
  const dead = new Set(scene.seats.filter(s => !s.alive).map(s => s.id));
  for (let i = 0; i < index + (beat && progress >= 0.62 ? 1 : 0); i++) {
    const action = beats[i];
    for (const effect of action.effects) {
      if (effect.outcome === "died") dead.add(effect.id);
      if (action.kind === "revive" && effect.outcome === "done") dead.delete(effect.id);
    }
  }
  let text = beat?.caption ?? "The town falls asleep.";
  let victim: string | undefined;
  if (dawn) {
    scene.dawn.forEach(d => dead.add(d.id));
    const at = Math.min(scene.dawn.length - 1, Math.floor((time - dawnAt) / (length - dawnAt) * scene.dawn.length));
    victim = scene.dawn[at]?.id;
    text = scene.dawn[at]?.caption ?? "Everyone survived.";
  }
  // Announce the shields and skulls as part of the line, once per beat.
  const caption = captionFor(scene, text, hideNames);
  const outcomes = beat?.effects.flatMap(e => {
    if (e.outcome !== "saved" && e.outcome !== "died") return [];
    return [captionFor(scene, "{" + e.id + "}", hideNames) + (e.outcome === "saved" ? " was saved." : " died.")];
  });
  const announcement = outcomes?.length ? caption + ". " + outcomes.join(" ") : caption;
  return { index, beat, progress, dawn, victim, dead, caption, announcement };
}

// Local coordinates around the centre of a 720-unit table.
export function ring(count: number) {
  const distance = count <= 10 ? 268 : 294;
  const radius = Math.min(64, Math.floor(distance * Math.sin(Math.PI / Math.max(2, count)) * 0.72));
  const points = Array.from({ length: count }, (_, i) => {
    const angle = i * 2 * Math.PI / count;
    return { x: Math.sin(angle) * distance, y: -Math.cos(angle) * distance };
  });
  return { distance, radius, points };
}
