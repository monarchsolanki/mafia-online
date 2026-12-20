import type { ShownWill } from "@/lib/engine/engine";

export type WillList = { wills?: ShownWill[]; players: { id: string; name: string }[] };

export function WillHeading({ will, players }: { will: ShownWill; players: WillList["players"] }) {
  const name = players.find(p => p.id === will.seat)?.name || "Player";
  const phase = will.ph.startsWith("N") ? "Night " : "Day ";
  return <><bdi>{name}</bdi>’s last will · {phase}{will.ph.slice(1)}</>;
}

// Keep these independent of the one-time death scenes. The host can show a
// will long after someone has dismissed the announcement, even at game end.
export function ShownWills({ wills, players }: WillList) {
  if (!wills?.length) return null;
  return (
    <section className="section stack" aria-label="Last wills" aria-live="polite">
      {wills.slice().reverse().map((will, i) => (
        <details className="well" key={will.seat + ":" + will.life} open={i === 0}>
          <summary className="subtitle"><WillHeading will={will} players={players} /></summary>
          <p dir="auto" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", marginTop: 10 }}>{will.body}</p>
        </details>
      ))}
    </section>
  );
}
