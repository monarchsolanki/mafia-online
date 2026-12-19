import { expect, test } from "vitest";
import E, { type Action, type Game } from "@/lib/engine/engine";
import { playerView, publicView } from "@/lib/client/online";

function night(blocker = "escort", extra = "villager") {
  const s = E.newGame();
  const seat = (name: string, role: string) => {
    const p = E.addPlayer(s, name);
    E.setRole(s, p, role);
    return p.id;
  };
  const mafia = seat("Aman", "godfather"), doctor = seat("Riya", "doctor"), witch = seat("Kabir", "witch");
  const dev = seat("Dev", blocker), isha = seat("Isha", "villager"), neha = seat("Neha", "villager");
  const omar = seat("Omar", extra);
  E.startGame(s);
  const control = { key: witch, actor: witch, ab: "control", targets: [doctor, neha], opts: {} };
  E.setAction(s, { key: "mafia", actor: mafia, ab: "factionKill", targets: [neha], opts: {} });
  return { s, doctor, witch, dev, isha, neha, omar, control };
}

function act(s: Game, actor: string, ab: string, targets: string[], opts: Action["opts"] = {}) {
  E.setAction(s, { key: actor, actor, ab, targets, opts });
}

test.each(["escort", "consort"])("%s keeps the Doctor's heal on Isha and the Mafia kill lands", blocker => {
  const { s, doctor, witch, dev, isha, neha, control } = night(blocker);
  act(s, doctor, "heal", [isha]);
  E.setAction(s, control);
  act(s, dev, "block", [witch]);
  const after = E.resolveNight(s);
  expect(after.deaths.map(d => d.id)).toEqual([neha]);
  expect(E.getP(after, doctor)?.meta.lastHeal).toBe(isha);
  const report = after.reports[1];
  expect(report.visits).toContainEqual({ from: doctor, to: isha, kind: "heal" });
  expect(report.cancelled).toEqual([{ actor: witch, kind: "control", why: "roleblocked" }]);
  expect(report.messages.some(m => m.to === doctor && /controlled/.test(m.text))).toBe(false);
  expect(publicView(after).result).toBeUndefined();
  E.endGame(after);
  const lines = E.replay(after)[0].lines;
  expect(lines.some(l => l.tone === "block" && l.text.includes("Kabir"))).toBe(true);
  expect(lines.some(l => /healed Neha|reached Neha|forced by the Witch|survived/.test(l.text))).toBe(false);
  expect(publicView(after).result.replay[0].lines).toEqual(lines);
});

test("a blocked Witch cannot create a heal or learn a role from the host or a phone", () => {
  const { s, doctor, witch, dev, control } = night();
  act(s, dev, "block", [witch]);
  expect(E.previewResult(s, control)).toMatchObject({ blocked: "roleblocked", messages: [], roles: null, subject: null });
  E.setAction(s, control);
  const after = E.resolveNight(s);
  expect(after.reports[1].acts?.some(a => a.actor === doctor)).toBe(false);
  E.startDay(after);
  const results = playerView(after, E.getP(after, witch)!).results;
  expect(results[0].roles).toBeNull();
  expect(results[0].messages).toEqual([expect.stringMatching(/roleblocked/)]);
});

test("the Witch cannot redirect the very Escort who blocks them", () => {
  const { s, witch, dev, doctor, control } = night();
  act(s, dev, "block", [witch]);
  E.setAction(s, { ...control, targets: [dev, doctor] });
  const report = E.resolveNight(s).reports[1];
  expect(report.cancelled).toEqual([{ actor: witch, kind: "control", why: "roleblocked" }]);
});

test.each([true, false])("a transported block stops control only if it lands on the Witch (lands: %s)", lands => {
  const { s, witch, dev, omar, isha, neha, control } = night("escort", "transporter");
  act(s, omar, "swap", [witch, isha]);
  act(s, dev, "block", [lands ? isha : witch]);
  E.setAction(s, control);
  const after = E.resolveNight(s);
  expect(E.getP(after, neha)?.alive).toBe(!lands);
});

