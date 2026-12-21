import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { WillEditor } from "@/components/player/WillEditor";

const view = { game: "game", life: 0, open: true, max: 300 };
const props = {
  room: "ABCDE", seat: "p1", view,
  will: { saved: { body: "Private <script>text</script>", rev: 4 } },
  save: async ({ rev }: { rev: number }) => ({ ok: true, rev }),
  refresh: () => {},
};

test("a missing rule, missing table or closed seat leaves no editor or draft in the page", () => {
  for (const change of [{ view: null }, { will: undefined }, { will: { saved: null, closed: true } }, { view: { ...view, open: false } }]) {
    expect(renderToStaticMarkup(createElement(WillEditor, { ...props, ...change }))).toBe("");
  }
});

test("the editor starts closed without rendering the saved will, even after a rejoin", () => {
  const html = renderToStaticMarkup(createElement(WillEditor, props));
  expect(html).toContain("Your last will");
  expect(html).toContain('aria-expanded="false"');
  expect(html).not.toMatch(/textarea|script|Private &lt;/);
});

test("a failed initial read gives a retry message, never a false saved status", () => {
  const html = renderToStaticMarkup(createElement(WillEditor, { ...props, will: { failed: true } }));
  expect(html).toContain("Trying again.");
  expect(html).not.toContain("Saved.");
});
