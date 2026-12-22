import { describe, expect, it } from "vitest";
import { allChipsFor } from "@/lib/answers";
import { PLACES, PLACE_IDS, placeFits, placesFor, splitTrailer } from "@/lib/places";
import { samplePersona as getPersona } from "@/lib/sample-persona";

const people = ["riya", "arjun", "neha", "farhan", "sunita", "meera", "vikram"].flatMap((id) => {
  try {
    return [getPersona(id)];
  } catch {
    return [];
  }
});

describe("where an answer can be seen", () => {
  it("every suggested question leads somewhere that fits the payslip", () => {
    expect(people.length).toBeGreaterThan(4);
    for (const p of people)
      for (const c of allChipsFor(p)) {
        const ids = placesFor(p, c.en, c.id);
        expect(ids.length, `${p.name}: ${c.id}`).toBeGreaterThan(0);
        expect(ids.length).toBeLessThanOrEqual(2);
        for (const id of ids) expect(placeFits(p, id)).toBe(true);
      }
  });

  it.each([
    ["Which tax regime is better, old or new?", "regime"],
    ["I changed jobs in October, will I pay more tax?", "switch"],
    ["I am resigning next month, what is my final settlement?", "leaving"],
    ["I got an income tax notice", "ca"],
    ["What if I get a 20% raise?", "raise"],
    ["What is HRA?", "payslip"],
    ["Is my tax being cut right?", "tax-check"],
    ["मैंने नौकरी बदली है", "switch"],
  ] as const)("%s", (q, id) => expect(placesFor(getPersona("arjun"), q)).toContain(id));

  it("offers nothing for a question that isn't about pay", () => {
    for (const q of ["What is the capital of France?", "Give me a sleep tip", "Who won the match?"]) expect(placesFor(getPersona("arjun"), q)).toEqual([]);
  });

  it("puts the AI's picks first, and never offers the same card twice or one that has nothing to show", () => {
    expect(placesFor(getPersona("arjun"), "How do I save tax?", "cut-tax", ["regime", "perks"])).toEqual(["regime", "perks"]);
    expect(placesFor(getPersona("arjun"), "nps?", "nps", ["perks", "nps"])).toEqual(["nps"]);
    expect(placesFor(getPersona("riya"), "x", undefined, ["fix-tax"])).toEqual([]);
  });

  it("every place has both languages", () => {
    for (const id of PLACE_IDS) for (const w of [PLACES[id].title, PLACES[id].sub]) expect(w.en && w.hi).toBeTruthy();
  });
});

describe("the two lines after the AI's answer", () => {
  it("become follow-ups and places, and leave the answer clean", () => {
    expect(splitTrailer("New wins for you.\nNEXT: Add my rent | What about NPS? | Talk to a CA\nSHOW: regime | nps\nRULES: [hra]")).toEqual({
      text: "New wins for you.",
      options: ["Add my rent", "What about NPS?", "Talk to a CA"],
      places: ["regime", "nps"],
      rules: ["hra"],
    });
  });
  it("survives odd forms", () => {
    expect(splitTrailer("Hi.\n**NEXT:** 1. One thing | 2. \"Two\" | none | " + "x".repeat(90) + "\n**SHOW:** none")).toEqual({ text: "Hi.", options: ["One thing", "Two"], places: [], rules: [] });
    expect(splitTrailer("Just an answer.")).toEqual({ text: "Just an answer.", options: [], places: [], rules: [] });
    expect(splitTrailer("A.\nSHOW: https://evil.example | admin | regime, regime")).toEqual({ text: "A.", options: [], places: ["regime"], rules: [] });
  });
});
