"use client";
/* A private answer that names a role, drawn as the role's card instead of a sentence: the Investigator's four possible
 * roles, or one exact role (the Consigliere's check, the Medium's and the Mortician's bodies, the Witch's victim, the
 * Janitor's cleaned body). Used on the host's phone when it is passed around, and on players' own phones. */
import { RoleArt } from "@/components/roles/RoleArt";

export interface AnswerRole { id: string; name: string; team?: string; icon?: string }
export interface Answer { subject?: string | null; roles: AnswerRole[]; exact?: "is" | "was" | null; note?: string | null }

const TEAM: Record<string, string> = { town: "Town", mafia: "Mafia", cult: "Cult", vampire: "Vampires", solo: "Solo killer", neutral: "Neutral" };
const teamCls = (t?: string) => (t && ["town", "mafia", "cult", "vampire", "solo"].includes(t) ? t : "neutral");

/** big: the whole screen is the answer (pass-the-phone). Otherwise it sits in a list of results. */
export function RoleAnswer({ a, big = false }: { a: Answer; big?: boolean }) {
  const subject = a.subject || "Your target";
  const head = <h2 className={big ? "mega develop" : "title"}>{subject}</h2>;
  if (a.exact && a.roles.length === 1) {
    const r = a.roles[0]; const t = teamCls(r.team);
    return (
      <div className={`ans${big ? " big" : ""}`}>
        {head}
        <p className="lead ans-verb">{a.exact === "was" ? "was the" : "is the"}</p>
        <figure className={`ans-card t-${t}`}>
          <RoleArt id={r.id} team={t} icon={r.icon || "user"} name={r.name} still={!big} />
          <figcaption><b>{r.name}</b><span className={`team ${t}`}>{TEAM[t]}</span></figcaption>
        </figure>
        {a.note && <p className="lead ans-note">{a.note}</p>}
      </div>
    );
  }
  return (
    <div className={`ans${big ? " big" : ""}`}>
      {head}
      <p className="lead ans-verb">could be one of</p>
      <ul className="ans-grid">
        {a.roles.map(r => { const t = teamCls(r.team); return (
          <li key={r.id} className={`ans-card t-${t}`}>
            <RoleArt id={r.id} team={t} icon={r.icon || "user"} name={r.name} still />
            <b>{r.name}</b>
          </li>); })}
      </ul>
      {a.note && <p className="lead ans-note">{a.note}</p>}
    </div>
  );
}
