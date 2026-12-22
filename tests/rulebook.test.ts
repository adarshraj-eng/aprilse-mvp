import { describe, expect, it } from "vitest";
import { fallbackAnswer } from "@/lib/answers";
import { earningKind } from "@/lib/allowances";
import { bucketsFor, MEALS_MAX } from "@/lib/buckets";
import { amountsIn } from "@/lib/facts";
import { forYou, PERK_MAX } from "@/lib/foryou";
import { NO_ANSWERS, OLD_RULES, compareRegimes } from "@/lib/regime";
import { RULEBOOK, SHELVES, refOf, ruleById, ruleFacts, rulesFor, rulesOnThisSlip, searchRules, shelfOf } from "@/lib/rulebook";
import { samplePersona } from "@/lib/sample-persona";
import { SAMPLE_SLIPS } from "@/lib/samples";
import { RULES, ZERO_TAX_GROSS } from "@/lib/tax";

const has = (id: string, ...ns: number[]) => {
  const found = amountsIn(`${ruleById(id)!.rule} ${ruleById(id)!.example}`);
  for (const n of ns) expect(found, `${id} should say ₹${n}`).toContain(n);
};

describe("the rulebook", () => {
  it("has 60 rules, each with its reason, law, source and both titles", () => {
    expect(RULEBOOK).toHaveLength(60);
    expect(new Set(RULEBOOK.map((r) => r.id)).size).toBe(60);
    for (const r of RULEBOOK) {
      expect(r.rule && r.why && r.title.en && r.title.hi && r.keys.length, r.id).toBeTruthy();
      expect(r.source.url, r.id).toMatch(/^https:\/\//);
      if (r.confidence !== "unverified") expect(r.newRef, r.id).toBeTruthy();
      expect(SHELVES.some((s) => s.topics.includes(r.topic)), r.topic).toBe(true);
      expect(`${r.rule}${r.why}${r.watchOut}${r.example}`).not.toMatch(/Rs |—|–/);
      expect(shelfOf(r)).toBeTruthy();
    }
  });

  it("agrees with the engine that works out the tax", () => {
    has("rebate-new-regime", RULES.rebateIncomeLimit, RULES.rebateMax, RULES.standardDeduction, ZERO_TAX_GROSS);
    has("standard-deduction", RULES.standardDeduction, OLD_RULES.standardDeduction);
    has("80c", OLD_RULES.cap80C);
    has("own-nps", OLD_RULES.capOwnNps);
    has("health-insurance-80d", OLD_RULES.capHealth, OLD_RULES.capHealthSenior);
    has("home-loan-own-house", OLD_RULES.capHomeLoan);
    has("professional-tax", OLD_RULES.capProfessionalTax);
    has("employer-contribution-cap", RULES.retirementCap);
    has("car-fuel-driver", PERK_MAX.fuel!);
    expect(MEALS_MAX).toBe(200 * 2 * 22);
  });

  it.each([
    ["What is HRA?", "hra"],
    ["Is my rent tax free", "hra"],
    ["I changed jobs, what is form 12B", "previous-employer-income"],
    ["Why did my PF go from 1,800 to 3,000?", "pf-contribution-ceiling"],
    ["How is gratuity taxed", "gratuity-tax"],
    ["When will I get my full and final settlement", "fnf-timing"],
    ["do I pay tax on ESOPs", "esop-rsu"],
    ["Diwali gift from company", "gifts"],
    ["what is 87A", "rebate-new-regime"],
    ["मेरी नौकरी बदल गई है", "previous-employer-income"],
    ["how much notice pay is cut", "notice-bonus-recovery"],
    ["What is the last date to file my return", "itr-form-due-date"],
  ])("finds the rule: %s", (q, id) => expect(rulesFor(q, 3).map((r) => r.id)).toContain(id));

  it("finds nothing for a question that isn't about pay or tax", () => {
    for (const q of ["What is the capital of France?", "Recommend a movie", "design a logo", "How is the weather"]) expect(rulesFor(q)).toEqual([]);
  });

  it("puts the rules that decide each payslip first", () => {
    for (const s of SAMPLE_SLIPS) {
      const ids = rulesOnThisSlip(samplePersona(s.id)).map((r) => r.id);
      expect(ids.length).toBeGreaterThanOrEqual(3);
      expect(ids).toContain(samplePersona(s.id).annualGross <= ZERO_TAX_GROSS ? "rebate-new-regime" : "new-regime-slabs");
    }
  });

  it("search needs every word, and the AI's facts carry the law with its old name", () => {
    expect(searchRules("gratuity contract").map((r) => r.id)).toContain("gratuity-eligibility");
    expect(searchRules("zzz")).toEqual([]);
    const f = ruleFacts([ruleById("rebate-new-regime")!]);
    expect(f).toContain("s.156(2)(a)");
    expect(f).toContain("earlier s.87A");
    expect(refOf(ruleById("rebate-new-regime")!).ref).toBe("s.156(2)(a)");
    expect(ruleFacts([])).toBe("");
  });

  it("answers from the rulebook when live AI is off", () => {
    expect(fallbackAnswer(samplePersona("arjun"), "Do I pay tax on ESOPs?", "en")).toContain("market value");
    expect(fallbackAnswer(samplePersona("arjun"), "joining bonus clawback?", "hi")).toContain("नोटिस पे");
  });
});

describe("2026 rules in the app", () => {
  it("medical and fitness allowances are taxed, not offered as tax-free", () => {
    for (const l of ["Medical Allowance", "Gym Allowance"]) expect(earningKind(l)?.perk).toBeUndefined();
  });
  it("no card or bucket is above what the rules allow", () => {
    for (const s of SAMPLE_SLIPS) {
      const p = samplePersona(s.id);
      for (const c of forYou(p).save) if (c.key === "fuel" || c.key === "meals") expect(c.monthly!).toBeLessThanOrEqual(PERK_MAX[c.key]!);
      const b = bucketsFor(p);
      if (b.kind !== "none") for (const x of b.buckets) if (x.key === "meals") expect(x.monthly).toBeLessThanOrEqual(MEALS_MAX);
    }
  });
  it("parents' health cover counts in the old regime, more when a parent is 60", () => {
    const p = samplePersona("farhan");
    const d = (a: Partial<typeof NO_ANSWERS>) => compareRegimes(p, { ...NO_ANSWERS, ...a }).old.deductions;
    const none = d({ health: 40_000 });
    expect(d({ health: 40_000, healthParents: 60_000 }) - none).toBe(25_000);
    expect(d({ health: 40_000, healthParents: 60_000, parents60: true }) - none).toBe(50_000);
  });
});
