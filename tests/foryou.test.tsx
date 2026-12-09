import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ForYou } from "@/components/ForYou";
import { fdYearEnd, forYou } from "@/lib/foryou";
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

  it("Arjun sees the money found, the tax bars, one card per benefit, then grow and reward", () => {
    const t = screen("arjun");
    for (const s of ["₹12,767", "can go tax-free · 6 benefits found", "₹26,000", "₹0", "save · SmartPerks", "Fuel", "Phone", "Meals", "Internet", "Employer NPS", "Device", "on payslip", "ask HR", "switch on", "ask HR to add", "grow · SalarySe FDs", "8.15% a year", "about ₹27,150", "reward · Level UP card", "37.5%", "check eligibility", "next: your pay at a glance"])
      expect(t).toContain(s);
    expect(t.indexOf("save · SmartPerks")).toBeLessThan(t.indexOf("grow · SalarySe FDs"));
  });

  it("someone with ₹0 tax isn't promised tax savings or offered the card when it doesn't fit", () => {
    const t = screen("sunita");
    expect(t).toContain("Your tax is ₹0");
    expect(t).not.toContain("switch on");
    expect(t).not.toContain("Level UP");
    expect(t).toContain("grow · SalarySe FDs");
  });

  it("works in Hindi", () => {
    const t = screen("arjun", "hi");
    for (const s of ["आपके लिए", "टैक्स-फ़्री हो सकता है", "ईंधन", "HR से जुड़वाएँ"]) expect(t).toContain(s);
  });
});
