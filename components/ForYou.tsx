"use client";
import { useState } from "react";
import { rupees } from "@/lib/format";
import { FD_RATE, fdYearEnd, forYou, type SaveKey } from "@/lib/foryou";
import type { Screen } from "@/lib/payday";
import type { Lang, Persona } from "@/lib/personas";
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

/** A ring showing a share of monthly pay. */
function Ring({ share, label }: { share: number; label: string }) {
  const pct = Math.max(0, Math.min(1, share));
  return (
    <svg className="fy-ring" viewBox="0 0 42 42" role="img" aria-label={label}>
      <circle cx="21" cy="21" r="16" fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="6" />
      <circle
        cx="21"
        cy="21"
        r="16"
        fill="none"
        stroke="var(--lime)"
        strokeWidth="6"
        pathLength={100}
        strokeDasharray={`${pct * 100} 100`}
        strokeLinecap="round"
        transform="rotate(-90 21 21)"
      />
      <text x="21" y="22.5" textAnchor="middle" fill="#fff" fontSize="8" fontWeight="900">
        {Math.round(pct * 100)}%
      </text>
    </svg>
  );
}

/**
 * For you: the first screen after a payslip is read. SalarySe's products matched to it: one SmartPerks
 * card per benefit (on the payslip already, or one the employer can add), then SalarySe FDs to grow what
 * that saves, then the Level UP card. Numbers come from the payslip and the tax engine; pictures first.
 */
