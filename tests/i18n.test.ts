import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { hasWords, keyOf, translate } from "@/lib/i18n";
import { LANGS, baseLang, isUiLang } from "@/lib/langs";

describe("translation keys and lookups", () => {
  it("turns amounts, numbers, months and names into placeholders", () => {
    expect(keyOf("You can save ₹26,000 a year in tax")).toEqual({ key: "You can save {0} a year in tax", vals: ["₹26,000"] });
    expect(keyOf("From April 2027, after your raise").key).toBe("From {0} {1}, after your raise");
    expect(keyOf("Hi Riya. Ask me about your pay", ["Riya"]).key).toBe("Hi {0}. Ask me about your pay");
    expect(keyOf("Raise ₹13.5L, 16%").key).toBe("Raise {0}, {1}");
  });

  it("translates exact texts and texts with numbers, keeping spaces and months", () => {
    const dict = { "Save tax": "வரி சேமிப்பு", "You can save {0} a year in tax": "ஆண்டுக்கு {0} வரி சேமிக்கலாம்", "From {0} {1}, after your raise": "{0} {1} முதல்", April: "ஏப்ரல்" };
    expect(translate(" Save tax ", dict)).toBe(" வரி சேமிப்பு ");
    expect(translate("You can save ₹26,000 a year in tax", dict)).toBe("ஆண்டுக்கு ₹26,000 வரி சேமிக்கலாம்");
    expect(translate("From April 2027, after your raise", dict)).toBe("ஏப்ரல் 2027 முதல்");
    expect(translate("Not in the dictionary", dict)).toBe("Not in the dictionary");
    expect(translate("₹26,000", dict)).toBe("₹26,000");
  });

  it("knows what has words worth translating", () => {
    expect(hasWords("₹26,000/yr")).toBe(true);
    expect(hasWords("₹26,000")).toBe(false);
    expect(hasWords("AprilSe")).toBe(false);
  });

  it("offers ten languages; Hindi is written by hand, the rest start from English", () => {
    expect(LANGS.map((l) => l.code)).toEqual(["en", "hi", "bn", "mr", "ta", "te", "kn", "gu", "ml", "pa"]);
    expect([baseLang("hi"), baseLang("ta"), baseLang("en")]).toEqual(["hi", "en", "en"]);
    expect([isUiLang("ml"), isUiLang("fr")]).toEqual([true, false]);
  });
});

describe("the 8 language dictionaries", () => {
  const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));
  const keys: string[] = read("scripts/i18n-keys.json");
  const ph = (s: string) => (s.match(/\{\d+\}/g) ?? []).sort().join();

  it.each(LANGS.filter((l) => l.code !== "en" && l.code !== "hi").map((l) => l.code))("%s: every text is translated, with the same placeholders", (code) => {
    const dict: Record<string, string> = read(`public/i18n/${code}.json`);
    const missing = keys.filter((k) => !dict[k]?.trim());
    const wrong = keys.filter((k) => dict[k] && ph(k) !== ph(dict[k]));
    expect(missing).toEqual([]);
    expect(wrong).toEqual([]);
    for (const brand of ["AprilSe", "SalarySe", "SmartPerks"]) for (const k of keys) if (k.includes(brand)) expect(dict[k]).toContain(brand);
  });

  it("Tamil: a real screen line comes out translated, with its amount", () => {
    const ta: Record<string, string> = read("public/i18n/ta.json");
    const out = translate("You can save ₹26,000 a year in tax", ta);
    expect(out).toContain("₹26,000");
    expect(out).not.toContain("You can save");
  });
});
