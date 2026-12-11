import { describe, expect, it } from "vitest";
import { advanceOn, fnfEstimate, gratuity, service, workingDaysAfter, type FnfInput } from "@/lib/fnf";
import { salaryTax } from "@/lib/tax";

const arjun: FnfInput = {
  monthlyGross: 1_08_333,
  monthlyBasicDa: 43_333,
  joined: "2019-06-01",
  lastDay: "2027-01-31",
  noticeDays: 90,
  servedDays: 60,
  leaveDays: 18,
  assetsReturned: true,
};

describe("service and gratuity", () => {
  it("counts the last day as worked", () => {
    expect(service("2019-06-01", "2024-05-31")).toEqual({ years: 5, days: 0, totalDays: 1827 });
  });
  it("rounds up more than six months over a year", () => {
    const g = gratuity(arjun);
    expect(g.serviceYears).toBe(7);
    expect(g.serviceDays).toBe(245);
    expect(g.yearsPaid).toBe(8);
  });
  it("uses half of pay when basic is under half (labour codes)", () => {
    const g = gratuity(arjun);
    expect(g.halfRule).toBe(true);
    expect(g.amount).toBe(Math.round((1_08_333 / 2) * 15 * 8 / 26));
  });
  it("uses basic + DA when it is half of pay or more", () => {
    const g = gratuity({ ...arjun, monthlyBasicDa: 60_000 });
    expect(g.halfRule).toBe(false);
    expect(g.amount).toBe(Math.round((60_000 * 15 * 8) / 26));
  });
  it("needs five years, or four years and 240 days", () => {
    expect(gratuity({ ...arjun, joined: "2022-03-01" }).eligible).toBe(true); // 4 years 337 days
    expect(gratuity({ ...arjun, joined: "2023-03-01" }).eligible).toBe(false); // 3 years 337 days
    expect(gratuity({ ...arjun, joined: "2022-06-01", lastDay: "2027-01-26" }).eligible).toBe(true); // 4 years 240 days
    expect(gratuity({ ...arjun, joined: "2022-06-01", lastDay: "2027-01-25" }).eligible).toBe(false); // 4 years 239 days
    expect(gratuity({ ...arjun, joined: "2024-01-01" }).eligible).toBe(false);
  });
  it("pays fixed-term staff after a year, for the time worked", () => {
    const g = gratuity({ ...arjun, joined: "2025-08-01", fixedTerm: true, monthlyBasicDa: 60_000 });
    expect(g.eligible).toBe(true);
    expect(g.yearsPaid).toBeCloseTo(1.5, 1);
  });
  it("stops at ₹20 lakh", () => {
    expect(gratuity({ ...arjun, joined: "1990-01-01", monthlyBasicDa: 5_00_000, monthlyGross: 8_00_000 }).amount).toBe(20_00_000);
  });
});

describe("the settlement", () => {
  const r = fnfEstimate(arjun);

  it("adds what's owed and takes off notice not served", () => {
    expect(r.daysWorkedInLastMonth).toBe(31);
    expect(r.lines.find((l) => l.key === "salary")!.amount).toBe(1_08_333);
    expect(r.lines.find((l) => l.key === "leave")!.amount).toBe(26_000);
    expect(r.noticeShortDays).toBe(30);
    expect(r.lines.find((l) => l.key === "notice")!.amount).toBe(1_08_333);
    expect(r.net).toBe(r.earned + r.policy - r.deductions);
  });

  it("leaves leave encashment tax-free within its limits", () => {
    expect(r.leaveTaxFree).toBe(26_000);
  });

  it("works out tax on the settlement on top of the year's pay so far", () => {
    // April to December paid: 9 months, then January's salary in the settlement: ₹10.8L in the year, under ₹12.75L.
    expect(r.tax).toBe(0);
    const rich = fnfEstimate({ ...arjun, monthlyGross: 2_00_000, monthlyBasicDa: 80_000, bonus: 1_00_000 });
    const before = salaryTax({ grossSalary: 9 * 2_00_000 }).total;
    const after = salaryTax({ grossSalary: 9 * 2_00_000 + 2_00_000 + 1_00_000 }).total;
    expect(rich.tax).toBe(after - before);
  });

  it("works out the last month's salary for the days worked", () => {
    const mid = fnfEstimate({ ...arjun, lastDay: "2027-02-14" });
    expect(mid.daysInLastMonth).toBe(28);
    expect(mid.daysWorkedInLastMonth).toBe(14);
    expect(mid.lines.find((l) => l.key === "salary")!.amount).toBe(Math.round(1_08_333 / 2));
  });

  it("can recover notice on basic pay, if that's the policy", () => {
    const b = fnfEstimate({ ...arjun, recoveryOn: "basic" });
    expect(b.lines.find((l) => l.key === "notice")!.amount).toBe(43_333);
  });

  it("shows when the person owes the company instead", () => {
    const owes = fnfEstimate({ ...arjun, joined: "2026-01-05", lastDay: "2026-12-05", servedDays: 0, leaveDays: 0, assetsReturned: false, assetRecovery: 60_000 });
    expect(owes.net).toBeLessThan(0);
    expect(owes.advance.eligible).toBe(false);
    expect(owes.advance.why).toBe("owes");
  });

  it("gives the dates the law sets", () => {
    expect(workingDaysAfter("2027-01-29", 2)).toBe("2027-02-02"); // Friday → Tuesday
    expect(r.wagesDueBy).toBe("2027-02-02");
    expect(r.gratuityDueBy).toBe("2027-03-02");
  });
});

describe("the advance", () => {
  const base = { net: 1_00_000, earned: 80_000, policy: 20_000, gross: 1_00_000, assetsReturned: true, noticeShortDays: 0 };
  it("is 80% when the settlement is mostly pay already earned", () => {
    expect(advanceOn(base)).toMatchObject({ eligible: true, amount: 80_000, share: 0.8, lowered: [] });
  });
  it("comes down 10 points a risk, never under 60%", () => {
    expect(advanceOn({ ...base, assetsReturned: false }).share).toBe(0.7);
    expect(advanceOn({ ...base, policy: 90_000, assetsReturned: false, noticeShortDays: 10 }).share).toBe(0.6);
  });
  it("never goes above two months' pay or ₹5 lakh", () => {
    expect(advanceOn({ ...base, net: 3_00_000, gross: 1_00_000 })).toMatchObject({ amount: 2_00_000, limitedBy: "limit" });
    expect(advanceOn({ ...base, net: 20_00_000, gross: 5_00_000 }).amount).toBe(5_00_000);
  });
  it("isn't offered on a tiny settlement", () => {
    expect(advanceOn({ ...base, net: 5_000 })).toMatchObject({ eligible: false, why: "small" });
  });
  it("always stays within 60–80% of the settlement when not limited", () => {
    for (const policy of [0, 50_000, 2_00_000])
      for (const assetsReturned of [true, false])
        for (const noticeShortDays of [0, 15]) {
          const a = advanceOn({ net: 1_50_000, earned: 1_00_000, policy, gross: 2_00_000, assetsReturned, noticeShortDays });
          expect(a.amount / 1_50_000).toBeGreaterThanOrEqual(0.6 - 0.001);
          expect(a.amount / 1_50_000).toBeLessThanOrEqual(0.8);
        }
  });
});