test.each(["jailed", "drunk", "exposed", "carrying"])("a blocker who is %s cannot stop the Witch", reason => {
  const { s, dev, omar, witch, neha, control } = night("consort", "jailkeeper");
  act(s, dev, "block", [witch]);
  if (reason === "jailed") act(s, omar, "jail", [dev]);
  if (reason === "drunk") { s.config.drunkOdds = 1; E.setDrunk(s, dev, true); }
  if (reason === "exposed") E.getP(s, dev)!.fx.exposedNight = 1;
  if (reason === "carrying") E.setAction(s, { ...s.actions[0], actor: dev });
  E.setAction(s, control);
  const after = E.resolveNight(s);
  expect(E.getP(after, neha)?.alive).toBe(true);
  expect(after.reports[1].messages.find(m => m.to === witch)?.roles?.[0].id).toBe("doctor");
});

test.each([true, false])("a Pirate's duel stops control only on a win (won: %s)", won => {
  const { s, witch, dev, neha, control } = night("pirate");
  act(s, dev, "duel", [witch], { won });
  E.setAction(s, control);
  const after = E.resolveNight(s);
  expect(E.getP(after, neha)?.alive).toBe(!won);
});

test("an unblocked Witch still redirects a roleblock onto the Doctor", () => {
  const { s, dev, doctor, isha, neha, control } = night();
  act(s, dev, "block", [isha]);
  act(s, doctor, "heal", [neha]);
  E.setAction(s, { ...control, targets: [dev, doctor] });
  const after = E.resolveNight(s);
  expect(after.reports[1].cancelled).toContainEqual({ actor: doctor, kind: "heal", why: "roleblocked" });
  expect(E.getP(after, neha)?.alive).toBe(false);
});

test("the host calls roleblockers before showing a Witch an answer", () => {
  const { s, dev, witch, omar } = night("escort", "consort");
  const steps = E.nightSteps(s).map(st => st.actor);
  for (const id of [dev, omar]) {
    expect(steps).toContain(id);
    expect(steps.indexOf(id)).toBeLessThan(steps.indexOf(witch));
  }
});

test("an exposed Witch gets no role and cannot create a heal", () => {
  const { s, witch, control, neha } = night();
  E.getP(s, witch)!.fx.exposedNight = 1;
  E.setAction(s, control);
  const after = E.resolveNight(s);
  expect(E.getP(after, neha)?.alive).toBe(false);
  expect(after.reports[1].messages.some(m => m.to === witch && m.roles)).toBe(false);
});

test("a second Witch can send a block onto the first Witch before the heal is redirected", () => {
  const { s, witch, dev, omar, isha, neha, control } = night("escort", "witch");
  E.setAction(s, control);
  act(s, dev, "block", [isha]);
  act(s, omar, "control", [dev, witch]);
  const after = E.resolveNight(s);
  expect(after.reports[1].cancelled).toContainEqual({ actor: witch, kind: "control", why: "roleblocked" });
  expect(E.getP(after, neha)?.alive).toBe(false);
  expect(after.reports[1].messages.some(m => m.to === witch && m.roles)).toBe(false);
});

test("a custom roleblocker wakes before the Witch and cancels the answer", () => {
  const { s, dev, witch, control } = night();
  const role = E.makeCustomRole({ name: "Bouncer", kind: "roleblock" });
  E.addCustomRole(s, role);
  E.setRole(s, E.getP(s, dev)!, role.id);
  const steps = E.nightSteps(s).map(st => st.actor);
  expect(steps).toContain(dev);
  expect(steps.indexOf(dev)).toBeLessThan(steps.indexOf(witch));
  act(s, dev, "act", [witch]);
  expect(E.previewResult(s, control).roles).toBeNull();
});

