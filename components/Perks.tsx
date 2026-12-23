"use client";
import { useState } from "react";
import { rupees } from "@/lib/format";
import { annualBills, monthlyPay } from "@/lib/payday";
import type { Lang, Persona } from "@/lib/personas";
import { salaryTax } from "@/lib/tax";
import type { SentRequest } from "./Home";
import { fill } from "./motion";
import { Notice, Row, Working, pick } from "./ui";

const LABEL_HI: Record<string, string> = { Fuel: "ईंधन", Phone: "फ़ोन" };

/**
 * SmartPerks check (Phase 2, mock): finds allowances paid as taxable salary and shows
 * what moving them to SmartPerks would save. SmartPerks claims them as people pay by UPI,
 * so there are no bills to collect.
 */
export function Perks({
  persona,
  lang,
  initialDone = false,
  onSent,
}: {
  persona: Persona;
  lang: Lang;
  initialDone?: boolean;
  onSent?: (r: SentRequest) => void;
}) {
  const t = pick(lang);
  const [done, setDone] = useState(initialDone);
  const allowances = persona.unclaimedAllowances ?? [];
  const yearly = annualBills(persona);

  const header = (
    <div>
      <h2 className="section-title">{t("SmartPerks check", "SmartPerks जाँच")}</h2>
      <p className="muted small">
        {t("Phase 2 · mock: SmartPerks isn't connected in this demo", "Phase 2 · नमूना: इस डेमो में SmartPerks जुड़ा नहीं है")}
      </p>
    </div>
  );

  if (!allowances.length) {
    return (
      <div className="stack">
        {header}
        <Notice colour="green" title={t("Nothing to move", "कुछ बदलने की ज़रूरत नहीं")}>
          {t(
            "None of your pay is a fuel or phone allowance taxed as salary.",
            "आपकी सैलरी में ऐसा कोई ईंधन या फ़ोन भत्ता नहीं है जिस पर सैलरी की तरह टैक्स लग रहा हो।",
          )}
        </Notice>
      </div>
    );
  }

  const before = salaryTax({ grossSalary: persona.annualGross });
  const after = salaryTax({ grossSalary: persona.annualGross, exemptReimbursements: yearly });
  const nowPay = monthlyPay(persona, persona.annualGross);
  const nextPay = monthlyPay(persona, persona.annualGross, 0, yearly);
  const nowTotal = nowPay.takeHome;
  const nextTotal = nextPay.takeHome + nextPay.perksMonthly;

  if (done) {
    return (
      <div className="stack">
        {header}
        <Notice colour="green" title={t("Request sent (mock)", "अनुरोध भेजा गया (नमूना)")}>
          {t(
            `From next month, ${rupees(yearly / 12)} a month comes as SmartPerks. Pay for fuel and your phone by UPI in the SalarySe app and it's claimed as you pay. Tax for the year: ${rupees(after.total)}.`,
            `अगले महीने से हर महीने ${rupees(yearly / 12)} SmartPerks के रूप में मिलेंगे। ईंधन और फ़ोन का भुगतान SalarySe ऐप में UPI से करें, क्लेम उसी समय हो जाएगा। साल का टैक्स: ${rupees(after.total)}।`,
          )}
        </Notice>
        <Working lines={after.working} lang={lang} />
      </div>
    );
  }

  return (
    <div className="stack">
      {header}

      <Notice colour="amber" title={t(`${rupees(yearly / 12)} a month taxed as salary`, `हर महीने ${rupees(yearly / 12)} पर सैलरी की तरह टैक्स`)}>
        {t(
          "Your fuel and phone allowances are paid with your salary, so they are taxed like the rest of it.",
          "आपके ईंधन और फ़ोन भत्ते सैलरी के साथ मिलते हैं, इसलिए उन पर बाकी सैलरी की तरह टैक्स लगता है।",
        )}
      </Notice>

      <div className="mini-bars">
        <span>{t("Tax now", "अभी टैक्स")}</span>
        <span className="mini-track">
          <i className="was" style={fill(100)} />
        </span>
        <b>{rupees(before.total)}</b>
        <span>SmartPerks</span>
        <span className="mini-track">
          <i style={fill((after.total / Math.max(1, before.total)) * 100)} />
        </span>
        <b className="lime">{rupees(after.total)}</b>
      </div>
      <p className="small strong">
          {t(
            `You keep ${rupees(nextTotal - nowTotal)} more a month, ${rupees(before.total - after.total)} a year.`,
            `हर महीने ${rupees(nextTotal - nowTotal)} ज़्यादा, साल में ${rupees(before.total - after.total)}।`,
          )}
      </p>

      <details className="more">
        <summary>{t("How it works, and the numbers", "यह कैसे काम करता है, और पूरा हिसाब")}</summary>
      <section className="card">
        <p className="eyebrow">{t("Paid as taxable salary", "टैक्स वाली सैलरी में")}</p>
        {allowances.map((a) => (
          <Row key={a.label} label={t(`${a.label} allowance`, `${LABEL_HI[a.label] ?? a.label} भत्ता`)} amount={a.monthly} note={a.paid ? t(`Of ${rupees(a.paid)}. The tax rules allow up to ${rupees(a.monthly)} a month.`, `${rupees(a.paid)} में से। टैक्स नियम हर महीने ${rupees(a.monthly)} तक की छूट देते हैं।`) : undefined} />
        ))}
        <Row label={t("A year", "साल में")} amount={yearly} strong />
      </section>

      <section className="card">
        <p className="eyebrow">{t("If you move them to SmartPerks", "अगर इन्हें SmartPerks में ले जाएँ")}</p>
        <p className="small">
          {t(
            "Pay for fuel and your phone bill by UPI in the SalarySe app. SmartPerks claims the tax-free allowance as you pay, with no bills to upload.",
            "ईंधन और फ़ोन बिल का भुगतान SalarySe ऐप में UPI से करें। SmartPerks उसी समय टैक्स-फ़्री भत्ता क्लेम कर देता है, कोई बिल अपलोड नहीं करना।",
          )}
        </p>
        <div className="compare" role="table" aria-label={t("Now compared with SmartPerks", "अभी और SmartPerks के साथ")}>
          <div className="compare-row compare-head" role="row">
            <span role="columnheader" />
            <span role="columnheader">{t("Now", "अभी")}</span>
            <span role="columnheader">SmartPerks</span>
          </div>
          {[
            [t("Tax for the year", "साल का टैक्स"), before.total, after.total],
            [t("Cash in hand each month", "हर महीने नकद हाथ में"), nowPay.takeHome, nextPay.takeHome],
            [t("SmartPerks each month", "हर महीने SmartPerks"), 0, nextPay.perksMonthly],
            [t("Yours each month", "हर महीने आपका"), nowTotal, nextTotal],
          ].map(([label, a, b]) => (
            <div className="compare-row" role="row" key={label as string}>
              <span role="rowheader">{label}</span>
              <span role="cell" className="amount">
                {rupees(a as number)}
              </span>
              <span role="cell" className="amount strong">
                {rupees(b as number)}
              </span>
            </div>
          ))}
        </div>
        <p className="muted small">
          {t(
            "Tax-free only if your employer's plan includes it and the spending is real and for work (fuel for a vehicle you own). A CA can confirm.",
            "टैक्स-फ़्री तभी जब कंपनी का प्लान इसे शामिल करे और खर्च असली और काम के लिए हो (अपनी गाड़ी का ईंधन)। CA पुष्टि कर सकता है।",
          )}
        </p>
        <Working lines={after.working} lang={lang} />
      </section>
      </details>

      <button
        type="button"
        className="primary"
        onClick={() => {
          setDone(true);
          onSent?.({
            text: {
              en: `Fuel and phone allowance moved to SmartPerks: tax ${rupees(before.total)} → ${rupees(after.total)}`,
              hi: `ईंधन और फ़ोन भत्ता SmartPerks में: टैक्स ${rupees(before.total)} → ${rupees(after.total)}`,
            },
            ref: "APR-1043",
          });
        }}
      >
        {t("Switch on in SmartPerks (mock)", "SmartPerks में चालू करें (नमूना)")}
      </button>
    </div>
  );
}
