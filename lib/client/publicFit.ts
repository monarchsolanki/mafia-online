import E from "@/lib/engine/engine";
import type { ReplayStep } from "@/lib/engine/engine";

// The server measures the whole UTF-8 JSON payload, including any omission flags.
export const PUBLIC_VIEW_LIMIT = 80_000;
const encoder = new TextEncoder();

export function jsonBytes(x: unknown): number {
  return encoder.encode(JSON.stringify(x)).byteLength;
}

/** Shrink only the copy sent to the room. The host may still be displaying the full steps. */
export function fitPublicView<T extends object>(pv: T & { result?: any }, limit = PUBLIC_VIEW_LIMIT): T {
  // Live games have no optional end-of-game data. Leave those checks to the room.
  if (!pv.result || jsonBytes(pv) <= limit) return pv;

  const result = { ...pv.result };
  const view = { ...pv, result };
  const steps: ReplayStep[] | undefined = result.replay;
  if (steps?.length) {
    const replay = steps.map(step => {
      if (!step.lines.some(line => line.detail)) return step;
      result.replayShort = true;
      return { ...step, lines: step.lines.filter(line => !line.detail) };
    });
    result.replay = replay;
    if (jsonBytes(view) <= limit) return view;

    const longest = replay.map((step, i) => i).filter(i => replay[i].lines.length > 8)
      .sort((a, b) => replay[b].lines.length - replay[a].lines.length);
    if (longest.length) {
      result.replayShort = true;
      // Only the arrays change here. Measure each once instead of encoding the entire game per step.
      let size = jsonBytes(view);
      for (const i of longest) {
        const step = replay[i];
        const lines = step.lines.slice(0, 8);
        replay[i] = { ...step, lines };
        size -= jsonBytes(step.lines) - jsonBytes(lines);
        if (size <= limit) return view;
      }
    }
  }

  // A partial matrix can misrepresent votes and hit rates. Keep it whole or omit it.
  if (result.matrix) {
    delete result.matrix;
    result.matrixOmitted = true;
    if (jsonBytes(view) <= limit) return view;
  }
  if (steps) {
    delete result.replay;
    if (steps.length) result.replayShort = true;
    if (jsonBytes(view) <= limit) return view;
  }
  // The night of the game outlasts the replay: first a compact scene if it's smaller, and only after the story, none.
  if (result.scene && !result.scene.compact) {
    const small = E.compactScene(result.scene);
    if (jsonBytes(small) < jsonBytes(result.scene)) {
      result.scene = small;
      if (jsonBytes(view) <= limit) return view;
    }
  }
  // Even without a replay, a very long story can exceed the remaining space.
  if (result.story) {
    delete result.story;
    if (jsonBytes(view) <= limit) return view;
  }
  if (result.scene) {
    result.scene = null;
    if (jsonBytes(view) <= limit) return view;
  }
  throw new RangeError("The results are too big to send to the phones and TV.");
}
