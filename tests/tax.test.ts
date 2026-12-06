import { describe, expect, it } from "vitest";
import {
  ZERO_TAX_GROSS,
  checkTds,
  marginalReliefEndGross,
  maxEmployerNps,
  minNpsForZeroTax,
  npsCheck,
  perksOption,
  SMARTPERKS_TYPICAL_MAX,
  raiseImpact,
  salaryTax,
  slabTax,
  taxOnIncome,
} from "@/lib/tax";

// The seven cases from the MVP plan. These must pass before the demo.
describe("MVP plan test cases", () => {
  it("Riya, ₹13.5L gross: taxable ₹12.75L, tax ₹71,250 + cess = ₹74,100", () => {
    const r = salaryTax({ grossSalary: 13_50_000 });
    expect(r.taxableIncome).toBe(12_75_000);
    expect(r.slabTax).toBe(71_250);
    expect(r.marginalRelief).toBe(0);
    expect(r.cess).toBe(2_850);
    expect(r.total).toBe(74_100);
  });

  it("Riya + ₹94,500 employer NPS: taxable ₹11,80,500, tax ₹0", () => {
    const r = salaryTax({ grossSalary: 13_50_000, employerNps: 94_500 });
    expect(r.taxableIncome).toBe(11_80_500);
    expect(r.total).toBe(0);
  });

  it("Minimum employer NPS for Riya to reach ₹0 is ₹75,000", () => {
    expect(minNpsForZeroTax({ grossSalary: 13_50_000 })).toBe(75_000);
    expect(salaryTax({ grossSalary: 13_50_000, employerNps: 75_000 }).total).toBe(0);
    expect(salaryTax({ grossSalary: 13_50_000, employerNps: 74_999 }).total).toBeGreaterThan(0);
  });

  it("P02, ₹12.8L gross: taxable ₹12.05L, marginal relief → ₹5,000 + cess = ₹5,200", () => {
    const r = salaryTax({ grossSalary: 12_80_000 });
    expect(r.taxableIncome).toBe(12_05_000);
    expect(r.slabTax).toBe(60_750);
    expect(r.marginalRelief).toBe(55_750);
    expect(r.total).toBe(5_200);
  });

  it("Arjun, ₹13L gross: taxable ₹12.25L, marginal relief → ₹25,000 + cess = ₹26,000", () => {
    const r = salaryTax({ grossSalary: 13_00_000 });
    expect(r.taxableIncome).toBe(12_25_000);
    expect(r.total).toBe(26_000);
  });

  it("Sunita, ₹2.4L gross: tax ₹0, and any tax cut from salary is flagged", () => {
    const r = salaryTax({ grossSalary: 2_40_000 });
    expect(r.total).toBe(0);
    expect(checkTds(r.total, 500).status).toBe("wrongly-cut");
    expect(checkTds(r.total, 0).status).toBe("ok");
  });

  it("Exactly ₹12.75L gross: taxable ₹12L, tax ₹0", () => {
    const r = salaryTax({ grossSalary: 12_75_000 });
    expect(r.taxableIncome).toBe(12_00_000);
    expect(r.rebate).toBe(60_000);
    expect(r.total).toBe(0);
    expect(ZERO_TAX_GROSS).toBe(12_75_000);
  });
});

describe("slabs", () => {
  it.each([
    [0, 0],
    [4_00_000, 0],
    [8_00_000, 20_000],
    [12_00_000, 60_000],
    [16_00_000, 1_20_000],
    [20_00_000, 2_00_000],
    [24_00_000, 3_00_000],
    [30_00_000, 4_80_000],
  ])("slab tax on ₹%i is ₹%i", (income, tax) => {
    expect(slabTax(income)).toBe(tax);
  });

  it("₹1 above ₹12L taxable costs ₹1 + cess, not ₹60,000", () => {
    expect(taxOnIncome(12_00_001).total).toBe(1);
    expect(taxOnIncome(12_00_100).total).toBe(104);
  });

  it("₹20L gross: no relief, full slab tax + cess", () => {
    const r = salaryTax({ grossSalary: 20_00_000 });
    expect(r.taxableIncome).toBe(19_25_000);
    expect(r.total).toBe(Math.round((1_20_000 + 3_25_000 * 0.2) * 1.04));
  });

  it("surcharge above ₹50L is limited by marginal relief", () => {
    const r = taxOnIncome(51_00_000);
    expect(r.slabTax).toBe(11_10_000);
    expect(r.surcharge).toBe(70_000); // not ₹1,11,000: tax + surcharge capped at ₹10.8L + ₹1L
    expect(r.total).toBe(12_27_200);
  });

  it("never returns negative tax", () => {
    expect(salaryTax({ grossSalary: 50_000 }).total).toBe(0);
    expect(salaryTax({ grossSalary: 0 }).taxableIncome).toBe(0);
  });
});

describe("bill claims (Arjun's fuel and phone allowance)", () => {
  it("claiming ₹42,000 of bills takes Arjun's tax from ₹26,000 to ₹0", () => {
    const r = salaryTax({ grossSalary: 13_00_000, exemptReimbursements: 42_000 });
    expect(r.taxableIncome).toBe(11_83_000);
    expect(r.total).toBe(0);
  });
});

