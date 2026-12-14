"use client";
// The vote matrix: one row per voter, one column per ballot. Shown to the Game Master during play and to everyone at the end.
import type { VoteMatrix as M } from "@/lib/client/matrix";

export function VoteMatrix({ m, title = "Who voted for whom" }: { m: M; title?: string }) {
  if (!m.cols.length) return null;
  const reveal = m.rows.some(r => r.evil !== null);
  return (
    <section className="section">
      <h2 className="title">{title}</h2>
      <p className="small muted" style={{ marginTop: 4 }}>{reveal ? "Votes that landed on a threat are marked. The last column is how often each player got it right." : "Every locked ballot so far, in order."}</p>
      <div className="vm-wrap" role="region" aria-label={title} tabIndex={0}>
        <table className="vm">
          <thead><tr><th scope="col">Player</th>{m.cols.map(c => <th key={c.key} scope="col"><span>{c.label}</span><small>{c.outcome}</small></th>)}{reveal && <th scope="col">Right</th>}</tr></thead>
          <tbody>{m.rows.map(r => (
            <tr key={r.name}>
              <th scope="row" className={r.alive ? "" : "out"}>{r.name}{reveal && r.evil ? <em> · threat</em> : null}</th>
              {r.cells.map((c, i) => <td key={i} className={c && c.hit === true ? "hit" : c && c.hit === false ? "miss" : ""}>{c ? c.text : "—"}</td>)}
              {reveal && <td className="num">{r.votes ? `${r.hits}/${r.votes}` : "—"}</td>}
            </tr>))}</tbody>
        </table>
      </div>
    </section>
  );
}
