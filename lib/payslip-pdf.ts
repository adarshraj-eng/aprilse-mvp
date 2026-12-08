// Reads a payslip PDF in the browser (or in tests). The file never leaves the device:
// only the pay numbers the reader picks out are used by the rest of the app.
import { PayslipError, readPayslip, type PayslipRead, type TextItem } from "./payslip";

export async function readPayslipPdf(data: Uint8Array): Promise<PayslipRead> {
  const { extractTextItems } = await import("unpdf");
  let pages: Awaited<ReturnType<typeof extractTextItems>>;
  try {
    pages = await extractTextItems(data);
  } catch (e) {
    const name = (e as { name?: string })?.name ?? "";
    if (/password/i.test(name) || /password/i.test(String(e)))
      throw new PayslipError(
        "This PDF is locked with a password. Open it, save or print it as a new PDF without the password, and upload that.",
      );
    throw new PayslipError("We couldn't open this file. Please upload the payslip as a PDF.");
  }
  // Pages are stacked top to bottom so rows from different pages never mix.
  const items: TextItem[] = pages.items.flatMap((page, p) =>
    page.map((i) => ({ str: i.str, x: i.x, y: i.y - p * 10_000, fontSize: i.fontSize, width: i.width })),
  );
  return readPayslip(items);
}

/** Each page's text separately, for files that hold several payslips. */
export async function pdfPages(data: Uint8Array): Promise<TextItem[][]> {
  const { extractTextItems } = await import("unpdf");
  const pages = await extractTextItems(data);
  return pages.items.map((page) => page.map((i) => ({ str: i.str, x: i.x, y: i.y, fontSize: i.fontSize, width: i.width })));
}
