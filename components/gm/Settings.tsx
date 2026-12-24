"use client";
import { Fragment, useState } from "react";
import E from "@/lib/engine/engine";
import type { Game } from "@/lib/engine/engine";
import { A, emit } from "@/lib/client/store";
import { Online } from "@/lib/client/online";
import { Cloud } from "@/lib/client/cloud";
import * as act from "@/lib/client/actions";
import { Icon } from "@/components/ui/Icon";
import { Picker } from "@/components/ui/Picker";
import { OnlinePanel } from "./OnlinePanel";

const rng = (a: number, b: number, f = (x: number) => String(x)) => Array.from({ length: b - a + 1 }, (_, i) => [a + i, f(a + i)] as [number, string]);
const hasMayor = (s: Game) => (s.setup.pool && s.setup.pool.mayor > 0) || s.players.some(p => p.roleId === "mayor") || (s.initialRoles || []).some(r => r.roleId === "mayor");
type Cfg = [key: string, kind: "bool" | "sel", label: string, desc?: string, opts?: [string | number, string][] | null, show?: (s: Game) => boolean];
const CFG: [string, Cfg[]][] = [
  ["Dealing", [
    ["fairDeal", "bool", "Fair deal", "Dealing stays random, but anyone who was Mafia or a killer in their last games is less likely to be again, and anyone stuck as a Villager is more likely to get a role with a power. Uses games on this phone and your signed-in account."],
  ]],
  ["Deaths and reveals", [
    ["revealOnDeath", "bool", "Reveal roles on death", "The Janitor can still hide a role."],
    ["showCause", "bool", "Announce the cause of death"],
    ["announceAmnesiac", "bool", "Announce when an Amnesiac takes a role"],
  ]],
  ["Protection", [
    ["selfHeal", "sel", "Doctor self-heal", "", [["never", "Never"], ["once", "Once per game"], ["always", "Every night"]]],
    ["healRepeat", "bool", "The Doctor may heal the same player two nights in a row"],
    ["healMode", "sel", "A heal absorbs", "Unstoppable attacks always get through.", [["all", "Every attack up to Powerful"], ["one", "One attack per heal"]]],
    ["doctorNotified", "bool", "Tell the Doctor when their patient was attacked"],
  ]],
  ["Investigations", [
    ["godfatherInnocent", "bool", "Godfather fools the Police", "Off: the Police get a thumbs up on the Godfather like any Mafia."],
    ["nkSuspicious", "bool", "Police also give a thumbs up to killers", "Serial Killer, Arsonist, Werewolf (full moons only) and Vampires. Off: only the Mafia."],
  ]],
  ["Killing", [
    ["noKillN1", "bool", "No Mafia kill on Night 1", "The Mafia wake up and see each other, but don’t kill until Night 2. Good for small games of 5 or 6."],
    ["mafiaBackup", "bool", "Backup Mafia carrier", "If the carrier is blocked or jailed, another member carries out the kill."],
    ["promote", "bool", "A Mafioso or Mafia member takes over when the Godfather dies"],
    ["vigNight1", "bool", "Vigilante may shoot on Night 1"],
    ["vigTown", "sel", "When the Vigilante kills a Town member", "", [["guilt", "They die of guilt next night"], ["lose", "They lose their bullets"], ["nothing", "Nothing happens"]]],
    ["convertCap", "sel", "Largest size of the Cult or Vampires", "", rng(2, 8)],
  ]],
  ["Neutral roles", [
    ["jesterEnds", "bool", "The game ends when the Jester is executed", "The Jester wins and the game is over on the spot: no haunting. Turn off to play on, with the other sides still going."],
    ["jesterHaunt", "bool", "An executed Jester haunts one of their voters", "Only when the game plays on after the Jester wins.", null, (s: Game) => s.config.jesterEnds === false],
    ["exeFallback", "sel", "An Executioner whose target dies another way becomes", "", [["jester", "Jester"], ["survivor", "Survivor"]]],
    ["guessShots", "sel", "Guesser shots per game", "Applies to roles dealt after the change.", rng(1, 5)],
    ["guessWrong", "sel", "A wrong guess", "", [["die", "Kills the guesser"], ["lose", "Ends their guessing"], ["nothing", "Has no penalty"]]],
  ]],
  ["Voting", [
    ["voteMode", "sel", "How the town decides", "A trial: tap the accused, and everyone else votes guilty or innocent. Found innocent, they walk free and the town may try someone else.", [["plurality", "Vote for a suspect"], ["trial", "Trial: guilty or not"]]],
    ["voteThreshold", "sel", "An execution needs", "", [["plurality", "The most votes"], ["majority", "A majority of voters"]]],
    ["voteTie", "sel", "On a tie", "", [["none", "Nobody is executed"], ["random", "Pick one at random"], ["host", "You break the tie"], ["revote", "Revote among the tied"]]],
    ["allowSkip", "bool", "Allow a vote for no execution"],
    ["ghostVotes", "bool", "Dead players keep one ghost vote", "Each player who dies may still cast one vote, once, for the rest of the game."],
    ["afterlife", "bool", "Afterlife guesses", "Players who are out guess the Mafia and the winner on their phones. The best guess gets the Sixth sense award.", null, () => !!Online.room && Online.features().afterlife],
    ["wills", "bool", "Last wills", "Players write a will on their phones. After each death, you decide whether to show it to everyone.", null, () => !!Online.room && Online.features().wills],
    ["ballotTimer", "sel", "Ballot timer", "A countdown on every phone while a vote is open. The vote still waits for you to lock it.", [[0, "Off"], [30, "30 seconds"], [45, "45 seconds"], [60, "1 minute"], [90, "90 seconds"], [120, "2 minutes"]]],
    ["lastWords", "sel", "Last words before an execution", "A countdown on every phone while the accused speaks.", [[0, "Off"], [15, "15 seconds"], [30, "30 seconds"], [45, "45 seconds"], [60, "1 minute"]]],
    ["mayorWeight", "sel", "A revealed Mayor's vote counts", "Scaled: 3 votes while more than 7 players are alive, then 2.", [["auto", "Scaled (3, then 2)"], ...rng(1, 5, x => "Always " + x)], hasMayor],
    ["mayorOnce", "bool", "The Mayor's bonus vote works only once", "Only the first vote after the Mayor reveals counts extra. After that the Mayor votes as one.", null, hasMayor],
  ]],
  ["Winning", [
    ["parity", "bool", "A killing faction wins at parity", "When its votes match everyone else's, it controls the vote. A revealed Mayor's extra votes and unused ghost votes count; a Sleeper still asleep does not vote with the Mafia."],
    ["showdown", "bool", "Final showdown", "With four or fewer players left, slow down the vote reveal and pause before the result."],
    ["lastStand", "bool", "The Mafia's last stand", "When the last of the Mafia falls, they may name the town's investigator. Right, and they steal the win; wrong, and the Town wins."],
  ]],
  ["Running the game", [
    ["brain", "bool", "Game brain", "Tips during the game: lines to read to the table, activities to try, and notes only you see."],
    ["bluffDead", "bool", "Call dead roles at night as a bluff", "The table cannot tell which roles are gone."],
    ["stalemateCycles", "sel", "Offer a draw after nights with no deaths", "For endless standoffs, such as a Godfather and a Serial Killer who cannot kill each other.", [[0, "Never"], [2, "2 nights"], [3, "3 nights"], [4, "4 nights"], [5, "5 nights"]]],
    ["dayTimer", "sel", "Day discussion timer", "", [[0, "Off"], [2, "2 min"], [3, "3 min"], [5, "5 min"], [8, "8 min"], [10, "10 min"], [15, "15 min"]]],
  ]],
];

