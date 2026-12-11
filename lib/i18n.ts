// Translation for the eight languages beyond English and Hindi. The screens render English; the
// dictionary in public/i18n/<code>.json maps each English text to the language. Numbers, rupee
// amounts, months and names change from payslip to payslip, so they become {0}, {1}… in the key
// and are put back into the translation.

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const BASE_TOKEN = String.raw`₹\s?\d(?:[\d,]*\d)?(?:\.\d+)?(?:\s?(?:L|lakh|Cr|K)\b)?|\d(?:[\d,]*\d)?(?:\.\d+)?%?|\b(?:${MONTHS.join("|")})\b`;

export type Dict = Record<string, string>;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function tokenRe(names: string[]): RegExp {
  const clean = [...new Set(names.filter((n) => n && n.length > 1 && /^[\p{L} .'-]+$/u.test(n)))].sort((a, b) => b.length - a.length);
  const nameAlt = clean.length ? `\\b(?:${clean.map(escape).join("|")})\\b|` : "";
  return new RegExp(`${nameAlt}${BASE_TOKEN}`, "gu");
}

/** The dictionary key for a text: numbers, amounts, months and names become {0}, {1}… */
export function keyOf(text: string, names: string[] = []): { key: string; vals: string[] } {
  const vals: string[] = [];
  const key = text.trim().replace(tokenRe(names), (m) => `{${vals.push(m) - 1}}`);
  return { key, vals };
}

/** True when a text has words worth translating (not only numbers, symbols or brand names). */
export function hasWords(text: string): boolean {
  const rest = text.replace(/AprilSe|SalarySe|SmartPerks|Level UP|IndianOil|Airtel|Swiggy|Gemini|UPI|PDF|NPS|PF|ESIC|TDS|HRA|CTC|PAN|CA|HR|FD|AI|₹[\d,.]+L?|[\d,.%₹+−\-·:/()|×→]/g, "");
  return /\p{L}{2,}/u.test(rest);
}

/** Translates one text with the dictionary, keeping the whitespace around it. Returns the text unchanged when there is no entry. */
export function translate(text: string, dict: Dict, names: string[] = []): string {
  const trimmed = text.trim();
  if (!trimmed || !hasWords(trimmed)) return text;
  const lead = text.slice(0, text.indexOf(trimmed));
  const tail = text.slice(lead.length + trimmed.length);
  const exact = dict[trimmed];
  if (exact) return lead + exact + tail;
  const { key, vals } = keyOf(trimmed, names);
  const hit = dict[key];
  if (!hit || !vals.length) return text;
  const out = hit.replace(/\{(\d+)\}/g, (m, i) => {
    const v = vals[Number(i)];
    if (v === undefined) return m;
    return MONTHS.includes(v) ? (dict[v] ?? v) : v;
  });
  return lead + out + tail;
}

export { MONTHS };
