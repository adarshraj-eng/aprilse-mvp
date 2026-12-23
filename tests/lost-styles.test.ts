import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("the fix-a-number button on the check screen has its own style", () => {
  const css = readFileSync("app/globals.css", "utf8");
  const used = readFileSync("components/Review.tsx", "utf8").match(/className="([\w-]+)" onClick=\{\(\) => setEditing\(true\)\}/)?.[1];
  expect(used).toBeTruthy();
  expect(css).toContain(`.${used} {`);
});
