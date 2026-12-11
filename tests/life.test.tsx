// Changed jobs this year, and leaving a job: from the real sample PDFs through the reader to the screens.
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Leaving } from "@/components/Leaving";
import { Switch } from "@/components/Switch";
import { hookFor } from "@/lib/hook";
import { monthOrder } from "@/lib/payslip";
import { readPages } from "@/lib/payslip-many";
import { pdfPages } from "@/lib/payslip-pdf";
import { personaFromSlip } from "@/lib/personas";
import { samplePersona } from "@/lib/sample-persona";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ");
const read = async (file: string) => readPages(await pdfPages(new Uint8Array(readFileSync(path.join(__dirname, "..", "public", "samples", file))))).slips;

const [karanSlip] = await read("karan.pdf");
const oldSlips = (await read("karan-old-job.pdf")).map((s) => ({ ...s, file: "karan-old-job.pdf" }));
const karan = personaFromSlip(karanSlip);

describe("the sample PDFs read right", () => {
  it("Karan's new payslip: December, joined 1 October, no tax cut", () => {
    expect(karanSlip.month).toBe("December 2026");
    expect(karanSlip.joined).toBe("2026-10-01");
    expect(karanSlip.tds).toBe(0);
    expect(karanSlip.grossMonthly).toBe(1_60_000);
  });
  it("Karan's old job: six payslips, April to September, ₹10,487 tax each", () => {
    expect(oldSlips.map((s) => s.month).sort((a, b) => monthOrder(a)! - monthOrder(b)!)).toEqual(["April 2026", "May 2026", "June 2026", "July 2026", "August 2026", "September 2026"]);
    expect(oldSlips.every((s) => s.tds === 10_487 && s.grossMonthly === 1_40_000)).toBe(true);
    expect(oldSlips.every((s) => s.joined === "2023-07-15")).toBe(true);
  });
});

describe("the hook for someone who joined this year", () => {
  it("points Karan to the job switch check, with the new employer's own numbers", () => {
    const h = hookFor(karan);
    expect(h.screen).toBe("switch");
    expect(h.title.en).toBe("Your new employer will cut ₹0 in tax this year");
    expect(h.body.en).toContain("₹9,60,000 of pay, October 2026 to March 2027");
  });
  it("leaves people who joined years ago alone", () => {
    expect(hookFor(samplePersona("arjun")).screen).not.toBe("switch");
    expect(hookFor(samplePersona("riya")).screen).not.toBe("switch");
  });
});

describe("Changed jobs this year", () => {
  it("with only the new payslip: asks for the old job's pay, shows no result yet", () => {
    const t = text(renderToStaticMarkup(<Switch persona={karan} slips={[karanSlip]} lang="en" />));
    expect(t).toContain("Joined this job in");
    expect(t).toContain("Upload old job's payslips");
    expect(t).toContain("Use the sample: Karan's old job, April to September");
    expect(t).not.toContain("more tax due");
  });

  it("with the old payslips in the library: finds the ₹87,878 gap and the fix", () => {
    const t = text(renderToStaticMarkup(<Switch persona={karan} slips={[karanSlip, ...oldSlips]} lang="en" />));
    expect(t).toContain("₹87,878 more tax due for 2026-27");
    expect(t).toContain("Tax on your whole year is ₹1,50,800. Your two employers will have cut ₹62,922 by March.");
    expect(t).toContain("₹75,000 standard deduction, given twice");
    expect(t).toContain("₹15,600");
    expect(t).toContain("₹72,278");
    expect(t).toContain("This job sees ₹9,60,000 for the year, under the ₹12.75L tax-free line");
    expect(t).toContain("Ask HR to cut ₹29,300 a month from January 2027 to March 2027");
    expect(t).toContain("₹7,942");
    expect(t).toContain("from payslip");
    expect(t).not.toContain("estimated");
  });

  it("with two of six old payslips: estimates the rest and says so", () => {
    const t = text(renderToStaticMarkup(<Switch persona={karan} slips={[karanSlip, oldSlips[0], oldSlips[3]]} lang="en" />));
    expect(t).toContain("4 of 6 months are estimated from the payslips you added");
    // Same pay every month, so the estimate matches the full answer.
    expect(t).toContain("₹87,878 more tax due");
  });

  it("in Hindi", () => {
    const t = text(renderToStaticMarkup(<Switch persona={karan} slips={[karanSlip, ...oldSlips]} lang="hi" />));
    expect(t).toContain("इस साल नौकरी बदली");
    expect(t).toContain("₹87,878 और टैक्स बाकी");
  });
});

describe("Leaving this job", () => {
  it("Arjun: settlement from his payslip, gratuity at half of pay, advance capped at two months' pay", () => {
    const t = text(renderToStaticMarkup(<Leaving persona={samplePersona("arjun")} lang="en" />));
    // Last day 31 January 2027, joined 1 June 2019, 12 days' leave, notice served in full.
    expect(t).toContain("₹3,75,665");
    expect(t).toContain("Salary: 31 of 31 days in your last month.");
    expect(t).toContain("Gratuity: 7 years 245 days of service, paid for 8 years");
    expect(t).toContain("half your pay counts as wages");
    expect(t).toContain("2 Feb 2027");
    expect(t).toContain("₹2,16,600");
    expect(t).toContain("Capped at ₹2,16,666: two months' pay.");
    expect(t).toContain("−10%: Most of it is leave, gratuity or bonus");
  });
  it("Karan: three months in, no gratuity", () => {
    const t = text(renderToStaticMarkup(<Leaving persona={karan} lang="en" />));
    expect(t).toContain("No gratuity yet: 0 years");
  });
});
