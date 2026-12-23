// Payslips shorten and dress up the same few words in hundreds of ways: "CONV ALLW", "Trspt. All", "PetCareAllowance",
// "1010 Spl_Allowance", "भोजन भत्ता". plainLabel spells them out in English, so one set of rules can read them all.
// It is used only to understand a line; the screens show the label as the payslip printed it.

const ALLOWANCE = "allowance";
/** "Allw", "Alwnce", "Allce", "Allowence": every way payroll software shortens "allowance". */
const ALLOWANCE_FORMS = /\b(?:allo?w?a?n?ce?s?|allowan|allowen[cs]es?|allowanses?|allows?|allws?|alws?|alwn?ces?|allwn?c?e?s?|allnces?|allces?|alnce?s?|alowances?)\b\.?/gi;

/** Short forms that mean one thing wherever they appear. */
const ALWAYS: [RegExp, string][] = [
  [/\bsplall?w?\b\.?/gi, `special ${ALLOWANCE}`],
  [/\b(?:spl|splc|spcl|spec)\b\.?/gi, "special"],
  [/\b(?:conv|convey|convy|cnvy|conveyence|conveyanc)\b\.?/gi, "conveyance"],
  [/\b(?:trspt|trnspt|trnsprt|transp|transpt|tpt|tprt)\b\.?/gi, "transport"],
  [/\bveh\b\.?/gi, "vehicle"],
  [/\bmob\b\.?/gi, "mobile"],
  [/\b(?:tel|tele)\b\.?/gi, "telephone"],
  [/\b(?:edu|edn|educ|eductn)\b\.?/gi, "education"],
  [/\b(?:chld|chldrn|chd)\b\.?/gi, "child"],
  [/\b(?:medcl|medl|mdcl)\b\.?/gi, "medical"],
  [/\bmaint\b\.?/gi, "maintenance"],
  [/\b(?:reimb|reimbmt|reimbt|rmbs?mt|reimburse)\b\.?/gi, "reimbursement"],
  [/\b(?:unif|unfrm)\b\.?/gi, "uniform"],
  [/\b(?:shft|sft)\b\.?/gi, "shift"],
  [/\b(?:trvl|travl)\b\.?/gi, "travel"],
  [/\bh\.?\s?r\.?\s?a\b\.?/gi, "HRA"],
  [/\bl\.?\s?t\.?\s?[ac]\b\.?/gi, "LTA"],
  [/\bh\.?\s?rent\b/gi, "house rent"],
  [/\bcola\b/gi, "cost of living allowance"],
  [/\bt\.?\s?a\.?\s?[/&]\s?d\.?\s?a\b\.?/gi, "tour and daily allowance"],
  [/\bbhatta\b/gi, ALLOWANCE],
  [/\bbhojan\b/gi, "food"],
  [/\b(?:vahan|parivahan)\b/gi, "conveyance"],
  [/\byatra\b/gi, "travel"],
  [/\bvishesh\b/gi, "special"],
  [/\b(?:mehngai|mahangai|mehangai)\b/gi, "dearness"],
  [/\bmakan kiraya\b/gi, "house rent"],
  [/\bchikitsa\b/gi, "medical"],
  [/\bshiksha\b/gi, "education"],
];
/** Short forms that are only safe beside "allowance" or "reimbursement" ("Comm." alone may be commission). */
const BESIDE = String.raw`(?=[\s.&/-]*(?:${ALLOWANCE}|reimbursement)\b)`;
const WITH_ALLOWANCE: [RegExp, string][] = [
  [new RegExp(String.raw`\b(?:comm|commn|commun|comn)\b\.?${BESIDE}`, "gi"), "communication"],
  [new RegExp(String.raw`\b(?:cell|mbl)\b\.?${BESIDE}`, "gi"), "mobile"],
  [new RegExp(String.raw`(?<!inter)\bnet\b${BESIDE}`, "gi"), "internet"],
  [new RegExp(String.raw`\bmed\b\.?${BESIDE}`, "gi"), "medical"],
  [new RegExp(String.raw`\bsp\b\.?${BESIDE}`, "gi"), "special"],
  [new RegExp(String.raw`\bh\.?\s?r\b\.?${BESIDE}`, "gi"), "house rent"],
  [new RegExp(String.raw`\b(?:wash|wshng)\b\.?${BESIDE}`, "gi"), "washing"],
  [new RegExp(String.raw`\btrans\b\.?${BESIDE}`, "gi"), "transport"],
  [new RegExp(String.raw`\b(?:house|housing|rent)\b${BESIDE}`, "gi"), "house rent"],
];

