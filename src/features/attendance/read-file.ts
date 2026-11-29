import "server-only";

import { createHash } from "node:crypto";

import { readSheet } from "read-excel-file/node";

import { parseCsv } from "@/lib/csv";

import type { Cell } from "./parse";

export const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** Rows of the first sheet of a .csv or .xlsx file, plus its SHA-256 (to spot a re-upload). */
export async function readImportFile(
  file: File,
  type: "csv" | "xlsx",
): Promise<{ rows: Cell[][]; hash: string; name: string }> {
  if (!file || file.size === 0) throw new Error("Choose a file.");
  if (file.size > MAX_FILE_BYTES) throw new Error("The file is larger than 5 MB.");
  const name = file.name.slice(0, 255);
  const ext = name.toLowerCase().split(".").pop();
  if (ext !== type) throw new Error(`This template reads .${type} files.`);
  const bytes = Buffer.from(await file.arrayBuffer());
  const hash = createHash("sha256").update(bytes).digest("hex");

  if (type === "csv") {
    const text = bytes.toString("utf8");
    if (text.includes("\u0000")) throw new Error("This does not look like a CSV file.");
    return { rows: parseCsv(text, { keepBlank: true }), hash, name };
  }
  // .xlsx is a zip: "PK" first.
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error("This does not look like an Excel (.xlsx) file.");
  try {
    return { rows: (await readSheet(bytes)) as Cell[][], hash, name };
  } catch {
    throw new Error("The Excel file could not be read. Save it again as .xlsx and retry.");
  }
}
