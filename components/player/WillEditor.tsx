"use client";
import { useEffect, useEffectEvent, useId, useReducer, useState } from "react";
import type { WillView } from "@/lib/engine/engine";
import { startDraft, updateDraft, willEdit, type WillEdit, type WillRead } from "@/lib/client/willDraft";

interface Props {
  room: string;
  seat: string;
  view?: WillView | null;
  will?: WillRead;
  save: (edit: WillEdit) => Promise<{ ok: boolean; rev: number }>;
  refresh: () => void;
}

export function WillEditor({ room, seat, view, will, save, refresh }: Props) {
  if (!view?.open || !will || ("closed" in will && will.closed)) return null;
  // Even a rematch with identical seats or a revival must unmount the old draft.
  return <Editor key={JSON.stringify([room, seat, view.game, view.life])}
    view={view} will={will} save={save} refresh={refresh} />;
}

function Editor({ view, will, save, refresh }: Pick<Props, "save" | "refresh"> & { view: WillView; will: WillRead }) {
  const [draft, dispatch] = useReducer(updateDraft, will, startDraft);
  const [open, setOpen] = useState(false);
  const [composing, setComposing] = useState(false);
  const id = useId();
  const { game, life, max } = view;
  const count = [...draft.body].length;
  const extra = count - max;
  const busy = draft.state === "loading" || draft.state === "checking";
  useEffect(() => { dispatch({ type: "read", result: will }); }, [will]);

  useEffect(() => {
    const hide = () => { if (document.hidden) { setOpen(false); setComposing(false); } };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);

  // A poll can replace the callbacks without restarting the typing delay.
  const send = useEffectEvent(async (edit: WillEdit) => {
    const rev = edit.rev;
    try {
      const reply = await save(edit);
      if (reply.ok && reply.rev === rev) dispatch({ type: "ack", rev });
      else dispatch({ type: "error", rev, status: 0 });
    } catch (error) {
      const status = (error as { status?: number })?.status ?? 0;
      dispatch({ type: "error", rev, status });
      if ([403, 404, 409].includes(status)) refresh();
    }
  });
  useEffect(() => {
    if (composing) return;
    const edit = willEdit(draft, { game, life, max, open: true });
    if (!edit) return;
    const timer = setTimeout(() => void send(edit), draft.state === "retry" ? 2000 : 350);
    return () => clearTimeout(timer);
  }, [draft, composing, game, life, max]);

  const status = extra > 0 ? "Remove " + extra + (extra === 1 ? " character" : " characters") + " to save."
    : draft.state === "loading" ? "Couldn’t load your will. Trying again."
    : draft.state === "checking" ? "Checking the saved will…"
    : draft.state === "blocked" ? "Not saved. Copy your text, then rejoin the game."
    : draft.state === "conflict" ? "Another edit was saved. Choose which to keep."
    : draft.state === "retry" ? "Not saved yet. Trying again."
    : draft.state === "pending" ? "Saving…"
    : draft.rev ? "Saved." : "Saves as you type.";

  return (
    <section className="section well stack" aria-labelledby={id}>
      <div className="spread">
        <h2 className="subtitle" id={id}>Your last will</h2>
        <button type="button" className="btn" aria-expanded={open}
          onClick={() => { setComposing(false); setOpen(!open); }}>{open ? "Hide" : "Open"}</button>
      </div>
      {open && <>
        <p className="small muted" id={id + "-help"}>Once your death is announced, the Game Master can read your will and decide whether to show it to everyone.</p>
        <textarea className="input" rows={4} autoComplete="off" spellCheck={false} dir="auto"
          aria-labelledby={id} aria-describedby={id + "-help " + id + "-status " + id + "-count"}
          aria-invalid={extra > 0} placeholder="What should the town know?" value={draft.body}
          readOnly={busy || !!draft.other}
          onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
          onChange={e => dispatch({ type: "edit", body: e.currentTarget.value })} />
      </>}
      <div className="spread small muted">
        <span id={id + "-status"} role="status">{status}</span>
        {open && <span id={id + "-count"} className="num" style={{ whiteSpace: "nowrap" }}>{count} / {max}</span>}
      </div>
      {open && draft.other && <>
        <b className="label">Saved will</b>
        <p dir="auto" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{draft.other.body || "Empty"}</p>
        <div className="row">
          <button className="btn grow" type="button" onClick={() => dispatch({ type: "load" })}>Use saved will</button>
          <button className="btn grow" type="button" onClick={() => dispatch({ type: "keep" })}>Keep my draft</button>
        </div>
      </>}
    </section>
  );
}
