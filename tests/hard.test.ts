// The hardest payslips we could make (scripts/make-hard-payslips.mts), each piling up real Indian
// payroll complications, read and checked against their true values, then run through every screen's maths.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { monthOrder, regularMonthly, type PayslipRead } from "@/lib/payslip";
import { readPages } from "@/lib/payslip-many";
import { pdfPages } from "@/lib/payslip-pdf";

const DIR = path.join(__dirname, "fixtures", "hard");
type Truth = {
  id: string; name: string; employer: string; month: string; grossMonthly: number; deductions: number; tds: number; net: number;
  annualGross: number; employerNps: number; joined: string | null; regime: "old" | "new" | null; oneOff: number; via: "device" | "ai";
};
const truth: Record<string, Truth[]> = JSON.parse(readFileSync(path.join(DIR, "truth.json"), "utf8"));
const files = readdirSync(DIR).filter((f) => truth[f]);

async function read(file: string) {
  return readPages(await pdfPages(new Uint8Array(readFileSync(path.join(DIR, file)))));
}

describe("the hardest payslips are read exactly", () => {
  it.each(files)("%s", async (file) => {
    const { slips, forAi } = await read(file);
    const want = truth[file];
    if (want[0].via === "ai") {
      expect(slips).toEqual([]);
      expect(forAi.length).toBe(1);
      return;
    }
    expect(forAi).toEqual([]);
    const got = (s: PayslipRead) => ({
      name: s.name, employer: s.employer ?? null, month: s.month,
      grossMonthly: Math.round(s.grossMonthly), deductions: Math.round(s.deductions.reduce((t, d) => t + d.amount, 0)),
      tds: Math.round(s.tds), net: Math.round(s.net), employerNps: Math.round(s.employerNps), joined: s.joined ?? null, regime: s.regime ?? null,
    });
    const exp = (w: Truth) => ({
      name: w.name, employer: w.employer, month: w.month, grossMonthly: Math.round(w.grossMonthly), deductions: Math.round(w.deductions),
      tds: Math.round(w.tds), net: Math.round(w.net), employerNps: w.employerNps, joined: w.joined, regime: w.regime,
    });
    // Latest month first.
    const wantSorted = want.slice().sort((a, b) => monthOrder(b.month)! - monthOrder(a.month)!);
    expect(slips.map(got)).toEqual(wantSorted.map(exp));
    slips.forEach((s, i) => {
      const w = wantSorted[i];
      // The year's salary: within 1% (rounding of monthly pay to the nearest ₹100 is fine).
      expect(Math.abs(s.annualGross - w.annualGross), `${file} annual ${s.annualGross} vs ${w.annualGross}`).toBeLessThanOrEqual(Math.max(1_200, w.annualGross * 0.01));
    });
  });
});

// ── Every screen and every answer, for every hard payslip ─────────────────────────────────────
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { allChipsFor, fallbackAnswer, followUps } from "@/lib/answers";
import { allowanceSoFar, bucketsFor, demoSpent } from "@/lib/buckets";
import { caBrief } from "@/lib/ca-brief";
import { buildFacts, unknownAmounts, whatIfFacts } from "@/lib/facts";
import { hookFor } from "@/lib/hook";
import { passportFor } from "@/lib/passport";
import { monthlyPay, paydaySummary } from "@/lib/payday";
import { forYou } from "@/lib/foryou";
import { personaFromSlip } from "@/lib/personas";
import { parseSlip } from "@/lib/api-types";
import { monthsSoFar, yearSoFar } from "@/lib/year";
import { ForYou } from "@/components/ForYou";
import { Home } from "@/components/Home";
import { Leaving } from "@/components/Leaving";
import { Nps } from "@/components/Nps";
import { Passport } from "@/components/Passport";
import { Payday } from "@/components/Payday";
import { Perks } from "@/components/Perks";
import { Raise } from "@/components/Raise";
import { Review } from "@/components/Review";
import { Save } from "@/components/Save";
import { Switch, SwitchBanner } from "@/components/Switch";
import { RegimeScreen } from "@/components/Regime";
import { Year } from "@/components/Year";

