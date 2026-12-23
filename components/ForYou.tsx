"use client";
import { useMemo, useState } from "react";
import { foundBuckets } from "@/lib/found";
import { rupees } from "@/lib/format";
import { CARD_WAIVER_YEARLY, FD_RATE, fdYearEnd, forYou, taxWith, type SaveKey } from "@/lib/foryou";
import type { Screen } from "@/lib/payday";
import type { Lang, Persona } from "@/lib/personas";
import { FoundBuckets } from "./FoundBuckets";
import { Icon, type IconName } from "./Icon";
import { pick } from "./ui";

const ICON: Record<SaveKey, IconName> = {
  fuel: "fuel",
  phone: "mobile",
  meals: "meals",
  internet: "wifi",
  medical: "medical",
  fitness: "fitness",
  nps: "bank",
  device: "device",
};

/**
 * For you, always open on Home: SalarySe's products matched to the payslip. The person taps benefits and the
 * yearly saving and the FD follow every pick. Under them, a bucket for every other allowance on the payslip.
 */
export function ForYou({ persona, lang, go }: { persona: Persona; lang: Lang; go: (s: Screen) => void }) {
  const t = pick(lang);
  const f = useMemo(() => forYou(persona), [persona]);
  const found = useMemo(() => foundBuckets(persona), [persona]);
  const [picked, setPicked] = useState<SaveKey[]>([]);
  const cards = f.hasTax ? f.save : f.save.filter((c) => c.key === "device");
  const pickable = f.hasTax ? cards.filter((c) => c.monthly) : [];
  const toggle = (key: SaveKey) => setPicked((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key]));
  const w = useMemo(() => taxWith(persona, f, picked), [persona, f, picked]);
  const allPicked = pickable.length > 0 && picked.length === pickable.length;
  const most = rupees(f.taxNow - f.taxAfter);
  const rate = `${(FD_RATE * 100).toFixed(2)}%`;

  return (
    <section id="foryou" className="card foryou span-all" aria-labelledby="fy-title">
      <div className="fy-head">
        <div>
          <h2 id="fy-title" className="section-title">
            {t("For you", "आपके लिए")}
          </h2>
          <p className="small" aria-live="polite" aria-atomic="true">
            {!f.hasTax
              ? t("Your tax is ₹0, so there's no tax to save.", "आपका टैक्स ₹0 है, इसलिए टैक्स में बचाने को कुछ नहीं।")
              : picked.length
                ? t(`${rupees(w.monthly)} a month tax-free. You save ${rupees(w.savedYear)} a year.`, `हर महीने ${rupees(w.monthly)} टैक्स-फ़्री। साल में ${rupees(w.savedYear)} की बचत।`)
                : f.at.from
                  ? t(`Tap a benefit to add it. Up to ${most} a year less tax, after your raise from ${f.at.from}.`, `कोई फ़ायदा चुनें। ${f.at.from} से बढ़ोतरी के बाद साल में ${most} तक कम टैक्स।`)
                  : t(`Tap a benefit to add it. Up to ${most} a year less tax.`, `कोई फ़ायदा चुनें। साल में ${most} तक कम टैक्स।`)}
          </p>
        </div>
        {pickable.length > 1 && (
          <button type="button" className="ghost small-button" onClick={() => setPicked(allPicked ? [] : pickable.map((c) => c.key))}>
            {allPicked ? t("Clear all", "सब हटाएँ") : t("Add all", "सब जोड़ें")}
          </button>
        )}
      </div>

      <ul className="fy-grid">
        {cards.map((c) => {
          const can = f.hasTax && c.monthly !== null;
          const on = picked.includes(c.key);
          const body = (
            <>
              <span className="fy-tile-top">
                <Icon name={ICON[c.key]} size={20} />
                {can && <Icon name={on ? "check" : "plus"} size={18} />}
              </span>
              <b>{c.title[lang]}</b>
              <span className="fy-amount">{c.monthly ? rupees(c.monthly) : t("Up to 40%", "40% तक")}</span>
              <span className="muted small">
                {c.key === "device" ? t("more value, through payroll", "ज़्यादा फ़ायदा, पेरोल से") : c.onSlip ? t("On payslip", "स्लिप पर") : t("Ask HR", "HR से पूछें")}
              </span>
              {c.key === "nps" && c.note && <span className="muted small">{c.note[lang]}</span>}
            </>
          );
          return (
            <li key={c.key}>
              {can ? (
                <button type="button" className="fy-tile" aria-pressed={on} onClick={() => toggle(c.key)}>
                  {body}
                </button>
              ) : (
                <div className="fy-tile">{body}</div>
              )}
            </li>
          );
        })}
      </ul>

      {picked.length > 0 && (
        <button type="button" className="primary wide" onClick={() => go("save")}>
          {t("Set these up", "इन्हें चालू करें")}
          <Icon name="next" />
        </button>
      )}

      <FoundBuckets found={found} hasTax={f.hasTax} lang={lang} />

      <div className="fy-two">
        <div className="fy-tile">
          <b>{t("Grow it in a SalarySe FD", "SalarySe FD में बढ़ाएँ")}</b>
          <span className="muted small">
            {w.savedMonth
              ? t(`${rupees(w.savedMonth)} a month saved becomes about ${rupees(w.fdYearEnd)} in a year at ${rate}.`, `हर महीने बचे ${rupees(w.savedMonth)}, ${rate} पर साल में लगभग ${rupees(w.fdYearEnd)} बन जाते हैं।`)
              : t(`${rupees(1_000)} a month becomes about ${rupees(fdYearEnd(1_000))} in a year at ${rate}.`, `हर महीने ${rupees(1_000)}, ${rate} पर साल में लगभग ${rupees(fdYearEnd(1_000))} बन जाते हैं।`)}
          </span>
        </div>
        {f.card.fits && (
          <div className="fy-tile">
            <b>{t("Level UP card", "Level UP कार्ड")}</b>
            <span className="muted small">
              {t(`₹500 + GST a year. No fee if you spend ${rupees(CARD_WAIVER_YEARLY)} a year.`, `साल का ₹500 + GST। साल में ${rupees(CARD_WAIVER_YEARLY)} खर्च करने पर कोई फ़ीस नहीं।`)}
            </span>
          </div>
        )}
      </div>

      <p className="muted small">
        {t("Suggested amounts: your employer's plan sets the real limits. AprilSe suggests, you decide.", "रकम सुझाव है: असली सीमा कंपनी का प्लान तय करता है। AprilSe सुझाव देता है, फ़ैसला आपका।")}
      </p>
    </section>
  );
}
