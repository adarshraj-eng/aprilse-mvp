import { describe, expect, it } from "vitest";
import { hookFor } from "@/lib/hook";
import { samplePersona } from "@/lib/sample-persona";
import { SAMPLE_SLIPS } from "@/lib/samples";

describe("the hook after 'Looks right'", () => {
  it("Arjun: ₹26,000 a year to save, then the For you screen", () => {
    const h = hookFor(samplePersona("arjun"));
    expect([h.amount, h.per, h.colour, h.screen]).toEqual([26000, "year", "amber", "foryou"]);
    expect(h.title.en).toBe("You can save ₹26,000 a year in tax");
    expect(h.bars).toEqual({ now: 26000, after: 0 });
    expect(h.saving?.en).toBe("Save ₹26,000/yr");
  });

  it("Neha: tax cut that isn't owed comes first, per month, in red", () => {
    const h = hookFor(samplePersona("neha"));
    expect([h.per, h.colour, h.screen]).toEqual(["month", "red", "save"]);
    expect(h.title.en).toContain("that you don't owe");
    expect(h.amount).toBeGreaterThan(0);
  });

  it("Riya: the saving is worked out for her raise", () => {
    const h = hookFor(samplePersona("riya"));
    expect(h.eyebrow.en).toBe("From April 2027, after your raise");
    expect(h.amount).toBe(74100);
    expect(h.status.en).toBe("Tax OK");
  });

  it("Sunita: nothing to save, tax looks right, no saving in the pill", () => {
    const h = hookFor(samplePersona("sunita"));
    expect([h.amount, h.per, h.colour, h.saving]).toEqual([0, null, "green", null]);
  });

  it.each(SAMPLE_SLIPS.map((s) => s.id))("%s: every hook has English and Hindi text and a whole amount", (id) => {
    const h = hookFor(samplePersona(id));
    for (const w of [h.eyebrow, h.title, h.body, h.cta, h.status]) {
      expect(w.en.length).toBeGreaterThan(0);
      expect(w.hi.length).toBeGreaterThan(0);
    }
    expect(Number.isInteger(h.amount) && h.amount >= 0).toBe(true);
  });
});
