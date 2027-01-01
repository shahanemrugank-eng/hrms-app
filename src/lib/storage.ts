import "server-only";

import { randomUUID } from "node:crypto";

import { ForbiddenError } from "@/lib/action";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Private buckets. There are no storage policies for users at all: every upload and download goes
 * through server code that has first checked access in the database (row-level security), then uses
 * the service role here. Downloads are short-lived signed links.
 */
export const BUCKETS = {
  documents: {
    id: "employee-documents",
    maxBytes: 10 * 1024 * 1024,
    types: ["application/pdf", "image/png", "image/jpeg"],
  },
  // Expense receipts (module 10): the path is kept on the expense line; access follows the line.
  receipts: {
    id: "expense-receipts",
    maxBytes: 10 * 1024 * 1024,
    types: ["application/pdf", "image/png", "image/jpeg"],
  },
  photos: { id: "employee-photos", maxBytes: 2 * 1024 * 1024, types: ["image/png", "image/jpeg", "image/webp"] },
  // Must match task_attachments.content_type in the database.
  tasks: {
    id: "task-attachments",
    maxBytes: 10 * 1024 * 1024,
    types: [
      "application/pdf",
      "image/png",
      "image/jpeg",
      "image/webp",
      "text/plain",
      "text/csv",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ],
  },
} as const;

export type BucketName = keyof typeof BUCKETS;

const ensured = new Set<string>();

async function ensureBucket(name: BucketName) {
  const b = BUCKETS[name];
  if (ensured.has(b.id)) return;
  const storage = createAdminClient().storage;
  const { data } = await storage.getBucket(b.id);
  if (!data) {
    const { error } = await storage.createBucket(b.id, {
      public: false,
      fileSizeLimit: b.maxBytes,
      allowedMimeTypes: [...b.types],
    });
    if (error && !/already exists/i.test(error.message)) throw error;
  }
  ensured.add(b.id);
}

export function checkFile(name: BucketName, file: File): string | null {
  const b = BUCKETS[name];
  if (!file || file.size === 0) return "Choose a file.";
  if (file.size > b.maxBytes) return `The file is too large (max ${Math.round(b.maxBytes / 1024 / 1024)} MB).`;
  if (!(b.types as readonly string[]).includes(file.type)) return "This file type is not allowed.";
  return null;
}

const EXT: Record<string, string> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "text/plain": "txt",
  "text/csv": "csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
};

const ZIP_TYPES = new Set([
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
]);

/**
 * Does the file's content match the type the browser declared? The declared type is chosen by the sender, so a
 * script renamed to .pdf would otherwise be stored (and later served) as a PDF.
 */
export function contentMatchesType(head: Uint8Array, type: string): boolean {
  const starts = (...bytes: number[]) => bytes.every((b, i) => head[i] === b);
  const ascii = (offset: number, text: string) => [...text].every((ch, i) => head[offset + i] === ch.charCodeAt(0));
  switch (type) {
    case "application/pdf":
      return ascii(0, "%PDF-");
    case "image/png":
      return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case "image/jpeg":
      return starts(0xff, 0xd8, 0xff);
    case "image/webp":
      return ascii(0, "RIFF") && ascii(8, "WEBP");
    case "text/plain":
    case "text/csv": {
      // Text: no NUL bytes and not an HTML or SVG document in disguise.
      if (head.includes(0)) return false;
      const start = new TextDecoder().decode(head.subarray(0, 512)).trimStart().toLowerCase();
      return !/^<(!doctype|html|svg|script|\?xml)/.test(start);
    }
    default:
      return ZIP_TYPES.has(type) ? starts(0x50, 0x4b, 0x03, 0x04) : false;
  }
}

/** Upload to `<companyId>/<ownerId>/<random>.<ext>` (owner = employee or task); returns the storage path. */
export async function uploadFile(name: BucketName, companyId: string, employeeId: string, file: File) {
  const problem = checkFile(name, file);
  if (problem) throw new ForbiddenError(problem);
  const head = new Uint8Array(await file.slice(0, 8192).arrayBuffer());
  if (!contentMatchesType(head, file.type)) throw new ForbiddenError("The file's contents do not match its type.");
  await ensureBucket(name);
  const path = `${companyId}/${employeeId}/${randomUUID()}.${EXT[file.type] ?? "bin"}`;
  const { error } = await createAdminClient()
    .storage.from(BUCKETS[name].id)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return path;
}

export async function signedUrl(name: BucketName, path: string, seconds = 60): Promise<string | null> {
  const { data } = await createAdminClient().storage.from(BUCKETS[name].id).createSignedUrl(path, seconds);
  return data?.signedUrl ?? null;
}

export async function signedUrls(name: BucketName, paths: string[], seconds = 3600): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!paths.length) return out;
  const { data } = await createAdminClient().storage.from(BUCKETS[name].id).createSignedUrls(paths, seconds);
  for (const item of data ?? []) if (item.path && item.signedUrl) out.set(item.path, item.signedUrl);
  return out;
}

/** Remove files (erasure of optional data). Missing files are ignored. */
export async function removeFiles(name: BucketName, paths: string[]): Promise<void> {
  if (!paths.length) return;
  const { error } = await createAdminClient().storage.from(BUCKETS[name].id).remove(paths);
  if (error && !/not found/i.test(error.message)) throw error;
}
