import { describe, expect, it } from "vitest";
import { isoDate, monthOrder, type PayslipRead } from "@/lib/payslip";
import { salaryTax } from "@/lib/tax";
import {
  isoToOrder,
  jobYear,
  joinedThisYear,
  lateInterest,
  monthLabel,
  sortOldSlips,
  switchCheck,
  taxYearOf,
  type MonthPay,
} from "@/lib/switch";

const at = (m: string) => monthOrder(m)!;
const pay = (month: string, gross: number, tds: number, extra: Partial<MonthPay> = {}): MonthPay => ({
  order: at(month),
  gross,
  regular: gross,
  tds,
  employerNps: 0,
  estimated: false,
  ...extra,
});

describe("dates and months", () => {
  it("reads joining dates the ways payslips print them", () => {
    expect(isoDate("1 Oct 2026")).toBe("2026-10-01");
    expect(isoDate("01-Oct-26")).toBe("2026-10-01");
    expect(isoDate("1st October 2026")).toBe("2026-10-01");
    expect(isoDate("October 1, 2026")).toBe("2026-10-01");
    expect(isoDate("01/10/2026")).toBe("2026-10-01");
    expect(isoDate("01.10.2026")).toBe("2026-10-01");
    expect(isoDate("2026-10-01")).toBe("2026-10-01");
    expect(isoDate("31/02/2026")).toBeNull();
    expect(isoDate("Engineering")).toBeNull();
  });
  it("puts January to March in the tax year that started the April before", () => {
    expect(taxYearOf(at("January 2027"))).toBe(2026);
    expect(taxYearOf(at("April 2026"))).toBe(2026);
    expect(taxYearOf(at("March 2026"))).toBe(2025);
    expect(monthLabel(isoToOrder("2026-10-15")!)).toBe("October 2026");
  });
});

describe("a mid-year job switch: the mentor's case", () => {
  // Old job April to September at ₹1.4L a month, tax cut on its own ₹16.8L year.
  // New job from October at ₹1.6L a month; it sees only ₹9.6L, under the rebate line, so cuts nothing.
  const oldMonths = ["April", "May", "June", "July", "August", "September"].map((m) => pay(`${m} 2026`, 1_40_000, 10_487));
  const oldJob = jobYear(oldMonths, at("April 2026"), at("September 2026"))!;
  const r = switchCheck({ joined: at("October 2026"), current: pay("December 2026", 1_60_000, 0), old: oldJob });

  it("adds both jobs into one year and works out the tax once", () => {
    expect(oldJob.gross).toBe(8_40_000);
    expect(oldJob.tds).toBe(62_922);
    expect(r.next.gross).toBe(9_60_000);
    expect(r.correct.grossSalary).toBe(18_00_000);
    expect(r.correct.standardDeduction).toBe(75_000); // once, not twice
    expect(r.correct.taxableIncome).toBe(17_25_000);
    expect(r.correct.total).toBe(1_50_800);
  });
  it("finds the gap the employers leave between them", () => {
    expect(r.projectedCut).toBe(62_922);
    expect(r.gap).toBe(87_878);
    expect(r.status).toBe("short");
    expect(r.newAlone.total).toBe(0);
    expect(r.employerKnows).toBe("no");
  });
  it("splits the gap into the deduction given twice and the slabs used twice", () => {
    // ₹75,000 taken off again: tax on ₹16.5L is ₹1,35,200, ₹15,600 less.
    expect(r.causes.doubleDeduction).toBe(15_600);
    expect(r.causes.splitSlabs).toBe(87_878 - 15_600);
  });
  it("closes the gap with extra tax over January to March", () => {
    expect(r.monthsLeft).toBe(3);
    expect(r.perMonth).toBe(29_300);
    expect(r.newMonthlyTds).toBe(29_300);
    expect(r.perMonth * r.monthsLeft).toBeGreaterThanOrEqual(r.gap);
  });
  it("prices leaving it open: interest for late advance tax", () => {
    // 3% on ₹13,100, ₹39,500 and ₹65,800, 1% on ₹87,800, and 4% (April to July) on ₹87,800.
    expect(r.interestIfLeft).toBe(393 + 1_185 + 1_974 + 878 + 3_512);
  });
});

