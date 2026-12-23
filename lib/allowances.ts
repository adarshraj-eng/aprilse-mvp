// What each payslip line is, beyond the few kinds the tax engine needs: names, a plain explanation, and
// which SmartPerks category (if any) it can become. Used to explain lines and to build "for you" cards.
// Tax notes are for the new regime, 2026-27; SmartPerks categories are the ones salaryse.com names.

import { plainLabel } from "./labels";

export type Perk = "fuel" | "phone" | "internet" | "meals" | "medical" | "fitness";

export type AllowanceKind = {
  id: string;
  /** Matches the payslip label (lower-cased). */
  match: RegExp;
  en: string;
  hi: string;
  explain: string;
  explainHi: string;
  /** The SmartPerks category this pay can move to, if any. */
  perk?: Perk;
  /** Something else SalarySe offers for it (device benefits for a gadget allowance). */
  product?: "device";
};

const PERK_EN = "Through SmartPerks, spent by SalarySe UPI, it can be tax-free if your employer's plan covers it.";
const PERK_HI = "SmartPerks से, SalarySe UPI से खर्च करने पर, यह टैक्स-फ़्री हो सकता है अगर कंपनी का प्लान इसे शामिल करे।";
const TAXED_EN = "Paid as salary, so it's taxed in the new regime.";
const TAXED_HI = "सैलरी की तरह मिलता है, इसलिए नई व्यवस्था में इस पर टैक्स लगता है।";

