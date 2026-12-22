// The hook: the one number shown full screen right after the person confirms their payslip,
// which then shrinks into the header pill and stays there. Every number comes from the tax engine.
import { rupees } from "./format";
import { forYou } from "./foryou";
import { paydaySummary, statusLabel, type CheckColour, type PaydaySummary, type Screen } from "./payday";
import type { Persona } from "./personas";
import { joinedThisYear, marchOf, monthLabel, monthPayOf, switchCheck, taxYearOf } from "./switch";

type W = { en: string; hi: string };

export type Hook = {
  colour: CheckColour;
  /** The big number, and what it is per. */
  amount: number;
  per: "year" | "month" | null;
  eyebrow: W;
  title: W;
  body: W;
  /** Tax for the year now and after the suggested change, when there is one. */
  bars: { now: number; after: number } | null;
  cta: W;
  screen: Screen;
  /** Header pill: the status, and the saving when there is one. */
  status: W;
  saving: W | null;
};

export function hookFor(p: Persona, s: PaydaySummary = paydaySummary(p)): Hook {
  const f = forYou(p);
  const saveYear = f.hasTax ? Math.max(0, f.taxNow - f.taxAfter) : 0;
  const status = statusLabel(p, s);
  const saving: W | null = saveYear > 0 ? { en: `Save ${rupees(saveYear)}/yr`, hi: `${rupees(saveYear)}/साल बचाएँ` } : null;
  const cut = s.tds.actualMonthly;
  const expected = s.tds.expectedMonthly;
  const base = { status, saving };

  // Joined this tax year, after April: the new employer sees only its own months. Check that first.
  const joined = joinedThisYear(p.slip);
  const current = monthPayOf(p.slip);
  const printed = p.slip.previous && p.slip.previous.gross > 0 ? p.slip.previous : null;
  if (joined !== null && current && printed) {
    // The payslip prints the old job's pay and tax (Form 12B figures): check the whole year now.
    const r = switchCheck({ joined, current, old: { gross: printed.gross, tds: printed.tds } });
    const from = monthLabel(joined);
    const next = monthLabel(current.order + 1);
    const known = {
      en: `Your payslip prints your old job's pay (${rupees(printed.gross)}) and tax (${rupees(printed.tds)}). Tax on the whole year is ${rupees(r.correct.total)}`,
      hi: `आपकी स्लिप पर पिछली नौकरी की सैलरी (${rupees(printed.gross)}) और टैक्स (${rupees(printed.tds)}) छपा है। पूरे साल का टैक्स ${rupees(r.correct.total)} है`,
    };
    const fix = r.monthsLeft > 0 && (r.status === "over" || r.status === "short");
    const body: W =
      r.status === "over" || r.status === "short"
        ? {
            en: `${known.en}; at this month's rate, ${rupees(r.projectedCut)} will be cut by March.${fix ? ` Ask HR to cut ${rupees(r.newMonthlyTds)} a month from ${next}.` : ""}`,
            hi: `${known.hi}; इस महीने की दर से मार्च तक ${rupees(r.projectedCut)} कटेगा।${fix ? ` HR से ${next} से हर महीने ${rupees(r.newMonthlyTds)} काटने को कहें।` : ""}`,
          }
        : { en: `${known.en}, and about that will be cut by March.`, hi: `${known.hi}, और मार्च तक लगभग इतना ही कटेगा।` };
    const gap = Math.abs(r.gap);
    return {
      ...base,
      colour: r.status === "over" || r.status === "short" ? "amber" : "green",
      amount: r.status === "over" || r.status === "short" ? gap : r.correct.total,
      per: null,
      eyebrow: { en: `You joined in ${from}`, hi: `आप ${from} में जुड़े` },
      title:
        r.status === "over"
          ? { en: `${rupees(gap)} more tax than your year needs will be cut by March`, hi: `मार्च तक साल की ज़रूरत से ${rupees(gap)} ज़्यादा टैक्स कटेगा` }
          : r.status === "short"
            ? { en: `${rupees(gap)} more tax is due on your year`, hi: `आपके साल पर ${rupees(gap)} और टैक्स बनता है` }
            : { en: "Both jobs together are cutting the right tax", hi: "दोनों नौकरियाँ मिलकर सही टैक्स काट रही हैं" },
      body,
      bars: null,
      cta: { en: "See the job-switch check", hi: "नौकरी बदलने की जाँच देखें" },
      screen: "switch",
    };
  }
  if (joined !== null && current) {
    const own = switchCheck({ joined, current, old: { gross: 0, tds: 0 } });
    const from = monthLabel(joined);
    const to = monthLabel(marchOf(taxYearOf(current.order)));
    return {
      ...base,
      colour: "amber",
      amount: own.next.tdsProjected,
      per: null,
      eyebrow: { en: `You joined in ${from}`, hi: `आप ${from} में जुड़े` },
      title: {
        en: `Your new employer will cut ${rupees(own.next.tdsProjected)} in tax this year`,
        hi: `नई कंपनी इस साल ${rupees(own.next.tdsProjected)} टैक्स काटेगी`,
      },
      body: {
        en: `It sees only ${rupees(own.next.gross)} of pay, ${from} to ${to}. If you worked elsewhere earlier this year, tax on your whole year may be due when you file. Add that job's payslips to check.`,
        hi: `उसे ${from} से ${to} तक सिर्फ़ ${rupees(own.next.gross)} की सैलरी दिखती है। अगर इस साल पहले कहीं और काम किया, तो पूरे साल का टैक्स रिटर्न के समय देना पड़ सकता है। जाँचने के लिए उस नौकरी की स्लिप जोड़ें।`,
      },
      bars: null,
      cta: { en: "Check with my old job's pay", hi: "पुरानी नौकरी की सैलरी से जाँचें" },
      screen: "switch",
    };
  }

  if (s.tds.status === "wrongly-cut" && p.regime !== "old") {
    return {
      ...base,
      colour: "red",
      amount: cut,
      per: "month",
      eyebrow: { en: `Tax check · ${p.month}`, hi: `टैक्स जाँच · ${p.month}` },
      title: { en: `${rupees(cut)} of tax was cut this month that you don't owe`, hi: `इस महीने ${rupees(cut)} टैक्स कटा, जो बनता ही नहीं` },
      body: {
        en: "On this salary your tax for the year is ₹0. Ask HR to stop the cut; what's already gone comes back when you file your return.",
        hi: "इस सैलरी पर साल का टैक्स ₹0 है। HR से कटौती रुकवाएँ; जो कट चुका है वह रिटर्न भरने पर वापस मिलेगा।",
      },
      bars: null,
      cta: { en: "Fix it", hi: "ठीक करें" },
      screen: "save",
    };
  }
  if (s.tds.status === "too-high") {
    const extra = Math.max(0, cut - expected);
    return {
      ...base,
      colour: "amber",
      amount: extra,
      per: "month",
      eyebrow: { en: `Tax check · ${p.month}`, hi: `टैक्स जाँच · ${p.month}` },
      title: {
        en: `You paid ${rupees(cut)} in tax this month, ${rupees(extra)} more than needed`,
        hi: `इस महीने आपने ${rupees(cut)} टैक्स दिया, ज़रूरत से ${rupees(extra)} ज़्यादा`,
      },
      body:
        saveYear > 0
          ? { en: `And you can save ${rupees(saveYear)} a year more with SalarySe benefits.`, hi: `और SalarySe बेनिफ़िट से साल के ${rupees(saveYear)} और बचा सकते हैं।` }
          : { en: "Ask HR to correct the cut, or claim it back when you file.", hi: "HR से कटौती ठीक करवाएँ, या रिटर्न भरते समय वापस लें।" },
      bars: saveYear > 0 ? { now: f.taxNow, after: f.taxAfter } : null,
      cta: { en: "See how to save", hi: "देखें कैसे बचाएँ" },
      screen: saveYear > 0 ? "foryou" : "save",
    };
  }
  if (saveYear > 0) {
    const raise = f.at.from;
    return {
      ...base,
      colour: "amber",
      amount: saveYear,
      per: "year",
      eyebrow: raise ? { en: `From ${raise}, after your raise`, hi: `${raise} से, बढ़ोतरी के बाद` } : { en: "Found on your payslip", hi: "आपकी स्लिप में मिला" },
      title: { en: `You can save ${rupees(saveYear)} a year in tax`, hi: `आप साल में ${rupees(saveYear)} टैक्स बचा सकते हैं` },
      body: {
        en: `That's ${rupees(Math.round(saveYear / 12))} a month back in your pocket, without changing your total pay.`,
        hi: `यानी हर महीने ${rupees(Math.round(saveYear / 12))} आपकी जेब में, कुल सैलरी बदले बिना।`,
      },
      bars: { now: f.taxNow, after: f.taxAfter },
      cta: { en: "Show me how", hi: "दिखाइए कैसे" },
      screen: "foryou",
    };
  }
  if (p.regime === "old") {
    return {
      ...base,
      colour: "amber",
      amount: s.annualTax,
      per: "year",
      eyebrow: { en: "Old or new regime", hi: "पुरानी या नई व्यवस्था" },
      title: { en: `On the new regime your tax would be ${rupees(s.annualTax)} a year`, hi: `नई व्यवस्था में आपका टैक्स साल का ${rupees(s.annualTax)} होगा` },
      body: { en: "Your slip says old regime. Compare both side by side.", hi: "आपकी स्लिप पुरानी व्यवस्था बताती है। दोनों की तुलना करें।" },
      bars: null,
      cta: { en: "Compare", hi: "तुलना करें" },
      screen: "regime",
    };
  }
  if (s.tds.status === "too-low") {
    const short = Math.max(0, expected - cut);
    return {
      ...base,
      colour: "amber",
      amount: short,
      per: "month",
      eyebrow: { en: `Tax check · ${p.month}`, hi: `टैक्स जाँच · ${p.month}` },
      title: { en: `${rupees(short)} a month less tax was cut than needed`, hi: `ज़रूरत से हर महीने ${rupees(short)} कम टैक्स कटा` },
      body: { en: "A bigger cut may come in February or March. Plan for it now.", hi: "फ़रवरी या मार्च में बड़ी कटौती हो सकती है। अभी से तैयारी करें।" },
      bars: null,
      cta: { en: "See the check", hi: "जाँच देखें" },
      screen: "payslip",
    };
  }
  return {
    ...base,
    colour: "green",
    amount: 0,
    per: null,
    eyebrow: { en: `Tax check · ${p.month}`, hi: `टैक्स जाँच · ${p.month}` },
    title: s.annualTax === 0 ? { en: "Your tax is ₹0, and nothing was cut wrongly", hi: "आपका टैक्स ₹0 है, और कुछ ग़लत नहीं कटा" } : { en: "Your tax looks right", hi: "आपका टैक्स सही है" },
    body: s.message,
    bars: null,
    cta: { en: "See what SalarySe can do for you", hi: "देखें SalarySe आपके लिए क्या कर सकता है" },
    screen: "foryou",
  };
}