describe("other switches", () => {
  it("is on track when the new employer was told about the old job", () => {
    const old = { gross: 6_00_000, tds: 15_000 };
    const correct = salaryTax({ grossSalary: 6_00_000 + 6 * 1_20_000 }).total; // ₹13.2L
    const monthly = Math.round((correct - 15_000) / 6);
    const r = switchCheck({ joined: at("October 2026"), current: pay("November 2026", 1_20_000, monthly), old });
    expect(r.status).toBe("on-track");
    expect(r.employerKnows).toBe("yes");
    expect(r.causes.doubleDeduction).toBe(0);
    expect(r.perMonth).toBe(0);
  });

  it("finds tax cut twice: both jobs under ₹12.75L together, but the old one cut tax anyway", () => {
    const r = switchCheck({ joined: at("August 2026"), current: pay("September 2026", 60_000, 0), old: { gross: 4 * 50_000, tds: 8_000 } });
    // ₹2L + 8 × ₹60,000 = ₹6.8L: no tax for the year.
    expect(r.correct.total).toBe(0);
    expect(r.gap).toBe(-8_000);
    expect(r.status).toBe("over");
    expect(r.dueAtFiling).toBe(0);
    expect(r.interestIfLeft).toBe(0);
  });

  it("has no overlap for someone who joined in April", () => {
    const r = switchCheck({ joined: at("April 2026"), current: pay("June 2026", 1_00_000, 0), old: { gross: 0, tds: 0 } });
    expect(r.status).toBe("no-overlap");
  });

  it("leaves nothing to fix by payroll on a March payslip: the gap is paid when filing", () => {
    const r = switchCheck({ joined: at("January 2027"), current: pay("March 2027", 2_00_000, 0), old: { gross: 15_00_000, tds: 1_00_000 } });
    expect(r.monthsLeft).toBe(0);
    expect(r.perMonth).toBe(0);
    expect(r.status).toBe("short");
    expect(r.dueAtFiling).toBe(r.gap);
    expect(r.interestIfLeft).toBeGreaterThan(0);
  });

  it("counts a bonus month once and takes later months at regular pay", () => {
    const current = pay("October 2026", 1_50_000, 5_000, { regular: 1_00_000 }); // ₹50,000 joining bonus this month
    const r = switchCheck({ joined: at("October 2026"), current, old: { gross: 6 * 90_000, tds: 6 * 3_000 } });
    expect(r.next.gross).toBe(1_50_000 + 5 * 1_00_000);
    expect(r.correct.grossSalary).toBe(5_40_000 + 6_50_000);
  });

  it("uses the new job's own payslips for months already paid", () => {
    const r = switchCheck({
      joined: at("September 2026"),
      current: pay("November 2026", 1_00_000, 4_000),
      newJobSlips: [pay("September 2026", 50_000, 0), pay("October 2026", 1_00_000, 2_000)],
      old: { gross: 5 * 80_000, tds: 5 * 2_500 },
    });
    // September (half month) + October + November + December to March at ₹1L.
    expect(r.next.gross).toBe(50_000 + 1_00_000 + 1_00_000 + 4 * 1_00_000);
    expect(r.next.tdsProjected).toBe(0 + 2_000 + 4_000 + 4 * 4_000);
    expect(r.next.fromSlips).toBe(3);
  });

  it("counts employer NPS from both jobs as a deduction", () => {
    const r = switchCheck({
      joined: at("October 2026"),
      current: pay("October 2026", 1_50_000, 0, { employerNps: 7_000 }),
      old: { gross: 9_00_000, tds: 60_000, employerNps: 30_000 },
    });
    expect(r.correct.employerNps).toBe(30_000 + 6 * 7_000);
  });
});

describe("the old job's payslips", () => {
  const slip = (month: string, gross: number, tds: number, name = "Karan Mehta", oneOff = 0): PayslipRead => ({
    month,
    name,
    designation: null,
    location: null,
    annualGross: gross * 12,
    annualGrossPrinted: false,
    earnings: [
      { key: "basic", label: "Basic", amount: gross - oneOff },
      ...(oneOff ? [{ key: "other" as const, label: "Bonus", amount: oneOff, oneOff: true }] : []),
    ],
    deductions: [],
    tds,
    employerNps: 0,
    grossMonthly: gross,
    net: gross - tds,
    raise: null,
    warnings: [],
    file: `${month}.pdf`,
  });

  it("keeps the months that count and says why it skipped the others", () => {
    const range = { from: at("April 2026"), to: at("September 2026") };
    const { pays, skipped } = sortOldSlips(
      [
        slip("May 2026", 1_40_000, 10_487),
        slip("May 2026", 1_40_000, 10_487),
        slip("March 2026", 1_30_000, 9_000),
        slip("October 2026", 1_60_000, 0),
        slip("June 2026", 1_40_000, 10_487, "Riya Sharma"),
        { ...slip("July 2026", 1_40_000, 10_487), month: null },
        slip("April 2026", 1_40_000, 10_487),
      ],
      range,
      "Karan Mehta",
    );
    expect(pays.map((p) => monthLabel(p.order))).toEqual(["April 2026", "May 2026"]);
    expect(skipped.map((s) => s.why)).toEqual(["repeat", "other-year", "outside", "other-person", "no-month"]);
  });

  it("fills missing months from a month without a bonus", () => {
    const pays = [slip("April 2026", 1_40_000, 10_000), slip("June 2026", 2_40_000, 40_000, "Karan Mehta", 1_00_000)]
      .map((s) => ({ order: at(s.month!), gross: s.grossMonthly, regular: s.grossMonthly - (s.earnings[1]?.amount ?? 0), tds: s.tds, employerNps: 0, estimated: false }));
    const job = jobYear(pays, at("April 2026"), at("September 2026"))!;
    expect(job.estimated).toBe(4);
    // April and June as read; May, July, August, September like April.
    expect(job.gross).toBe(1_40_000 + 2_40_000 + 4 * 1_40_000);
    expect(job.tds).toBe(10_000 + 40_000 + 4 * 10_000);
  });

  it("knows a payslip's joining date means a switch only when it's this tax year, after April", () => {
    const base = slip("December 2026", 1_60_000, 0);
    expect(joinedThisYear({ ...base, joined: "2026-10-01" })).toBe(at("October 2026"));
    expect(joinedThisYear({ ...base, joined: "2026-04-10" })).toBeNull();
    expect(joinedThisYear({ ...base, joined: "2019-06-01" })).toBeNull();
    expect(joinedThisYear({ ...base, joined: null })).toBeNull();
  });
});

describe("interest for leaving tax unpaid", () => {
  it("is nil under ₹10,000", () => {
    expect(lateInterest(9_999)).toBe(0);
  });
  it("is about 9% of the amount when paid at filing", () => {
    const i = lateInterest(1_00_000);
    expect(i).toBe(450 + 1_350 + 2_250 + 1_000 + 4_000);
  });
});
