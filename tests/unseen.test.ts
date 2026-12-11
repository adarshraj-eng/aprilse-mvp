// Payslips AprilSe was not built around: new people, companies, layouts and labels, each with its
// true values in fixtures/unseen/truth.json. They cover a year-to-date column, full-month rate vs
// actual pay, unpaid leave as a deduction, a bonus month, a printed CTC, the old regime, a high
// earner with employer NPS, low pay with ESIC, the marginal-relief zone, Hindi labels, plain
// "label : value" text, two people in one PDF, and Word files.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { allChipsFor, fallbackAnswer, followUps } from "@/lib/answers";
import { docxToItems } from "@/lib/docx";
import { buildFacts, unknownAmounts, whatIfFacts, whatIfsIn } from "@/lib/facts";
import { Nps } from "@/components/Nps";
import { Review } from "@/components/Review";
import { paydaySummary, statusLabel } from "@/lib/payday";
import type { PayslipRead } from "@/lib/payslip";
import { readPages } from "@/lib/payslip-many";
import { pdfPages } from "@/lib/payslip-pdf";
import { personaFromSlip } from "@/lib/personas";
import { npsCheck, salaryTax } from "@/lib/tax";

const DIR = path.join(__dirname, "fixtures", "unseen");
type Truth = { name: string; month: string; grossMonthly: number; deductions: number; tds: number; net: number; annualGross: number };
const truth: Record<string, Truth[]> = JSON.parse(readFileSync(path.join(DIR, "truth.json"), "utf8"));

async function read(file: string): Promise<PayslipRead[]> {
  const buf = readFileSync(path.join(DIR, file));
  if (file.endsWith(".pdf")) return readPages(await pdfPages(new Uint8Array(buf))).slips;
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  return readPages([await docxToItems(ab)]).slips;
}
const slipOf = async (file: string) => (await read(file))[0];

describe("unseen payslips are read exactly", () => {
  const files = readdirSync(DIR).filter((f) => truth[f]);
  it("has every fixture", () => expect(files.length).toBe(15));

  it.each(files)("%s", async (file) => {
    const slips = await read(file);
    const want = truth[file];
    expect(slips.length).toBe(want.length);
    slips.forEach((s, i) => {
      const w = want[i];
      expect(s.name).toBe(w.name);
      expect(s.month).toBe(w.month);
      expect(s.grossMonthly).toBeCloseTo(w.grossMonthly, 0);
      expect(s.deductions.reduce((t, d) => t + d.amount, 0)).toBeCloseTo(w.deductions, 0);
      expect(s.tds).toBe(w.tds);
      expect(s.net).toBeCloseTo(w.net, 0);
      // The reader rounds a yearly salary worked out from monthly pay to the nearest ₹100.
      expect(Math.abs(s.annualGross - w.annualGross)).toBeLessThanOrEqual(100);
      // The tax check uses the right yearly salary.
      expect(paydaySummary(personaFromSlip(s)).annualTax).toBe(salaryTax({ grossSalary: s.annualGross }).total);
    });
  });
});

describe("the traps in them", () => {
  it("takes this month's column, not year-to-date or the full-month rate", async () => {
    const ytd = await slipOf("u01-ytd-columns.pdf");
    expect(ytd.deductions.find((d) => d.key === "pt")?.amount).toBe(200);
    const rate = await slipOf("u04-rate-vs-actual-lop.pdf");
    expect(rate.earnings.find((e) => e.key === "basic")?.amount).toBe(13_000);
  });

  it("counts a bonus once for the year, and expects its tax this month", async () => {
    const s = await slipOf("u06-bonus-and-arrears.pdf");
    expect(s.annualGross).toBe(12_46_000);
    expect(s.earnings.filter((e) => e.oneOff).map((e) => e.amount)).toEqual([1_00_000, 6_000]);
    const sum = paydaySummary(personaFromSlip(s));
    expect(sum.annualTax).toBe(0);
    expect(sum.tds.status).toBe("wrongly-cut");
  });

  it("takes unpaid leave off salary, not as a deduction", async () => {
    const s = await slipOf("u12-lop-as-deduction.pdf");
    expect(s.earnings.find((e) => e.amount < 0)?.amount).toBe(-3_548);
    expect(s.deductions.map((d) => d.key)).toEqual(["pf", "pt"]);
  });

  it("ignores a printed CTC, which includes the employer's share", async () => {
    const s = await slipOf("u09-ctc-printed.pdf");
    expect(s.annualGross).toBe(13_80_000);
    expect(s.annualGrossPrinted).toBe(false);
  });

  it("never calls old-regime tax wrong", async () => {
    const s = await slipOf("u10-old-regime.pdf");
    expect(s.regime).toBe("old");
    const sum = paydaySummary(personaFromSlip(s));
    expect(sum.colour).toBe("amber");
    expect(sum.tds.status).toBe("ok");
    expect(sum.message.en).toContain("old tax regime");
    expect(buildFacts(personaFromSlip(s))).toContain("Never say the tax cut is wrong");
  });

  it("shows clear labels for Hindi-English slips and reads label : value text", async () => {
    const hi = await slipOf("u05-bilingual-hindi.pdf");
    expect(hi.earnings.map((e) => e.label)).toEqual(["Basic Pay", "Dearness Allowance", "HRA"]);
    const kv = await slipOf("u03-label-value-text.pdf");
    expect(kv.deductions.map((d) => [d.key, d.amount])).toEqual([["pf", 1_800], ["pt", 200], ["other", 450]]);
  });

  it("leaves no NPS room when the employer already pays the maximum", async () => {
    const p = personaFromSlip(await slipOf("u07-high-earner-employer-nps.pdf"));
    expect(p.slip.employerNps).toBe(21_000);
    const c = npsCheck({ grossSalary: p.annualGross, annualBasic: p.annualBasic, employerPf: Math.round(p.annualBasic * 0.12), existingEmployerNps: 21_000 * 12 });
    expect(c.maxAllowed).toBe(0);
    expect(buildFacts(p)).toContain("EMPLOYER NPS ALREADY PAID");
  });
});