describe("outside income (Sunita's home-care work)", () => {
  it("₹65,000 of fees on top of ₹2.4L salary is still tax-free, so ₹6,500 cut can come back", () => {
    const r = salaryTax({ grossSalary: 2_40_000, otherIncome: 65_000 });
    expect(r.taxableIncome).toBe(2_30_000);
    expect(r.total).toBe(0);
  });
});

describe("TDS check", () => {
  it("matches within tolerance", () => {
    expect(checkTds(74_100, 6_175).status).toBe("ok");
    expect(checkTds(74_100, 6_000).status).toBe("ok");
  });
  it("flags too much and too little", () => {
    expect(checkTds(26_000, 5_525).status).toBe("too-high");
    expect(checkTds(74_100, 3_000).status).toBe("too-low");
  });
  it("reports expected monthly tax and the gap", () => {
    const c = checkTds(26_000, 5_525);
    expect(c.expectedMonthly).toBe(2_167);
    expect(c.difference).toBe(3_358);
  });
});

describe("employer NPS check (Riya after the raise)", () => {
  const riya = { grossSalary: 13_50_000, annualBasic: 6_75_000, employerPf: 81_000 };

  it("allows up to 14% of basic", () => {
    expect(maxEmployerNps(6_75_000)).toBe(94_500);
    expect(maxEmployerNps(60_00_000, 7_00_000)).toBe(50_000); // ₹7.5L retirement cap
  });

  it("finds the smallest NPS for zero tax and what it does to monthly cash", () => {
    const c = npsCheck(riya);
    expect(c.withoutNps.total).toBe(74_100);
    expect(c.zeroTax).not.toBeNull();
    expect(c.zeroTax!.employerNps).toBe(75_000);
    expect(c.zeroTax!.tax).toBe(0);
    expect(c.zeroTax!.monthlyCashChange).toBe(-75);
    expect(c.zeroTax!.monthlyToNps).toBe(6_250);
  });

  it("shows the maximum option too", () => {
    const c = npsCheck(riya);
    expect(c.max.employerNps).toBe(94_500);
    expect(c.max.tax).toBe(0);
    expect(c.max.taxSaved).toBe(74_100);
    expect(c.max.monthlyCashChange).toBe(-1_700);
  });

  it("offers no zero-tax option when NPS can't get there", () => {
    const c = npsCheck({ grossSalary: 30_00_000, annualBasic: 12_00_000 });
    expect(c.zeroTax).toBeNull();
    expect(c.max.taxSaved).toBeGreaterThan(0);
  });

  it("offers nothing to save when tax is already nil", () => {
    const c = npsCheck({ grossSalary: 11_40_000, annualBasic: 5_70_000 });
    expect(c.withoutNps.total).toBe(0);
    expect(c.zeroTax).toBeNull();
    expect(c.max.taxSaved).toBe(0);
  });
});

describe("SmartPerks option", () => {
  it("Riya after the raise: ₹75,000 of SmartPerks takes ₹74,100 to ₹0", () => {
    const o = perksOption({ grossSalary: 13_50_000 })!;
    expect(o.amount).toBe(75_000);
    expect(o.monthly).toBe(6_250);
    expect(o.tax).toBe(0);
    expect(o.taxSaved).toBe(74_100);
  });

  it("nothing to offer when tax is already ₹0", () => {
    expect(perksOption({ grossSalary: 11_40_000 })).toBeNull();
  });

  it("stays within a typical yearly ceiling on big salaries", () => {
    const o = perksOption({ grossSalary: 30_00_000 })!;
    expect(o.amount).toBe(SMARTPERKS_TYPICAL_MAX);
    expect(o.tax).toBeGreaterThan(0);
    expect(o.taxSaved).toBeGreaterThan(0);
  });
});

describe("raise alert", () => {
  it("Riya's raise from ₹11.4L to ₹13.5L crosses the zero-tax line", () => {
    const r = raiseImpact(11_40_000, 13_50_000);
    expect(r.raise).toBe(2_10_000);
    expect(r.extraTax).toBe(74_100);
    expect(r.keptAfterTax).toBe(1_35_900);
    expect(r.crossesZeroTaxLine).toBe(true);
    expect(r.inMarginalReliefZone).toBe(false);
  });

  it("a raise into the relief zone can leave less in hand than before", () => {
    const r = raiseImpact(12_75_000, 13_40_000);
    expect(r.inMarginalReliefZone).toBe(true);
    expect(r.extraTax).toBe(67_600);
    expect(r.keptAfterTax).toBe(-2_600);
  });

  it("marginal relief ends near ₹13.46L gross", () => {
    const end = marginalReliefEndGross();
    expect(end).toBe(13_45_588);
    expect(salaryTax({ grossSalary: end }).marginalRelief).toBeGreaterThanOrEqual(0);
    expect(salaryTax({ grossSalary: end + 100 }).marginalRelief).toBe(0);
  });
});
