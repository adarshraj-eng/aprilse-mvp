"use client";
import { useState } from "react";
import { DEMO_PAYMENTS, leftIn, pay, type Bucket, type BucketPlan, type Spent } from "@/lib/buckets";
import { rupees } from "@/lib/format";
import type { Lang } from "@/lib/personas";
import { Notice, pick } from "./ui";

type Words = { en: string; hi: string };
type HasBuckets = Exclude<BucketPlan, { kind: "none" }>;
export type SoFar = { months: number; amount: number } | null;

const daysLeft = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate();
};

function whereFrom(plan: HasBuckets, month: string, lang: Lang): string {
  const t = pick(lang);
  if (plan.kind === "slip") return t(`From your ${month} payslip`, `आपकी ${month} की स्लिप से`);
  if (plan.kind === "raise") return t(`Planned for your raise, from ${plan.from}`, `आपकी बढ़ोतरी के लिए, ${plan.from} से`);
  return t("Suggested from your special allowance", "आपके विशेष भत्ते से सुझाई गई");
}

function taxLine(plan: HasBuckets, lang: Lang): string {
  const t = pick(lang);
  return t(
    `Used fully, tax goes from ${rupees(plan.taxBefore)} to ${rupees(plan.taxAfter)} a year.`,
    `पूरा इस्तेमाल करने पर साल का टैक्स ${rupees(plan.taxBefore)} से ${rupees(plan.taxAfter)} हो जाता है।`,
  );
}

function soFarLine(soFar: SoFar, lang: Lang): string | null {
  if (!soFar) return null;
  return pick(lang)(
    `${soFar.months} payslips uploaded: ${rupees(soFar.amount)} of fuel and phone allowance was taxed as salary.`,
    `${soFar.months} स्लिप अपलोड हुईं: ${rupees(soFar.amount)} ईंधन और फ़ोन भत्ते पर सैलरी की तरह टैक्स लगा।`,
  );
}

function Bar({ b, spent, lang, compact }: { b: Bucket; spent?: number; lang: Lang; compact?: boolean }) {
  const t = pick(lang);
  const label = b.label[lang];
  if (spent === undefined)
    return (
      <div className="bucket">
        <div className="bucket-head">
          <span>{label}</span>
          <span className="muted">{t(`${rupees(b.monthly)} a month`, `हर महीने ${rupees(b.monthly)}`)}</span>
        </div>
      </div>
    );
  const over = spent - b.monthly;
  const status =
    over > 0
      ? t(`${rupees(over)} over the limit`, `सीमा से ${rupees(over)} ऊपर`)
      : compact
        ? t(`${rupees(b.monthly - spent)} of ${rupees(b.monthly)} left`, `${rupees(b.monthly)} में से ${rupees(b.monthly - spent)} बचे`)
        : t(`${rupees(spent)} spent · ${rupees(b.monthly - spent)} left of ${rupees(b.monthly)}`, `${rupees(spent)} खर्च · ${rupees(b.monthly)} में से ${rupees(b.monthly - spent)} बचे`);
  return (
    <div className="bucket">
      <div className="bucket-head">
        <span>{label}</span>
        <span className={over > 0 ? "over" : "muted"}>{status}</span>
      </div>
      <div
        className="bucket-bar"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={b.monthly}
        aria-valuenow={Math.min(spent, b.monthly)}
        aria-valuetext={status}
      >
        <span style={{ width: `${Math.min(100, (spent / b.monthly) * 100)}%` }} data-over={over > 0 || undefined} />
      </div>
    </div>
  );
}

/** Home: what's left to spend tax-free this month, made from the payslip. Nothing when there's nothing to save. */
export function BucketsCard({
  plan,
  spent,
  month,
  soFar,
  lang,
  onOpen,
}: {
  plan: BucketPlan;
  spent: Spent;
  month: string;
  soFar: SoFar;
  lang: Lang;
  onOpen: () => void;
}) {
  const t = pick(lang);
  if (plan.kind === "none") return null;
  const live = plan.kind !== "raise";
  const left = leftIn(plan.buckets, spent).total;
  return (
    <section className="card buckets-card" aria-labelledby="buckets-card-title">
      <div>
        <h2 id="buckets-card-title" className="section-title">
          {t("Allowance buckets", "भत्ता बकेट")}
        </h2>
        <p className="muted small">{whereFrom(plan, month, lang)}</p>
      </div>
      {live ? (
        <p className="buckets-left">
          <span className="lime">{rupees(left)}</span> <span className="muted small">{t("left to spend tax-free this month", "इस महीने टैक्स-फ़्री खर्च के लिए बचे")}</span>
        </p>
      ) : (
        <p className="small">
          {t(`${rupees(plan.monthly)} a month in buckets after your raise.`, `बढ़ोतरी के बाद हर महीने ${rupees(plan.monthly)} बकेट में।`)}
        </p>
      )}
      <div className="bucket-grid">
        {plan.buckets.map((b) => (
          <Bar key={b.key} b={b} spent={live ? (spent[b.key] ?? 0) : undefined} lang={lang} compact />
        ))}
      </div>
      <p className="muted small">
        {[soFarLine(soFar, lang), taxLine(plan, lang)].filter(Boolean).join(" ")}
      </p>
      <button type="button" className="link-button" onClick={onOpen}>
        {t("See buckets", "बकेट देखें")}
      </button>
    </section>
  );
}

