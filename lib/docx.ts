// Word (.docx) payslips, read on the device. Mammoth turns the file into simple HTML; each table row
// becomes a row of cells and each paragraph a line, laid out like PDF text for the same reader.
import type { TextItem } from "./payslip";

export async function docxToItems(data: ArrayBuffer): Promise<TextItem[]> {
  const mod = await import("mammoth");
  const mammoth = (mod as unknown as { default?: typeof mod }).default ?? mod;
  // The browser build reads an ArrayBuffer; Node (tests) reads a Buffer.
  const input = typeof Buffer !== "undefined" ? { arrayBuffer: data, buffer: Buffer.from(data) } : { arrayBuffer: data };
  const { value: html } = await mammoth.convertToHtml(input as { arrayBuffer: ArrayBuffer });
  return htmlToItems(html);
}

const decode = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

/** Table rows (the innermost ones, if tables are nested) and paragraphs, in document order. */
export function htmlToItems(html: string): TextItem[] {
  const rows = [...html.matchAll(/<tr\b[^>]*>(?:(?!<tr\b)[\s\S])*?<\/tr>/g)];
  const inRow = (i: number) => rows.some((r) => i >= r.index! && i < r.index! + r[0].length);
  const paras = [...html.matchAll(/<(p|h[1-6])\b[^>]*>[\s\S]*?<\/\1>/g)].filter((m) => !inRow(m.index!));
  const blocks = [
    ...rows.map((m) => ({ at: m.index!, cells: (m[0].match(/<t[dh]\b[^>]*>[\s\S]*?<\/t[dh]>/g) ?? []).map(decode).filter(Boolean) })),
    ...paras.map((m) => ({ at: m.index!, cells: [decode(m[0])].filter(Boolean) })),
  ].sort((a, b) => a.at - b.at);

  const items: TextItem[] = [];
  let y = 100_000;
  for (const b of blocks) {
    if (!b.cells.length) continue;
    // Cells far apart, so the reader never joins one cell's words with the next cell.
    b.cells.forEach((str, i) => items.push({ str, x: i * 1_000, y, fontSize: 10 }));
    y -= 20;
  }
  return items;
}
