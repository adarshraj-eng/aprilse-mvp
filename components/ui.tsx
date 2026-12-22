"use client";
import { createContext, useContext, useId, useState, type CSSProperties, type ReactNode } from "react";
import { WORKING_HI, WORKING_NOTE_HI } from "@/lib/explain";
import { rupees } from "@/lib/format";
import type { CheckColour } from "@/lib/payday";
import type { Lang } from "@/lib/personas";
import type { WorkingLine } from "@/lib/tax";
import { Icon } from "./Icon";

/** Picks the English or Hindi string. */
export const pick = (lang: Lang) => (en: string, hi: string) => (lang === "hi" ? hi : en);

export const COLOUR_LABEL: Record<CheckColour, { en: string; hi: string }> = {
  green: { en: "Tax check: All good", hi: "टैक्स जाँच: सब ठीक" },
  amber: { en: "Tax check: Money to save", hi: "टैक्स जाँच: पैसा बच सकता है" },
  red: { en: "Tax check: Looks wrongly cut", hi: "टैक्स जाँच: ग़लत कटा लगता है" },
};

export function Notice({ colour, title, children }: { colour: CheckColour; title: string; children: ReactNode }) {
  return (
    <div className={`check check-${colour}`} role="status">
      <span className="dot" aria-hidden="true" />
      <div>
        <p className="check-title">{title}</p>
        <div className="small">{children}</div>
      </div>
    </div>
  );
}

export function Row({
  label,
  amount,
  note,
  strong,
  sign,
}: {
  label: string;
  amount: number;
  note?: string;
  strong?: boolean;
  sign?: "-" | "+";
}) {
  return (
    <div className={`row${strong ? " row-strong" : ""}`}>
      <div className="row-main">
        <span>{label}</span>
        <span className="amount">
          {sign === "-" && amount > 0 ? "−" : sign === "+" && amount > 0 ? "+" : ""}
          {rupees(amount)}
        </span>
      </div>
      {note && <p className="row-note">{note}</p>}
    </div>
  );
}

/** "Show the working": every step from salary to tax, from the rules engine. */
export function Working({ lines, lang, extra }: { lines: WorkingLine[]; lang: Lang; extra?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const t = pick(lang);
  return (
    <div className="working">
      <button type="button" className="link-button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {open ? t("Hide the working", "हिसाब छिपाएँ") : t("Show the working", "पूरा हिसाब देखें")}
      </button>
      {open && (
        <div id={id} className="working-body">
          {lines.map((l) => (
            <Row
              key={l.key}
              label={lang === "hi" ? WORKING_HI[l.key] : l.label}
              amount={Math.abs(l.amount)}
              sign={l.amount < 0 ? "-" : undefined}
              note={l.note ? (lang === "hi" ? WORKING_NOTE_HI[l.key] ?? l.note : l.note) : undefined}
              strong={l.key === "taxable" || l.key === "total"}
            />
          ))}
          {extra}
          <RuleLink id="new-regime-slabs" lang={lang} />
          <p className="row-note">
            {t(
              "Rules engine, new tax regime 2026-27. Our estimate; a CA should confirm.",
              "रूल्स इंजन, नई टैक्स व्यवस्था 2026-27। यह हमारा अनुमान है; CA से पुष्टि कराएँ।",
            )}
          </p>
        </div>
      )}
    </div>
  );
}

/** Opens the rulebook at a rule. Set once in App; screens and the chat use it through RuleLink. */
export const RuleContext = createContext<((id: string) => void) | null>(null);

/** "The rule behind this": the law a number on screen comes from. */
export function RuleLink({ id, lang }: { id: string; lang: Lang }) {
  const open = useContext(RuleContext);
  const t = pick(lang);
  if (!open) return null;
  return (
    <button type="button" className="rule-link" onClick={() => open(id)}>
      <Icon name="doc" size={16} />
      {t("The rule behind this", "इसके पीछे का नियम")}
    </button>
  );
}

/** The parts of one tab, as a switcher whose highlight slides to the chosen part. */
export function Segments<T extends string>({ label, items, value, onPick }: { label: string; items: { id: T; name: string }[]; value: T; onPick: (id: T) => void }) {
  const at = Math.max(0, items.findIndex((i) => i.id === value));
  return (
    <nav className="segments" aria-label={label} style={{ "--n": items.length, "--at": at } as CSSProperties}>
      <span className="segments-thumb" aria-hidden="true" />
      {items.map((i) => (
        <button key={i.id} type="button" aria-current={i.id === value ? "page" : undefined} onClick={() => onPick(i.id)}>
          {i.name}
        </button>
      ))}
    </nav>
  );
}

/** "Ask about this": opens the chat with a question about the screen the person is on. */
export function AskAbout({ question, onAsk, chipId }: { question: string; onAsk: (q: string, chipId?: string) => void; chipId?: string }) {
  return (
    <button type="button" className="ask-about" onClick={() => onAsk(question, chipId)}>
      <Icon name="ask" size={18} />
      {question}
    </button>
  );
}
