// Reads any payslip file in the browser: PDF, Word (.docx) or photo, one month or many.
// PDF and Word text is read on the device. Photos, scanned pages, and text the rules can't follow
// are read by AI through /api/read (identity numbers in text are masked first).
import { docxToItems } from "./docx";
import { PayslipError, type PayslipRead, type TextItem } from "./payslip";
import { readPages, sortSlips } from "./payslip-many";

export type Progress = (msg: { en: string; hi: string }) => void;
export type FilesRead = { slips: PayslipRead[]; notes: string[] };

const MAX_FILE = 25 * 1024 * 1024;
/** A whole scanned PDF is sent to the AI in one go if it's this small; bigger ones go page by page. */
const MAX_INLINE = 2_900_000;

type Kind = "pdf" | "docx" | "doc" | "image" | "unknown";

async function kindOf(file: File): Promise<Kind> {
  const name = file.name.toLowerCase();
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  const magic = String.fromCharCode(...head);
  if (magic.startsWith("%PDF") || name.endsWith(".pdf") || file.type === "application/pdf") return "pdf";
  if (name.endsWith(".docx") || file.type.includes("officedocument.wordprocessingml")) return "docx";
  if (name.endsWith(".doc") || file.type === "application/msword") return "doc";
  if (file.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/.test(name)) return "image";
  return "unknown";
}

function toBase64(data: ArrayBuffer | Uint8Array): string {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function aiRead(body: { kind: "file"; mimeType: string; data: string } | { kind: "text"; text: string }): Promise<PayslipRead[]> {
  const res = await fetch("/api/read", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = (await res.json().catch(() => ({}))) as { slips?: PayslipRead[]; error?: string };
  if (!res.ok || !j.slips) throw new PayslipError(j.error ?? "The AI couldn't read this file just now. Try again in a minute.");
  return j.slips;
}

/** Shrinks a photo to at most 2000 px as a JPG, so it uploads fast and stays under the size limit. */
async function photoForAi(file: File): Promise<{ mimeType: string; data: string }> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    if (!blob) throw new Error("no blob");
    return { mimeType: "image/jpeg", data: toBase64(await blob.arrayBuffer()) };
  } catch {
    // Some formats (HEIC from iPhones) can't be drawn in every browser; the AI reads them as they are.
    const heic = /\.(heic|heif)$/i.test(file.name) || /heic|heif/.test(file.type);
    if (heic && file.size <= MAX_INLINE) return { mimeType: file.type || "image/heic", data: toBase64(await file.arrayBuffer()) };
    throw new PayslipError("This photo couldn't be opened. Take a screenshot of it, or save it as a JPG, and upload that.");
  }
}

async function readPdf(file: File, progress: Progress, notes: string[]): Promise<PayslipRead[]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { extractTextItems, renderPageAsImage } = await import("unpdf");
  let pages: Awaited<ReturnType<typeof extractTextItems>>;
  try {
    pages = await extractTextItems(bytes.slice());
  } catch (e) {
    if (/password/i.test(`${(e as { name?: string })?.name} ${e}`))
      throw new PayslipError("This PDF is locked with a password. Open it, save or print it as a new PDF without the password, and upload that.");
    throw new PayslipError("This PDF couldn't be opened. Try downloading it again.");
  }
  const items: TextItem[][] = pages.items.map((page) =>
    page.map((i) => ({ str: i.str, x: i.x, y: i.y, fontSize: i.fontSize, width: i.width })),
  );
  const hasText = (p: TextItem[]) => p.map((i) => i.str).join("").replace(/\s/g, "").length >= 20;
  const scanned = items.map((p, i) => (hasText(p) ? 0 : i + 1)).filter(Boolean);
  const many = readPages(items.map((p) => (hasText(p) ? p : [])));
  const slips = [...many.slips];

  for (const part of many.forAi) {
    progress({ en: `AI is reading ${part.label}…`, hi: `AI ${part.label} पढ़ रहा है…` });
    try {
      slips.push(...(await aiRead({ kind: "text", text: part.text })));
    } catch (e) {
      notes.push(`${file.name}, ${part.label}: ${(e as Error).message}`);
    }
  }

  if (scanned.length) {
    try {
      if (scanned.length === items.length && bytes.length <= MAX_INLINE) {
        progress({ en: "AI is reading the scanned PDF…", hi: "AI स्कैन की गई PDF पढ़ रहा है…" });
        slips.push(...(await aiRead({ kind: "file", mimeType: "application/pdf", data: toBase64(bytes) })));
      } else {
        for (const [k, page] of scanned.entries()) {
          progress({ en: `AI is reading scanned page ${k + 1} of ${scanned.length}…`, hi: `AI स्कैन पेज ${k + 1}/${scanned.length} पढ़ रहा है…` });
          const jpg = await renderPageAsImage(bytes.slice(), page, { width: 1600, format: "jpeg", quality: 0.82 });
          slips.push(...(await aiRead({ kind: "file", mimeType: "image/jpeg", data: toBase64(jpg as Uint8Array) })));
        }
      }
    } catch (e) {
      notes.push(`${file.name}, scanned pages: ${(e as Error).message}`);
    }
  }
  return slips;
}