export function ForYou({ persona, lang, go }: { persona: Persona; lang: Lang; go: (s: Screen) => void }) {
  const t = pick(lang);
  const f = forYou(persona);
  const [asked, setAsked] = useState<string[]>([]);
  const [opened, setOpened] = useState<string[]>([]);
  const ask = (key: string) => setAsked((a) => (a.includes(key) ? a : [...a, key]));
  const open = (key: string) => setOpened((o) => (o.includes(key) ? o : [...o, key]));
  const cards = f.hasTax ? f.save : f.save.filter((c) => c.key === "device");
  const counted = cards.length;
  const fdMonthly = f.fd.monthly || 1_000;
  const fdEnd = f.fd.monthly ? f.fd.yearEnd : fdYearEnd(1_000);
  const raise = f.at.from;
  const demo = t("In the SalarySe app (demo)", "SalarySe ऐप में (डेमो)");

  return (
    <div className="stack foryou">
      <section className="card fy-hero" aria-labelledby="fy-title">
        <div className="fy-hero-main">
          {f.hasTax && <Ring share={f.share} label={t(`${Math.round(f.share * 100)}% of your monthly pay`, `आपकी मासिक सैलरी का ${Math.round(f.share * 100)}%`)} />}
          <div>
            <p className="eyebrow">{t(`for you · ${persona.month}`, `आपके लिए · ${persona.month}`)}</p>
            {f.hasTax ? (
              <>
                <h1 id="fy-title" className="fy-headline">
                  <span className="lime">{rupees(f.monthly)}</span>
                  {t("/month", "/महीना")}
                </h1>
                <p className="muted small">
                  {raise
                    ? t(`can go tax-free from ${raise}, after your raise · ${counted} benefits found`, `${raise} से, बढ़ोतरी के बाद टैक्स-फ़्री हो सकता है · ${counted} फ़ायदे मिले`)
                    : t(`can go tax-free · ${counted} benefits found`, `टैक्स-फ़्री हो सकता है · ${counted} फ़ायदे मिले`)}
                </p>
              </>
            ) : (
              <>
                <h1 id="fy-title" className="fy-headline">
                  {t("Your tax is ", "आपका टैक्स ")}
                  <span className="lime">₹0</span>
                </h1>
                <p className="muted small">{t("Nothing to save on tax. SalarySe can still grow your money.", "टैक्स पर बचाने को कुछ नहीं। SalarySe फिर भी आपका पैसा बढ़ा सकता है।")}</p>
              </>
            )}
          </div>
        </div>
        {f.hasTax && (
          <div className="fy-taxbars" role="img" aria-label={t(`Tax this year: ${rupees(f.taxNow)} now, ${rupees(f.taxAfter)} after`, `इस साल का टैक्स: अभी ${rupees(f.taxNow)}, बाद में ${rupees(f.taxAfter)}`)}>
            <p className="muted small">{raise ? t(`tax a year after your raise`, `बढ़ोतरी के बाद साल का टैक्स`) : t("tax this year", "इस साल का टैक्स")}</p>
            <div className="fy-taxrow">
              <span className="muted small">{t("now", "अभी")}</span>
              <span className="fy-taxbar now" />
              <b>{rupees(f.taxNow)}</b>
            </div>
            <div className="fy-taxrow">
              <span className="muted small">{t("after", "बाद में")}</span>
              <span className="fy-taxbar after" style={{ width: `${Math.max(2, (f.taxAfter / f.taxNow) * 100)}%` }} />
              <b className="lime">{rupees(f.taxAfter)}</b>
            </div>
          </div>
        )}
      </section>

      <section aria-labelledby="fy-save">
        <h2 id="fy-save" className="fy-section">
          <Icon name="check" size={18} /> {t("save · SmartPerks", "बचत · SmartPerks")}
        </h2>
        <ul className="fy-grid">
          {cards.map((c) => {
            const done = asked.includes(c.key);
            return (
              <li key={c.key} className={`fy-card${c.onSlip ? " on" : ""}`}>
                <div className="fy-card-top">
                  <span className={`fy-icon${c.onSlip ? "" : " amber"}`}>
                    <Icon name={ICON[c.key]} size={20} />
                  </span>
                  <span className={`fy-status${c.onSlip ? " on" : ""}`}>{c.onSlip ? t("on payslip", "स्लिप पर") : t("ask HR", "HR से पूछें")}</span>
                </div>
                <p className="fy-card-title">{c.title[lang]}</p>
                <p className="fy-amount">{c.monthly ? rupees(c.monthly) : t("up to 40%", "40% तक")}</p>
                <span className="fy-mini" aria-hidden="true">
                  <i style={{ width: `${Math.max(3, Math.min(1, c.share) * 100)}%` }} className={c.onSlip ? undefined : "amber"} />
                </span>
                <p className="muted fy-from">
                  {c.from[lang]}
                  {c.note && ` · ${c.note[lang]}`}
                </p>
                {c.onSlip ? (
                  <button type="button" className="fy-btn primary" onClick={() => go("save")}>
                    {t("switch on", "चालू करें")}
                  </button>
                ) : c.key === "nps" ? (
                  <button type="button" className="fy-btn ghost" onClick={() => go("save")}>
                    {t("see the trade-off", "फ़ायदा-नुकसान देखें")}
                  </button>
                ) : (
                  <button type="button" className="fy-btn ghost" aria-pressed={done} onClick={() => ask(c.key)}>
                    {done ? t("HR asked (demo)", "HR से पूछा (डेमो)") : t("ask HR to add", "HR से जुड़वाएँ")}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <div className="fy-two">
        <section aria-labelledby="fy-grow">
          <h2 id="fy-grow" className="fy-section">
            <Icon name="plan" size={18} /> {t("grow · SalarySe FDs", "बढ़ाएँ · SalarySe FD")}
          </h2>
          <div className="fy-card">
            <div className="fy-card-top">
              <span className="fy-icon blue">
                <Icon name="bank" size={20} />
              </span>
              <span className="fy-amount blue">{t(`${(FD_RATE * 100).toFixed(2)}% a year`, `${(FD_RATE * 100).toFixed(2)}% सालाना`)}</span>
            </div>
            <svg className="fy-line" viewBox="0 0 200 60" preserveAspectRatio="none" role="img" aria-label={t(`${rupees(fdMonthly)} a month grows to about ${rupees(fdEnd)} in a year`, `हर महीने ${rupees(fdMonthly)} साल में लगभग ${rupees(fdEnd)} बनते हैं`)}>
              <polyline points="4,56 20,52 36,48 52,44 68,40 84,36 100,32 116,27 132,23 148,18 164,13 180,9 196,4" fill="none" stroke="#9fb6f7" strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              
            </svg>
            <p className="muted fy-from">
              {f.fd.monthly
                ? t(`the ${rupees(fdMonthly)} a month you stop paying in tax → about ${rupees(fdEnd)} in a year`, `टैक्स के बचे ${rupees(fdMonthly)} हर महीने → साल में लगभग ${rupees(fdEnd)}`)
                : t(`from ₹1,000 · ${rupees(fdMonthly)} a month → about ${rupees(fdEnd)} in a year`, `₹1,000 से · हर महीने ${rupees(fdMonthly)} → साल में लगभग ${rupees(fdEnd)}`)}
            </p>
            <button type="button" className="fy-btn ghost" onClick={() => open("fd")}>
              {opened.includes("fd") ? demo : t("see FDs", "FD देखें")}
            </button>
          </div>
        </section>

        {f.card.fits && (
          <section aria-labelledby="fy-reward">
            <h2 id="fy-reward" className="fy-section">
              <Icon name="card" size={18} /> {t("reward · Level UP card", "रिवॉर्ड · Level UP कार्ड")}
            </h2>
            <div className="fy-card">
              <div className="fy-card-top">
                <span className="fy-icon blue">
                  <Icon name="gift" size={20} />
                </span>
                <span className="fy-amount blue">37.5%</span>
              </div>
              <div className="fy-rates" aria-hidden="true">
                <span className="muted">{t("salary day", "सैलरी वाला दिन")}</span>
                <span className="fy-mini">
                  <i className="blue" style={{ width: "100%" }} />
                </span>
                <span className="muted">{t("UPI ₹20K+", "UPI ₹20K+")}</span>
                <span className="fy-mini">
                  <i className="blue" style={{ width: "27%" }} />
                </span>
              </div>
              <p className="muted fy-from">
                {t(
                  `rewards on SalarySe UPI, where SmartPerks spends already happen · ₹500 + GST fee, waived above ₹2L a year (${rupees(f.card.waiverMonthly)}/month, ${Math.round(f.card.shareOfTakeHome * 100)}% of your take-home)`,
                  `SalarySe UPI पर रिवॉर्ड, जहाँ SmartPerks खर्च पहले से होते हैं · ₹500 + GST फ़ीस, साल में ₹2L से ऊपर खर्च पर माफ़ (${rupees(f.card.waiverMonthly)}/महीना, आपकी टेक-होम का ${Math.round(f.card.shareOfTakeHome * 100)}%)`,
                )}
              </p>
              <button type="button" className="fy-btn ghost" onClick={() => open("card")}>
                {opened.includes("card") ? demo : t("check eligibility", "पात्रता देखें")}
              </button>
            </div>
          </section>
        )}
      </div>

      <button type="button" className="primary wide" onClick={() => go("home")}>
        {t("next: your pay at a glance", "आगे: आपकी सैलरी एक नज़र में")}
        <Icon name="next" />
      </button>
      <p className="muted small">
        {t(
          "SalarySe products, matched to your payslip. Meals and internet amounts are suggestions; your employer's plan sets the real limits. AprilSe suggests, you decide.",
          "आपकी स्लिप से मिलाए गए SalarySe प्रोडक्ट। खाना और इंटरनेट की रकम सुझाव है; असली सीमा कंपनी का प्लान तय करता है। AprilSe सुझाव देता है, फ़ैसला आपका।",
        )}
      </p>
    </div>
  );
}