/** Earnings, most specific first. */
export const EARNING_KINDS: AllowanceKind[] = [
  { id: "meals", match: /meal|food|lunch|dinner|tiffin|refreshment|snack|(canteen|cafeteria) (allowance|subsidy)|sodexo|pluxee|zeta|ticket restaurant|coupon/, en: "Meal allowance", hi: "भोजन भत्ता", explain: `${TAXED_EN} ${PERK_EN}`, explainHi: `${TAXED_HI} ${PERK_HI}`, perk: "meals" },
  { id: "internet", match: /internet|broadband|wi-?fi|data card|data allowance/, en: "Internet allowance", hi: "इंटरनेट भत्ता", explain: `${TAXED_EN} ${PERK_EN}`, explainHi: `${TAXED_HI} ${PERK_HI}`, perk: "internet" },
  { id: "phone", match: /phone|mobile|telephone|communication|telecom/, en: "Phone allowance", hi: "फ़ोन भत्ता", explain: `${TAXED_EN} ${PERK_EN}`, explainHi: `${TAXED_HI} ${PERK_HI}`, perk: "phone" },
  { id: "conveyance", match: /conveyance|transport|commut|(?<!leave )travel(ling)? allowance|\bcab\b/, en: "Conveyance allowance", hi: "यातायात भत्ता", explain: `Help with getting to work. ${TAXED_EN} ${PERK_EN}`, explainHi: `काम पर आने-जाने के लिए। ${TAXED_HI} ${PERK_HI}`, perk: "fuel" },
  { id: "car", match: /car (lease|allowance|maintenance|running)|vehicle|fuel|petrol|diesel/, en: "Car and fuel allowance", hi: "गाड़ी और ईंधन भत्ता", explain: `${TAXED_EN} ${PERK_EN}`, explainHi: `${TAXED_HI} ${PERK_HI}`, perk: "fuel" },
  { id: "driver", match: /driver|chauffeur/, en: "Driver allowance", hi: "ड्राइवर भत्ता", explain: TAXED_EN, explainHi: TAXED_HI },
  { id: "medical", match: /medical|(?<!mental )health allowance|(?<!mental )wellness allowance/, en: "Medical allowance", hi: "चिकित्सा भत्ता", explain: "Taxed as salary, even with bills. Health cover your employer buys for you isn't.", explainHi: "बिल देने पर भी सैलरी की तरह टैक्स लगता है। कंपनी का लिया स्वास्थ्य बीमा टैक्स-फ़्री है।" },
  { id: "fitness", match: /fitness|gym|sports|(?<!mental )wellness|yoga/, en: "Fitness allowance", hi: "फ़िटनेस भत्ता", explain: TAXED_EN, explainHi: TAXED_HI },
  { id: "lta", match: /\blta\b|leave (travel|fare)|travel concession/, en: "Leave travel allowance (LTA)", hi: "छुट्टी यात्रा भत्ता (LTA)", explain: "Help with holiday travel. Taxed in the new regime; the old regime exempts real travel tickets.", explainHi: "छुट्टी की यात्रा के लिए। नई व्यवस्था में टैक्स लगता है; पुरानी व्यवस्था में असली टिकट पर छूट है।" },
  { id: "education", match: /child(ren)?('?s)?.{0,3}educ|education allowance|\bcea\b|tuition/, en: "Children's education allowance", hi: "बच्चों की पढ़ाई का भत्ता", explain: "Help with school fees. Taxed in the new regime; the old regime exempts ₹3,000 a month per child, for up to two.", explainHi: "स्कूल फ़ीस के लिए। नई व्यवस्था में टैक्स लगता है; पुरानी व्यवस्था में दो बच्चों तक हर बच्चे पर महीने के ₹3,000 की छूट है।" },
  { id: "hostel", match: /hostel/, en: "Hostel allowance", hi: "हॉस्टल भत्ता", explain: "Help with a child's hostel costs. Taxed in the new regime; the old regime exempts ₹9,000 a month per child, for up to two.", explainHi: "बच्चे के हॉस्टल खर्च के लिए। नई व्यवस्था में टैक्स लगता है; पुरानी व्यवस्था में दो बच्चों तक हर बच्चे पर महीने के ₹9,000 की छूट है।" },
  { id: "books", match: /book|periodical|journal|newspaper|learning|education material/, en: "Books and learning allowance", hi: "किताब और पढ़ाई भत्ता", explain: TAXED_EN, explainHi: TAXED_HI },
  { id: "uniform", match: /uniform|dress/, en: "Uniform allowance", hi: "यूनिफ़ॉर्म भत्ता", explain: "For work clothes. Usually taxed in the new regime.", explainHi: "काम के कपड़ों के लिए। नई व्यवस्था में आम तौर पर टैक्स लगता है।" },
  { id: "washing", match: /washing|laundry/, en: "Washing allowance", hi: "धुलाई भत्ता", explain: TAXED_EN, explainHi: TAXED_HI },
  { id: "gadget", match: /gadget|laptop|device|computer/, en: "Gadget allowance", hi: "गैजेट भत्ता", explain: `${TAXED_EN} SalarySe device benefits can get you a phone or laptop through payroll instead.`, explainHi: `${TAXED_HI} SalarySe डिवाइस बेनिफ़िट से पेरोल के ज़रिए फ़ोन या लैपटॉप मिल सकता है।`, product: "device" },
  { id: "shift", match: /shift|night|odd hours?|on.?call|stand.?by|late sitting/, en: "Shift allowance", hi: "शिफ़्ट भत्ता", explain: `Extra pay for night or rotating shifts. ${TAXED_EN}`, explainHi: `रात या बदलती शिफ़्ट के लिए अतिरिक्त पैसा। ${TAXED_HI}` },
  { id: "overtime", match: /overtime|\bot\b|extra hours/, en: "Overtime", hi: "ओवरटाइम", explain: `Pay for extra hours. ${TAXED_EN}`, explainHi: `अतिरिक्त घंटों का पैसा। ${TAXED_HI}` },
  { id: "cca", match: /city compensatory|\bcca\b|(metro|\blocation|\bcity) allowance|cost of living/, en: "City compensatory allowance", hi: "शहर क्षतिपूर्ति भत्ता", explain: `Extra pay for living in a costly city. ${TAXED_EN}`, explainHi: `महँगे शहर में रहने के लिए अतिरिक्त पैसा। ${TAXED_HI}` },
  { id: "relocation", match: /relocation|transfer allowance|joining/, en: "Relocation allowance", hi: "स्थानांतरण भत्ता", explain: "One-off help with moving for work. Counted once in the year.", explainHi: "काम के लिए जगह बदलने पर एक बार मिलने वाली मदद। साल में एक बार गिनी जाती है।" },
  { id: "gift", match: /gift|festival|diwali|voucher/, en: "Gift or festival payment", hi: "उपहार या त्योहार राशि", explain: "Gifts and vouchers are tax-free while they total under ₹15,000 a year. Cash is taxed as salary.", explainHi: "साल में कुल ₹15,000 से कम के उपहार और वाउचर टैक्स-फ़्री हैं। नकद पर सैलरी की तरह टैक्स लगता है।" },
  { id: "bonus", match: /bonus|ex.?gratia/, en: "Bonus", hi: "बोनस", explain: "Taxed as salary in the year it's paid.", explainHi: "जिस साल मिले, उसी साल सैलरी की तरह टैक्स लगता है।" },
  { id: "arrears", match: /arrear/, en: "Arrears", hi: "बकाया (एरियर)", explain: "Pay owed from earlier months, paid now. Taxed this year; if it's for past years, Form 39 (earlier 10E) can give relief.", explainHi: "पिछले महीनों का बकाया, अब दिया गया। इस साल टैक्स लगता है; पिछले सालों का हो तो फ़ॉर्म 39 (पहले 10E) से राहत मिल सकती है।" },
  { id: "encashment", match: /encash/, en: "Leave encashment", hi: "छुट्टी नकदीकरण", explain: "Unused leave paid out. Taxed as salary while you're in the job.", explainHi: "बची छुट्टियों का पैसा। नौकरी में रहते हुए सैलरी की तरह टैक्स लगता है।" },
  { id: "variable", match: /incentive|commission|\bpli\b|variable|performance|attendance (bonus|allowance)|productivity/, en: "Incentive or variable pay", hi: "इंसेंटिव या वेरिएबल पे", explain: `Pay linked to targets or performance. ${TAXED_EN}`, explainHi: `लक्ष्य या प्रदर्शन से जुड़ा पैसा। ${TAXED_HI}` },
];

/** Deductions beyond PF, ESIC and professional tax. */
export const DEDUCTION_KINDS: AllowanceKind[] = [
  { id: "vpf", match: /\bvpf\b|voluntary/, en: "Voluntary PF", hi: "स्वैच्छिक PF (VPF)", explain: "Extra PF you chose to save. It's your money, not a tax.", explainHi: "आपकी चुनी हुई अतिरिक्त PF बचत। यह आपका पैसा है, टैक्स नहीं।" },
  { id: "nps", match: /\bnps\b|national pension/, en: "NPS (your share)", hi: "NPS (आपका हिस्सा)", explain: "Your retirement savings in NPS. In the new regime only the employer's share saves tax.", explainHi: "NPS में आपकी रिटायरमेंट बचत। नई व्यवस्था में सिर्फ़ कंपनी का हिस्सा टैक्स बचाता है।" },
  { id: "lwf", match: /labour welfare|\blwf\b/, en: "Labour welfare fund", hi: "श्रम कल्याण कोष", explain: "A small state fund for workers' welfare. Not income tax.", explainHi: "कर्मचारियों के कल्याण के लिए छोटा राज्य कोष। यह आयकर नहीं है।" },
  { id: "insurance", match: /insurance|mediclaim|premium|\bgmc\b|\bgpa\b|\bgtl\b/, en: "Insurance premium", hi: "बीमा प्रीमियम", explain: "Your share of health or life cover from work. Not income tax.", explainHi: "काम की ओर से स्वास्थ्य या जीवन बीमा में आपका हिस्सा। यह आयकर नहीं है।" },
  { id: "loan", match: /loan|advance|recovery|emi/, en: "Loan or advance repayment", hi: "लोन या एडवांस वापसी", explain: "Paying back money borrowed from your employer. Not income tax.", explainHi: "कंपनी से लिया पैसा वापस करना। यह आयकर नहीं है।" },
  { id: "canteen", match: /canteen|food deduction|meal deduction|transport deduction|bus/, en: "Canteen or transport recovery", hi: "कैंटीन या परिवहन कटौती", explain: "Paying for work meals or the office bus. Not income tax.", explainHi: "काम के खाने या ऑफ़िस बस का भुगतान। यह आयकर नहीं है।" },
  { id: "donation", match: /donation|charity|\bpm ?cares\b|relief fund/, en: "Donation", hi: "दान", explain: "A donation made through payroll. Not income tax.", explainHi: "पेरोल से किया गया दान। यह आयकर नहीं है।" },
];

/** What kind of earning a payslip label is, if the catalogue knows it. */
export const earningKind = (label: string) => EARNING_KINDS.find((k) => k.match.test(plainLabel(label).toLowerCase())) ?? null;
/** What kind of deduction a payslip label is, if the catalogue knows it. */
export const deductionKind = (label: string) => DEDUCTION_KINDS.find((k) => k.match.test(label.toLowerCase())) ?? null;