describe("answers when the AI is busy", () => {
  it("answers common questions from the tax check and the payslip, not with a shrug", async () => {
    const bonus = personaFromSlip(await slipOf("u06-bonus-and-arrears.pdf"));
    expect(fallbackAnswer(bonus, "Is my tax right?", "en")).toContain("₹41,000 tax was cut");
    expect(fallbackAnswer(bonus, "What is my yearly salary?", "en")).toContain("₹12,46,000");
    const hindi = personaFromSlip(await slipOf("u05-bilingual-hindi.pdf"));
    expect(fallbackAnswer(hindi, "महंगाई भत्ता पर टैक्स लगता है?", "hi")).toContain("टैक्स लगता है");
  });

  it("doesn't read a CTC figure as a salary to work tax out on", () => {
    expect(whatIfsIn("My CTC is 15 lakh, what is my tax?", 13_80_000)).toEqual([]);
  });
});

describe("what the screens say about them", () => {
  const noop = () => {};
  const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el).replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

  it("the status chip says what is going on", async () => {
    const label = async (f: string) => {
      const p = personaFromSlip(await slipOf(f));
      return statusLabel(p, paydaySummary(p)).en;
    };
    expect(await label("u10-old-regime.pdf")).toBe("Old regime");
    expect(await label("u11-relief-zone.pdf")).toBe("Tax due later");
    expect(await label("u03-label-value-text.pdf")).toBe("Extra tax cut");
    expect(await label("u06-bonus-and-arrears.pdf")).toBe("Check tax cut");
  });

  it("the confirm screen explains a bonus month and an old-regime slip", async () => {
    const bonus = personaFromSlip(await slipOf("u06-bonus-and-arrears.pdf"));
    expect(html(createElement(Review, { persona: bonus, lang: "en", onConfirm: noop, onRetry: noop }))).toContain("with this month's one-off pay counted once");
    const old = await slipOf("u10-old-regime.pdf");
    expect(old.warnings.join(" ")).toContain("old tax regime");
  });

  it("Save tax doesn't offer employer NPS that is already at the limit", async () => {
    const p = personaFromSlip(await slipOf("u07-high-earner-employer-nps.pdf"));
    const t = html(createElement(Nps, { persona: p, lang: "en", salary: p.annualGross }));
    expect(t).toContain("already puts ₹21,000 a month into NPS");
    expect(t).not.toContain("most allowed (14% of basic)");
  });
});

describe("suggested questions on them", () => {
  const files = readdirSync(DIR).filter((f) => truth[f]);
  it.each(files)("%s: every suggestion, including ones built on a what-if, has a real answer from engine numbers", async (file) => {
    const p = personaFromSlip(await slipOf(file));
    const lasts = ["what-if:bonus:100000", "what-if:hike-pct:10", "what-if:hike-amount:200000", `what-if:salary:${p.annualGross}`];
    const chips = [...allChipsFor(p), ...lasts.flatMap((last) => followUps(p, [last], last))];
    for (const c of chips)
      for (const lang of ["en", "hi"] as const) {
        const answer = fallbackAnswer(p, c[lang], lang, c.id);
        expect([c.id, lang, answer]).not.toContainEqual(expect.stringMatching(/Try one of the suggested questions|ऊपर दिए सवालों/));
        expect([c.id, lang, unknownAmounts(answer, buildFacts(p), whatIfFacts(p, c[lang]), c[lang])]).toEqual([c.id, lang, []]);
      }
  });
});
