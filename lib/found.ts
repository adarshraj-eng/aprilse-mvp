// Allowances on the payslip that aren't a SmartPerks category. Each gets a bucket of its own, made from the
// payslip line when it is read: named from the catalogue when it is a known kind (LTA, uniform), or from the
// line itself when AprilSe has never seen it ("PET CARE ALLW." → "Pet care"). These buckets only track the
// money. No tax saving is claimed for them, because no tax-free rule is known.
import { earningKind } from "./allowances";
import { plainLabel } from "./labels";
import { regularEarnings, type Persona } from "./personas";

export type FoundBucket = {
  key: string;
  label: { en: string; hi: string };
  monthly: number;
  /** True when the catalogue doesn't know this allowance: the bucket was made just from the payslip's words. */
  isNew: boolean;
};

/** Known kinds that are pay for work, or one-off money, not an allowance for something. */
const PAY_KINDS = new Set(["shift", "overtime", "cca", "relocation", "gift", "bonus", "arrears", "encashment", "variable"]);
/** Pay, rent or perquisites under another name: never a bucket. */
const NOT_AN_ALLOWANCE =
  /\bpay\b|salary|wages?\b|bonus|incentive|commission|award|reward|stipend|honorarium|arrear|gratuity|buyout|retention|perquisite|\bperqs?\b|\besops?\b|\brsus?\b|stock|\bda\b|dearness|\bhra\b|\brent\b|\btax\b|housing|\bhouse\b|less:|\blop\b/i;
/** Names that don't say what the money is for. */
const CATCH_ALL = /^(other|others|special|spl|misc|miscellaneous|sundry|cash|top.?up|differential|general|personal|fixed|flexi|flexible|balance|balancing|residual|ad.?hoc|additional|supplementary|adjustment|management|(?:other |misc |sundry )?(?:earnings?|income|payments?)|fbp|flexi(ble)? benefits?( plan)?)$/i;
const ALLOWANCE_WORD = /\b(allowances?|reimbursements?|stipend|subsidy|benefits?|component|amount|amt|monthly|per month|p\.?m)\b\.?/gi;

/** Short words that stay in capitals even when the whole label is: WFH, OTT, L&D. */
const ACRONYM = /^(?:[A-Z]&[A-Z]|[B-DF-HJ-NP-TV-XZ]{2,4}|OTT|EV|KRA|PPE|AC|ID|IT|AI)$/;

/** What the allowance is for, from the words on the payslip: "PET CARE ALLW. (E-204)" → "Pet care". */
export function purposeOf(label: string): string {
  const first = plainLabel(label.split(" + ")[0]);
  // "Other Allowance (Creche)", "Special Allowance - Skill": what follows the catch-all name is the purpose.
  const after = first.match(/^(?:other|others|special|misc(?:ellaneous)?\.?|general|sundry)(?: pay| allowances?)?\s*[-:(/]+\s*([^)]*\p{L}[^)]*)\)?$/iu)?.[1];
  const words = (after ?? first)
    .replace(/\([^)]*\)/g, " ")
    .replace(/[_/]+/g, " ")
    .replace(ALLOWANCE_WORD, " ")
    .replace(/\b[A-Z]{0,2}-?\d+\b/g, " ")
    .replace(/[^\p{L}\p{M}\p{N}&' -]/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/^[-&' ]+|[-&' ]+$/g, "")
    .replace(/^(?:for|of|towards|against) (?:the )?/i, "");
  if (!words) return "";
  // Short all-capital words in a mixed-case label are acronyms (WFH) and stay as they are.
  const shouting = !/\p{Ll}/u.test(label) && words.length > 4;
  return words
    .split(" ")
    .map((w, i) => {
      if (ACRONYM.test(w) || (!shouting && /^[A-Z]{2,4}$/.test(w))) return w;
      const low = w.toLowerCase();
      return i === 0 ? low.charAt(0).toUpperCase() + low.slice(1) : low;
    })
    .join(" ");
}

/** The buckets made from this payslip's other allowances, biggest first. */
export function foundBuckets(p: Pick<Persona, "earnings">): FoundBucket[] {
  const out = new Map<string, FoundBucket>();
  for (const e of regularEarnings(p)) {
    if (e.key !== "other" || NOT_AN_ALLOWANCE.test(plainLabel(e.label))) continue;
    const kind = earningKind(e.label);
    if (kind && (kind.perk || PAY_KINDS.has(kind.id))) continue;
    const name = kind ? kind.en : purposeOf(e.label);
    if (!name || CATCH_ALL.test(name)) continue;
    const key = kind?.id ?? `new-${name.toLowerCase()}`;
    const had = out.get(key);
    if (had) had.monthly += Math.round(e.amount);
    else out.set(key, { key, label: kind ? { en: kind.en, hi: kind.hi } : { en: name, hi: name }, monthly: Math.round(e.amount), isNew: !kind });
  }
  return [...out.values()].filter((b) => b.monthly > 0).sort((a, b) => b.monthly - a.monthly);
}

/** True when a pay line has a purpose of its own, so it isn't free money an employer can move into SmartPerks. */
export function hasPurpose(e: Persona["earnings"][number]): boolean {
  return foundBuckets({ earnings: [e] }).length > 0;
}
