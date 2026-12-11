"use client";
import { useCallback, useMemo, useState } from "react";
import { rupees } from "@/lib/format";
import { FD_RATE, fdPath, forYou, taxWith, type SaveKey } from "@/lib/foryou";
import type { Screen } from "@/lib/payday";
import type { Lang, Persona } from "@/lib/personas";
import { Icon, type IconName } from "./Icon";
import { useCountUp } from "./motion";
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

/** The savings ring: grey at the full amount, filling as the person picks each benefit. */
function Ring({ share, children, label }: { share: number; children: React.ReactNode; label: string }) {
  const pct = Math.max(0, Math.min(1, share));
  return (
    <div className="fy-ring-wrap" role="img" aria-label={label}>
      <svg className="fy-ring" viewBox="0 0 42 42" aria-hidden="true">
        <circle cx="21" cy="21" r="16" fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="5" />
        <circle
          className="fy-ring-fill"
          cx="21"
          cy="21"
          r="16"
          fill="none"
          stroke="var(--lime)"
          strokeWidth="5"
          pathLength={100}
          strokeDasharray={`${pct * 100} 100`}
          strokeLinecap="round"
          transform="rotate(-90 21 21)"
          opacity={pct > 0 ? 1 : 0}
        />
      </svg>
      <div className="fy-ring-center">{children}</div>
    </div>
  );
}

/**
 * For you: the first screen after the hook. SalarySe's products matched to the payslip: one SmartPerks
 * card per benefit, then SalarySe FDs to grow what that saves, then the Level UP card. The person picks
 * benefits; the ring, the tax bars and the FD chart follow every pick. Numbers come from the tax engine.
 */
