// The four places in the app and what sits inside each. A place with more than one part shows them as
// a switcher at the top; everything else (For you, job change, rulebook) opens from Home and keeps Home lit.
import type { IconName } from "@/components/Icon";
import type { Screen } from "./payday";

type W = { en: string; hi: string };
export type TabId = "home" | "pay" | "save" | "ask";
export type Tab = W & { id: TabId; icon: IconName; parts: (W & { screen: Screen })[] };

export const TABS: Tab[] = [
  { id: "home", icon: "home", en: "Home", hi: "होम", parts: [{ screen: "home", en: "Home", hi: "होम" }] },
  {
    id: "pay",
    icon: "payslip",
    en: "My pay",
    hi: "मेरी सैलरी",
    parts: [
      { screen: "payslip", en: "This month", hi: "यह महीना" },
      { screen: "year", en: "Year", hi: "साल" },
      { screen: "passport", en: "Passport", hi: "पासपोर्ट" },
    ],
  },
  {
    id: "save",
    icon: "save",
    en: "Save",
    hi: "बचत",
    parts: [
      { screen: "save", en: "Cut tax", hi: "टैक्स घटाएँ" },
      { screen: "regime", en: "Old or new", hi: "पुरानी या नई" },
      { screen: "plan", en: "Raise", hi: "बढ़ोतरी" },
    ],
  },
  { id: "ask", icon: "ask", en: "Ask", hi: "पूछें", parts: [{ screen: "ask", en: "Ask", hi: "पूछें" }] },
];

/** The tab a screen belongs to. Screens that open from a card on Home belong to Home. */
export const tabOf = (s: Screen): Tab => TABS.find((x) => x.parts.some((p) => p.screen === s)) ?? TABS[0];
