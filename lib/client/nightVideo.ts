import type { GameStory, NightScene } from "@/lib/engine/engine";
import { captionFor } from "./nightPlayback";

// The renderer uses names in portraits, outcomes and captions. Give it a
// separate set of seats so even the first recorded frame has the right labels.
export function sceneForFile(scene: NightScene, hideNames: boolean): NightScene {
  if (!hideNames) return scene;
  return { ...scene, seats: scene.seats.map((s, i) => ({
    id: s.id, alive: s.alive, roleId: s.roleId, name: "Seat " + (i + 1), short: String(i + 1),
  })) };
}

// The whole-game story may be absent or contain unrelated awards and free
// text. Both versions of the picture use only the selected night's ID slots.
export function fallbackStory(scene: NightScene, _story: GameStory | null | undefined, hideNames: boolean): GameStory {
  const line = (caption: string) => captionFor(scene, caption, hideNames) + ".";
  const saved = new Set(scene.beats.flatMap(b => b.effects.filter(e => e.outcome === "saved").map(e => e.id)));
  // A guard can stop one attack while another still kills the same player.
  for (const death of scene.dawn) saved.delete(death.id);
  // The story renderer drops a whole chapter if it overflows. On a busy
  // night, group the names rather than spending two lines per death.
  const compact = scene.dawn.length * 2 + saved.size > 14;
  const list = (ids: string[]) => [ids.map(id => captionFor(scene, "{" + id + "}", hideNames)).join(", ")];
  const chapters: GameStory["chapters"] = [];
  if (!scene.dawn.length) chapters.push({ label: "At dawn", lines: ["Everyone survived."] });
  else if (compact) chapters.push({ label: "Died", lines: list(scene.dawn.map(d => d.id)) });
  else chapters.push({ label: "At dawn", lines: scene.dawn.map(d => line(d.caption)) });
  if (saved.size) chapters.push({ label: "Saved", lines: compact ? list([...saved]) : [...saved].map(id => line("{" + id + "} was saved")) });
  return {
    headline: "Night " + scene.night, reason: "The night of the game.", faction: "solo", winners: [],
    players: scene.seats.length, nights: 1, chapters, highlights: [],
  };
}

const LIMIT = 16_000_000;
const TYPES = ["video/mp4;codecs=avc1.42E01F", "video/mp4;codecs=avc1", "video/mp4"];

export function recordingType(supports: (type: string) => boolean) {
  return TYPES.find(supports);
}

// Some browsers only advertise a container. Check the MP4 signature and AVC
// configuration marker on the finished recording before offering it to share.
export async function clipFile(blob: Blob): Promise<File> {
  if (!blob.size) throw new Error("The recording was empty. Try again with this page open.");
  if (blob.size >= LIMIT) throw new Error("The clip reached 16 MB. Try a different browser.");
  const data = new Uint8Array(await blob.arrayBuffer());
  const marker = new TextEncoder().encode("avcC");
  let at = data.indexOf(marker[0]);
  while (at !== -1 && !marker.every((byte, i) => data[at + i] === byte)) at = data.indexOf(marker[0], at + 1);
  if (String.fromCharCode(...data.subarray(4, 8)) !== "ftyp" || at === -1) {
    throw new Error("This browser didn’t produce H.264 video. Try Safari on iPhone or Chrome on Android.");
  }
  return new File([blob], "omerta-night.mp4", { type: "video/mp4" });
}

export function canShareFile(nav: Partial<Pick<Navigator, "share" | "canShare">>, file: File) {
  try { return !!nav.share && !!nav.canShare?.({ files: [file] }); }
  catch { return false; }
}

// Record the same canvas as the replay, with no microphone or screen capture.
// Keep the phone-tested MP4 settings from the preview, but follow the selected
// night's duration and retain only complete, shareable files.
export async function recordClip(canvas: HTMLCanvasElement, duration: number, paint: (ms: number) => void, signal: AbortSignal) {
  const mimeType = typeof MediaRecorder !== "undefined" && recordingType(t => MediaRecorder.isTypeSupported(t));
  if (!canvas.captureStream || !mimeType) throw new Error("MP4 unavailable");
  if (signal.aborted) throw signal.reason;
  // The save screen may be paused anywhere. Replace that preview with the
  // opening frame, including the chosen privacy setting, before capturing.
  paint(0);
  const fps = 24;
  const stream = canvas.captureStream(fps);
  let frame = 0;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let recorder: MediaRecorder | undefined;
  let cancel: (() => void) | undefined;
  try {
    const encoder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_500_000 });
    recorder = encoder;
    const chunks: Blob[] = [];
    const blob = await new Promise<Blob>((resolve, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener("abort", cancel, { once: true });
      let complete = false, size = 0;
      encoder.ondataavailable = e => {
        size += e.data.size;
        if (size >= LIMIT) reject(new Error("The clip reached 16 MB."));
        else if (e.data.size) chunks.push(e.data);
      };
      encoder.onerror = () => reject(new Error("Recording failed."));
      encoder.onstop = () => complete ? resolve(new Blob(chunks)) : reject(new Error("Recording ended early."));
      timeout = setTimeout(() => reject(new Error("Recording timed out.")), duration + 10_000);
      encoder.start();
      const start = performance.now();
      let lastFrame = -1;
      function draw() {
        try {
          const elapsed = Math.min(duration, performance.now() - start);
          const index = Math.floor(elapsed * fps / 1000);
          if (index !== lastFrame || elapsed === duration) {
            paint(elapsed);
            lastFrame = index;
          }
          if (elapsed === duration) {
            complete = true;
            encoder.stop();
          } else frame = requestAnimationFrame(draw);
        } catch (error) { reject(error); }
      }
      draw();
    });
    return await clipFile(blob);
  } finally {
    if (cancel) signal.removeEventListener("abort", cancel);
    cancelAnimationFrame(frame);
    clearTimeout(timeout);
    try { if (recorder?.state === "recording") recorder.stop(); }
    finally { stream.getTracks().forEach(track => track.stop()); }
  }
}
