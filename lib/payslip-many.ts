// One file, many payslips: splits pages (and pages holding several payslips) into one payslip each,
// reads them with the rules reader, and says which parts need the AI.
import { PayslipError, isDoubtful, itemsToText, monthOrder, readPayslip, splitSlips, type PayslipRead, type TextItem } from "./payslip";

export type ManyRead = {
  slips: PayslipRead[];
  /** Parts the rules reader couldn't follow, as plain text, for the AI to read. */
  forAi: { label: string; text: string; page: number }[];
  /** Payslips that were read but don't add up (a missing tax line, say), with their text, for a second look by the AI. */
  doubtful: { slip: PayslipRead; label: string; text: string }[];
};

/**
 * Reads every page. A part that can't be read alone (a second page, a footer) is first tried
 * together with the part before it; only if that fails too does it go to the AI.
 */
export function readPages(pages: TextItem[][], label = (n: number) => `page ${n}`): ManyRead {
  const parts: { items: TextItem[]; page: number }[] = [];
  pages.forEach((items, p) => {
    const hasText = items.some((i) => i.str.trim());
    if (hasText) for (const seg of splitSlips(items)) parts.push({ items: seg, page: p + 1 });
  });

  const read: { slip: PayslipRead; items: TextItem[]; page: number }[] = [];
  const failed: { items: TextItem[]; page: number }[] = [];
  for (const part of parts) {
    try {
      read.push({ slip: readPayslip(part.items), items: part.items, page: part.page });
    } catch (e) {
      if (!(e instanceof PayslipError)) throw e;
      const prev = read[read.length - 1];
      if (prev) {
        // Stack the part under the previous one and try the two together.
        const lowest = Math.min(...prev.items.map((i) => i.y));
        const top = Math.max(...part.items.map((i) => i.y));
        const joined = [...prev.items, ...part.items.map((i) => ({ ...i, y: i.y - top + lowest - 40 }))];
        try {
          const slip = readPayslip(joined);
          // Only keep the join if it found more than the first part alone.
          if (slip.earnings.length + slip.deductions.length >= prev.slip.earnings.length + prev.slip.deductions.length) {
            read[read.length - 1] = { slip, items: joined, page: prev.page };
            continue;
          }
        } catch {
          // fall through to the AI
        }
      }
      if (part.items.filter((i) => i.str.trim()).length >= 6) failed.push(part);
    }
  }

  const done = read.map((r) => ({ ...r, slip: { ...r.slip, source: "device" as const } }));
  const slips = sortSlips(done.map((r) => r.slip));
  return {
    slips,
    forAi: failed.map((f) => ({ label: label(f.page), text: itemsToText(f.items), page: f.page })),
    doubtful: done
      .filter((r) => slips.includes(r.slip) && isDoubtful(r.slip))
      .map((r) => ({ slip: r.slip, label: label(r.page), text: itemsToText(r.items) })),
  };
}

/** Latest month first; the same month twice keeps the fuller one. Slips without a month go last. */
export function sortSlips(slips: PayslipRead[]): PayslipRead[] {
  const byMonth = new Map<string, PayslipRead>();
  const noMonth: PayslipRead[] = [];
  for (const s of slips) {
    if (!s.month || monthOrder(s.month) === null) {
      noMonth.push(s);
      continue;
    }
    // The same month for the same person is one payslip; different people's payslips stay apart.
    const key = `${s.month}|${(s.name ?? "").toLowerCase().replace(/\s+/g, " ").trim()}`;
    const had = byMonth.get(key);
    if (!had || s.earnings.length + s.deductions.length > had.earnings.length + had.deductions.length) byMonth.set(key, s);
  }
  return [...[...byMonth.values()].sort((a, b) => monthOrder(b.month)! - monthOrder(a.month)!), ...noMonth];
}
