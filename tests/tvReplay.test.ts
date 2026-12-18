import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { tvResultHeadline } from "@/components/stage/StageApp";
import { TvReplay } from "@/components/stage/TvReplay";
import type { ReplayLine } from "@/lib/engine/engine";

test.each([
  ["draw", "Nobody", "Nobody wins."],
  ["solo:z", "Zoya", "Zoya wins."],
  ["solo:a", "Aman the Jester", "Aman the Jester wins."],
  ["town", "The Town", "The Town win."],
  ["mafia", "The Mafia", "The Mafia win."],
])("the TV heading and read-aloud announcement agree for %s", (faction, factionName, expected) => {
  expect(tvResultHeadline({ faction, factionName })).toBe(expected);
});

function render(lines: ReplayLine[], short = false, playing = true) {
  const step = { key: "D1", label: "Day 1", lines };
  return renderToStaticMarkup(createElement(TvReplay, { step, pos: 1, total: 3, short, playing }));
}

test("the TV names the current step, shows its progress and distinguishes a paused, shortened replay", () => {
  const lines: ReplayLine[] = [{ tone: "vote", text: "Trial of Aman." }, { tone: "vote", text: "Guilty: Riya.", detail: true }];
  const html = render(lines, true, false);
  expect(html).toContain("What really happened");
  expect(html).toContain("Day 1");
  expect(html).toContain('aria-valuenow="2"');
  expect(html).toContain('aria-valuemax="3"');
  expect(html).toContain("Paused");
  expect(html).toContain("Shortened to fit.");
  expect(html).toContain("Guilty: Riya.");
  expect(html).toContain("<svg");
  const full = render(lines);
  expect(full).not.toContain("Paused");
  expect(full).not.toContain("Shortened");
});

test("a long night keeps every action in order and bounds the stagger within the step", () => {
  const lines: ReplayLine[] = Array.from({ length: 40 }, (_, i) => ({ text: `Action ${i}.`, tone: "check" }));
  const html = render(lines);
  expect(html.match(/Action \d+\./g)).toEqual(lines.map(l => l.text));
  const delays = Array.from(html.matchAll(/animation-delay:([\d.]+)ms/g), m => Number(m[1]));
  expect(delays).toHaveLength(40);
  expect(delays[39]).toBeGreaterThan(delays[0]);
  expect(delays[39]).toBeLessThan(7500);
});

test("a crowded vote keeps the tally and outcome together on the TV", () => {
  const votes: ReplayLine[] = Array.from({ length: 20 }, () => ({ tone: "vote", detail: true, text: "Individual ballot" }));
  const html = render([{ tone: "vote", text: "Vote tied." }, ...votes, { tone: "vote", text: "Vote again." }]);
  expect(html).toContain("Vote tied.");
  expect(html).toContain("Vote again.");
  expect(html).not.toContain("Individual ballot");
});
