import { describe, expect, it } from "vitest";
import { hrRequestText, payslipExplanation } from "@/lib/explain";
import { annualBasicAt, annualBills, monthlyPay, paydaySummary, sum } from "@/lib/payday";
import { samplePersona as getPersona } from "@/lib/sample-persona";
import { SAMPLE_SLIPS } from "@/lib/samples";
import { npsCheck } from "@/lib/tax";

const PERSONAS = SAMPLE_SLIPS.map((s) => getPersona(s.id));

describe("projected monthly pay", () => {
  // Where the employer cuts the right tax, the projection at today's salary is the payslip itself.
  it.each(PERSONAS.filter((p) => paydaySummary(p).tds.status === "ok").map((p) => [p.name, p] as const))(
    "%s: projection at today's salary matches the real payslip",
    (_name, p) => {
    const m = monthlyPay(p, p.annualGross);
    const s = paydaySummary(p);
    expect(m.cashGross).toBe(s.gross);
    expect(m.takeHome).toBe(s.takeHome);
    },
  );

  it("keeps a capped PF and other deductions as they are", () => {
    const riya = getPersona("riya");
    const capped = {
      ...riya,
      deductions: [
        { ...riya.deductions[0], amount: 1_800 },
        { key: "other", label: "Labour welfare fund", labelHi: "Labour welfare fund", amount: 25, explain: "", explainHi: "" },
      ],
    };
    const m = monthlyPay(capped, 13_50_000);
    expect(m.deductions.map((d) => [d.key, d.amount])).toEqual([["pf", 1_800], ["other", 25]]);
  });

  it("Riya at ₹13.5L: take-home ₹99,375 with ₹6,175 tax a month", () => {
    const m = monthlyPay(getPersona("riya"), 13_50_000);
    expect(m.tds).toBe(6_175);
    expect(m.takeHome).toBe(99_375);
  });

  it("Riya at ₹13.5L with ₹75,000 NPS: tax ₹0, take-home ₹99,300, ₹6,250 a month into NPS", () => {
    const m = monthlyPay(getPersona("riya"), 13_50_000, 75_000);
    expect(m.tds).toBe(0);
    expect(m.npsMonthly).toBe(6_250);
    expect(m.earnings.find((e) => e.key === "special")!.amount).toBe(27_500);
    expect(m.takeHome).toBe(99_300);
  });

  it("monthly projection agrees with the NPS check's cash change", () => {
    const riya = getPersona("riya");
    const c = npsCheck({ grossSalary: 13_50_000, annualBasic: annualBasicAt(riya, 13_50_000) });
    const before = monthlyPay(riya, 13_50_000).takeHome;
    for (const opt of [c.zeroTax!, c.max]) {
      expect(monthlyPay(riya, 13_50_000, opt.employerNps).takeHome - before).toBe(opt.monthlyCashChange);
    }
  });

  it("Riya at ₹13.5L with ₹75,000 of SmartPerks: tax ₹0, cash ₹99,300 plus ₹6,250 of SmartPerks", () => {
    const m = monthlyPay(getPersona("riya"), 13_50_000, 0, 75_000);
    expect(m.tds).toBe(0);
    expect(m.perksMonthly).toBe(6_250);
    expect(m.npsMonthly).toBe(0);
    expect(m.earnings.find((e) => e.key === "special")!.amount).toBe(27_500);
    expect(m.takeHome).toBe(99_300);
  });

  it("Arjun's ₹42,000 of SmartPerks comes out of his fuel and phone allowances", () => {
    const m = monthlyPay(getPersona("arjun"), 13_00_000, 0, 42_000);
    expect(m.earnings.find((e) => e.key === "fuel")!.amount).toBe(0);
    expect(m.earnings.find((e) => e.key === "phone")!.amount).toBe(0);
    expect(m.earnings.find((e) => e.key === "special")!.amount).toBe(39_833);
    expect(m.tds).toBe(0);
    expect(m.takeHome + m.perksMonthly - monthlyPay(getPersona("arjun"), 13_00_000).takeHome).toBe(2_167);
  });

  it("drops ESIC once pay goes above ₹21,000 a month", () => {
    const m = monthlyPay(getPersona("sunita"), 3_00_000);
    expect(m.deductions.some((d) => d.key === "esic")).toBe(false);
  });

  it("keeps Arjun's fuel and phone allowances fixed when pay changes", () => {
    const m = monthlyPay(getPersona("arjun"), 16_00_000);
    expect(m.earnings.find((e) => e.key === "fuel")!.amount).toBe(2_000);
    expect(m.earnings.find((e) => e.key === "phone")!.amount).toBe(1_500);
    expect(m.cashGross).toBe(Math.round(16_00_000 / 12));
  });
});