export function ConfigPanel() {
  const c = A.s.config;
  return (
    <>
      {CFG.map(([group, all]) => [group, all.filter(it => !it[5] || it[5](A.s))] as [string, Cfg[]]).filter(([, items]) => items.length).map(([group, items]) => (
        <section className="section" key={group}>
          <h2 className="label" style={{ marginBottom: 2 }}>{group}</h2>
          <div className="list">
            {items.map(([k, t, label, desc, opts]) => t === "bool" ? (
              <div className="toggle" key={k}>
                <div className="grow"><b id={`cl-${k}`}>{label}</b>{desc && <span>{desc}</span>}</div>
                <button className="switch" role="switch" aria-checked={!!c[k]} aria-labelledby={`cl-${k}`} onClick={() => act.cfgToggle(k)} />
              </div>
            ) : (
              <div className="toggle cfg-sel" key={k}>
                <div className="grow"><b aria-hidden="true">{label}</b>{desc && <span id={`cd-${k}`}>{desc}</span>}</div>
                <Picker label={label} showLabel={false} variant="pill" layout="list" describedBy={desc ? `cd-${k}` : undefined} value={String(c[k])} options={opts!.map(([v, l]) => ({ id: String(v), name: l }))} onPick={v => act.cfgSet(k, v)} />
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

export function SettingsView() {
  const s = A.s; const inGame = !["setup", "ended"].includes(s.phase);
  const [pin, setPin] = useState("");
  const w = s.phase === "setup" ? null : E.evaluateWin(s);
  const facs: Record<string, { alive: number; total: number }> = {};
  for (const p of s.players) { const k = E.factionKey(p); if (k === "neutral") continue; (facs[k] = facs[k] || { alive: 0, total: 0 }); facs[k].total++; if (p.alive) facs[k].alive++; }
  return (
    <>
      <h1 className="display">Rules</h1>
      <p className="lead" style={{ marginTop: 10 }}>Rule changes apply from the next action.</p>
      <div className="row" style={{ marginTop: 14 }}><button className="btn sm" onClick={act.cfgReset}><Icon name="refresh" size="sm" />Restore defaults</button></div>
      <ConfigPanel />

      {Online.avail && <section className="section"><h2 className="title" style={{ marginBottom: 12 }}>Players’ phones</h2><OnlinePanel /></section>}

      <section className="section">
        <h2 className="title" style={{ marginBottom: 6 }}>This device</h2>
        <div className="list">
          <div className="toggle"><div className="grow"><b id="snd-l">Sound</b><span>Night drone, phase chimes, the heartbeat and the kill. Made on the device.</span></div><button className="switch" role="switch" aria-checked={A.prefs.sound} aria-labelledby="snd-l" onClick={act.toggleSound} /></div>
          <div className="toggle" style={{ flexWrap: "wrap" }}>
            <div className="grow" style={{ minWidth: 200 }}><b>Game Master PIN</b><span>Needed to leave a player’s private screen. {s.config.godPin ? "A PIN is set." : "No PIN set."}</span></div>
            <form className="row nowrap" onSubmit={e => { e.preventDefault(); if (act.pinSet(pin)) setPin(""); }}>
              <input className="input" style={{ width: 110 }} type="password" inputMode="numeric" maxLength={4} value={pin} onChange={e => setPin(e.target.value)} placeholder="4 digits" aria-label="PIN" />
              <button className="btn sm" type="submit">Set</button>
              {s.config.godPin && <button className="btn sm ghost" type="button" onClick={act.pinClear}>Remove</button>}
            </form>
          </div>
          <div className="toggle" style={{ flexWrap: "wrap" }}>
            <div className="grow" style={{ minWidth: 200 }}><b>Save file</b><span>{Cloud.host ? "Games already save to your account. A file is a backup you can carry." : "Move a game to another device, or keep a backup."}</span></div>
            <div className="row"><button className="btn sm" onClick={act.exportSave}><Icon name="download" size="sm" />Save file</button><button className="btn sm" onClick={() => act.openSheet("import")}>Import</button></div>
          </div>
          <div className="toggle"><div className="grow"><b>Engine state</b><span>For checking a ruling mid-game.</span></div><button className="btn sm" onClick={() => { A.ui.debug = !A.ui.debug; emit(); }} aria-expanded={A.ui.debug}><Icon name="bug" size="sm" />{A.ui.debug ? "Hide" : "Show"}</button></div>
        </div>
      </section>

      {A.ui.debug && (
        <section className="section well tight small">
          <dl style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "6px 16px", margin: 0 }}>
            <dt className="muted">Phase</dt><dd style={{ margin: 0 }}>{s.phase} · night {s.night} · day {s.day}</dd>
            <dt className="muted">Alive</dt><dd style={{ margin: 0 }}>{s.players.filter(p => p.alive).length} of {s.players.length}</dd>
            <dt className="muted">Actions tonight</dt><dd style={{ margin: 0 }}>{s.actions.length}</dd>
            <dt className="muted">Scheduled</dt><dd style={{ margin: 0 }}>{s.scheduled.map(x => `${x.type} on ${E.pname(s, x.target)} (N${x.night})`).join(", ") || "None"}</dd>
            <dt className="muted">Prompts</dt><dd style={{ margin: 0 }}>{s.pending.map(q => `${q.type} · ${E.pname(s, q.actor)}`).join(", ") || "None"}</dd>
            <dt className="muted">Win check</dt><dd style={{ margin: 0 }}>{w ? w.status + (w.faction ? " · " + E.factionName(s, w.faction) : "") : "—"}</dd>
            {Object.entries(facs).map(([k, v]) => <Fragment key={k}><dt className="muted">{E.factionName(s, k)}</dt><dd style={{ margin: 0 }}>{v.alive} alive of {v.total}{w && w.faction === k ? " · has secured the win" : v.alive ? "" : " · eliminated"}</dd></Fragment>)}
            <dt className="muted">Undo history</dt><dd style={{ margin: 0 }}>{A.hist.length} steps</dd>
          </dl>
        </section>
      )}

      <section className="section">
        <h2 className="title" style={{ marginBottom: 12 }}>Start over</h2>
        <div className="row">{inGame && <button className="btn danger" onClick={act.endGameNow}><Icon name="flag" />End the game now</button>}<button className="btn" onClick={act.newGame}><Icon name="plus" />New game</button></div>
      </section>
    </>
  );
}
