import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Regime } from "@/components/Regime";
import { fallbackAnswer } from "@/lib/answers";
import { buildFacts } from "@/lib/facts";
import { breakEvenDeductions, compareRegimes, hraExemption, oldRegimeTax, oldTaxOnIncome, regimeInputs } from "@/lib/regime";
import { samplePersona } from "@/lib/sample-persona";
import { salaryTax } from "@/lib/tax";

describe("old regime tax, 2026-27", () => {
  it.each([
    [5_00_000, 0], // rebate up to ₹5 lakh taxable
    [5_00_100, 13_021], // no marginal relief in the old regime: 12,520 + 4% cess = 13,020.8
    [7_00_000, 54_600], // 12,500 + 20% of 2L, + 4% cess
    [10_00_000, 1_17_000], // 12,500 + 1,00,000, + 4% cess
    [15_00_000, 2_73_000], // + 30% of 5L
  ])("taxable %i → tax %i", (taxable, tax) => {
    expect(oldTaxOnIncome(taxable).total).toBe(tax);
  });

  it("adds surcharge above ₹50 lakh, with marginal relief at the threshold", () => {
    const at = oldTaxOnIncome(50_00_000).total;
    const just = oldTaxOnIncome(50_10_000).total;
    expect(oldTaxOnIncome(50_10_000).surcharge).toBeGreaterThan(0);
    expect(just - at).toBeLessThanOrEqual(10_000 * 1.04 + 1);
  });

  it("HRA exemption is the least of HRA, rent above 10% of basic, and 40% or 50% of basic", () => {
    expect(hraExemption(2_28_000, 2_40_000, 5_70_000, false)).toBe(1_83_000); // rent − 10% of basic
    expect(hraExemption(2_28_000, 6_00_000, 5_70_000, false)).toBe(2_28_000); // 40% of basic = HRA
    expect(hraExemption(3_60_000, 6_00_000, 7_20_000, true)).toBe(3_60_000); // metro 50% = 3.6L, HRA 3.6L
    expect(hraExemption(2_28_000, 30_000, 5_70_000, true)).toBe(0); // rent below 10% of basic
  });

  it("caps every deduction at its limit", () => {
    const r = oldRegimeTax({
      grossSalary: 30_00_000,
      basicDa: 12_00_000,
      hraReceived: 0,
      professionalTax: 6_000,
      employeePf: 1_44_000,
      other80C: 2_00_000,
      ownNps: 90_000,
      health: 60_000,
      homeLoanInterest: 3_50_000,
    });
    // 50,000 standard + 2,500 PT + 1,50,000 80C + 50,000 NPS + 25,000 health + 2,00,000 home loan
    expect(r.deductions).toBe(4_77_500);
    expect(r.taxableIncome).toBe(30_00_000 - 4_77_500);
  });
});

describe("break-even: deductions the old regime needs to win (matches the tax guide's table)", () => {
  it.each([
    [10_00_000, 5_00_000],
    [12_75_000, 7_75_000],
    [15_00_000, 5_94_000],
    [18_00_000, 6_92_000],
    [20_00_000, 7_59_000],
    [25_00_000, 8_50_000],
  ])("salary %i → about %i", (gross, expected) => {
    const newTax = salaryTax({ grossSalary: gross }).total;
    expect(Math.abs(breakEvenDeductions(gross, newTax) - expected)).toBeLessThanOrEqual(1_000);
  });
});

describe("old versus new for a payslip", () => {
  it("reads basic, HRA, PF and professional tax from the payslip", () => {
    const i = regimeInputs(samplePersona("farhan"));
    expect(i.grossSalary).toBe(18_00_000);
    expect(i.basicDa).toBe(7_20_000);
    expect(i.hraReceived).toBe(3_60_000);
    expect(i.employeePf).toBeGreaterThan(0);
  });

  it("with only the payslip, the new regime wins for Farhan, and says how far off the old regime is", () => {
    const c = compareRegimes(samplePersona("farhan"));
    expect(c.better).toBe("new");
    expect(c.newTax).toBe(1_50_800);
    expect(c.breakEven).toBe(6_92_000);
    expect(c.shortBy).toBe(c.breakEven - c.old.deductions);
    expect(c.fromPayslip).toBe(c.old.deductions);
  });

  it("with rent in a metro, full 80C, health cover, a home loan and own NPS, the old regime wins", () => {
    const c = compareRegimes(samplePersona("farhan"), { rentMonthly: 40_000, metro: true, other80C: 1_50_000, ownNps: 50_000, health: 25_000, healthParents: 0, parents60: false, homeLoanInterest: 2_00_000 });
    expect(c.better).toBe("old");
    expect(c.old.total).toBeLessThan(c.newTax);
    expect(c.saving).toBe(c.newTax - c.old.total);
    expect(c.shortBy).toBe(0);
  });

  it("up to ₹12.75 lakh the new regime is ₹0, so the old regime can't beat it", () => {
    for (const id of ["riya", "sunita", "neha"]) {
      const c = compareRegimes(samplePersona(id));
      expect(c.newTax).toBe(0);
      expect(c.better === "new" || c.better === "same").toBe(true);
    }
  });
});

describe("the old-or-new card and the chat", () => {
  const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
  const card = (id: string, lang: "en" | "hi" = "en") => text(renderToStaticMarkup(createElement(Regime, { persona: samplePersona(id), lang })));

  it("gives a verdict from the payslip alone, with both taxes and the break-even", () => {
    const t = card("farhan");
    for (const s of ["Old or new regime", "New regime wins, unless your deductions pass ₹6,92,000", "Add your rent and savings below to compare properly", "₹1,50,800", "Deductions counted", "Rent you pay a month", "Bengaluru, Hyderabad, Pune or Ahmedabad", "Other 80C savings a year", "Health insurance premium a year", "Home-loan interest a year", "Your own NPS a year", "Show the old-regime working", "Nothing you type here leaves your phone"])
      expect(t).toContain(s);
  });

  it("up to ₹12.75 lakh it simply says the new regime is ₹0, with no form", () => {
    const t = card("riya");
    expect(t).toContain("New regime: ₹0 tax");
    expect(t).not.toContain("Rent you pay a month");
  });

  it("works in Hindi", () => {
    expect(card("farhan", "hi")).toContain("पुरानी या नई व्यवस्था");
  });

  it("the chat gets the same numbers", () => {
    const f = buildFacts(samplePersona("farhan"));
    expect(f).toContain("REGIME COMPARISON");
    expect(f).toContain("pass ₹6,92,000");
    expect(buildFacts(samplePersona("riya"))).toContain("REGIME COMPARISON: on ₹11.4L the new regime's tax is ₹0");
  });

  it.each([
    "Which tax regime is better for me, old or new?",
    "new or old: which should I pick?",
    "should I switch regime?",
    "मेरे लिए कौन सी व्यवस्था बेहतर है?",
    "Should I pick the old tax regime?",
  ])("answers a regime question in any wording: %s", (q) => {
    const a = fallbackAnswer(samplePersona("farhan"), q, /[ऀ-ॿ]/.test(q) ? "hi" : "en");
    expect(a).toMatch(/₹6,92,000/);
  });
});
