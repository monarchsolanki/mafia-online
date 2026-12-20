import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { ShownWills } from "@/components/ui/ShownWills";
import { TvWills, tvWills, willPages } from "@/components/stage/TvWills";

const players = [{ id: "p", name: "Isha" }, { id: "q", name: "Omar" }];
const first = { seat: "p", life: 0, ph: "N1", body: "  <a>first</a>\nline 2  " };
const second = { seat: "p", life: 1, ph: "D2", body: "https://example.com" };

test("the phones keep each published life with its death, without links or formatting", () => {
  expect(renderToStaticMarkup(createElement(ShownWills, { players }))).toBe("");
  const html = renderToStaticMarkup(createElement(ShownWills, { players, wills: [first, second] }));
  expect(html).toContain("Night 1");
  expect(html).toContain("Day 2");
  expect(html).toContain("  &lt;a&gt;first&lt;/a&gt;\nline 2  ");
  expect(html).toContain(second.body);
  expect(html).not.toMatch(/Omar|<a[ >]/);
  expect(html.match(/Isha/g)).toHaveLength(2);
});

test("the TV starts at the newest published death and can turn through the others", () => {
  const tree = (wills: typeof first[]) => renderToStaticMarkup(createElement(TvWills, { wills, players, big: false }));
  expect(tree([])).toBe("");
  expect(tree([first])).toContain("&lt;a&gt;first&lt;/a&gt;");
  const html = tree([first, second]);
  expect(html).toContain("Day 2");
  expect(html).toContain(second.body);
  expect(html).not.toContain("Night 1");
  expect(willPages([first, second]).map(p => p.body)).toEqual([second.body, first.body]);
});

test("even a 300-character will with many line breaks fits in pages without dropping text", () => {
  const body = "🎭\n".repeat(150);
  const pages = willPages([{ ...first, body }]);
  expect(pages.map(x => x.body).join("")).toBe(body);
  expect(pages.every(p => p.body.split("\n").length <= 7)).toBe(true);
});

test("a late Show still reaches the TV after a phase change, without replaying past wills or keeping undone ones", () => {
  const now = { game: "g", phase: "day", night: 2, day: 2 };
  const shown = { ...now, wills: [first] };
  expect(tvWills(shown, undefined, [])).toEqual([]);
  const late = tvWills(shown, now, []);
  expect(late).toEqual([first]);
  expect(tvWills(shown, shown, late)).toEqual(late);
  expect(tvWills(now, shown, late)).toEqual([]);
  expect(tvWills({ ...shown, night: 3, phase: "night" }, shown, late)).toEqual([]);
  expect(tvWills({ ...shown, wills: [first, second], phase: "ended" }, shown, late)).toEqual([second]);
});
