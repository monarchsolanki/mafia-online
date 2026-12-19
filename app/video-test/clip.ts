export const SECONDS = 20;
const TYPES = ["video/mp4;codecs=avc1.42E01F", "video/mp4;codecs=avc1", "video/mp4"];

export function recordingType(supports: (type: string) => boolean) {
  return TYPES.find(supports);
}

// Some browsers only advertise a container. Check the MP4 signature and AVC
// configuration marker on the finished recording before offering it to share.
export async function clipFile(blob: Blob): Promise<File> {
  if (!blob.size) throw new Error("The recording was empty. Try again with this page open.");
  if (blob.size >= 16_000_000) throw new Error("The clip reached 16 MB. Try a different browser.");
  const data = new Uint8Array(await blob.arrayBuffer());
  const marker = new TextEncoder().encode("avcC");
  let at = data.indexOf(marker[0]);
  while (at !== -1 && !marker.every((byte, i) => data[at + i] === byte)) at = data.indexOf(marker[0], at + 1);
  if (String.fromCharCode(...data.subarray(4, 8)) !== "ftyp" || at === -1) {
    throw new Error("This browser didn’t produce H.264 video. Try Safari on iPhone or Chrome on Android.");
  }
  return new File([blob], "omerta-test.mp4", { type: "video/mp4" });
}

export function canShareFile(nav: Partial<Pick<Navigator, "share" | "canShare">>, file: File) {
  try { return !!nav.share && !!nav.canShare?.({ files: [file] }); }
  catch { return false; }
}

export async function recordClip(canvas: HTMLCanvasElement, paint: (seconds: number) => void, signal: AbortSignal) {
  const mimeType = typeof MediaRecorder !== "undefined" && recordingType(t => MediaRecorder.isTypeSupported(t));
  if (!canvas.captureStream || !mimeType) {
    throw new Error("This browser can’t record an MP4 here. Try Safari on iPhone or Chrome on Android.");
  }
  const fps = 24;
  const stream = canvas.captureStream(fps);
  let frame = 0;
  let timeout = 0;
  let recorder: MediaRecorder | undefined;
  try {
    const encoder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_500_000 });
    recorder = encoder;
    const chunks: Blob[] = [];
    const blob = await new Promise<Blob>((resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      encoder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      encoder.onerror = () => reject(new Error("Recording failed. Try again in Safari or Chrome."));
      encoder.onstop = () => {
        if (performance.now() - start < SECONDS * 1000) reject(new Error("Recording ended early. Try again."));
        else resolve(new Blob(chunks));
      };
      timeout = window.setTimeout(() => reject(new Error("Recording timed out. Try again.")), 30_000);
      const start = performance.now();
      let lastFrame = -1;
      encoder.start();
      function draw() {
        const elapsed = (performance.now() - start) / 1000;
        const index = Math.floor(elapsed * fps);
        if (index !== lastFrame) {
          paint(Math.min(SECONDS, elapsed));
          lastFrame = index;
        }
        if (elapsed >= SECONDS) {
          if (encoder.state === "recording") encoder.stop();
        } else frame = requestAnimationFrame(draw);
      }
      draw();
    });
    return await clipFile(blob);
  } finally {
    cancelAnimationFrame(frame);
    window.clearTimeout(timeout);
    if (recorder?.state === "recording") recorder.stop();
    stream.getTracks().forEach(track => track.stop());
  }
}
