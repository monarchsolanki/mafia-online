import E, { type Game, type WillKey } from "@/lib/engine/engine";

interface Props {
  game: Game;
  review: { key: WillKey; body: string } | null;
  onDecide: (key: WillKey, body: string | null) => void;
}

// Recheck a private reply against the current game, even if it arrived after undo or revival.
export function WillReview({ game, review, onDecide }: Props) {
  if (!review?.body.trim()) return null;
  const { key, body } = review;
  if (!E.pendingWills(game).some(k => k.game === key.game && k.seat === key.seat && k.life === key.life)) return null;

  return (
    <section className="section well stack" style={{ overflowWrap: "anywhere" }}>
      <h2 className="title"><bdi>{E.pname(game, key.seat)}</bdi>’s last will</h2>
      <p className="small muted">If you show this will, everyone can read it on their phones and the TV.</p>
      <p dir="auto" style={{ whiteSpace: "pre-wrap" }}>{body}</p>
      <div className="row">
        <button type="button" className="btn grow primary" onClick={() => onDecide(key, body)}>Show the will</button>
        <button type="button" className="btn grow" onClick={() => onDecide(key, null)}>Keep it hidden</button>
      </div>
    </section>
  );
}