async function readDocx(file: File, progress: Progress, notes: string[]): Promise<PayslipRead[]> {
  let items: TextItem[];
  try {
    items = await docxToItems(await file.arrayBuffer());
  } catch {
    throw new PayslipError("This Word file couldn't be opened. Save it again as .docx or PDF and upload that.");
  }
  const many = readPages([items], () => "the Word file");
  const slips = [...many.slips];
  for (const part of many.forAi) {
    progress({ en: "AI is reading the Word file…", hi: "AI Word फ़ाइल पढ़ रहा है…" });
    try {
      slips.push(...(await aiRead({ kind: "text", text: part.text })));
    } catch (e) {
      notes.push(`${file.name}: ${(e as Error).message}`);
    }
  }
  return slips;
}

/** Reads every file, in order, and returns all the payslips found, latest month first. */
export async function readFiles(files: File[], progress: Progress): Promise<FilesRead> {
  const slips: PayslipRead[] = [];
  const notes: string[] = [];
  for (const [n, file] of files.entries()) {
    const which = files.length > 1 ? ` (${n + 1}/${files.length})` : "";
    progress({ en: `Reading ${file.name}${which}…`, hi: `${file.name} पढ़ रहे हैं${which}…` });
    if (file.size > MAX_FILE) {
      notes.push(`${file.name}: over 25 MB. Upload a smaller file.`);
      continue;
    }
    try {
      const kind = await kindOf(file);
      const found: PayslipRead[] = [];
      if (kind === "pdf") found.push(...(await readPdf(file, progress, notes)));
      else if (kind === "docx") found.push(...(await readDocx(file, progress, notes)));
      else if (kind === "image") {
        progress({ en: `AI is reading the photo${which}…`, hi: `AI फ़ोटो पढ़ रहा है${which}…` });
        found.push(...(await aiRead({ kind: "file", ...(await photoForAi(file)) })));
      }
      // Each payslip remembers its file, so the library can say where it came from.
      slips.push(...found.map((s) => ({ ...s, file: file.name.slice(0, 80) })));
      if (kind === "doc")
        notes.push(`${file.name}: old Word files (.doc) can't be read. Save it as .docx or PDF and upload that.`);
      else if (kind === "unknown") notes.push(`${file.name}: upload a PDF, a Word file (.docx) or a photo of your payslip.`);
    } catch (e) {
      notes.push(`${file.name}: ${e instanceof PayslipError ? e.message : "it couldn't be read."}`);
    }
  }
  const sorted = sortSlips(slips);
  if (!sorted.length) throw new PayslipError(notes.length ? notes.join(" ") : "No payslip was found in this file.");
  return { slips: sorted, notes };
}
