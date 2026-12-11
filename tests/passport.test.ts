// Tax Passport: hand-worked cases, from the real sample PDFs and from made-up payslips.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkCode, passportFor, slabSpot } from "@/lib/passport";
import type { PayslipRead } from "@/lib/payslip";
import { readPages } from "@/lib/payslip-many";
import { pdfPages } from "@/lib/payslip-pdf";
import { sampleRead } from "@/lib/sample-persona";
import { SAMPLE_SLIPS } from "@/lib/samples";

const read = async (file: string) => readPages(await pdfPages(new Uint8Array(readFileSync(path.join(__dirname, "..", "public", "samples", file))))).slips;
const [karan] = await read("karan.pdf");
const karanOld = await read("karan-old-job.pdf");

/** A plain payslip: pay, PF, PT and tax a month. */
const slip = (month: string, gross: number, tds: number, o: Partial<PayslipRead> = {}): PayslipRead => ({
  month,
  name: "Test Person",
  designation: null,
  location: null,
  annualGross: gross * 12,
  annualGrossPrinted: false,
  earnings: [{ key: "basic", label: "Basic", amount: gross }],
  deductions: [
    { key: "pf", label: "PF", amount: Math.round(gross * 0.05) },
    { key: "pt", label: "PT", amount: 200 },
  ],
  tds,
  employerNps: 0,
  grossMonthly: gross,
  net: gross - tds,
  raise: null,
  warnings: [],
  ...o,
});

describe("Karan, who joined a new job in October", () => {
  const p = passportFor([], karan, karanOld)!;

  it("splits the year into the old job and the new one", () => {
    expect(p.switched).toBe(true);
    expect(p.stints.map((s) => [s.kind, s.months, s.slips, s.estimated])).toEqual([
      ["previous", 6, 6, 0],
      ["current", 3, 1, 2],
    ]);
  });
  it("old job: ₹8,40,000 pay, ₹40,320 PF, ₹1,200 PT, ₹62,922 tax", () => {
    const old = p.stints[0];
    expect([old.gross, old.pf, old.pt, old.tds, old.stdDeduction]).toEqual([8_40_000, 40_320, 1_200, 62_922, 75_000]);
  });
  it("new job to December: 3 × ₹1,60,000, no tax", () => {
    const now = p.stints[1];
    expect([now.gross, now.pf, now.pt, now.tds]).toEqual([4_80_000, 23_040, 600, 0]);
  });
  it("taxable so far ₹12,45,000: the 15% slab, ₹3,55,000 before 20%, past the ₹12L line", () => {
    expect(p.taxableSoFar).toBe(12_45_000);
    expect(p.slab).toEqual({ rate: 0.15, nextRate: 0.2, room: 3_55_000, underRebate: false, toRebateLine: 0 });
  });
  it("tax if nothing more is earned: marginal relief caps it at ₹45,000, plus cess ₹46,800", () => {
    expect(p.taxIfNoMore).toBe(46_800);
  });
  it("tells the new HR the same fix as the job-switch check: ₹29,300 a month", () => {
    expect(p.hr?.perMonth).toBe(29_300);
    expect(p.hr?.gap).toBe(87_878);
  });
  it("gives a check code that changes when a number changes", () => {
    expect(p.code).toMatch(/^APR-TP-[A-Z2-9]{4}$/);
    const changed = passportFor([], karan, karanOld.map((s, i) => (i === 0 ? { ...s, tds: s.tds + 1 } : s)))!;
    expect(changed.code).not.toBe(p.code);
    expect(passportFor([], karan, karanOld)!.code).toBe(p.code);
  });
  it("without the old job's payslips: only the new job, and still marked as a switch", () => {
    const q = passportFor([], karan)!;
    expect(q.switched).toBe(true);
    expect(q.stints.map((s) => s.kind)).toEqual(["current"]);
    expect(q.hr).toBeNull();
  });
});

