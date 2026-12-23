import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Buckets } from "@/components/Buckets";
import { Home } from "@/components/Home";
import { earningKind } from "@/lib/allowances";
import { fallbackAnswer } from "@/lib/answers";
import { bucketsFor, demoSpent } from "@/lib/buckets";
import { foundBuckets, purposeOf } from "@/lib/found";
import { forYou } from "@/lib/foryou";
import { buildFacts } from "@/lib/facts";
import { hookFor } from "@/lib/hook";
import { paydaySummary } from "@/lib/payday";
import type { SlipLine, EarnKey } from "@/lib/payslip";
import { personaFromSlip } from "@/lib/personas";
import { sampleRead } from "@/lib/sample-persona";
import { SAMPLE_SLIPS } from "@/lib/samples";

const noop = () => {};
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
/** A sample payslip with extra pay lines on it, as the reader files them. */
const withLines = (id: string, ...lines: [string, number, Partial<SlipLine<EarnKey>>?][]) => {
  const slip = sampleRead(SAMPLE_SLIPS.find((s) => s.id === id)!);
  const more = lines.map(([label, amount, rest]) => ({ key: "other" as const, label, amount, ...rest }));
  const extra = more.filter((e) => !e.oneOff && !e.taxFree).reduce((t, e) => t + e.amount, 0);
  return personaFromSlip({ ...slip, earnings: [...slip.earnings, ...more], grossMonthly: slip.grossMonthly + extra, annualGross: slip.annualGross + extra * 12 });
};
const made = (...labels: string[]) => foundBuckets(withLines("farhan", ...labels.map((l): [string, number] => [l, 1_000]))).map((b) => [b.label.en, b.isNew]);

describe("the name of a new bucket comes from the payslip line", () => {
  it.each([
    ["Pet Care Allowance", "Pet care"],
    ["PET CARE ALLW.", "Pet care"],
    ["WFH Allowance", "WFH"],
    ["Creche_Allce (E-204)", "Creche"],
    ["Hard Area Allowance", "Hard area"],
    ["Allowance - Music Lessons", "Music lessons"],
    ["Parental care reimbursement monthly", "Parental care"],
    ["बच्चों की देखभाल", "बच्चों की देखभाल"],
    ["Allowance", ""],
  ])("%s → %s", (label, name) => expect(purposeOf(label)).toBe(name));
});

describe("buckets are made for allowances AprilSe doesn't know", () => {
  it("makes a new bucket for a name it has never seen, and a named one for a known kind", () => {
    expect(made("Pet Care Allowance", "Uniform Allowance", "Leave Travel Allowance")).toEqual([
      ["Pet care", true],
      ["Uniform allowance", false],
      ["Leave travel allowance (LTA)", false],
    ]);
  });

  it("joins the same allowance written twice, and sorts biggest first", () => {
    const b = foundBuckets(withLines("farhan", ["Pet Care Allowance", 700], ["Creche Allowance", 3_000], ["PET CARE ALLW", 800]));
    expect(b.map((x) => [x.label.en, x.monthly])).toEqual([["Creche", 3_000], ["Pet care", 1_500]]);
  });

  it("leaves out pay, rent, perquisites, catch-all names, and SmartPerks categories", () => {
    expect(
      made("Other Allowance", "Spl. Allowance", "Misc. Allowance", "Night Shift Allowance", "Overtime 14 hrs", "Statutory Bonus", "Performance Incentive", "Housing Allowance", "DA on TA", "Perquisite - Motor Car (Rule 3)", "RSU vest", "Project Pay", "Meal Allowance"),
    ).toEqual([]);
  });

  it("leaves out one-off pay and reimbursements that are already tax-free", () => {
    expect(foundBuckets(withLines("farhan", ["Pet Care Allowance", 900, { oneOff: true }], ["Creche Allowance", 900, { taxFree: true }]))).toEqual([]);
  });

  it.each(SAMPLE_SLIPS.map((s) => s.id))("%s: the samples get no made-up buckets", (id) => {
    expect(foundBuckets(personaFromSlip(sampleRead(SAMPLE_SLIPS.find((s) => s.id === id)!))).filter((b) => b.isNew)).toEqual([]);
  });

  it("claims no tax saving for them, and doesn't offer their money to SmartPerks", () => {
    const p = withLines("farhan", ["Pet Care Allowance", 2_000]);
    const same = withLines("farhan", ["Performance Incentive", 2_000]);
    expect(forYou(p).save.map((c) => String(c.key))).not.toContain("new-pet care");
    const plan = bucketsFor(p);
    expect(plan.kind !== "none" && plan.buckets.map((b) => b.key)).toEqual(["phone", "fuel", "meals"]);
    expect(forYou(p).taxNow).toBe(forYou(same).taxNow);
  });

  it("a leave travel allowance isn't mistaken for travel to work, which can be tax-free", () => {
    expect(earningKind("Leave Travel Allowance")?.id).toBe("lta");
    expect(earningKind("Travel Allowance")?.id).toBe("conveyance");
  });

  it("a meal allowance on the payslip becomes the meals bucket", () => {
    const plan = bucketsFor(withLines("farhan", ["Meal Allowance", 3_000]));
    expect(plan.kind !== "none" && plan.buckets.filter((b) => b.fromSlip)).toEqual([expect.objectContaining({ key: "meals", monthly: 3_000 })]);
  });
});

describe("the new buckets are shown", () => {
  const p = withLines("farhan", ["Pet Care Allowance", 2_000], ["Uniform Allowance", 500]);
  const home = (q = p, lang: "en" | "hi" = "en") => text(renderToStaticMarkup(<Home persona={q} summary={paydaySummary(q)} lang={lang} go={noop} />));

  it("on Home, without opening anything", () => {
    for (const s of ["More buckets, made from your payslip", "New", "Pet care", "₹2,000", "Uniform allowance", "no saving is counted"]) expect(home()).toContain(s);
    expect(home(p, "hi")).toContain("आपकी स्लिप से बनीं");
  });

  it("in Save, also when the tax is ₹0", () => {
    const plan = bucketsFor(p);
    const show = (q = p, b = plan) =>
      text(renderToStaticMarkup(<Buckets plan={b} spent={b.kind === "none" ? {} : demoSpent(b.buckets)} month="December 2026" soFar={null} found={foundBuckets(q)} lang="en" onSpent={noop} />));
    expect(show()).toContain("Pet care");
    const low = withLines("sunita", ["Pet Care Allowance", 500]);
    expect(show(low, bucketsFor(low))).toContain("Your tax is ₹0, so these cost you no tax.");
  });

  it("Ask knows about them", () => {
    expect(buildFacts(p)).toContain("Pet care ₹2,000 a month (new");
    expect(fallbackAnswer(p, "buckets", "en", "buckets")).toContain("Pet care ₹2,000");
  });

  it("Home and the header quote the same saving", () => {
    for (const s of SAMPLE_SLIPS) {
      const q = personaFromSlip(sampleRead(s));
      const said = home(q).match(/The benefits below can cut your tax by (₹[\d,]+)/)?.[1];
      if (said) expect(hookFor(q).saving?.en).toBe(`Save ${said}/yr`);
    }
    expect(home()).toMatch(/The benefits below can cut your tax by ₹/);
  });
});
