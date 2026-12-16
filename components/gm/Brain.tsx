"use client";
/* The game's brain on the host's screen: the best tip for this moment, one at a time. "Next tip" walks through the rest.
 * A "say" tip can be read aloud; a tip with a quick fix (turn on the ghost vote, set a timer) has a button for it. */
import { A, emit } from "@/lib/client/store";
import { brainTips, brainKey, type Tip, type TipAction } from "@/lib/client/brain";
import * as act from "@/lib/client/actions";
import { Voice } from "@/lib/client/voice";
import { Icon } from "@/components/ui/Icon";

const KIND: Record<Tip["kind"], string> = { say: "Say to the table", do: "Try this", you: "Only you see this" };

function apply(a: TipAction) {
  const s = A.s;
  if (typeof a.value === "boolean") { if (!!s.config[a.key] !== a.value) act.cfgToggle(a.key); }
  else act.cfgSet(a.key, String(a.value));
}

function TipBody({ t }: { t: Tip }) {
  return (<>
    <p className="brain-kind">{t.kind === "you" ? <Icon name="eyeoff" size="sm" /> : t.kind === "say" ? <Icon name="volume" size="sm" /> : <Icon name="sparkle" size="sm" />}{KIND[t.kind]}</p>
    <p className="brain-text">{t.kind === "say" ? `“${t.text}”` : t.text}</p>
  </>);
}
function TipButtons({ t, children }: { t: Tip; children?: React.ReactNode }) {
  const read = t.kind === "say" && Voice.supported;
  if (!read && !t.action && !children) return null;
  return (
    <div className="row brain-acts">
      {read && <button className="btn sm" onClick={() => Voice.say(t.text)}><Icon name="volume" size="sm" />Read aloud</button>}
      {t.action && <button className="btn sm primary" onClick={() => apply(t.action!)}>{t.action.label}</button>}
      {children}
    </div>
  );
}

/** One tip at a time, inline on the day and dawn screens. */
export function BrainCard() {
  const s = A.s; if (s.config.brain === false) return null;
  const tips = brainTips(s); if (!tips.length) return null;
  // the card holds on to its tip by id, so a vote opening or a rule changing doesn't swap the tip under the host's eyes
  const key = brainKey(s); const held = A.ui.brain && A.ui.brain.key === key ? tips.findIndex(t => t.id === A.ui.brain!.id) : -1;
  const i = Math.max(0, held); const t = tips[i];
  return (
    <section className={`well brain k-${t.kind}`} aria-label="Game brain">
      <div className="brain-head"><b>Game brain</b>{tips.length > 1 && <span className="small num">{i + 1} of {tips.length}</span>}</div>
      <TipBody t={t} />
      <TipButtons t={t}>{tips.length > 1 && <button className="btn sm ghost" onClick={() => { A.ui.brain = { key, id: tips[(i + 1) % tips.length].id }; emit(); }}>Next tip<Icon name="chev" size="sm" /></button>}</TipButtons>
    </section>
  );
}

/** Every tip at once, in a sheet: the night screen keeps only a button for it. */
export function BrainSheet({ head }: { head: React.ReactNode }) {
  const s = A.s; const tips = s.config.brain === false ? [] : brainTips(s);
  return (<>
    {head}
    {!tips.length ? <p className="muted">{s.config.brain === false ? "The game brain is off. Turn it on under Rules." : "Nothing to suggest right now."}</p>
      : <div className="stack" style={{ gap: 12 }}>{tips.map(t => <div key={t.id} className={`well tight brain k-${t.kind}`}><TipBody t={t} /><TipButtons t={t} /></div>)}</div>}
  </>);
}