/** Hindi payslip words. Labels that also carry English keep the English (see tidyLabel). */
const HINDI: [RegExp, string][] = [
  [/मूल वेतन|मूल/g, "basic"],
  [/मकान किराया|आवास/g, "house rent"],
  [/मह[ंँ]?गाई|महंगायी/g, "dearness"],
  [/विशेष/g, "special"],
  [/परिवहन|वाहन/g, "conveyance"],
  [/यात्रा/g, "travel"],
  [/भोजन|खाना/g, "food"],
  [/चिकित्सा/g, "medical"],
  [/शिक्षा/g, "education"],
  [/वर्दी/g, "uniform"],
  [/धुलाई/g, "washing"],
  [/दूरभाष|फ़ोन|फ़ोन|फोन|मोबाइल/g, "phone"],
  [/इंटरनेट/g, "internet"],
  [/ईंधन|पेट्रोल/g, "fuel"],
  [/भविष्य निधि/g, "provident fund"],
  [/व्यावसायिक कर|व्यवसाय कर|वृत्ति कर/g, "professional tax"],
  [/आय\s?कर/g, "income tax"],
  [/(?:वर्ष में )?अब तक/g, "year to date"],
  [/कुल कटौत(?:ी|ियाँ|ियां)/g, "total deductions"],
  [/कुल (?:आय|वेतन|कमाई|अर्जन)/g, "gross earnings"],
  [/(?:शुद्ध|निवल|नेट) (?:वेतन|देय|भुगतान|राशि)/g, "net pay"],
  [/कटौत(?:ी|ियाँ|ियां)/g, "deductions"],
  [/^(?:आय|कमाई|अर्जन)$/g, "earnings"],
  [/^(?:राशि|रकम)$/g, "amount"],
  [/ऋण|लोन/g, "loan"],
  [/बोनस/g, "bonus"],
  [/अन्य/g, "other"],
  [/भत्त(?:ा|े)/g, ALLOWANCE],
];

const cache = new Map<string, string>();

/** The label in plain, spelled-out words: codes, underscores and run-together words undone, short forms and Hindi expanded. */
export function plainLabel(label: string): string {
  const seen = cache.get(label);
  if (seen !== undefined) return seen;
  let s = label
    .normalize("NFC")
    .replace(/_+/g, " ")
    // "PetCareAllowance" and "EPFEmployee" are words run together.
    .replace(/(?<=\p{Ll}{2})(?=\p{Lu}\p{Ll})/gu, " ")
    .replace(/\b([A-Z]{2,})([A-Z][a-z]{2,})/g, "$1 $2")
    // Payroll codes in front: "1010 Basic", "E001 - Pet Care", "0250: Conveyance".
    .replace(/^\s*(?:[A-Z]{1,3}[-.]?)?\d{3,6}\s*[-:.)]?\s+(?=\p{L})/u, "");
  // "PET-CARE-ALLOWANCE": hyphens used as spaces.
  if (/^\S+$/.test(s) && (s.match(/-/g)?.length ?? 0) >= 1 && /al+o?w/i.test(s)) s = s.replace(/-/g, " ");
  if (/[ऀ-ॿ]/.test(s)) for (const [re, to] of HINDI) s = s.replace(re, to);
  // "Spl. All", "Chld Edn All": "all" is short for allowance only at the end.
  s = s.replace(/(?<=\S\s+)all\b\.?$/i, ALLOWANCE).replace(ALLOWANCE_FORMS, ALLOWANCE);
  for (const [re, to] of ALWAYS) s = s.replace(re, to);
  s = s.replace(/^\s*t\.?\s?a\.?\s*$/i, `transport ${ALLOWANCE}`);
  for (const [re, to] of WITH_ALLOWANCE) s = s.replace(re, to);
  s = s.replace(/\s+/g, " ").trim();
  if (cache.size > 5_000) cache.clear();
  cache.set(label, s);
  return s;
}
