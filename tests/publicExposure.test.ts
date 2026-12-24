import { expect, test } from "vitest";
import E, { type Game } from "@/lib/engine/engine";
import { onlinePayload, playerView, publicView } from "@/lib/client/online";

function day() {
  const s = E.newGame();
  ["mafia", "accuser", "doctor", "cultleader", "villager", "villager", "villager"].forEach((role, i) => {
    E.setRole(s, E.addPlayer(s, ["Sam", "Nora", "Dev", "Riya", "Asha", "Bob", "Avi"][i]), role);
  });
  s.setup.dealt = true;
  s.initialRoles = s.players.map(p => ({ id: p.id, roleId: p.roleId!, team: p.team! }));
  return E.startDay(E.resolveNight(E.startGame(s)));
}

function exposed() {
  const s = day();
  expect(E.accuse(s, s.players[1].id, s.players[2].id, "doctor")).toEqual({ correct: true });
  expect(publicView(s).players[2].role).toBe("Doctor");
  E.skipVote(s);
  return E.startNight(s);
}

function resolve(s: Game, action: "recruit" | "kill") {
  const [mafia, , doctor, leader] = s.players;
  const target = { targets: [doctor.id], opts: {} };
  E.setAction(s, action === "recruit"
    ? { key: leader.id, actor: leader.id, ab: "recruit", ...target }
    : { key: "mafia", actor: mafia.id, ab: "factionKill", ...target });
  return E.resolveNight(s);
}

test.each(["current", "legacy"])("a secret conversion cannot update a publicly named seat (%s save)", version => {
  const s = exposed();
  if (version === "legacy") delete s.players[2].fx.exposedRole;
  const quietNight = publicView(E.resolveNight(E.clone(s)));
  const held = resolve(s, "recruit");
  expect(held.players[2].roleId).toBe("cultist");
  expect(onlinePayload(held).publicView).toEqual(quietNight);
  expect(playerView(held, held.players[2]).card.roleName).toBe("Doctor");
  E.startDay(held);
  expect(playerView(held, held.players[2]).card.roleName).toBe("Cultist");
  expect(publicView(held).players[2].role).toBe("Doctor");
  expect(publicView(E.restartGame(held, "same")).players[2].role).toBeNull();
});

test("a held death cannot remove a public label before dawn, then the host's announcement format takes over", () => {
  const s = exposed();
  const quietNight = publicView(E.resolveNight(E.clone(s)));
  const held = resolve(s, "kill");
  expect(held.players[2].alive).toBe(false);
  expect(publicView(held)).toEqual(quietNight);
  E.startDay(held);
  held.dawnFormats = { [held.day]: "name" };
  expect(publicView(held).players[2]).toMatchObject({ alive: false, role: null });
  held.dawnFormats[held.day] = "role";
  expect(publicView(held).players[2]).toMatchObject({ alive: false, role: "Doctor" });
});

test("a private edit on the day of a correct accusation cannot change the announced role", () => {
  const s = day();
  const [, acc, doc] = s.players;
  E.accuse(s, acc.id, doc.id, "doctor");
  E.manualSetRole(s, doc.id, "witch");
  expect(publicView(s).players[2].role).toBe("Doctor");
  delete doc.fx.exposedRole; // a legacy save cannot establish which came first on the same day
  expect(publicView(s).players[2].role).toBeNull();
});
