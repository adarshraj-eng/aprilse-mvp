import { describe, expect, it } from "vitest";
import {
  MIN_GROUP, SAMPLE_MONTH, TEAMS, checkPayroll, checkStaff, csvCells, exceptionsCsv, monthsLeft, payrollCsv, pfChange, planResult, readPayrollCsv, sampleCompany, sampleProofs, sampleUse, type StaffRow,
} from "@/lib/employer";
import { salaryTax } from "@/lib/tax";

const row = (r: Partial<StaffRow>): StaffRow => ({ id: "A1", team: "Ops", pay: 12_00_000, bonus: 0, taxToDate: 0, taxThisMonth: 0, regime: "new", claims: 0, prevPay: 0, prevTax: 0, ...r });
const LEFT = monthsLeft(SAMPLE_MONTH);

describe("sample company", () => {
  const rows = sampleCompany();
  const r = checkPayroll(rows, LEFT);
  it("has 2,000 staff in the stated teams, with unique IDs", () => {
    expect(rows).toHaveLength(2_000);
    expect(new Set(rows.map((x) => x.id)).size).toBe(2_000);
    for (const [team, size] of TEAMS) expect(rows.filter((x) => x.team === team)).toHaveLength(size);
  });
  it("the engine finds 1,900 clear, 70 short and 30 extra", () => {
    expect([r.clear, r.short.length, r.extra.length]).toEqual([1_900, 70, 30]);
    const by = (k: string) => r.all.filter((c) => c.reason === k).length;
    expect([by("joiner"), by("bonus"), by("none-owed"), by("low"), by("high")]).toEqual([41, 29, 30, 0, 0]);
  });
  it("cutting the suggested amount lands every short case on the year's tax", () => {
    for (const c of r.short) {
      const fixed = checkStaff({ ...c.row, taxThisMonth: c.fixMonthly }, LEFT);
      expect(fixed.reason).toBe("clear");
      expect(Math.abs(fixed.gap)).toBeLessThanOrEqual(LEFT);
    }
  });
  it("1,500 staff owe no tax and 500 do, so the savings page is honest", () => {
    expect(r.all.filter((c) => c.due === 0)).toHaveLength(1_500);
  });
});

describe("checking one person", () => {
  it("₹12.75L with ₹1,500 cut a month: none is owed, and what's cut comes back in the return", () => {
    const c = checkStaff(row({ pay: 12_75_000, taxToDate: 13_500, taxThisMonth: 1_500 }), 3);
    expect(c).toMatchObject({ due: 0, byMarch: 18_000, reason: "none-owed", fixMonthly: 0, refund: 13_500 });
  });
  it("counts the earlier job's pay and tax", () => {
    const c = checkStaff(row({ pay: 8_00_000, prevPay: 8_00_000 }), 3);
    const due = salaryTax({ grossSalary: 16_00_000 }).total;
    expect(c).toMatchObject({ due, gap: -due, reason: "joiner", fixMonthly: Math.ceil(due / 3) });
  });
  it("old regime uses the claims payroll accepted", () => {
    const c = checkStaff(row({ pay: 10_00_000, regime: "old", claims: 4_50_000 }), 12);
    expect([c.due, c.reason]).toEqual([0, "clear"]);
  });
  it("small rounding gaps are clear", () => {
    const due = salaryTax({ grossSalary: 20_00_000 }).total;
    expect(checkStaff(row({ pay: 20_00_000, taxToDate: Math.round((due / 12) * 9), taxThisMonth: Math.round(due / 12) }), 3).reason).toBe("clear");
  });
  it("March has one month left and April twelve", () => {
    expect([monthsLeft("March"), monthsLeft("April"), monthsLeft("January")]).toEqual([1, 12, 3]);
  });
});

