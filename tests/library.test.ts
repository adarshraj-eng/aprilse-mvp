import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NO_FILTERS, filterCount, groupByPerson, initials, matches, monthRange, parseQuery, passes, type Entry } from "@/lib/library";
import { paydaySummary } from "@/lib/payday";
import { readPages, sortSlips } from "@/lib/payslip-many";
import { pdfPages } from "@/lib/payslip-pdf";
import { personaFromSlip } from "@/lib/personas";
import { sampleRead } from "@/lib/sample-persona";
import { SAMPLE_SLIPS } from "@/lib/samples";

// The library after uploading every sample at once: Arjun's 6 months plus five other people's December.
const entries: Entry[] = await (async () => {
  const six = readPages(await pdfPages(new Uint8Array(readFileSync(path.join(__dirname, "..", "public", "samples", "arjun-6-months.pdf")))));
  const others = ["riya", "sunita", "neha", "farhan", "meera"].map((id) => sampleRead(SAMPLE_SLIPS.find((s) => s.id === id)!));
  const files: Record<string, string> = { "Riya Sharma": "riya-photo.png", "Neha Kulkarni": "neha.pdf" };
  return sortSlips([...six.slips.map((s) => ({ ...s, file: "arjun-6-months.pdf" })), ...others.map((s) => ({ ...s, file: files[s.name!] ?? "x.pdf", source: s.name === "Riya Sharma" ? ("ai" as const) : ("device" as const) }))]).map(
    (slip, i) => ({ id: `e${i}`, slip, colour: paydaySummary(personaFromSlip(slip)).colour }),
  );
})();

const search = (q: string) => entries.filter((e) => matches(e.slip, parseQuery(q))).map((e) => `${e.slip.name?.split(" ")[0]} ${e.slip.month}`);

describe("search understands months and years as people type them", () => {
  it.each([
    ["dec 2026", 6],
    ["December 2026", 6],
    ["dec-26", 6],
    ["dec 26", 6],
    ["12/2026", 6],
    ["दिसंबर", 6],
    ["2026", 11],
    ["nov", 1],
    ["sept 2026", 1],
    ["2025", 0],
  ])("%s → %i payslips", (q, n) => {
    expect(search(q)).toHaveLength(n);
  });

  it("finds every payslip for a month, across people and files", () => {
    expect(search("dec 2026").sort()).toEqual(
      ["Arjun December 2026", "Farhan December 2026", "Meera December 2026", "Neha December 2026", "Riya December 2026", "Sunita December 2026"].sort(),
    );
  });

  it("names, jobs and files narrow it down", () => {
    expect(search("arjun 2026")).toHaveLength(6);
    expect(search("arjun nov")).toEqual(["Arjun November 2026"]);
    expect(search("nurse")).toEqual(["Sunita December 2026"]);
    expect(search("photo")).toEqual(["Riya December 2026"]);
    expect(search("aug oct arjun").sort()).toEqual(["Arjun August 2026", "Arjun October 2026"]);
  });

  it("doesn't take names for months", () => {
    expect(parseQuery("janaki marketing mayank")).toEqual({ months: [], years: [], words: ["janaki", "marketing", "mayank"] });
    expect(parseQuery("jan 2027 sept")).toEqual({ months: [0, 8], years: [2027], words: [] });
  });
});

describe("one group per person", () => {
  it("splits different names into their own groups, latest month first", () => {
    const groups = groupByPerson(entries);
    expect(groups.map((g) => [g.name, g.entries.length])).toEqual([
      ["Arjun Mehta", 6],
      ["Farhan Ali", 1],
      ["Meera Nair", 1],
      ["Neha Kulkarni", 1],
      ["Riya Sharma", 1],
      ["Sunita Devi", 1],
    ]);
    expect(groups[0].entries.map((e) => e.slip.month)[0]).toBe("December 2026");
    expect(monthRange(groups[0].entries)).toBe("Jul–Dec 2026");
    expect(initials("Arjun Mehta")).toBe("AM");
    expect(initials(null)).toBe("?");
  });

  it("the same person with different spacing or capitals is one group", () => {
    const riya = entries.find((e) => e.slip.name === "Riya Sharma")!;
    const again = { ...riya, id: "x", slip: { ...riya.slip, name: "RIYA  sharma", month: "November 2026" } };
    expect(groupByPerson([riya, again])).toHaveLength(1);
  });
});

describe("filters", () => {
  const count = (f: Partial<typeof NO_FILTERS>) => entries.filter((e) => passes(e, { ...NO_FILTERS, ...f })).length;
  it("by person, year, month, who read it and tax check", () => {
    expect(count({})).toBe(11);
    expect(count({ people: ["arjun mehta"] })).toBe(6);
    expect(count({ years: [2026], months: [11] })).toBe(6);
    expect(count({ months: [6, 7] })).toBe(2);
    expect(count({ source: "ai" })).toBe(1);
    expect(count({ tax: "red" })).toBe(1);
    expect(filterCount({ ...NO_FILTERS, people: ["a"], years: [2026], tax: "red" })).toBe(3);
  });
});
