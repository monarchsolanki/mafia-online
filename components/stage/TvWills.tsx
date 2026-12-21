"use client";
import { useEffect, useState } from "react";
import type { ShownWill } from "@/lib/engine/engine";
import { WillHeading, type WillList } from "@/components/ui/ShownWills";
import { Shrink } from "./TvFit";

type View = { game: string; phase: string; night: number; day: number; wills?: ShownWill[] };

// A TV joining partway through only shows today's deaths. If the host waits
// until a later phase to share a will, show it for that phase as well.
export function tvWills(now: View, before: View | undefined, visible: ShownWill[]) {
  return (now.wills || []).filter(w => {
    if (w.ph === "N" + now.night || (now.phase !== "night" && w.ph === "D" + now.day)) return true;
    if (!before || before.game !== now.game) return false;
    const same = (old: ShownWill) => old.seat === w.seat && old.life === w.life;
    return !before.wills?.some(same) || (before.phase === now.phase && before.night === now.night && visible.some(same));
  });
}

// The TV has no scroll. Preserve line breaks but give tall messages more than one page.
export function willPages(wills: ShownWill[]) {
  return wills.slice().reverse().flatMap(will => {
    const lines = will.body.match(/[^\r\n]*(?:\r\n?|\n)|[^\r\n]+$/g) || [];
    const pages: ShownWill[] = [];
    for (let i = 0; i < lines.length; i += 6) pages.push({ ...will, body: lines.slice(i, i + 6).join("") });
    return pages;
  });
}

export function TvWills({ wills = [], players, big }: WillList & { big: boolean }) {
  const pages = willPages(wills);
  const [index, setIndex] = useState(0);
  const total = pages.length;
  useEffect(() => {
    if (total < 2) return;
    const timer = setInterval(() => setIndex(i => (i + 1) % total), 12000);
    return () => clearInterval(timer);
  }, [total]);
  const will = pages[index] || pages[0];
  if (!will) return null;
  return (
    <aside className="tv-will" aria-live="polite">
      <Shrink key={index} on={big}>
        <h2 className="tv-label">
          <WillHeading will={will} players={players} />
          {total > 1 && <span className="num"> · {index + 1} / {total}</span>}
        </h2>
        <p dir="auto">{will.body}</p>
      </Shrink>
    </aside>
  );
}
