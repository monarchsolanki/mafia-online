"use client";
// The narrator: the browser's own speech synthesis reads the Game Master's lines aloud, so the host can keep their eyes closed too.
// Nothing is recorded or sent anywhere. Where speech is not available the narrator simply stays silent.

let chosen: SpeechSynthesisVoice | null = null;
let seq = 0; // each say() gets a number; a newer one cancels the older
const PREFER = [/en-GB/i, /en-US/i, /^en/i];

function synth(): SpeechSynthesis | null { return typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null; }
function pickVoice(): SpeechSynthesisVoice | null {
  const sy = synth(); if (!sy) return null;
  if (chosen) return chosen;
  const all = sy.getVoices(); if (!all.length) return null;
  for (const re of PREFER) { const local = all.find(v => re.test(v.lang) && v.localService); const any = all.find(v => re.test(v.lang)); if (local || any) { chosen = (local || any)!; return chosen; } }
  chosen = all.find(v => v.default) || all[0]; return chosen;
}
if (typeof window !== "undefined" && synth()) { try { synth()!.addEventListener("voiceschanged", () => { chosen = null; pickVoice(); }); } catch { /* older browsers */ } }

export const Voice = {
  get supported() { return !!synth() && typeof window !== "undefined" && "SpeechSynthesisUtterance" in window; },
  /** Read `text` aloud, cutting off anything still being read. Long text is read a sentence at a time (some browsers stop long
   *  utterances part-way). `onEnd` runs once when the reading is over — also when speech is unavailable or a browser never
   *  reports the end (a fallback timer based on the length) — but not when a newer `say` cut this one off. */
  say(text: string, onEnd?: () => void) {
    const my = ++seq; const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    let done = false; let guard: ReturnType<typeof setTimeout> | null = null;
    const finish = () => { if (done || my !== seq) return; done = true; if (guard) clearTimeout(guard); if (onEnd) onEnd(); };
    const est = 500 + words * 430; // about how long the voice takes at this rate
    if (onEnd) guard = setTimeout(finish, est * 1.3 + 1000);
    const sy = synth(); if (!sy || !words) { if (onEnd) { if (guard) clearTimeout(guard); guard = setTimeout(finish, sy ? 0 : est); } return; }
    const go = () => {
      if (my !== seq) return;
      try {
        sy.resume(); // Chrome leaves speech paused after the tab was hidden
        const v = pickVoice(); const parts = (text.match(/[^.!?…]+[.!?…]*/g) || [text]).map(t => t.trim()).filter(Boolean);
        parts.forEach((t, i) => {
          const u = new SpeechSynthesisUtterance(t); u.rate = 0.92; u.pitch = 0.9; if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "en-GB";
          if (i === parts.length - 1) { u.onend = finish; u.onerror = finish; }
          sy.speak(u);
        });
      } catch { finish(); }
    };
    try {
      // Chrome can drop a line queued in the same moment as cancel(), so wait a beat when something had to be cut off.
      // Otherwise speak at once: iPhones only allow speech that starts straight from a tap.
      if (sy.speaking || sy.pending) { sy.cancel(); setTimeout(go, 60); } else go();
    } catch { finish(); }
  },
  stop() { seq++; const sy = synth(); if (sy) try { sy.cancel(); } catch { /* nothing to stop */ } },
};