const noop = () => {};
const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
/** Text that must never reach a screen: broken numbers or values. */
const BROKEN = /NaN|undefined|Infinity|\bnull\b|\[object|₹-|₹\s?−?0\.\d|-₹0\b/;

describe("every screen works on the hardest payslips", () => {
  const deviceFiles = files.filter((f) => truth[f][0].via === "device");
  it.each(deviceFiles)("%s", async (file) => {
    const { slips } = await read(file);
    for (const slip of slips) {
      const persona = personaFromSlip(slip);
      const summary = paydaySummary(persona);
      const year = yearSoFar(slips, slip);
      const buckets = bucketsFor(persona);
      const spent = buckets.kind !== "none" && buckets.kind !== "raise" ? demoSpent(buckets.buckets) : {};
      const soFar = allowanceSoFar(slips, slip);
      // The server must accept the payslip the browser sends with each question.
      expect(parseSlip(JSON.parse(JSON.stringify(slip))), `${file} ${slip.month}: server rejects the slip`).not.toBeNull();
      for (const lang of ["en", "hi"] as const) {
        const screens: [string, ReactElement][] = [
          ["review", createElement(Review, { persona, slips, year, lang, onConfirm: noop, onRetry: noop })],
          ["payslip", createElement(Payday, { persona, summary, lang, go: noop })],
          ["home", createElement(Home, { persona, summary, lang, go: noop, sent: null, banner: createElement(SwitchBanner, { persona, lang, go: noop }) })],
          ["year", createElement(Year, { persona, summary, months: monthsSoFar(slips, slip), year, lang, go: noop, add: null })],
          ["regime", createElement(RegimeScreen, { persona, lang, onAsk: noop })],
          ["foryou", createElement(ForYou, { persona, lang, go: noop })],
          ["save", createElement(Save, { persona, summary, lang, salary: persona.annualGross, setSalary: noop, sent: null, onSent: noop, go: noop, onAsk: noop, buckets, spent, soFar, onSpent: noop })],
          ["nps", createElement(Nps, { persona, lang, salary: persona.annualGross })],
          ["perks", createElement(Perks, { persona, lang })],
          ["plan", createElement(Raise, { persona, lang, salary: persona.raise?.newAnnualGross ?? persona.annualGross, setSalary: noop, onCut: noop, onAsk: noop })],
          ["switch", createElement(Switch, { persona, slips, lang, onSent: noop, onAsk: noop })],
          ["passport", createElement(Passport, { persona, slips, lang, go: noop, onAsk: noop, oldSlips: [], setOldSlips: noop })],
          ["leaving", createElement(Leaving, { persona, lang, onAsk: noop })],
        ];
        for (const [name, el] of screens) {
          const t = plain(renderToStaticMarkup(el));
          expect(t.match(BROKEN)?.[0] ?? null, `${file} ${slip.month} ${name} ${lang}: ${t.slice(Math.max(0, t.search(BROKEN) - 80), t.search(BROKEN) + 40)}`).toBeNull();
        }
      }
      // The first screen after reading: the hook card.
      const hook = hookFor(persona, summary);
      expect(JSON.stringify(hook)).not.toMatch(/NaN|Infinity|undefined/);
      // The CA brief.
      expect(JSON.stringify(caBrief(persona, summary, { topic: null, description: "Check my tax", attachments: [], chatQuestions: ["Is my tax right?"], slot: null, lang: "en" }))).not.toMatch(/NaN|Infinity/);
      // Every suggested question gets a real answer from engine numbers, in both languages.
      const lasts = ["what-if:bonus:100000", "what-if:hike-pct:10", `what-if:salary:${persona.annualGross}`];
      const chips = [...allChipsFor(persona), ...lasts.flatMap((last) => followUps(persona, [last], last))];
      for (const c of chips)
        for (const lang of ["en", "hi"] as const) {
          const answer = fallbackAnswer(persona, c[lang], lang, c.id);
          expect(answer, `${file} ${c.id} ${lang}`).not.toMatch(/NaN|undefined|Infinity|Try one of the suggested questions/);
          expect([c.id, lang, unknownAmounts(answer, buildFacts(persona), whatIfFacts(persona, c[lang]), c[lang])]).toEqual([c.id, lang, []]);
        }
      // Tax Passport numbers add up.
      const p = passportFor(slips, slip)!;
      expect(p.total.gross).toBe(p.stints.reduce((t, s) => t + s.gross, 0));
      expect(Number.isFinite(p.taxIfNoMore)).toBe(true);
    }
  });
});

describe("the traps in them", () => {
  it("a joiner's payslip that prints the old job's pay: the passport and switch check use it", async () => {
    const [slip] = (await read("h06-joiner-reimbursements.pdf")).slips;
    expect(slip.previous).toEqual({ employer: "Kaveri Infotech Pvt Ltd", gross: 11_40_000, tds: 98_200, pt: 1_400 });
    expect(slip.warnings.join(" ")).toContain("You joined during this month");
    // The chat server rebuilds the payslip from the request: the old job's figures survive the trip.
    expect(parseSlip(JSON.parse(JSON.stringify(slip)))?.previous).toEqual(slip.previous);
    const p = passportFor([slip], slip)!;
    expect(p.stints.map((s) => [s.kind, s.employer, s.gross, s.tds])).toEqual([
      ["previous", "Kaveri Infotech Pvt Ltd", 11_40_000, 98_200],
      ["current", "Brightpath Analytics India Pvt Ltd", 2_44_833, 31_460],
    ]);
    // The reimbursements stay out of salary; the ₹75,000 is used once.
    expect(p.taxableSoFar).toBe(11_40_000 + 2_44_833 - 75_000);
    expect(p.hr).not.toBeNull();
    const t = plain(renderToStaticMarkup(createElement(Switch, { persona: personaFromSlip(slip), slips: [slip], lang: "en", onSent: noop, onAsk: noop })));
    expect(t).toContain("Filled in from the previous-employer figures printed on your new payslip");
  });

  it("tax-free reimbursements are paid but not taxed, and not offered for SmartPerks again", async () => {
    const [slip] = (await read("h06-joiner-reimbursements.pdf")).slips;
    expect(slip.earnings.filter((e) => e.taxFree).map((e) => e.amount)).toEqual([3_000, 1_200]);
    expect(personaFromSlip(slip).unclaimedAllowances).toBeUndefined();
  });

  it("a tax worksheet, Form 12B block and leave table add nothing to this month's pay", async () => {
    const [h07] = (await read("h07-old-regime-worksheet.pdf")).slips;
    expect(h07.earnings.map((e) => e.label)).toEqual(["Basic Salary", "House Rent Allowance", "Children Education Allowance", "Special Allowance"]);
    expect(h07.warnings.join(" ")).not.toContain("doesn't match");
  });

  it("Leave Travel Allowance is not a fuel allowance", async () => {
    const [h01] = (await read("h01-tech-rsu-worksheet.pdf")).slips;
    expect(personaFromSlip(h01).unclaimedAllowances).toBeUndefined();
  });

  it("an ESOP perquisite counts once, and employer NPS through salary is left out of pay", async () => {
    const [h05] = (await read("h05-cfo-crore.pdf")).slips;
    expect(h05.annualGross).toBe(1_61_01_000);
    expect(h05.employerNps).toBe(63_000);
    expect(h05.net).toBe(-8_85_485);
  });

  it("For you offers nothing already paid back tax-free, and a short month is planned at full pay", async () => {
    const [h06] = (await read("h06-joiner-reimbursements.pdf")).slips;
    const keys = forYou(personaFromSlip(h06)).save.map((c) => c.key);
    expect(keys).not.toContain("fuel");
    expect(keys).not.toContain("phone");
    const [h01] = (await read("h01-tech-rsu-worksheet.pdf")).slips;
    const p = personaFromSlip(h01);
    const normal = regularMonthly(h01);
    const month = monthlyPay(p, normal * 12);
    // A normal month: the full-month lines, no bonus, no RSU, no arrears.
    expect(Math.abs(month.earnings.reduce((t, e) => t + e.amount, 0) - normal)).toBeLessThan(5);
  });

  it("the joiner's tax check counts the old job, and buckets skip what is already reimbursed", async () => {
    const [h06] = (await read("h06-joiner-reimbursements.pdf")).slips;
    const p = personaFromSlip(h06);
    const s = paydaySummary(p);
    // Year's tax on both jobs ₹1,60,125, less ₹98,200 cut by the old job, over Nov–Mar.
    expect(s.tds.expectedMonthly).toBe(12_385);
    expect(s.message.en).toContain("counting your old job's pay and tax");
    const b = bucketsFor(p);
    expect(b.kind === "none" ? [] : b.buckets.map((x) => x.key)).toEqual(["meals"]);
  });

  it("the joiner's first screen uses the old job's figures printed on the payslip", async () => {
    const [h06] = (await read("h06-joiner-reimbursements.pdf")).slips;
    const h = hookFor(personaFromSlip(h06));
    // ₹1,60,125 for the year; ₹98,200 + 5 × ₹31,460 = ₹2,55,500 cut at this rate.
    expect(h.title.en).toBe("₹95,375 more tax than your year needs will be cut by March");
    expect(h.body.en).toContain("Ask HR to cut ₹7,620 a month from December 2026.");
    expect(h.body.en).not.toContain("sees only");
  });

  it("the chat's facts explain a joiner's tax from both jobs", async () => {
    const [h06] = (await read("h06-joiner-reimbursements.pdf")).slips;
    const facts = buildFacts(personaFromSlip(h06));
    expect(facts).toContain("Tax on the whole year, both jobs together: ₹1,60,125");
    expect(facts).toContain("this job should cut ₹12,385 a month over its 5 months to March");
    expect(unknownAmounts("Cut ₹7,620 a month from December; ₹95,375 too much by March.", facts)).toEqual([]);
  });
});

describe("the five hardest payslips offered on the start screen", () => {
  it("are the checked test payslips, byte for byte", async () => {
    const { HARD_SAMPLE_FILES } = await import("@/lib/samples");
    expect(HARD_SAMPLE_FILES).toHaveLength(5);
    for (const s of HARD_SAMPLE_FILES) {
      const offered = readFileSync(path.join(process.cwd(), "public", "samples", s.file));
      expect(offered.equals(readFileSync(path.join(DIR, s.fixture))), s.file).toBe(true);
    }
  });
});

describe("amounts in answers", () => {
  it("reads lakhs and crores, but not a label that starts with L after an amount", async () => {
    const { amountsIn } = await import("@/lib/facts");
    expect(amountsIn("Canteen ₹720, L.W.F. ₹12; ₹13.5L a year, ₹2 lakh, ₹1.6 crore, about ₹5L.")).toEqual([720, 12, 13_50_000, 2_00_000, 1_60_00_000, 5_00_000]);
  });
});

