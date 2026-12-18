import type { Award } from "@/lib/engine/engine";

const names = new Intl.ListFormat("en", { type: "conjunction" });

export function Awards({ awards }: { awards?: Award[] }) {
  if (!awards?.length) return null;
  return (
    <section className="section">
      <h2 className="title">Awards</h2>
      <div className="list">
        {awards.map(a => (
          <div className="li" key={a.id}>
            <div className="grow">
              <b>{a.title} · {names.format(a.names)}</b>
              <span>{a.why}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function TvAwards({ awards }: { awards?: Award[] }) {
  if (!awards?.length) return null;
  return (
    <section className="tv-awards" aria-label="Awards">
      {awards.map(a => (
        <div key={a.id}>
          <strong>{a.title}</strong>
          <b>{names.format(a.names)}</b>
          <span>{a.why}</span>
        </div>
      ))}
    </section>
  );
}
