"use client";
// The narrator: the browser's own speech synthesis reads the Game Master's lines aloud, so the host can keep their eyes closed too.
// Nothing is recorded or sent anywhere. Where speech is not available the narrator simply stays silent.

let chosen: SpeechSynthesisVoice | null = null;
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
  /** Read `text` aloud, cutting off anything still being read. Long text is read a sentence at a time (some browsers stop long utterances part-way). */
  say(text: string) {
    const sy = synth(); if (!sy || !text.trim()) return;
    try {
      sy.cancel();
      const v = pickVoice();
      for (const part of text.match(/[^.!?…]+[.!?…]*/g) || [text]) {
        const t = part.trim(); if (!t) continue;
        const u = new SpeechSynthesisUtterance(t); u.rate = 0.92; u.pitch = 0.9; if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "en-GB";
        sy.speak(u);
      }
    } catch { /* speech refused: stay silent */ }
  },
  stop() { const sy = synth(); if (sy) try { sy.cancel(); } catch { /* nothing to stop */ } },
};
