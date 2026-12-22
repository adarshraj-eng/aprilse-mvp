"use client";
import { useMemo, useState } from "react";
import type { Lang, Persona } from "@/lib/personas";
import { SHELVES, refOf, rulesOnThisSlip, searchRules, shelfOf, type Rule } from "@/lib/rulebook";
import { Icon, type IconName } from "./Icon";
import { pick } from "./ui";

const SHELF_ICON: Record<string, IconName> = { tax: "payslip", save: "save", pf: "bank", jobs: "briefcase", file: "doc" };

function RuleCard({ rule, lang, open, onToggle, onAsk }: { rule: Rule; lang: Lang; open: boolean; onToggle: () => void; onAsk?: (q: string) => void }) {
  const t = pick(lang);
  const body = `rule-body-${rule.id}`;
  const trust =
    rule.confidence === "official"
      ? t("Read in the law", "क़ानून में पढ़ा")
      : rule.confidence === "secondary"
        ? t("From a tax publisher", "टैक्स प्रकाशक से")
        : t("General guidance", "सामान्य सलाह");
  return (
    <section id={`rule-${rule.id}`} className="rule card">
      <button type="button" className="rule-head" aria-expanded={open} aria-controls={body} onClick={onToggle}>
        <span className="rule-icon">
          <Icon name={SHELF_ICON[shelfOf(rule)] ?? "doc"} size={20} />
        </span>
        <span className="rule-name">
          <b data-no-translate>{rule.title[lang]}</b>
          {rule.newRef && (
            <span className="rule-ref" data-no-translate>
              {refOf(rule).ref}
            </span>
          )}
        </span>
        <Icon name="down" size={20} />
      </button>
      {open && (
        <div id={body} className="rule-body">
          <p data-no-translate lang="en">
            {rule.rule}
          </p>
          {rule.example && (
            <p className="rule-example" data-no-translate lang="en">
              {rule.example}
            </p>
          )}
          <dl>
            <dt>{t("Why it matters", "क्यों ज़रूरी है")}</dt>
            <dd data-no-translate lang="en">
              {rule.why}
            </dd>
            {rule.watchOut && (
              <>
                <dt>{t("Watch out", "ध्यान रखें")}</dt>
                <dd data-no-translate lang="en">
                  {rule.watchOut}
                </dd>
              </>
            )}
            {rule.newRef && (
              <>
                <dt>{t("The law", "क़ानून")}</dt>
                <dd data-no-translate lang="en">
                  {rule.newRef}
                  {rule.oldRef && <span className="muted"> · earlier {rule.oldRef}</span>}
                </dd>
              </>
            )}
            {rule.forms && (
              <>
                <dt>{t("Forms", "फ़ॉर्म")}</dt>
                <dd data-no-translate lang="en">
                  {rule.forms}
                </dd>
              </>
            )}
          </dl>
          <div className="rule-foot">
            <span className={`rule-trust ${rule.confidence}`}>{trust}</span>
            <a href={rule.source.url} target="_blank" rel="noopener noreferrer" data-no-translate>
              {rule.source.name}
            </a>
          </div>
          {onAsk && (
            <button type="button" className="ask-about" onClick={() => onAsk(t(`Explain this rule for my pay: ${rule.title.en}`, `मेरी सैलरी के लिए यह नियम समझाएँ: ${rule.title.hi}`))}>
              <Icon name="ask" size={18} />
              {t("Explain it for my pay", "मेरी सैलरी के लिए समझाएँ")}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** The law behind AprilSe's numbers: the rules that decide this payslip first, then every rule, searchable. */
export function Rulebook({ persona, lang, onAsk, openRule }: { persona: Persona; lang: Lang; onAsk?: (q: string) => void; openRule?: string | null }) {
  const t = pick(lang);
  const [words, setWords] = useState("");
  const [shelf, setShelf] = useState<string>("mine");
  const [open, setOpen] = useState<string | null>(openRule ?? null);
  const mine = useMemo(() => rulesOnThisSlip(persona), [persona]);
  const shown = useMemo(() => {
    if (words.trim()) return searchRules(words);
    // A rule opened from an answer comes first, wherever it lives.
    const base = shelf === "mine" ? mine : searchRules("").filter((r) => shelfOf(r) === shelf);
    if (!openRule || shelf !== "mine" || base.some((r) => r.id === openRule)) return base;
    return [...searchRules("").filter((r) => r.id === openRule), ...base];
  }, [words, shelf, mine, openRule]);

  return (
    <div className="stack">
      <div>
        <h1 className="greeting">{t("Rulebook", "नियम")}</h1>
        <p className="muted small">{t("The law behind your numbers, tax year 2026-27", "आपके आँकड़ों के पीछे का क़ानून, टैक्स वर्ष 2026-27")}</p>
      </div>
      <label className="rule-search">
        <Icon name="search" size={20} />
        <span className="visually-hidden">{t("Search the rules", "नियम खोजें")}</span>
        <input type="search" value={words} onChange={(e) => setWords(e.target.value)} placeholder={t("Search: HRA, gratuity, 80C", "खोजें: HRA, gratuity, 80C")} />
      </label>
      {!words.trim() && (
        <div className="rule-shelves" role="group" aria-label={t("Choose a topic", "विषय चुनें")}>
          {[{ id: "mine", title: { en: "On my payslip", hi: "मेरी स्लिप पर" } }, ...SHELVES].map((s) => (
            <button key={s.id} type="button" className="chip" aria-pressed={shelf === s.id} onClick={() => setShelf(s.id)}>
              {s.title[lang]}
            </button>
          ))}
        </div>
      )}
      <div className="rule-list">
        {shown.map((r) => (
          <RuleCard key={r.id} rule={r} lang={lang} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} onAsk={onAsk} />
        ))}
      </div>
      {!shown.length && (
        <div className="stack">
          <p className="muted">{t("No rule matches that.", "इससे कोई नियम नहीं मिला।")}</p>
          {onAsk && (
            <button type="button" className="secondary" onClick={() => onAsk(words.trim())}>
              {t("Ask AprilSe instead", "AprilSe से पूछें")}
            </button>
          )}
        </div>
      )}
      <p className="muted small">{t("Checked on 23 December 2026. A CA should confirm anything big.", "23 दिसंबर 2026 को जाँचा गया। बड़े फ़ैसले की पुष्टि CA से कराएँ।")}</p>
    </div>
  );
}
