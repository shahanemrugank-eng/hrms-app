import "server-only";

import { PDFDocument, rgb, StandardFonts, type PDFFont } from "pdf-lib";

// The standard PDF fonts cover Latin-1 only: anything else (₹, Devanagari) becomes "?" rather than failing.
const latin1 = (s: string) => s.replace(/₹/g, "Rs. ").replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    const indent = para.match(/^\s*/)?.[0] ?? "";
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push("");
      continue;
    }
    let line = indent;
    for (const w of words) {
      const next = line.trim() ? `${line} ${w}` : `${line}${w}`;
      if (font.widthOfTextAtSize(next, size) > width && line.trim()) {
        out.push(line);
        line = `${indent}${w}`;
      } else {
        line = next;
      }
    }
    out.push(line);
  }
  return out;
}

/** A plain A4 letter: the rendered template text, wrapped, over as many pages as it needs. */
export async function renderLetterPdf(title: string, body: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(latin1(title));
  pdf.setCreator("HRMS");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const size = 10.5;
  const lineHeight = 15;
  const margin = 56;
  const [w, h] = [595, 842];

  let page = pdf.addPage([w, h]);
  let y = h - margin;
  page.drawText(latin1(title), { x: margin, y, size: 14, font: bold });
  y -= 30;
  for (const line of wrap(latin1(body), font, size, w - margin * 2)) {
    if (y < margin) {
      page = pdf.addPage([w, h]);
      y = h - margin;
    }
    if (line) page.drawText(line, { x: margin, y, size, font, color: rgb(0, 0, 0) });
    y -= lineHeight;
  }
  return pdf.save();
}
