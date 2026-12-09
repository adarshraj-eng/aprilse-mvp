import { describe, expect, it } from "vitest";
import { DEDUCTION_KINDS, EARNING_KINDS, deductionKind, earningKind } from "@/lib/allowances";
import { forYou } from "@/lib/foryou";
import { classify, type PayslipRead } from "@/lib/payslip";
import { personaFromSlip } from "@/lib/personas";
import { samplePersona } from "@/lib/sample-persona";

describe("the reader knows many more allowances", () => {
  it.each([
    ["Meal Coupons", "meals", "other"],
    ["Food Allowance", "meals", "other"],
    ["Sodexo", "meals", "other"],
    ["Internet Reimbursement", "internet", "phone"],
    ["Broadband Allowance", "internet", "phone"],
    ["Mobile Allowance", "phone", "phone"],
    ["Conveyance Allowance", "conveyance", "fuel"],
    ["Transport Allowance", "conveyance", "fuel"],
    ["Car Lease", "car", "fuel"],
    ["Medical Allowance", "medical", "other"],
    ["Gym Allowance", "fitness", "other"],
    ["LTA", "lta", "other"],
    ["Children Education Allowance", "education", "other"],
    ["Hostel Allowance", "hostel", "other"],
    ["Books & Periodicals", "books", "other"],
    ["Uniform Allowance", "uniform", "other"],
    ["Washing Allowance", "washing", "other"],
    ["Gadget Allowance", "gadget", "other"],
    ["Shift Allowance", "shift", "other"],
    ["Night Shift Pay", "shift", "other"],
    ["Overtime", "overtime", "other"],
    ["CCA", "cca", "other"],
    ["City Compensatory Allowance", "cca", "other"],
    ["Driver Salary", "driver", "other"],
    ["Diwali Gift", "gift", "other"],
    ["Sales Incentive", "variable", "other"],
  ])("%s → %s", (label, kind, key) => {
    expect(earningKind(label)?.id).toBe(kind);
    expect(classify(label)).toEqual({ type: "earning", key });
  });

  it.each([
    ["VPF", "vpf"],
    ["Labour Welfare Fund", "lwf"],
    ["Group Mediclaim Premium", "insurance"],
    ["Salary Advance Recovery", "loan"],
    ["Canteen Deduction", "canteen"],
    ["PM Cares Donation", "donation"],
  ])("deduction %s → %s", (label, kind) => {
    expect(deductionKind(label)?.id).toBe(kind);
    expect(classify(label)).toEqual({ type: "deduction", key: "other" });
  });

  it("doesn't take pay rows that aren't pay", () => {
    for (const label of ["Shift Days", "Device ID", "Bank Account", "Employer PF", "Net Pay"]) expect(classify(label)?.type).not.toBe("earning");
  });

  it("every kind has English and Hindi names and explanations", () => {
    for (const k of [...EARNING_KINDS, ...DEDUCTION_KINDS]) {
      for (const s of [k.en, k.hi, k.explain, k.explainHi]) expect(s.length).toBeGreaterThan(2);
      expect(k.hi).toMatch(/[ऀ-ॿ]/);
    }
  });
});

/** Arjun's payslip with more lines, read through the same classifier as a real payslip. */
function withLines(lines: [string, number][]): PayslipRead {
  const slip = structuredClone(samplePersona("arjun").slip);
  for (const [label, amount] of lines) {
    const k = classify(label);
    if (k?.type === "earning") slip.earnings.push({ key: k.key, label, amount });
  }
  const added = lines.reduce((t, [, a]) => t + a, 0);
  slip.annualGross += added * 12;
  return slip;
}

describe("explanations and cards use the new allowances", () => {
  const p = personaFromSlip(withLines([
    ["Meal Coupons", 2_200],
    ["Medical Allowance", 1_250],
    ["Gym Allowance", 1_000],
    ["Shift Allowance", 3_000],
    ["LTA", 4_000],
  ]));

  it("explains each line in plain words, in English and Hindi", () => {
    const line = (label: string) => p.earnings.find((e) => e.label === label)!;
    expect(line("Meal Coupons").explain).toContain("SmartPerks");
    expect(line("Meal Coupons").labelHi).toBe("भोजन भत्ता");
    expect(line("Shift Allowance").explain).toContain("night or rotating shifts");
    expect(line("LTA").explain).toContain("old regime exempts real travel");
    expect(line("Medical Allowance").explainHi).toContain("SmartPerks");
  });

  it("each SmartPerks-eligible allowance on the payslip becomes its own 'on payslip' card", () => {
    const cards = forYou(p).save.filter((c) => c.onSlip).map((c) => [c.key, c.monthly]);
    expect(cards).toEqual([
      ["fuel", 2000],
      ["phone", 1500],
      ["meals", 2200],
      ["medical", 1250],
      ["fitness", 1000],
    ]);
    // Meals is on the payslip, so it isn't suggested again from the special allowance.
    expect(forYou(p).save.filter((c) => c.key === "meals")).toHaveLength(1);
  });

  it("shift and LTA aren't SmartPerks, so they make no card", () => {
    expect(forYou(p).save.some((c) => /shift|lta/i.test(c.from.en))).toBe(false);
  });
});

describe("one-off pay is named for what it is", () => {
  it("a performance bonus is a bonus, not incentive pay", () => {
    expect(earningKind("Annual Performance Bonus")?.id).toBe("bonus");
    expect(earningKind("Salary Arrears")?.id).toBe("arrears");
    expect(earningKind("Performance Incentive")?.id).toBe("variable");
  });
});