describe("payroll file", () => {
  it("reads back what it writes", () => {
    const rows = sampleCompany().slice(0, 300);
    expect(readPayrollCsv(payrollCsv(rows))).toEqual({ rows, skipped: [] });
  });
  it("accepts other column names, ₹ signs, lakh commas, quotes and semicolons", () => {
    const { rows } = readPayrollCsv('Emp Code;Department;Annual Gross;TDS YTD;TDS Month;Regime\nE7;"R&D; Labs";"₹18,50,000";"1,20,000";13,000;Old');
    expect(rows).toEqual([row({ id: "E7", team: "R&D; Labs", pay: 18_50_000, taxToDate: 1_20_000, taxThisMonth: 13_000, regime: "old" })]);
  });
  it("skips rows it can't use, and says why", () => {
    const { rows, skipped } = readPayrollCsv("Employee ID,Yearly pay,Tax so far,Tax this month\nA,500000,0,0\n,1,1,1\nA,600000,0,0\nB,abc,0,0\nC,-5,0,0\nD,,0,0");
    expect(rows.map((r) => r.id)).toEqual(["A"]);
    expect(skipped).toEqual(["Row 3: no employee ID", "Row 4: A appears twice", 'Row 5: "abc" isn\'t an amount for Yearly pay', 'Row 6: "-5" isn\'t an amount for Yearly pay', "Row 7: no yearly pay"]);
  });
  it("explains a file it can't use", () => {
    expect(() => readPayrollCsv("")).toThrow("no staff rows");
    expect(() => readPayrollCsv("Name,Pay\nA,1")).toThrow("Employee ID, Yearly pay, Tax so far, Tax this month");
    expect(() => readPayrollCsv("Employee ID,Yearly pay,Tax so far,Tax this month\n,1,1,1")).toThrow("No row could be read");
  });
  it("keeps quotes and line breaks inside cells", () => {
    expect(csvCells('a,"b ""x""\ny",c\n')).toEqual([["a", 'b "x"\ny', "c"]]);
  });
  it("the exceptions file can't run a formula in a spreadsheet", () => {
    const out = exceptionsCsv([checkStaff(row({ id: '=HYPERLINK("x")', team: "+cmd", taxThisMonth: 2_000 }), 3)]);
    expect(out).toContain("\"'=HYPERLINK(\"\"x\"\")\",'+cmd,");
  });
});

describe("privacy", () => {
  it("a team under ten people carries no numbers at all", () => {
    for (const t of sampleUse()) {
      if (t.size < MIN_GROUP) expect(Object.keys(t).sort()).toEqual(["hidden", "size", "team"]);
      else expect(t.hidden).toBe(false);
    }
    expect(sampleUse().filter((t) => t.hidden).map((t) => t.team)).toEqual(["Legal"]);
  });
  it("proofs add up: 1,240 done, 510 pending, 250 returned", () => {
    const p = sampleProofs();
    const sum = (k: "done" | "pending" | "returned") => p.reduce((t, x) => t + x[k], 0);
    expect([sum("done"), sum("pending"), sum("returned")]).toEqual([1_240, 510, 250]);
    for (const t of p) expect(t.done + t.pending + t.returned).toBe(t.size);
  });
});

describe("PF change and savings", () => {
  it.each([
    [40_000, false, [1_800, 3_000, 1_200]],
    [40_000, true, [1_800, 3_000, 2_400]],
    [20_000, false, [1_800, 2_400, 600]],
    [12_000, true, [1_440, 1_440, 0]],
  ] as const)("basic ₹%i, employer share inside CTC %s", (basic, inside, want) => {
    const c = pfChange(basic, inside);
    expect([c.before, c.after, c.takeHomeDown]).toEqual(want);
  });
  it("shows zero gain for staff who pay no tax, and the fee beside the gain", () => {
    const r = planResult({ staff: 2_000, taxedShare: 0.25, taxedPay: 16_00_000, way: "perks", monthly: 5_000, actShare: 0.3 });
    expect([r.taxed, r.untaxed, r.acting, r.fee, r.perHead]).toEqual([500, 1_500, 150, 4_80_000, 20]);
    expect(r.savedEach).toBe(salaryTax({ grossSalary: 16_00_000 }).total - salaryTax({ grossSalary: 15_40_000 }).total);
  });
  it("NPS stops at 14% of basic", () => {
    const at = (monthly: number) => planResult({ staff: 100, taxedShare: 1, taxedPay: 16_00_000, way: "nps", monthly, actShare: 1 }).savedEach;
    expect(at(50_000)).toBe(at(10_000));
  });
});
