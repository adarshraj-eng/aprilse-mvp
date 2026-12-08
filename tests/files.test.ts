import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { POST as read } from "@/app/api/read/route";
import { maskForAi, slipFromAi } from "@/lib/ai-read";
import { docxToItems, htmlToItems } from "@/lib/docx";
import { readPayslip, splitSlips, type PayslipRead, type TextItem } from "@/lib/payslip";
import { readPages, sortSlips } from "@/lib/payslip-many";
import { pdfPages } from "@/lib/payslip-pdf";
import { sampleRead } from "@/lib/sample-persona";
import { MULTI_MONTHS, SAMPLE_SLIPS } from "@/lib/samples";
import { yearSoFar } from "@/lib/year";

const file = (name: string) => readFileSync(path.join(__dirname, "..", "public", "samples", name));
const sample = (id: string) => SAMPLE_SLIPS.find((s) => s.id === id)!;

describe("many months in one file", () => {
  it("splits Arjun's 6-month PDF into 6 payslips, latest first", async () => {
    const { slips, forAi } = readPages(await pdfPages(new Uint8Array(file("arjun-6-months.pdf"))));
    expect(forAi).toEqual([]);
    expect(slips.map((s) => s.month)).toEqual([...MULTI_MONTHS].reverse());
    for (const s of slips) {
      expect(s.net).toBe(1_00_966);
      expect(s.tds).toBe(2_167);
      expect(s.source).toBe("device");
    }
  });

  it("year so far: ₹13,002 cut over 6 months, in line with ₹13,000 due", async () => {
    const { slips } = readPages(await pdfPages(new Uint8Array(file("arjun-6-months.pdf"))));
    const y = yearSoFar(slips, slips[0])!;
    expect(y).toMatchObject({ taxYear: "2026-27", months: 6, from: "July 2026", to: "December 2026", tdsCut: 13_002, taxDue: 13_000, status: "ok" });
    expect(y.trend).toHaveLength(6);
    // Picking an earlier month counts only up to that month.
    expect(yearSoFar(slips, slips.find((s) => s.month === "August 2026")!)!.months).toBe(2);
  });

  it("never adds different people's payslips together", async () => {
    const { slips } = readPages(await pdfPages(new Uint8Array(file("arjun-6-months.pdf"))));
    const others = ["riya", "sunita", "neha", "farhan", "meera"].map((id) => sampleRead(sample(id)));
    const all = sortSlips([...slips, ...others]);
    expect(all).toHaveLength(11);
    const arjunDec = all.find((s) => s.name === "Arjun Mehta" && s.month === "December 2026")!;
    expect(yearSoFar(all, arjunDec)).toMatchObject({ months: 6, tdsCut: 13_002, taxDue: 13_000 });
    // One December payslip for Riya: no year so far, rather than borrowing Arjun's months.
    expect(yearSoFar(all, all.find((s) => s.name === "Riya Sharma")!)).toBeNull();
  });

  it("flags tax cut by mistake across months, and needs two months", () => {
    const neha = sampleRead(sample("neha"));
    const months = ["October 2026", "November 2026"].map((month) => ({ ...neha, month }));
    expect(yearSoFar(months, months[1])!.status).toBe("wrongly-cut");
    expect(yearSoFar([neha], neha)).toBeNull();
  });

  it("splits two payslips printed on one page", () => {
    const slip = (top: number, month: string, basic: string): TextItem[] => [
      { str: `Payslip for the month of ${month}`, x: 40, y: top },
      { str: "Basic Pay", x: 40, y: top - 30 },
      { str: basic, x: 300, y: top - 30 },
      { str: "Income Tax", x: 40, y: top - 50 },
      { str: "0.00", x: 300, y: top - 50 },
    ];
    const items = [...slip(800, "May 2026", "40,000.00"), ...slip(400, "June 2026", "42,000.00")];
    expect(splitSlips(items)).toHaveLength(2);
    expect(readPages([items]).slips.map((s) => [s.month, s.grossMonthly])).toEqual([
      ["June 2026", 42_000],
      ["May 2026", 40_000],
    ]);
  });

  it("keeps the fuller copy when a month appears twice", () => {
    const riya = sampleRead(sample("riya"));
    const thin = { ...riya, earnings: riya.earnings.slice(0, 1) };
    expect(sortSlips([thin, riya])).toEqual([riya]);
  });
});

