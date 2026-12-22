// Payslips as they turn up in the wild (scripts/make-wild-payslips.mts): online templates and small-company
// exports, each naming income tax its own way. The tax must never be missed quietly.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { correctSlip, countAsTax, maybeTax, betterRead, classify, isDoubtful } from "@/lib/payslip";
import { readPages } from "@/lib/payslip-many";
import { pdfPages } from "@/lib/payslip-pdf";
import { samplePersona } from "@/lib/sample-persona";
import { notFuture, slipFromAi } from "@/lib/ai-read";

const DIR = path.join(__dirname, "fixtures", "wild");
type Truth = { name: string; month: string; gross: number; ded: number; tds: number; net: number; photo?: boolean; password?: string };
const truth: Record<string, Truth> = JSON.parse(readFileSync(path.join(DIR, "truth.json"), "utf8"));
const read = async (f: string) => readPages(await pdfPages(new Uint8Array(readFileSync(path.join(DIR, f)))));
/** A tax line nobody could name from its label alone: it must be flagged for the second look, not passed off as no tax. */
const FLAGGED = ["w23-odd-tax-name.pdf"];
const text = Object.keys(truth).filter((f) => !truth[f].photo && !truth[f].password);

describe("payslips in the wild", () => {
  it.each(text.filter((f) => !FLAGGED.includes(f)))("%s", async (f) => {
    const w = truth[f];
    const r = await read(f);
    expect(r.forAi).toEqual([]);
    expect(r.slips).toHaveLength(1);
    const s = r.slips[0];
    expect({ name: s.name, month: s.month, gross: s.grossMonthly, tds: s.tds, ded: s.deductions.reduce((t, d) => t + d.amount, 0), net: s.net }).toEqual({
      name: w.name, month: w.month, gross: w.gross, tds: w.tds, ded: w.ded, net: w.net,
    });
    expect(s.check?.ok, "adds up to the slip's net pay").toBe(true);
    expect(r.doubtful).toEqual([]);
  });

  it("a tax line with a name nobody uses is flagged, and the AI's read replaces it", async () => {
    const r = await read(FLAGGED[0]);
    expect(r.slips[0].net).toBe(truth[FLAGGED[0]].net);
    expect(r.doubtful).toHaveLength(1);
    const ai = slipFromAi({ month: "December 2026", earnings: [{ label: "Basic Salary", amount: 60000 }, { label: "HRA", amount: 24000 }, { label: "Special Allowance", amount: 36000 }], deductions: [{ label: "Provident Fund", amount: 7200 }, { label: "Professional Tax", amount: 200 }], incomeTax: 6500, netPay: 106100 })!;
    expect(betterRead(r.slips[0], ai)).toMatchObject({ tds: 6500, name: "Farah Siddiqui" });
  });
});

describe("a second look at doubtful reads", () => {
  const base = { month: "December 2026", employeeName: "A B", earnings: [{ label: "Basic", amount: 100000 }], netPay: 88000 };
  const wrong = slipFromAi({ ...base, deductions: [{ label: "PF", amount: 1800 }], incomeTax: 0 })!;
  const right = slipFromAi({ ...base, deductions: [{ label: "PF", amount: 1800 }], incomeTax: 10200 })!;
  it("keeps the read that agrees with the printed net pay", () => {
    expect(isDoubtful(wrong)).toBe(true);
    expect(isDoubtful(right)).toBe(false);
    expect(betterRead(wrong, right).tds).toBe(10_200);
    expect(betterRead(right, wrong).tds).toBe(10_200);
    expect(betterRead(wrong, undefined)).toBe(wrong);
  });
});

describe("the many names of income tax", () => {
  it.each(["TDS", "T.D.S.", "Tax", "I.Tax", "I Tax", "Inc. Tax", "IT", "I/T", "ITDS", "Tax Deduction at Source", "TDS u/s 192", "Income Tax (Sec 392)", "Withholding Tax", "Salary Tax", "Tax on Salary", "Monthly Tax", "T D S", "Income Tax (New Regime)"])("%s", (l) =>
    expect(classify(l)?.type).toBe("tds"),
  );
  it.each(["P.Tax", "PTAX", "P Tax", "Prof. Tax", "Profession Tax", "PT", "P.T.", "Employment Tax"])("%s is professional tax", (l) => expect(classify(l)).toEqual({ type: "deduction", key: "pt" }));
  it.each(["Taxable Income", "Tax payable", "Income Tax projected", "Tax paid till date", "Total taxable salary"])("%s is not this month's tax", (l) => expect(classify(l)?.type).not.toBe("tds"));
});

describe("a blurred year", () => {
  it("never dates a payslip in the future", () => {
    const now = new Date(2026, 11, 23);
    expect(notFuture("December 2028", now)).toEqual({ month: "December 2026", fixed: true });
    expect(notFuture("March 2027", now)).toEqual({ month: "March 2026", fixed: true });
    expect(notFuture("January 2027", now)).toEqual({ month: "January 2027", fixed: false });
    expect(notFuture(null, now)).toEqual({ month: null, fixed: false });
  });
});

describe("correcting a number by hand", () => {
  it("works the take-home, the year and the tax check out again", () => {
    const slip = samplePersona("arjun").slip;
    const c = { earnings: slip.earnings.map((e) => e.amount), deductions: slip.deductions.map((d) => d.amount), tds: slip.tds };
    expect(correctSlip(slip, c)).toMatchObject({ net: slip.net, annualGross: slip.annualGross, tds: slip.tds });
    const more = correctSlip(slip, { ...c, tds: 9_999 });
    expect(more.tds).toBe(9_999);
    expect(more.net).toBe(slip.net + slip.tds - 9_999);
    const pay = correctSlip({ ...slip, annualGrossPrinted: false }, { ...c, earnings: c.earnings.map((n, i) => (i ? n : n + 1_000)) });
    expect(pay.grossMonthly).toBe(slip.grossMonthly + 1_000);
    expect(Math.abs(pay.annualGross - pay.grossMonthly * 12)).toBeLessThan(1_000); // rounded to the thousand
    // Nonsense is ignored, not saved.
    expect(correctSlip(slip, { ...c, tds: NaN }).tds).toBe(slip.tds);
  });
});

describe("a tax line with a name AprilSe doesn't know", () => {
  const slip = samplePersona("arjun").slip;
  const odd = { ...slip, annualGross: 14_40_000, tds: 0, deductions: [...slip.deductions, { key: "other" as const, label: "Govt. Levy", amount: 6_500 }] };
  it("is offered as the tax, and take-home stays the same when it is", () => {
    const i = maybeTax(odd);
    expect(odd.deductions[i].label).toBe("Govt. Levy");
    const fixed = countAsTax(odd, i);
    expect(fixed).toMatchObject({ tds: 6_500, net: odd.net });
    expect(fixed.deductions.some((d) => d.label === "Govt. Levy")).toBe(false);
  });
  it("isn't asked when tax was read, when none is likely, or for a known deduction", () => {
    expect(maybeTax({ ...odd, tds: 5_000 })).toBe(-1);
    expect(maybeTax({ ...odd, annualGross: 9_00_000 })).toBe(-1);
    expect(maybeTax({ ...odd, deductions: [{ key: "other", label: "Medical Insurance Premium", amount: 900 }] })).toBe(-1);
  });
});