export function ForYou({ persona, lang, go }: { persona: Persona; lang: Lang; go: (s: Screen) => void }) {
  const t = pick(lang);
  const f = useMemo(() => forYou(persona), [persona]);
  const [asked, setAsked] = useState<string[]>([]);
  const [opened, setOpened] = useState<string[]>([]);
  const [picked, setPicked] = useState<SaveKey[]>([]);
  const ask = (key: string) => setAsked((a) => (a.includes(key) ? a : [...a, key]));
  const open = (key: string) => setOpened((o) => (o.includes(key) ? o : [...o, key]));
  const cards = f.hasTax ? f.save : f.save.filter((c) => c.key === "device");
  const pickable = cards.filter((c) => c.monthly);
  const toggle = (key: SaveKey) => setPicked((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key]));
  const w = useMemo(() => taxWith(persona, f, picked), [persona, f, picked]);
  const counted = cards.length;
  const share = f.monthly ? w.monthly / f.monthly : 0;
  const fmt = useCallback((n: number) => rupees(Math.round(n)), []);
  const pickedRef = useCountUp(w.monthly, fmt);
  const savedRef = useCountUp(w.savedYear, fmt);
  // FD: what the picked benefits save each month, or ₹1,000 as an example before any pick.
  const fdMonthly = w.savedMonth || (f.fd.monthly ? 0 : 1_000);
  const path = fdPath(fdMonthly || 1_000);
  const fdEnd = path[11];
  const fdTop = fdPath(Math.max(f.fd.monthly, 1_000))[11];
  const raise = f.at.from;
  const demo = t("In the SalarySe app (demo)", "SalarySe ऐप में (डेमो)");
  const allPicked = pickable.length > 0 && pickable.every((c) => picked.includes(c.key));

  return (
    <div className="stack foryou">
      <section className={`card fy-hero${picked.length ? " has-picks" : ""}`} aria-labelledby="fy-title">
        <div className="fy-hero-main">
          {f.hasTax && (
            <Ring share={share} label={t(`${Math.round(share * 100)}% of ${rupees(f.monthly)} a month picked`, `${rupees(f.monthly)} महीने में से ${Math.round(share * 100)}% चुना`)}>
              <b>{Math.round(share * 100)}%</b>
              <span>{t("Picked", "चुना")}</span>
            </Ring>
          )}
          <div className="fy-hero-text">
            <p className="eyebrow">{t(`For you · ${persona.month}`, `आपके लिए · ${persona.month}`)}</p>
            {f.hasTax ? (
              <>
                <h1 id="fy-title" className="fy-headline">
                  <span className={`fy-picked${picked.length ? " lime" : ""}`} ref={pickedRef}>
                    {rupees(w.monthly)}
                  </span>
                  <span className="fy-total">
                    {" "}
                    {t(`of ${rupees(f.monthly)}/month`, `/ ${rupees(f.monthly)} महीना`)}
                  </span>
                </h1>
                <p className="muted small">
                  {picked.length === 0
                    ? t(`Tap a benefit below to add it. ${counted} benefits found${raise ? `, for your raise from ${raise}` : ""}.`, `नीचे कोई फ़ायदा चुनें। ${counted} फ़ायदे मिले${raise ? `, ${raise} की बढ़ोतरी के लिए` : ""}।`)
                    : t(`Tax-free a month${raise ? ` from ${raise}` : ""} with ${picked.length} of ${pickable.length} benefits`, `हर महीने टैक्स-फ़्री${raise ? `, ${raise} से` : ""}, ${pickable.length} में से ${picked.length} फ़ायदों के साथ`)}
                </p>
                <div className="button-row">
                  <button type="button" className="ghost small-button" onClick={() => setPicked(allPicked ? [] : pickable.map((c) => c.key))}>
                    <Icon name={allPicked ? "minus" : "plus"} size={16} />
                    {allPicked ? t("Clear all", "सब हटाएँ") : t("Add all", "सब जोड़ें")}
                  </button>
                </div>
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
          <div className="fy-taxbars" role="img" aria-label={t(`Tax a year: ${rupees(f.taxNow)} now, ${rupees(w.taxAfter)} with what you picked`, `साल का टैक्स: अभी ${rupees(f.taxNow)}, आपके चुने फ़ायदों से ${rupees(w.taxAfter)}`)}>
            <div className="fy-taxbars-head">
              <p className="muted small">{raise ? t("Tax a year after your raise", "बढ़ोतरी के बाद साल का टैक्स") : t("Tax this year", "इस साल का टैक्स")}</p>
              <p className="fy-saved">
                {t("You save ", "आपकी बचत ")}
                <b className="lime" ref={savedRef}>
                  {rupees(w.savedYear)}
                </b>
                {t("/yr", "/साल")}
              </p>
            </div>
            <div className="fy-taxrow">
              <span className="muted small">{t("Now", "अभी")}</span>
              <span className="fy-taxbar-track">
                <span className="fy-taxbar now" />
              </span>
              <b>{rupees(f.taxNow)}</b>
            </div>
            <div className="fy-taxrow">
              <span className="muted small">{t("After", "बाद में")}</span>
              <span className="fy-taxbar-track">
                <span className="fy-taxbar after" style={{ width: `${Math.max(1.5, (w.taxAfter / Math.max(1, f.taxNow)) * 100)}%` }} />
              </span>
              <b className={picked.length ? "lime" : undefined}>{rupees(w.taxAfter)}</b>
            </div>
          </div>
        )}
      </section>

      <section aria-labelledby="fy-save">
        <h2 id="fy-save" className="fy-section">
          <Icon name="check" size={18} /> {t("Save · SmartPerks", "बचत · SmartPerks")}
        </h2>
        <ul className="fy-grid">
          {cards.map((c) => {
            const done = asked.includes(c.key);
            const can = Boolean(c.monthly) && f.hasTax;
            const on = picked.includes(c.key);
            return (
              <li
                key={c.key}
                className={`fy-card${c.onSlip ? " on" : ""}${can ? " pickable" : ""}${on ? " picked" : ""}`}
                onClick={can ? (e) => { if (!(e.target as HTMLElement).closest("button")) toggle(c.key); } : undefined}
              >
                <div className="fy-card-top">
                  <span className={`fy-icon${c.onSlip ? "" : " amber"}`}>
                    <Icon name={ICON[c.key]} size={20} />
                  </span>
                  {can ? (
                    <button type="button" className={`fy-pick${on ? " on" : ""}`} aria-pressed={on} onClick={() => toggle(c.key)} aria-label={on ? t(`Remove ${c.title.en}`, `${c.title.hi} हटाएँ`) : t(`Add ${c.title.en}`, `${c.title.hi} जोड़ें`)}>
                      <Icon name={on ? "check" : "plus"} size={16} />
                      {on ? t("Added", "जुड़ा") : t("Add", "जोड़ें")}
                    </button>
                  ) : (
                    <span className={`fy-status${c.onSlip ? " on" : ""}`}>{c.onSlip ? t("On payslip", "स्लिप पर") : t("Ask HR", "HR से पूछें")}</span>
                  )}
                </div>
                <p className="fy-card-title">{c.title[lang]}</p>
                <p className="fy-amount">{c.monthly ? rupees(c.monthly) : t("Up to 40%", "40% तक")}</p>
                <span className="fy-mini" aria-hidden="true">
                  <i style={{ width: `${Math.max(3, Math.min(1, c.share) * 100)}%` }} className={c.onSlip ? undefined : "amber"} />
                </span>
                <p className="muted fy-from">
                  {c.onSlip ? t("On payslip · ", "स्लिप पर · ") : can ? t("Ask HR · ", "HR से पूछें · ") : ""}
                  {c.from[lang]}
                  {c.note && ` · ${c.note[lang]}`}
                </p>
                {c.onSlip ? (
                  <button type="button" className="fy-btn primary" onClick={() => go("save")}>
                    {t("Switch on", "चालू करें")}
                  </button>
                ) : c.key === "nps" ? (
                  <button type="button" className="fy-btn ghost" onClick={() => go("save")}>
                    {t("See the trade-off", "फ़ायदा-नुकसान देखें")}
                  </button>
                ) : (
                  <button type="button" className="fy-btn ghost" aria-pressed={done} onClick={() => ask(c.key)}>
                    {done ? t("HR asked (demo)", "HR से पूछा (डेमो)") : t("Ask HR to add", "HR से जुड़वाएँ")}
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
            <Icon name="plan" size={18} /> {t("Grow · SalarySe FDs", "बढ़ाएँ · SalarySe FD")}
          </h2>
          <div className="fy-card">
            <div className="fy-card-top">
              <span className="fy-icon blue">
                <Icon name="bank" size={20} />
              </span>
              <span className="fy-amount blue">{t(`${(FD_RATE * 100).toFixed(2)}% a year`, `${(FD_RATE * 100).toFixed(2)}% सालाना`)}</span>
            </div>
            <div className="fy-fd-chart" role="img" aria-label={t(`${rupees(fdMonthly || 1_000)} a month grows to about ${rupees(fdEnd)} in a year`, `हर महीने ${rupees(fdMonthly || 1_000)} साल में लगभग ${rupees(fdEnd)} बनते हैं`)}>
              {path.map((v, i) => (
                <span key={i} className="fy-fd-col" style={{ height: `${Math.max(4, (v / Math.max(1, fdTop)) * 100)}%` }} />
              ))}
            </div>
            <div className="fy-fd-legend small">
              <span className="muted">{t("Month 1", "महीना 1")}</span>
              <b className="blue-text">{rupees(fdEnd)}</b>
              <span className="muted">{t("Month 12", "महीना 12")}</span>
            </div>
            <p className="muted fy-from">
              {w.savedMonth
                ? t(`The ${rupees(w.savedMonth)} a month you stop paying in tax → about ${rupees(fdEnd)} in a year`, `टैक्स के बचे ${rupees(w.savedMonth)} हर महीने → साल में लगभग ${rupees(fdEnd)}`)
                : f.fd.monthly
                  ? t("Pick benefits above to see what the tax you save grows to.", "ऊपर फ़ायदे चुनें और देखें कि बचा टैक्स कितना बढ़ता है।")
                  : t(`From ₹1,000 · ₹1,000 a month → about ${rupees(fdEnd)} in a year`, `₹1,000 से · हर महीने ₹1,000 → साल में लगभग ${rupees(fdEnd)}`)}
            </p>
            <button type="button" className="fy-btn ghost" onClick={() => open("fd")}>
              {opened.includes("fd") ? demo : t("See FDs", "FD देखें")}
            </button>
          </div>
        </section>

        {f.card.fits && (
          <section aria-labelledby="fy-reward">
            <h2 id="fy-reward" className="fy-section">
              <Icon name="card" size={18} /> {t("Reward · Level UP card", "रिवॉर्ड · Level UP कार्ड")}
            </h2>
            <div className="fy-card">
              <div className="fy-card-top">
                <span className="fy-icon blue">
                  <Icon name="gift" size={20} />
                </span>
                <span className="fy-amount blue">37.5%</span>
              </div>
              <div className="fy-rates" aria-hidden="true">
                <span className="muted">{t("Salary day", "सैलरी वाला दिन")}</span>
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
                  `Rewards on SalarySe UPI, where SmartPerks spends already happen · ₹500 + GST fee, waived above ₹2L a year (${rupees(f.card.waiverMonthly)}/month, ${Math.round(f.card.shareOfTakeHome * 100)}% of your take-home)`,
                  `SalarySe UPI पर रिवॉर्ड, जहाँ SmartPerks खर्च पहले से होते हैं · ₹500 + GST फ़ीस, साल में ₹2L से ऊपर खर्च पर माफ़ (${rupees(f.card.waiverMonthly)}/महीना, आपकी टेक-होम का ${Math.round(f.card.shareOfTakeHome * 100)}%)`,
                )}
              </p>
              <button type="button" className="fy-btn ghost" onClick={() => open("card")}>
                {opened.includes("card") ? demo : t("Check eligibility", "पात्रता देखें")}
              </button>
            </div>
          </section>
        )}
      </div>

      <button type="button" className="primary wide" onClick={() => go("home")}>
        {t("Next: Your pay at a glance", "आगे: आपकी सैलरी एक नज़र में")}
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
