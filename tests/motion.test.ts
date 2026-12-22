import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fill, swayFrames } from "@/components/motion";

const css = ["app/globals.css", "components/employer.css", "components/chat-extra.css"].map((f) => readFileSync(f, "utf8")).join("\n");

describe("motion stays smooth", () => {
  it("slides bars instead of stretching them", () => {
    expect(fill(40)).toEqual({ width: "100%", transform: "translateX(-60%)" });
    expect(fill(140).transform).toBe("translateX(0%)");
    expect(fill(-5).transform).toBe("translateX(-100%)");
    expect(fill(NaN).transform).toBe("translateX(-100%)");
  });

  it("sways from rest to rest with no sudden change of pace", () => {
    for (const [tilt, swings] of [[8, 1.5], [-8, 2.2], [4, 1.8]]) {
      const angles = swayFrames(tilt, swings).map((f) => Number(/rotate\((.*)deg\)/.exec(String(f.transform))![1]));
      expect(Math.abs(angles[0])).toBeLessThan(0.01);
      expect(Math.abs(angles.at(-1)!)).toBeLessThan(0.01);
      expect(Math.max(...angles.map(Math.abs))).toBeGreaterThan(Math.abs(tilt) * 0.5);
      const step = angles.slice(1).map((a, i) => a - angles[i]);
      const jolt = Math.max(...step.slice(1).map((s, i) => Math.abs(s - step[i])));
      expect(jolt).toBeLessThan(Math.abs(tilt) * 0.08);
    }
  });

  it("animates only what the graphics chip can move", () => {
    // Every @keyframes block: no sizes, positions or growing shadows.
    for (const [, name, body] of css.matchAll(/@keyframes ([\w-]+) \{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g)) {
      if (name === "landed") continue; // a ring that fades once, nothing moves
      expect(body, name).not.toMatch(/\b(width|height|left|top|margin|padding|box-shadow|stroke-dashoffset)\s*:/);
    }
    // Bars made of several parts are the only ones that still change width.
    const widths = [...css.matchAll(/^([^\n{]*)\{[^}]*transition:[^;}]*\b(?:width|left|top)\b/gm)].map((m) => m[1].trim());
    expect(widths).toEqual([".sw-track i"]);
  });
});