describe("someone who didn't change jobs", () => {
  it("Arjun: April to December at one job, carried to a next employer", () => {
    const arjun = sampleRead(SAMPLE_SLIPS.find((s) => s.id === "arjun")!);
    const p = passportFor([arjun], arjun)!;
    expect(p.switched).toBe(false);
    expect(p.stints).toHaveLength(1);
    expect(p.stints[0].months).toBe(9);
    expect(p.stints[0].estimated).toBe(8);
    expect(p.stints[0].gross).toBe(arjun.grossMonthly * 9);
    expect(p.hr).toBeNull();
  });
  it("a bonus month counts once; missing months use a plain month", () => {
    const bonus = slip("June 2026", 1_50_000, 20_000, { earnings: [{ key: "basic", label: "Basic", amount: 50_000 }, { key: "other", label: "Bonus", amount: 1_00_000, oneOff: true }] });
    const p = passportFor([slip("April 2026", 50_000, 2_000), bonus], slip("July 2026", 50_000, 2_000))!;
    // April 50k + May (estimated, plain) 50k + June 150k + July 50k.
    expect(p.stints[0].gross).toBe(3_00_000);
    expect(p.stints[0].estimated).toBe(1);
    expect(p.stints[0].tds).toBe(2_000 + 2_000 + 20_000 + 2_000);
  });
  it("never adds someone else's payslips", () => {
    const p = passportFor([slip("May 2026", 9_99_999, 0, { name: "Other Person" })], slip("June 2026", 50_000, 0))!;
    expect(p.total.gross).toBe(50_000 * 3);
  });
  it("ignores payslips from another tax year or after the one on screen", () => {
    const p = passportFor([slip("March 2026", 9_99_999, 0), slip("August 2026", 9_99_999, 0)], slip("April 2026", 50_000, 1_000))!;
    expect(p.total.gross).toBe(50_000);
    expect(p.stints[0].months).toBe(1);
  });
  it("a March payslip covers the whole tax year", () => {
    const p = passportFor([], slip("March 2027", 40_000, 0))!;
    expect(p.stints[0].months).toBe(12);
    expect(p.taxYear).toBe("2026-27");
  });
  it("employer NPS paid outside salary is shown, but never taken off pay it was never part of", () => {
    const p = passportFor([], slip("April 2026", 1_00_000, 0, { employerNps: 10_000 }))!;
    expect(p.total.employerNps).toBe(10_000);
    expect(p.taxableSoFar).toBe(25_000);
  });
  it("leaves tax-free reimbursements out of salary, and estimates missing months at full pay", () => {
    const joined = slip("November 2026", 49_833, 0, { joined: "2026-11-18" });
    joined.earnings = [
      { key: "basic", label: "Basic", amount: 26_000, full: 60_000 },
      { key: "other", label: "Flexi", amount: 23_833, full: 55_000 },
      { key: "fuel", label: "Fuel Reimbursement", amount: 3_000, taxFree: true },
    ];
    const dec = slip("December 2026", 1_15_000, 9_000, { joined: "2026-11-18" });
    dec.earnings = [{ key: "basic", label: "Basic", amount: 1_15_000 }];
    const p = passportFor([joined], dec)!;
    // November as paid (no reimbursement), December as paid.
    expect(p.stints[0].gross).toBe(49_833 + 1_15_000);
  });
  it("a payslip with no month gives no passport", () => {
    expect(passportFor([], slip("", 50_000, 0, { month: null }))).toBeNull();
  });
});

describe("old job with a gap before the new one", () => {
  it("counts only the months between the old job's first and last payslip", () => {
    const now = slip("November 2026", 80_000, 5_000, { joined: "2026-10-15" });
    const old = [slip("April 2026", 60_000, 1_000), slip("July 2026", 60_000, 1_000)];
    const p = passportFor([], now, old)!;
    expect(p.stints[0]).toMatchObject({ kind: "previous", months: 4, slips: 2, estimated: 2, gross: 2_40_000 });
    // October and November at the new job.
    expect(p.stints[1]).toMatchObject({ kind: "current", months: 2, gross: 1_60_000 });
    expect(p.hr).not.toBeNull();
  });
});

describe("slab position", () => {
  it.each([
    [0, 0, 0.05, 4_00_000, true],
    [3_99_999, 0, 0.05, 1, true],
    [4_00_000, 0.05, 0.1, 4_00_000, true],
    [12_00_000, 0.15, 0.2, 4_00_000, true],
    [12_00_001, 0.15, 0.2, 3_99_999, false],
    [30_00_000, 0.3, null, 0, false],
  ])("₹%i taxable: %f now, %s next, %i of room", (taxable, rate, next, room, under) => {
    const s = slabSpot(taxable);
    expect([s.rate, s.nextRate, s.room, s.underRebate]).toEqual([rate, next, room, under]);
  });
  it("check codes look right and differ", () => {
    expect(checkCode([1, 2])).not.toBe(checkCode([2, 1]));
  });
});
