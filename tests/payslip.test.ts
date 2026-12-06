import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PayslipError, parseAmount, readPayslip, type TextItem } from "@/lib/payslip";
import { readPayslipPdf } from "@/lib/payslip-pdf";
import { SAMPLE_SLIPS } from "@/lib/samples";
import { checkTds, salaryTax } from "@/lib/tax";

const EARN_KEY: Record<string, string> = {
  "Basic Pay": "basic",
  "House Rent Allowance": "hra",
  "Special Allowance": "special",
  "Other Allowance": "other",
  "Fuel Allowance": "fuel",
  "Phone Allowance": "phone",
};
const DED_KEY: Record<string, string> = { "Provident Fund (PF)": "pf", "Professional Tax": "pt", ESIC: "esic" };

const pdf = (id: string) => new Uint8Array(readFileSync(path.join(__dirname, "..", "public", "samples", `${id}.pdf`)));

describe("sample payslip PDFs read back exactly", () => {
  it.each(SAMPLE_SLIPS.map((s) => [s.id, s] as const))("%s", async (_, s) => {
    const r = await readPayslipPdf(pdf(s.id));
    expect(r.month).toBe(s.month);
    expect(r.name).toBe(s.name);
    expect(r.designation).toBe(s.designation);
    expect(r.location).toBe(s.location);
    expect(r.annualGross).toBe(s.annualGross);
    expect(r.annualGrossPrinted).toBe(true);
    expect(r.earnings).toEqual(s.earnings.map(([label, amount]) => ({ key: EARN_KEY[label], label, amount })));
    expect(r.deductions).toEqual(
      s.deductions.filter(([l]) => !/income tax/i.test(l)).map(([label, amount]) => ({ key: DED_KEY[label], label, amount })),
    );
    expect(r.tds).toBe(s.expect.tds);
    expect(r.net).toBe(s.expect.net);
    expect(r.employerNps).toBe(0);
    expect(r.raise).toEqual(s.expect.raise ?? null);
    expect(r.warnings).toEqual([]);
    // PAN and bank details are on the slip but never kept.
    expect(JSON.stringify(r)).not.toMatch(/XXXXX1234X|4321/);
  });
});

describe("the tax check on the samples", () => {
  const status = async (id: string) => {
    const r = await readPayslipPdf(pdf(id));
    return checkTds(salaryTax({ grossSalary: r.annualGross }).total, r.tds).status;
  };
  it("Neha: tax cut although she owes none", async () => expect(await status("neha")).toBe("wrongly-cut"));
  it("Farhan: too little tax cut", async () => expect(await status("farhan")).toBe("too-low"));
  it("Arjun and Meera: tax cut is right", async () => {
    expect(await status("arjun")).toBe("ok");
    expect(await status("meera")).toBe("ok");
  });
});

const row = (y: number, ...cells: [string, number][]): TextItem[] => cells.map(([str, x]) => ({ str, x, y }));

describe("other payslip layouts", () => {
  it("reads amounts written in different ways", () => {
    expect(parseAmount("₹ 1,00,966.00")).toBe(1_00_966);
    expect(parseAmount("Rs. 5,700")).toBe(5_700);
    expect(parseAmount("INR 200")).toBe(200);
    expect(parseAmount("12 Jul 2023")).toBeNull();
    expect(parseAmount("TS10234")).toBeNull();
  });

  it("one column, label and amount in one piece, no annual figure", () => {
    const r = readPayslip([
      ...row(800, ["Salary slip for November 2026", 40]),
      ...row(760, ["Basic Salary 30,000.00", 40]),
      ...row(740, ["HRA", 40], ["Rs. 12,000", 300]),
      ...row(720, ["Conveyance Allowance", 40], ["1,600.00", 300]),
      ...row(700, ["Gross Salary", 40], ["43,600.00", 300]),
      ...row(680, ["EPF", 40], ["1,800.00", 300]),
      ...row(660, ["Tax Deducted at Source", 40], ["0.00", 300]),
      ...row(640, ["Net Salary", 40], ["41,800.00", 300]),
    ]);
    expect(r.month).toBe("November 2026");
    expect(r.earnings.map((e) => [e.key, e.amount])).toEqual([["basic", 30_000], ["hra", 12_000], ["fuel", 1_600]]);
    expect(r.deductions).toEqual([{ key: "pf", label: "EPF", amount: 1_800 }]);
    expect(r.annualGross).toBe(5_23_200);
    expect(r.annualGrossPrinted).toBe(false);
    expect(r.net).toBe(41_800);
    expect(r.warnings).toEqual([]);
  });

  it("keeps an unrecognised earning when the slip's total includes it", () => {
    const r = readPayslip([
      ...row(760, ["Basic", 40], ["50,000", 200]),
      ...row(740, ["Shift Pay", 40], ["5,000", 200]),
      ...row(720, ["Total Earnings", 40], ["55,000", 200]),
      ...row(700, ["Income Tax", 40], ["1,000", 200]),
    ]);
    expect(r.grossMonthly).toBe(55_000);
    expect(r.earnings.at(-1)).toEqual({ key: "other", label: "Other earnings", amount: 5_000 });
    expect(r.warnings.join(" ")).toMatch(/weren't recognised/);
  });

  it("ignores a big watermark and reads employer NPS", () => {
    const r = readPayslip([
      { str: "CONFIDENTIAL", x: 120, y: 760, fontSize: 90 },
      ...row(760, ["Basic", 40], ["60,000", 200]),
      ...row(740, ["Employer NPS contribution", 40], ["8,400", 200]),
    ]);
    expect(r.earnings).toEqual([{ key: "basic", label: "Basic", amount: 60_000 }]);
    expect(r.employerNps).toBe(8_400);
  });

  it("explains what went wrong", async () => {
    expect(() => readPayslip([])).toThrow(/scan or a photo/);
    expect(() => readPayslip(row(700, ["Invoice total", 40], ["5,000", 200]))).toThrow(PayslipError);
    await expect(readPayslipPdf(new TextEncoder().encode("not a pdf"))).rejects.toThrow(/couldn't open/);
  });
});