test.each([true, false])("a block redirected onto another Witch wins regardless of submission order (first: %s)", first => {
  const { s, witch, dev, doctor, isha, neha, omar, control } = night("escort", "witch");
  E.setRole(s, E.getP(s, isha)!, "consort");
  act(s, dev, "block", [neha]);
  act(s, isha, "block", [doctor]);
  const redirect = { ...control, targets: [dev, doctor] };
  if (first) E.setAction(s, redirect);
  act(s, omar, "control", [isha, witch]);
  if (!first) E.setAction(s, redirect);
  const report = E.resolveNight(s).reports[1];
  expect(report.visits).toContainEqual({ from: dev, to: neha, kind: "roleblock" });
  expect(report.messages.some(m => m.to === witch && m.roles)).toBe(false);
});

test("a Witch sending an Escort back onto themselves cannot both be blocked and learn a role", () => {
  const { s, witch, dev, doctor, control } = night();
  act(s, dev, "block", [doctor]);
  E.setAction(s, { ...control, targets: [dev, witch] });
  const report = E.resolveNight(s).reports[1];
  expect(report.cancelled).toContainEqual({ actor: witch, kind: "control", why: "roleblocked" });
  expect(report.messages.some(m => m.to === witch && m.roles)).toBe(false);
  expect(report.visits).toContainEqual({ from: dev, to: doctor, kind: "roleblock" });
});

test("a block redirected away frees the Witch to control another blocker", () => {
  const { s, witch, dev, doctor, isha, neha, omar, control } = night("escort", "witch");
  E.setRole(s, E.getP(s, isha)!, "consort");
  act(s, dev, "block", [neha]);
  act(s, isha, "block", [witch]);
  E.setAction(s, { ...control, targets: [dev, doctor] });
  act(s, omar, "control", [isha, neha]);
  const report = E.resolveNight(s).reports[1];
  expect(report.visits).toContainEqual({ from: dev, to: doctor, kind: "roleblock" });
  expect(report.messages.find(m => m.to === witch)?.roles?.[0].id).toBe("escort");
});

test("a loop through another Witch cannot leave a role card on a cancelled control", () => {
  const { s, witch, dev, doctor, omar, control } = night("escort", "witch");
  act(s, dev, "block", [doctor]);
  E.setAction(s, { ...control, targets: [omar, dev] });
  act(s, omar, "control", [doctor, witch]);
  const report = E.resolveNight(s).reports[1];
  expect(report.cancelled).toContainEqual({ actor: witch, kind: "control", why: "roleblocked" });
  expect(report.messages.some(m => m.to === witch && m.roles)).toBe(false);
  expect(report.visits).toContainEqual({ from: dev, to: doctor, kind: "roleblock" });
});

test("a blocked Witch cannot send a roleblock onto another Witch", () => {
  const { s, witch, dev, doctor, isha, neha, omar, control } = night("escort", "witch");
  E.setRole(s, E.getP(s, isha)!, "consort");
  act(s, dev, "block", [witch]);
  act(s, isha, "block", [neha]);
  E.setAction(s, { ...control, targets: [isha, omar] });
  act(s, omar, "control", [doctor, neha]);
  const after = E.resolveNight(s);
  expect(after.reports[1].cancelled).toEqual([{ actor: witch, kind: "control", why: "roleblocked" }]);
  expect(E.getP(after, neha)?.alive).toBe(true);
});

test("custom roles keep their usual call order in a game with no Witch", () => {
  const { s, dev, witch, doctor } = night();
  E.setRole(s, E.getP(s, witch)!, "villager");
  const role = E.makeCustomRole({ name: "Bouncer", kind: "roleblock" });
  E.addCustomRole(s, role);
  E.setRole(s, E.getP(s, dev)!, role.id);
  const steps = E.nightSteps(s).map(st => st.actor);
  expect(steps.indexOf(dev)).toBeGreaterThan(steps.indexOf(doctor));
});
