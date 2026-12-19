import { expect, test } from "vitest";
import E, { type Action, type Game } from "@/lib/engine/engine";
import { playerView, publicView } from "@/lib/client/online";

function seat(s: Game, name: string, role: string) {
  const p = E.addPlayer(s, name);
  E.setRole(s, p, role);
  return p.id;
}

function night(blocker = "escort", extra = "villager") {
  const s = E.newGame();
  const mafia = seat(s, "Aman", "godfather"), doctor = seat(s, "Riya", "doctor"), witch = seat(s, "Kabir", "witch");
  const dev = seat(s, "Dev", blocker), isha = seat(s, "Isha", "villager"), neha = seat(s, "Neha", "villager");
  const omar = seat(s, "Omar", extra);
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

test.each([true, false])("each Witch keeps the answer shown at their step (initially blocked: %s)", blocked => {
  const s = E.newGame();
  const aman = seat(s, "Aman", "godfather"), riya = seat(s, "Riya", "witch"), kabir = seat(s, "Kabir", "witch");
  const dev = seat(s, "Dev", "escort"), isha = seat(s, "Isha", "doctor"), neha = seat(s, "Neha", "villager"), omar = seat(s, "Omar", "villager");
  E.startGame(s);
  const calls = E.nightSteps(s);
  expect(calls.map(step => step.key)).toEqual([dev, "mafia", riya, kabir, isha]);
  const previews = new Map<string, ReturnType<typeof E.previewResult>>();
  for (const step of calls) {
    if (step.key === dev) act(s, dev, "block", [blocked ? riya : neha]);
    else if (step.key === "mafia") E.setAction(s, { key: "mafia", actor: aman, ab: "factionKill", targets: [omar], opts: {} });
    else if (step.key === isha) act(s, isha, "heal", [neha]);
    else {
      const actor = step.actor!;
      const targets = actor === riya ? [isha, omar] : [dev, blocked ? neha : riya];
      const choice = { key: actor, actor, ab: "control", targets, opts: {} };
      previews.set(actor, E.previewResult(s, choice));
      E.setAction(s, choice);
    }
  }
  expect(previews.get(riya)?.roles?.[0].id).toBe(blocked ? undefined : "doctor");
  expect(previews.get(kabir)?.roles?.[0].id).toBe("escort");
  const after = E.resolveNight(s);
  const report = after.reports[1];
  E.startDay(after);
  for (const [id, preview] of previews) {
    const result = report.messages.filter(m => m.to === id && m.tag === "result");
    expect(report.cancelled.find(c => c.actor === id)?.why ?? null).toBe(preview.blocked);
    expect(result.map(m => m.text)).toEqual(preview.messages);
    expect(result[0]?.roles ?? null).toEqual(preview.roles);
    const phone = playerView(after, E.getP(after, id)!).results[0];
    expect(phone.roles?.list ?? null).toEqual(preview.roles);
    expect(phone.messages).toEqual(preview.blocked ? [expect.stringMatching(/roleblocked/)] : preview.messages);
  }
  expect(report.visits).toContainEqual({ from: dev, to: blocked ? neha : riya, kind: "roleblock" });
  expect(report.acts?.find(a => a.actor === riya)?.live).toBe(!blocked);
  expect(E.getP(after, isha)?.meta.lastHeal).toBe(blocked ? neha : omar);
  expect(E.getP(after, omar)?.alive).toBe(!blocked);
  E.endGame(after);
  const lines = E.replay(after)[0].lines;
  expect(lines.some(l => l.tone === "block" && l.text.includes("Riya's control"))).toBe(blocked);
  expect(lines.some(l => l.text.includes("Riya (Witch) made Isha target Omar"))).toBe(!blocked);
  if (!blocked) expect(lines.some(l => /too late|already acted/.test(l.text))).toBe(true);
  expect(publicView(after).result.replay[0].lines).toEqual(lines);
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

test.each([true, false])("an earlier Witch can block a later Witch regardless of phone submission order (first: %s)", first => {
  const { s, witch, dev, doctor, isha, neha, omar, control } = night("escort", "witch");
  E.setRole(s, E.getP(s, isha)!, "consort");
  act(s, dev, "block", [neha]);
  act(s, isha, "block", [doctor]);
  const redirect = { ...control, key: omar, actor: omar, targets: [dev, doctor] };
  if (first) E.setAction(s, redirect);
  act(s, witch, "control", [isha, omar]);
  if (!first) E.setAction(s, redirect);
  const report = E.resolveNight(s).reports[1];
  expect(report.visits).toContainEqual({ from: dev, to: neha, kind: "roleblock" });
  expect(report.messages.some(m => m.to === omar && m.roles)).toBe(false);
  expect(report.cancelled).toContainEqual({ actor: omar, kind: "control", why: "roleblocked" });
});

test("a Witch sending an Escort back onto themselves cannot both be blocked and learn a role", () => {
  const { s, witch, dev, doctor, control } = night();
  act(s, dev, "block", [doctor]);
  E.setAction(s, { ...control, targets: [dev, witch] });
  const after = E.resolveNight(s);
  const report = after.reports[1];
  E.endGame(after);
  expect(E.replay(after)[0].lines.some(l => l.text.includes("back onto themselves"))).toBe(true);
  expect(report.cancelled).toContainEqual({ actor: witch, kind: "control", why: "roleblocked" });
  expect(report.messages.some(m => m.to === witch && m.roles)).toBe(false);
  expect(report.visits).toContainEqual({ from: dev, to: doctor, kind: "roleblock" });
});

test("an earlier Witch can move a block away before the next Witch acts", () => {
  const { s, witch, dev, doctor, isha, neha, omar, control } = night("escort", "witch");
  E.setRole(s, E.getP(s, isha)!, "consort");
  act(s, dev, "block", [neha]);
  act(s, isha, "block", [omar]);
  act(s, omar, "control", [dev, doctor]);
  E.setAction(s, { ...control, targets: [isha, neha] });
  const report = E.resolveNight(s).reports[1];
  expect(report.visits).toContainEqual({ from: dev, to: doctor, kind: "roleblock" });
  expect(report.messages.find(m => m.to === omar)?.roles?.[0].id).toBe("escort");
});

test("a loop through the next Witch cannot undo the first Witch’s answer", () => {
  const { s, witch, dev, doctor, omar, control } = night("escort", "witch");
  act(s, dev, "block", [doctor]);
  const first = { ...control, targets: [omar, dev] };
  const before = E.previewResult(s, first);
  E.setAction(s, first);
  act(s, omar, "control", [doctor, witch]);
  const report = E.resolveNight(s).reports[1];
  expect(before.roles?.[0].id).toBe("witch");
  expect(report.cancelled.some(c => c.actor === witch)).toBe(false);
  expect(report.messages.filter(m => m.to === witch && m.tag === "result").map(m => m.text)).toEqual(before.messages);
  expect(report.visits).toContainEqual({ from: dev, to: witch, kind: "roleblock" });
});

test("directly controlling an earlier Witch cannot rewrite their visit or answer", () => {
  const { s, witch, doctor, dev, omar, control } = night("escort", "witch");
  const preview = E.previewResult(s, control);
  E.setAction(s, control);
  act(s, omar, "control", [witch, dev]);
  const report = E.resolveNight(s).reports[1];
  expect(report.visits).toContainEqual({ from: witch, to: doctor, kind: "control" });
  expect(report.messages.filter(m => m.to === witch).map(m => m.text)).toEqual(preview.messages);
});

test("a redirected winning duel still attacks, but cannot revoke an earlier Witch’s answer", () => {
  const { s, witch, dev, isha, omar, control } = night("pirate", "witch");
  act(s, dev, "duel", [isha], { won: true });
  const preview = E.previewResult(s, control);
  E.setAction(s, control);
  act(s, omar, "control", [dev, witch]);
  const after = E.resolveNight(s);
  expect(after.deaths.map(d => d.id)).toContain(witch);
  expect(after.reports[1].messages.filter(m => m.to === witch && m.tag === "result").map(m => m.text)).toEqual(preview.messages);
  E.endGame(after);
  expect(E.replay(after)[0].lines.some(l => /won a duel.*too late/.test(l.text))).toBe(true);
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
