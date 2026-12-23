// One saving everywhere: Home, Save, the buckets, Ask and the CA brief all take SmartPerks from lib/smartperks.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Nps } from "@/components/Nps";
import { Perks } from "@/components/Perks";
import { fallbackAnswer } from "@/lib/answers";
import { bucketsFor } from "@/lib/buckets";
import { buildFacts } from "@/lib/facts";
import { rupees } from "@/lib/format";
import { forYou, taxWith } from "@/lib/foryou";
import { annualBills, paydaySummary } from "@/lib/payday";
import type { EarnKey, SlipLine } from "@/lib/payslip";
import { personaFromSlip, type Persona } from "@/lib/personas";
import { samplePersona, sampleRead } from "@/lib/sample-persona";
import { SAMPLE_SLIPS } from "@/lib/samples";
import { perkLines, perksFor } from "@/lib/smartperks";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const slipWith = (monthly: number, lines: [EarnKey, string, number][]): Persona => {
  const base = sampleRead(SAMPLE_SLIPS.find((s) => s.id === "farhan")!);
  const earnings: SlipLine<EarnKey>[] = lines.map(([key, label, amount]) => ({ key, label, amount }));
  return personaFromSlip({ ...base, earnings, grossMonthly: monthly, annualGross: monthly * 12 });
};
const cases: [string, Persona][] = [
  ...SAMPLE_SLIPS.map((s): [string, Persona] => [s.id, samplePersona(s.id)]),
  ["a ₹7,200 fuel allowance", slipWith(1_50_000, [["basic", "Basic", 75_000], ["hra", "HRA", 30_000], ["special", "Special Allowance", 36_300], ["fuel", "Fuel Allowance", 7_200], ["phone", "Phone Allowance", 1_500]])],
  ["little flexible pay", slipWith(1_50_000, [["basic", "Basic", 1_00_000], ["hra", "HRA", 47_000], ["special", "Special Allowance", 3_000]])],
  ["no flexible pay", slipWith(1_50_000, [["basic", "Consolidated Pay", 1_50_000]])],
];

describe("SmartPerks saves the same on every screen", () => {
  it.each(cases)("%s", (_, p) => {
    const f = forYou(p);
    const g = f.at.salary;
    const perks = perksFor(p, g);
    const home = taxWith(p, f, f.save.filter((c) => c.key !== "nps").map((c) => c.key)).savedYear;
    expect(home).toBe(perks?.taxSaved ?? 0);
    const b = bucketsFor(p);
    if (b.kind !== "none") expect(b.taxBefore - b.taxAfter).toBe(perks!.taxSaved);
    if (!perks) return;
    expect(text(renderToStaticMarkup(<Nps persona={p} lang="en" salary={g} />))).toContain(`Saves ${rupees(perks.taxSaved)}/yr`);
    if (!annualBills(p)) expect(buildFacts(p)).toContain(`saves ${rupees(perks.taxSaved)}`);
  });

  it("a fuel allowance counts only up to what the tax rules allow, and says so", () => {
    const p = cases.find(([n]) => n.includes("7,200"))![1];
    expect(p.unclaimedAllowances).toEqual([{ label: "Fuel", monthly: 5_000, paid: 7_200 }, { label: "Phone", monthly: 1_500 }]);
    expect(annualBills(p)).toBe(78_000);
    expect(text(renderToStaticMarkup(<Perks persona={p} lang="en" />))).toContain("Of ₹7,200. The tax rules allow up to ₹5,000 a month.");
    expect(perkLines(p, p.annualGross).find((l) => l.perk === "fuel")).toMatchObject({ monthly: 5_000, paid: 7_200, onSlip: true });
    const b = bucketsFor(p);
    if (b.kind !== "none") expect(b.buckets.find((x) => x.key === "fuel")?.monthly).toBe(5_000);
  });

  it("with no pay to move, every screen points to employer NPS instead of a SmartPerks saving", () => {
    const p = cases.at(-1)![1];
    expect(perksFor(p, p.annualGross)).toBeNull();
    const step = paydaySummary(p).step!;
    expect(`${step.title.en} ${step.body.en}`).not.toContain("₹0 a year");
    expect(fallbackAnswer(p, "SmartPerks or NPS?", "en", "perks-or-nps")).toContain("no flexible pay");
    expect(text(renderToStaticMarkup(<Nps persona={p} lang="en" salary={p.annualGross} />))).toContain("Employer NPS can cut it");
  });
});
