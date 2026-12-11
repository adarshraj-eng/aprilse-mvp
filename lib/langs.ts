/**
 * Languages the app offers. English and Hindi are written by hand in the code (t(en, hi)).
 * The other eight render the English text and translate it on screen from a dictionary (lib/i18n).
 */
export const LANGS = [
  { code: "en", name: "English", native: "English" },
  { code: "hi", name: "Hindi", native: "हिन्दी" },
  { code: "bn", name: "Bengali", native: "বাংলা" },
  { code: "mr", name: "Marathi", native: "मराठी" },
  { code: "ta", name: "Tamil", native: "தமிழ்" },
  { code: "te", name: "Telugu", native: "తెలుగు" },
  { code: "kn", name: "Kannada", native: "ಕನ್ನಡ" },
  { code: "gu", name: "Gujarati", native: "ગુજરાતી" },
  { code: "ml", name: "Malayalam", native: "മലയാളം" },
  { code: "pa", name: "Punjabi", native: "ਪੰਜਾਬੀ" },
] as const;

export type UiLang = (typeof LANGS)[number]["code"];

export const isUiLang = (x: unknown): x is UiLang => LANGS.some((l) => l.code === x);

/** The language the code itself writes in: Hindi stays Hindi, every other language starts from English. */
export const baseLang = (l: UiLang): "en" | "hi" => (l === "hi" ? "hi" : "en");

export const langName = (l: UiLang) => LANGS.find((x) => x.code === l)!.name;
