"use client";
import { useMemo, useState } from "react";
import { rupees } from "@/lib/format";
import {
  NO_FILTERS,
  filterCount,
  groupByPerson,
  initials,
  matches,
  monthRange,
  parseQuery,
  passes,
  type Entry,
  type Filters,
} from "@/lib/library";
import { PayslipError, monthOrder, type PayslipRead } from "@/lib/payslip";
import type { Lang } from "@/lib/personas";
import { Icon } from "./Icon";
import { Notice, pick } from "./ui";

const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const TAX = {
  green: { en: "All good", hi: "सब ठीक" },
  amber: { en: "Money to save", hi: "पैसा बचेगा" },
  red: { en: "Check tax cut", hi: "टैक्स जाँचें" },
} as const;

const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

/**
 * Every uploaded payslip, one group per person. Tick payslips (or a whole person) to view or delete;
 * the rest stay here for later. Search and filters run on the device.
 */
export function Library({
  lang,
  entries,
  selected,
  setSelected,
  notes,
  onDismissNotes,
  undoCount,
  onUndo,
  onView,
  onDelete,
  onAdd,
  onStartOver,
  onBack,
}: {
  lang: Lang;
  entries: Entry[];
  selected: string[];
  setSelected: (update: string[] | ((cur: string[]) => string[])) => void;
  notes: string[];
  onDismissNotes: () => void;
  undoCount: number;
  onUndo: () => void;
  onView: (ids: string[]) => void;
  onDelete: (ids: string[]) => void;
  onAdd: (slips: PayslipRead[], notes: string[]) => void;
  onStartOver: () => void;
  /** Back to the payslips being viewed, if any. */
  onBack?: { label: string; go: () => void };
}) {
  const t = pick(lang);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [adding, setAdding] = useState<{ en: string; hi: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const q = useMemo(() => parseQuery(query), [query]);
  const narrowing = query.trim() !== "" || filterCount(filters) > 0;
  const visible = useMemo(() => entries.filter((e) => matches(e.slip, q) && passes(e, filters)), [entries, q, filters]);
  const groups = useMemo(() => groupByPerson(visible), [visible]);
  const people = useMemo(() => groupByPerson(entries), [entries]);
  const years = useMemo(
    () => [...new Set(entries.map((e) => monthOrder(e.slip.month)).filter((o): o is number => o !== null).map((o) => Math.floor(o / 12)))].sort(),
    [entries],
  );
  const months = useMemo(
    () => [...new Set(entries.map((e) => monthOrder(e.slip.month)).filter((o): o is number => o !== null).map((o) => o % 12))].sort((a, b) => a - b),
    [entries],
  );

  const sel = new Set(selected);
  const visibleIds = visible.map((e) => e.id);
  const allVisible = visibleIds.length > 0 && visibleIds.every((id) => sel.has(id));
  const setMany = (ids: string[], on: boolean) =>
    setSelected((cur) => (on ? [...new Set([...cur, ...ids])] : cur.filter((id) => !ids.includes(id))));
  // Open by default when there are only a few people, or while searching or filtering.
  const isOpen = (key: string) => open[key] ?? (narrowing || groups.length <= 3);

  const addFiles = async (list: FileList | null) => {
    const files = [...(list ?? [])].slice(0, 24);
    if (!files.length || adding) return;
    setError(null);
    setAdding({ en: "Reading…", hi: "पढ़ रहे हैं…" });
    try {
      const { readFiles } = await import("@/lib/read-file");
      const r = await readFiles(files, setAdding);
      onAdd(r.slips, r.notes);
    } catch (e) {
      setError(e instanceof PayslipError ? e.message : t("These files couldn't be read.", "ये फ़ाइलें पढ़ी नहीं जा सकीं।"));
    } finally {
      setAdding(null);
    }
  };

  return (
    <div className="stack library">
      <div className="row-main" style={{ alignItems: "flex-start" }}>
        <div>
          <h1 className="greeting">{t("Your payslips", "आपकी सैलरी स्लिप")}</h1>
          <p className="muted small">
            {t(
              `${entries.length} payslip${entries.length === 1 ? "" : "s"} · ${people.length} ${people.length === 1 ? "person" : "people"}`,
              `${entries.length} स्लिप · ${people.length} लोग`,
            )}
          </p>
        </div>
        <label className="ghost small-button add-files">
          <input type="file" multiple className="visually-hidden" disabled={adding !== null} onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
          <Icon name="upload" size={18} />
          {adding ? adding[lang] : t("Add files", "फ़ाइलें जोड़ें")}
        </label>
      </div>

      {onBack && (
        <button type="button" className="back-button" onClick={onBack.go}>
          <Icon name="back" />
          {t(`Back to ${onBack.label}`, `${onBack.label} पर वापस`)}
        </button>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notes.length > 0 && (
        <Notice colour="amber" title={t("Some files couldn't be fully read", "कुछ फ़ाइलें पूरी नहीं पढ़ी जा सकीं")}>
          {notes.join(" ")}{" "}
          <button type="button" className="link-button" onClick={onDismissNotes}>
            {t("OK", "ठीक है")}
          </button>
        </Notice>
      )}
      {undoCount > 0 && (
        <div className="undo-bar" role="status">
          <span>{t(`Deleted ${undoCount} payslip${undoCount === 1 ? "" : "s"}.`, `${undoCount} स्लिप हटाई गईं।`)}</span>
          <button type="button" className="link-button" onClick={onUndo}>
            {t("Undo", "वापस लाएँ")}
          </button>
        </div>
      )}

      <div className="search-row">
        <label className="search">
          <Icon name="search" size={18} />
          <span className="visually-hidden">{t("Search payslips", "स्लिप खोजें")}</span>
          <input
            type="search"
            value={query}
            placeholder={t("Search by month, year or name", "महीना, साल या नाम से खोजें")}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <button type="button" className="ghost small-button" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>
          <Icon name="filter" size={18} />
          {t("Filter", "फ़िल्टर")}
          {filterCount(filters) > 0 && <span className="tag">{filterCount(filters)}</span>}
        </button>
      </div>

      {showFilters && (
        <section className="card filters" aria-label={t("Filters", "फ़िल्टर")}>
          <p className="eyebrow">{t("Person", "व्यक्ति")}</p>
          <div className="chip-row">
            {people.map((p) => (
              <button
                key={p.key}
                type="button"
                className="fchip"
                aria-pressed={filters.people.includes(p.key)}
                onClick={() => setFilters((f) => ({ ...f, people: toggle(f.people, p.key) }))}
              >
                {p.name || t("Name not shown", "नाम नहीं")} <span className="muted">{p.entries.length}</span>
              </button>
            ))}
          </div>
          <p className="eyebrow">{t("Year", "साल")}</p>
          <div className="chip-row">
            {years.map((y) => (
              <button key={y} type="button" className="fchip" aria-pressed={filters.years.includes(y)} onClick={() => setFilters((f) => ({ ...f, years: toggle(f.years, y) }))}>
                {y}
              </button>
            ))}
          </div>
          <p className="eyebrow">{t("Month", "महीना")}</p>
          <div className="chip-row">
            {months.map((m) => (
              <button key={m} type="button" className="fchip" aria-pressed={filters.months.includes(m)} onClick={() => setFilters((f) => ({ ...f, months: toggle(f.months, m) }))}>
                {MONTHS_EN[m]}
              </button>
            ))}
          </div>
          <p className="eyebrow">{t("Read by", "किसने पढ़ा")}</p>
          <div className="chip-row">
            {(["all", "device", "ai"] as const).map((s) => (
              <button key={s} type="button" className="fchip" aria-pressed={filters.source === s} onClick={() => setFilters((f) => ({ ...f, source: s }))}>
                {s === "all" ? t("All", "सभी") : s === "device" ? t("Phone", "फ़ोन") : "AI"}
              </button>
            ))}
          </div>
          <p className="eyebrow">{t("Tax check", "टैक्स जाँच")}</p>
          <div className="chip-row">
            {(["all", "green", "amber", "red"] as const).map((c) => (
              <button key={c} type="button" className="fchip" aria-pressed={filters.tax === c} onClick={() => setFilters((f) => ({ ...f, tax: c }))}>
                {c === "all" ? t("All", "सभी") : TAX[c][lang]}
              </button>
            ))}
          </div>
          {filterCount(filters) > 0 && (
            <button type="button" className="link-button" onClick={() => setFilters(NO_FILTERS)}>
              {t("Clear filters", "फ़िल्टर हटाएँ")}
            </button>
          )}
        </section>
      )}

      {selected.length > 0 && (
        <div className="delete-bar" role="region" aria-label={t("Selected payslips", "चुनी गई स्लिप")}>
          <span>
            <b>{t(`${selected.length} selected`, `${selected.length} चुनी गईं`)}</b>{" "}
            <button type="button" className="link-button" onClick={() => setSelected([])}>
              {t("Clear", "हटाएँ")}
            </button>
          </span>
          <button type="button" className="danger small-button" onClick={() => onDelete(selected)}>
            <Icon name="trash" size={18} />
            {t(`Delete ${selected.length}`, `${selected.length} हटाएँ`)}
          </button>
        </div>
      )}

      <div className="row-main list-tools">
        <label className="checkline">
          <input type="checkbox" checked={allVisible} disabled={!visible.length} onChange={(e) => setMany(visibleIds, e.target.checked)} />
          {narrowing
            ? t(`Select all ${visible.length} shown`, `दिख रही सभी ${visible.length} चुनें`)
            : t("Select all", "सभी चुनें")}
        </label>
        {narrowing && (
          <span className="muted small" role="status">
            {t(`${visible.length} match · ${groups.length} ${groups.length === 1 ? "person" : "people"}`, `${visible.length} मिलीं · ${groups.length} लोग`)}
          </span>
        )}
      </div>

      {!visible.length && (
        <p className="muted">
          {t(`No payslips match${query ? ` "${query}"` : ""}.`, `कोई स्लिप नहीं मिली${query ? ` "${query}"` : ""}।`)}{" "}
          <button type="button" className="link-button" onClick={() => { setQuery(""); setFilters(NO_FILTERS); }}>
            {t("Show all", "सभी दिखाएँ")}
          </button>
        </p>
      )}

      {groups.map((g) => {
        const ids = g.entries.map((e) => e.id);
        const all = ids.every((id) => sel.has(id));
        const some = ids.some((id) => sel.has(id));
        const range = monthRange(g.entries);
        return (
          <section key={g.key} className="person" aria-label={g.name || t("Name not shown", "नाम नहीं")}>
            <div className="person-head">
              <input
                type="checkbox"
                aria-label={t(`Select all of ${g.name || "this person"}'s payslips`, `${g.name} की सभी स्लिप चुनें`)}
                checked={all}
                ref={(el) => {
                  if (el) el.indeterminate = some && !all;
                }}
                onChange={(e) => setMany(ids, e.target.checked)}
              />
              <span className="avatar small" aria-hidden="true">
                {initials(g.name)}
              </span>
              <button type="button" className="person-toggle" aria-expanded={isOpen(g.key)} onClick={() => setOpen((o) => ({ ...o, [g.key]: !(o[g.key] ?? (narrowing || groups.length <= 3)) }))}>
                <span>
                  <b>{g.name || t("Name not shown", "नाम नहीं")}</b> · {g.entries.length} {t(g.entries.length === 1 ? "payslip" : "payslips", "स्लिप")}
                </span>
                <span className="muted small">{[g.designation, range].filter(Boolean).join(" · ")}</span>
              </button>
              <button
                type="button"
                className="icon-button expand"
                aria-expanded={isOpen(g.key)}
                aria-label={
                  isOpen(g.key)
                    ? t(`Hide ${g.name || "this person"}'s payslips`, `${g.name} की स्लिप छिपाएँ`)
                    : t(`Show ${g.name || "this person"}'s payslips`, `${g.name} की स्लिप दिखाएँ`)
                }
                onClick={() => setOpen((o) => ({ ...o, [g.key]: !(o[g.key] ?? (narrowing || groups.length <= 3)) }))}
              >
                <Icon name={isOpen(g.key) ? "minus" : "plus"} size={20} />
              </button>
            </div>
            {isOpen(g.key) && (
              <ul className="slip-list">
                {g.entries.map((e) => (
                  <li key={e.id} className={`slip-row${sel.has(e.id) ? " on" : ""}`}>
                    <label className="slip-pick">
                      <input type="checkbox" checked={sel.has(e.id)} onChange={(ev) => setMany([e.id], ev.target.checked)} />
                      <span>
                        <span className="slip-month">
                          {e.slip.month ?? t("Month not shown", "महीना नहीं")}
                          {e.slip.source === "ai" && <span className="tag tag-ai">AI</span>}
                        </span>
                        <span className="muted small">
                          {[e.slip.file, t(`Take-home ${rupees(e.slip.net)}`, `हाथ में ${rupees(e.slip.net)}`), t(`Tax ${rupees(e.slip.tds)}`, `टैक्स ${rupees(e.slip.tds)}`)]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                    </label>
                    <span className={`status-dot status-${e.colour}`} title={TAX[e.colour][lang]}>
                      <span className="visually-hidden">{TAX[e.colour][lang]}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}

      <div className="select-bar" aria-live="polite">
        {selected.length ? (
          <>
            <span>
              <b>{t(`${selected.length} selected`, `${selected.length} चुनी गईं`)}</b>
            </span>
            <button type="button" className="primary small-button" onClick={() => onView(selected)}>
              {t(`View ${selected.length}`, `${selected.length} देखें`)}
              <Icon name="next" size={18} />
            </button>
          </>
        ) : (
          <span className="muted small">{t("Tick the payslips you want to see, then tap View.", "जो स्लिप देखनी हैं उन्हें चुनें, फिर देखें दबाएँ।")}</span>
        )}
      </div>

      <button type="button" className="link-button" onClick={onStartOver}>
        {t("Start over with new files", "नई फ़ाइलों से फिर शुरू करें")}
      </button>
    </div>
  );
}