describe("Word files", () => {
  it("reads Sunita's .docx exactly like her PDF", async () => {
    const r = readPayslip(await docxToItems(new Uint8Array(file("sunita.docx")).buffer));
    const want = sampleRead(sample("sunita"));
    for (const k of ["month", "name", "designation", "location", "annualGross", "earnings", "deductions", "tds", "net"] as const)
      expect(r[k]).toEqual(want[k]);
    expect(r.warnings).toEqual([]);
  });

  it("turns tables and paragraphs into rows, in order, even with nested tables", () => {
    const items = htmlToItems(
      "<p>Payslip for <b>March 2026</b></p><table><tr><td><table><tr><td>Basic</td><td>30,000</td></tr></table></td></tr></table><p>Net Pay: 30,000</p>",
    );
    expect(items.map((i) => i.str)).toEqual(["Payslip for March 2026", "Basic", "30,000", "Net Pay: 30,000"]);
  });
});

describe("payslips read by AI", () => {
  it("sorts the AI's lines with our rules and checks them against the slip's totals", () => {
    const s = slipFromAi({
      month: "Nov 2025",
      employeeName: "Asha Rao",
      designation: "Analyst",
      earnings: [
        { label: "Basic Salary", amount: 30000 },
        { label: "HRA", amount: 12000 },
        { label: "Gross Earnings", amount: 42000 },
      ],
      deductions: [
        { label: "Provident Fund", amount: 1800 },
        { label: "TDS", amount: 1000 },
      ],
      incomeTax: 1000,
      totalGross: 42000,
      netPay: 39200,
    })!;
    expect(s.month).toBe("November 2025");
    expect(s.earnings.map((e) => [e.key, e.amount])).toEqual([["basic", 30_000], ["hra", 12_000]]);
    expect(s.deductions.map((d) => [d.key, d.amount])).toEqual([["pf", 1_800]]);
    expect(s.tds).toBe(1_000);
    expect(s.net).toBe(39_200);
    expect(s.annualGross).toBe(5_04_000);
    expect(s.warnings).toEqual([]);
    expect(s.source).toBe("ai");
  });

  it("warns when the AI's lines don't add up, and never accepts an empty read", () => {
    const s = slipFromAi({ month: "December 2025", earnings: [{ label: "Basic", amount: 20000 }], deductions: [], incomeTax: 0, totalGross: 25000 })!;
    expect(s.warnings.join(" ")).toMatch(/slip's gross is ₹25000/);
    expect(slipFromAi({ month: "x", earnings: [], deductions: [], incomeTax: 0 })).toBeNull();
    expect(slipFromAi("not a payslip")).toBeNull();
  });

  it("masks identity numbers before any text goes to the AI", () => {
    const t = maskForAi("PAN ABCDE1234F UAN 100912345678 A/c 50100123456789 IFSC HDFC0001234 mail a.b@x.com Basic 47,500.00");
    expect(t).not.toMatch(/ABCDE1234F|100912345678|50100123456789|HDFC0001234|a\.b@x\.com/);
    expect(t).toContain("Basic 47,500.00");
  });
});

const post = (body: unknown) =>
  new Request("http://test/api/read", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

describe("the AI reading route", () => {
  beforeEach(() => {
    delete process.env.GEMINI_API_KEY;
  });

  it("rejects files it can't take", async () => {
    expect((await read(post({ kind: "file", mimeType: "application/zip", data: "AAAA" }))).status).toBe(400);
    expect((await read(post({ kind: "file", mimeType: "image/png", data: "not base64!" }))).status).toBe(400);
    expect((await read(post({ kind: "text", text: "hi" }))).status).toBe(400);
    expect((await read(post({ kind: "other" }))).status).toBe(400);
  });

  it("says clearly when the AI isn't set up", async () => {
    const res = await read(post({ kind: "file", mimeType: "image/png", data: file("riya-photo.png").toString("base64") }));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/needs the AI/);
  });
});

// Keeps the type import used in this file.
export type _Read = PayslipRead;