describe("pre-written explanations", () => {
  it("explains Riya's payslip in English with the right numbers", () => {
    const riya = getPersona("riya");
    const text = payslipExplanation(riya, paydaySummary(riya), "en");
    expect(text).toContain("₹89,100");
    expect(text).toContain("₹5,700");
    expect(text).toContain("your tax is ₹0");
  });

  it("explains Sunita's payslip in Hindi", () => {
    const sunita = getPersona("sunita");
    const text = payslipExplanation(sunita, paydaySummary(sunita), "hi");
    expect(text).toContain("₹18,410");
    expect(text).toContain("ESIC");
    expect(text).toContain("स्वास्थ्य बीमा");
  });

  it("drafts the HR note for SmartPerks", () => {
    const text = hrRequestText(getPersona("riya"), 6_250, 13_50_000, "April 2027", "perks");
    expect(text).toContain("into SmartPerks (meals, fuel and phone) from April 2027: ₹6,250 a month (₹75,000 a year)");
  });

  it("drafts the HR note with the NPS amounts", () => {
    const text = hrRequestText(getPersona("riya"), 6_250, 13_50_000, "April 2027");
    expect(text).toContain("₹6,250 a month (₹75,000 a year)");
    expect(text).toContain("₹13.5L");
  });
});

describe("persona payslips add up", () => {
  it.each(PERSONAS.map((p) => [p.name, p] as const))("%s: monthly pay × 12 matches annual gross", (_name, p) => {
    expect(Math.abs(sum(p.earnings) * 12 - p.annualGross)).toBeLessThan(12);
    expect(Math.abs(p.earnings.find((e) => e.key === "basic")!.amount * 12 - p.annualBasic)).toBeLessThan(12);
  });

  it("Sunita's ESIC is 0.75% and she is under the ₹21,000 ESIC limit", () => {
    const s = getPersona("sunita");
    expect(sum(s.earnings)).toBeLessThanOrEqual(21_000);
    expect(s.deductions.find((d) => d.key === "esic")!.amount).toBe(sum(s.earnings) * 0.0075);
  });
});

describe("Home / Payday card", () => {
  it("Riya: take-home ₹89,100, tax ₹0, green, raise step showing ₹74,100", () => {
    const r = paydaySummary(getPersona("riya"));
    expect(r.takeHome).toBe(89_100);
    expect(r.annualTax).toBe(0);
    expect(r.colour).toBe("green");
    expect(r.step?.screen).toBe("plan");
    expect(r.step?.body.en).toContain("₹74,100");
  });

  it("Sunita: take-home ₹18,410, green, step invites a question in English or Hindi", () => {
    const s = paydaySummary(getPersona("sunita"));
    expect(s.takeHome).toBe(18_410);
    expect(s.colour).toBe("green");
    expect(s.step?.screen).toBe("ask");
    expect(s.step?.body.en).toContain("English or Hindi");
  });

  it("Neha: ₹1,500 cut although she owes none, red, step to ask what to tell HR", () => {
    const s = paydaySummary(getPersona("neha"));
    expect(s.tds.status).toBe("wrongly-cut");
    expect(s.colour).toBe("red");
    expect(s.step?.screen).toBe("save");
    expect(s.step?.title.en).toContain("₹1,500");
  });

  it("Farhan: too little tax cut, amber, step to cut the ₹1,50,800 tax", () => {
    const s = paydaySummary(getPersona("farhan"));
    expect(s.tds.status).toBe("too-low");
    expect(s.colour).toBe("amber");
    expect(s.message.en).toContain("₹12,567");
    expect(s.step?.screen).toBe("save");
    expect(s.step?.title.en).toContain("₹1,50,800");
  });

  it("Meera: ₹65,000 of SmartPerks or NPS takes her ₹67,600 tax to ₹0", () => {
    const s = paydaySummary(getPersona("meera"));
    expect(s.annualTax).toBe(67_600);
    expect(s.tds.status).toBe("ok");
    expect(s.step?.screen).toBe("save");
    expect(s.step?.body.en).toContain("Moving ₹65,000 a year of pay into SmartPerks or NPS brings it to ₹0");
  });

  it("Arjun: tax ₹26,000 cut correctly, amber because ₹42,000 of bills would take it to ₹0", () => {
    const a = getPersona("arjun");
    const r = paydaySummary(a);
    expect(annualBills(a)).toBe(42_000);
    expect(r.annualTax).toBe(26_000);
    expect(r.tds.status).toBe("ok");
    expect(r.colour).toBe("amber");
    expect(r.step?.body.en).toContain("from ₹26,000 to ₹0");
  });

  it("flags red when tax is cut but none is owed", () => {
    const riya = { ...getPersona("riya"), tdsThisMonth: 1_200 };
    const r = paydaySummary(riya);
    expect(r.colour).toBe("red");
    expect(r.message.en).toContain("you owe ₹0");
  });
});
