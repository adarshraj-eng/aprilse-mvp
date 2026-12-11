import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ForYou } from "@/components/ForYou";
import { fdPath, fdYearEnd, forYou, taxWith } from "@/lib/foryou";
import { samplePersona } from "@/lib/sample-persona";
import { SAMPLE_SLIPS } from "@/lib/samples";
import { salaryTax } from "@/lib/tax";

const noop = () => {};
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const cards = (id: string) => forYou(samplePersona(id)).save.map((c) => [c.key, c.monthly, c.onSlip]);

describe("For you: SalarySe products matched to the payslip", () => {
  it("Arjun: fuel and phone on his payslip, four more his employer can add, tax ₹26,000 → ₹0", () => {
    const f = forYou(samplePersona("arjun"));
    expect(cards("arjun")).toEqual([
      ["fuel", 2000, true],
      ["phone", 1500, true],
      ["meals", 2200, false],
      ["internet", 1000, false],
      ["nps", 6067, false],
      ["device", null, false],
    ]);
    expect([f.monthly, f.taxNow, f.taxAfter]).toEqual([12767, 26000, 0]);
    expect(f.share).toBeCloseTo(0.118, 3);
    expect(f.fd).toEqual({ monthly: 2167, yearEnd: 27150 });
    expect(f.card.fits).toBe(true);
  });

  it("the tax after uses the tax engine once for all the cards, not card by card", () => {
    const p = samplePersona("farhan");
    const f = forYou(p);
    const perks = f.save.filter((c) => c.key !== "nps" && c.monthly).reduce((t, c) => t + c.monthly!, 0);
    const nps = f.save.find((c) => c.key === "nps")!.monthly!;
    expect(f.taxAfter).toBe(salaryTax({ grossSalary: p.annualGross, exemptReimbursements: perks * 12, employerNps: nps * 12 }).total);
    expect(f.taxAfter).toBeLessThan(f.taxNow);
  });

  it("a payslip with no fuel or phone allowance gets them suggested from the special allowance", () => {
    expect(cards("meera").map((c) => c[0])).toEqual(["meals", "phone", "internet", "fuel", "nps", "device"]);
    expect(cards("meera").every((c) => c[2] === false)).toBe(true);
  });

  it("no tax: no save promises; a raise on the slip gets its cards worked out for the raise", () => {
    expect(forYou(samplePersona("sunita")).hasTax).toBe(false);
    expect(forYou(samplePersona("neha")).hasTax).toBe(false);
    const riya = forYou(samplePersona("riya"));
    expect(riya.hasTax).toBe(true);
    expect(riya.at.from).toBe("April 2027");
  });

  it("offers the credit card only when its fee-waiver spend is a modest share of take-home", () => {
    expect(forYou(samplePersona("sunita")).card.fits).toBe(false);
    expect(forYou(samplePersona("meera")).card.fits).toBe(true);
  });

  it.each(SAMPLE_SLIPS.map((s) => s.id))("%s: amounts are whole, positive, and never more than the special allowance", (id) => {
    const p = samplePersona(id);
    const f = forYou(p);
    const special = p.earnings.filter((e) => e.key === "special" || e.key === "other").reduce((t, e) => t + e.amount, 0);
    const fromSpecial = f.save.filter((c) => !c.onSlip && c.key !== "nps" && c.monthly).reduce((t, c) => t + c.monthly!, 0);
    expect(fromSpecial).toBeLessThanOrEqual(special);
    for (const c of f.save) if (c.monthly !== null) expect(Number.isInteger(c.monthly) && c.monthly > 0).toBe(true);
    expect(f.taxAfter).toBeLessThanOrEqual(f.taxNow);
  });

  it("FD growth: ₹1,000 a month for a year at 8.15% is about ₹12,530", () => {
    expect(fdYearEnd(1000)).toBe(12530);
  });
});

describe("For you screen", () => {
  const screen = (id: string, lang: "en" | "hi" = "en") => text(renderToStaticMarkup(<ForYou persona={samplePersona(id)} lang={lang} go={noop} />));

  it("Arjun sees the full amount greyed out, nothing picked yet, one card per benefit, then grow and reward", () => {
    const t = screen("arjun");
    for (const s of ["₹0", "of ₹12,767/month", "Tap a benefit below to add it. 6 benefits found", "0%", "Add all", "₹26,000", "You save", "Save · SmartPerks", "Fuel", "Phone", "Meals", "Internet", "Employer NPS", "Device", "On payslip", "Ask HR", "Switch on", "Ask HR to add", "Add", "Grow · SalarySe FDs", "8.15% a year", "Pick benefits above", "Reward · Level UP card", "37.5%", "Check eligibility", "Next: Your pay at a glance"])
      expect(t).toContain(s);
    expect(t.indexOf("Save · SmartPerks")).toBeLessThan(t.indexOf("Grow · SalarySe FDs"));
  });

  it("picking benefits works out the tax with only those benefits", () => {
    const p = samplePersona("arjun");
    const f = forYou(p);
    expect(taxWith(p, f, []).savedYear).toBe(0);
    const fuel = taxWith(p, f, ["fuel"]);
    expect(fuel.monthly).toBe(2000);
    expect(fuel.taxAfter).toBe(salaryTax({ grossSalary: p.annualGross, exemptReimbursements: 24000 }).total);
    const all = taxWith(p, f, f.save.map((c) => c.key));
    expect([all.monthly, all.taxAfter, all.savedYear, all.savedMonth]).toEqual([12767, 0, 26000, 2167]);
    expect(all.fdYearEnd).toBe(27150);
  });

  it("the FD path grows month by month to the year-end figure", () => {
    const path = fdPath(1000);
    expect(path).toHaveLength(12);
    expect(path[0]).toBeLessThan(path[11]);
    expect(Math.round(path[11] / 10) * 10).toBe(fdYearEnd(1000));
  });

  it("someone with ₹0 tax isn't promised tax savings or offered the card when it doesn't fit", () => {
    const t = screen("sunita");
    expect(t).toContain("Your tax is ₹0");
    expect(t).not.toContain("Switch on");
    expect(t).not.toContain("Level UP");
    expect(t).toContain("Grow · SalarySe FDs");
  });

  it("works in Hindi", () => {
    const t = screen("arjun", "hi");
    for (const s of ["आपके लिए", "नीचे कोई फ़ायदा चुनें", "ईंधन", "HR से जुड़वाएँ", "सब जोड़ें"]) expect(t).toContain(s);
  });
});