/** Save tax: the buckets in full, with the nudge you'd get when you pay (demo spends). */
export function Buckets({
  plan,
  spent,
  month,
  soFar,
  oldRegime = false,
  lang,
  onSpent,
}: {
  plan: BucketPlan;
  spent: Spent;
  month: string;
  soFar: SoFar;
  oldRegime?: boolean;
  lang: Lang;
  onSpent: (s: Spent) => void;
}) {
  const t = pick(lang);
  const [nudge, setNudge] = useState<{ tone: "ok" | "over" | "none"; title: Words; body: Words } | null>(null);

  if (plan.kind === "none")
    return (
      <section id="buckets" className="card" aria-labelledby="buckets-title">
        <h2 id="buckets-title" className="section-title">
          {t("Allowance buckets", "भत्ता बकेट")}
        </h2>
        <p className="muted small">
          {plan.why === "zero-tax"
            ? t("None needed: your tax is already ₹0, so spending through SmartPerks wouldn't save you anything.", "ज़रूरत नहीं: आपका टैक्स पहले से ₹0 है, इसलिए SmartPerks से खर्च करने पर कुछ नहीं बचेगा।")
            : t("Your payslip has no allowance that could move to SmartPerks. HR can tell you if your pay can be restructured.", "आपकी स्लिप में ऐसा कोई भत्ता नहीं जो SmartPerks में जा सके। HR बता सकता है कि सैलरी का ढाँचा बदल सकता है या नहीं।")}
        </p>
      </section>
    );

  const live = plan.kind !== "raise";
  const left = leftIn(plan.buckets, spent).total;
  const days = daysLeft();
  return (
    <section id="buckets" className="card stack" aria-labelledby="buckets-title">
      <div>
        <h2 id="buckets-title" className="section-title">
          {t("Allowance buckets", "भत्ता बकेट")}
        </h2>
        <p className="muted small">
          {whereFrom(plan, month, lang)} · {t("Phase 2 · demo: spends are made up until SalarySe's payment data is connected", "Phase 2 · नमूना: SalarySe का भुगतान डेटा जुड़ने तक खर्च बनावटी हैं")}
        </p>
      </div>

      <div className="bucket-grid">
        {plan.buckets.map((b) => (
          <Bar key={b.key} b={b} spent={live ? (spent[b.key] ?? 0) : undefined} lang={lang} />
        ))}
      </div>
      <p className="small">
        {taxLine(plan, lang)}
        {oldRegime && t(" Your slip says old regime, so the real saving may differ.", " आपकी स्लिप पुरानी व्यवस्था बताती है, इसलिए असली बचत अलग हो सकती है।")}
      </p>
      {plan.kind === "suggested" && (
        <p className="muted small">
          {t(
            "Your employer's SmartPerks plan sets the real limits. This split is AprilSe's suggestion: phone and internet first, then fuel and travel, the rest meals.",
            "असली सीमा कंपनी का SmartPerks प्लान तय करता है। यह बँटवारा AprilSe का सुझाव है: पहले फ़ोन और इंटरनेट, फिर ईंधन और सफ़र, बाकी खाना।",
          )}
        </p>
      )}
      {soFar && <p className="muted small">{soFarLine(soFar, lang)}</p>}

      {live ? (
        <>
          <p className="eyebrow spaced">{t("Try a payment: See the nudge you'd get", "भुगतान आज़माएँ: देखें आपको क्या सूचना मिलेगी")}</p>
          <div className="chips">
            {DEMO_PAYMENTS.map((p) => (
              <button
                key={p.shop}
                type="button"
                className="chip"
                onClick={() => {
                  const r = pay(plan.buckets, spent, p);
                  setNudge(r);
                  onSpent(r.spent);
                }}
              >
                {t(`Pay ${rupees(p.amount)} · ${p.shop}`, `${rupees(p.amount)} दें · ${p.shop}`)}
              </button>
            ))}
          </div>
          <div aria-live="polite">
            {nudge && (
              <Notice colour={nudge.tone === "ok" ? "green" : nudge.tone === "over" ? "red" : "amber"} title={nudge.title[lang]}>
                {nudge.body[lang]}
              </Notice>
            )}
          </div>
          <p className="small buckets-remind">
            {left > 0
              ? t(
                  `${days} days to go: ${rupees(left)} of tax-free allowance is left. Unspent, that part of your pay is taxed as usual.`,
                  `${days} दिन बाकी: ${rupees(left)} टैक्स-फ़्री भत्ता बचा है। खर्च न हुआ तो सैलरी के उस हिस्से पर हमेशा की तरह टैक्स लगेगा।`,
                )
              : t("All of this month's tax-free allowance is used.", "इस महीने का पूरा टैक्स-फ़्री भत्ता इस्तेमाल हो गया।")}
          </p>
        </>
      ) : (
        <p className="muted small">
          {t("Spends and reminders start when the raise does.", "खर्च और रिमाइंडर बढ़ोतरी शुरू होने पर शुरू होंगे।")}
        </p>
      )}
    </section>
  );
}
