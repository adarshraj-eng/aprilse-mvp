import type { FoundBucket } from "@/lib/found";
import { rupees } from "@/lib/format";
import type { Lang } from "@/lib/personas";
import { Icon } from "./Icon";
import { pick } from "./ui";

/** Buckets made from allowances on the payslip that SmartPerks has no category for. Shown on Home and in Save. */
export function FoundBuckets({ found, hasTax, lang }: { found: FoundBucket[]; hasTax: boolean; lang: Lang }) {
  const t = pick(lang);
  if (!found.length) return null;
  return (
    <div className="found">
      <p className="found-title">{t("More buckets, made from your payslip", "और बकेट, आपकी स्लिप से बनीं")}</p>
      <ul className="fy-grid">
        {found.map((b) => (
          <li key={b.key} className="fy-tile">
            <span className="fy-tile-top">
              <Icon name="save" size={20} />
              {b.isNew && <span className="found-new">{t("New", "नई")}</span>}
            </span>
            {/* A new bucket keeps the payslip's own words in every language. */}
            <b translate={b.isNew ? "no" : undefined}>{b.label[lang]}</b>
            <span className="fy-amount">{rupees(b.monthly)}</span>
            <span className="muted small">{t("On payslip", "स्लिप पर")}</span>
          </li>
        ))}
      </ul>
      <p className="muted small">
        {hasTax
          ? t("Taxed as salary for now, so no saving is counted. Ask HR if bills can make any of these tax-free.", "अभी इन पर सैलरी की तरह टैक्स लगता है, इसलिए कोई बचत नहीं गिनी गई। HR से पूछें कि क्या बिल देने पर इनमें से कुछ टैक्स-फ़्री हो सकता है।")
          : t("Your tax is ₹0, so these cost you no tax.", "आपका टैक्स ₹0 है, इसलिए इन पर कोई टैक्स नहीं लगता।")}
      </p>
    </div>
  );
}
