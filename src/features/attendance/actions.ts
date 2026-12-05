"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { ForbiddenError, fail, friendlyError, ok, type ActionResult } from "@/lib/action";
import { audit } from "@/lib/audit";
import { requireCapability } from "@/lib/auth/require";
import { getSession } from "@/lib/auth/session";
import { toCsv } from "@/lib/csv";
import type { Json } from "@/lib/database.types";
import { formatDate, formatDateTime } from "@/lib/dates";
import { notify } from "@/lib/notify";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

import { firstIssue } from "../auth/schemas";
import { newDeviceSecret } from "./device-secret";
import { DATE_FORMATS, dedupe, mappingSchema, parsePunchTable, type Mapping } from "./parse";
import { readImportFile } from "./read-file";

const uuid = z.uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a time like 09:30");
const formObject = (form: FormData) =>
  Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;

async function adminUsers(companyId: string) {
  const { data } = await createAdminClient()
    .from("memberships")
    .select("user_id")
    .eq("company_id", companyId)
    .eq("role", "admin")
    .eq("status", "active");
  return (data ?? []).map((m) => m.user_id);
}

async function userOfEmployee(id: string) {
  const { data } = await createAdminClient().from("employees").select("memberships(user_id)").eq("id", id).single();
  return data?.memberships?.user_id ?? null;
}

// Settings --------------------------------------------------------------------------------------

const settingsSchema = z
  .object({
    companyId: uuid,
    attendance_mode: z.enum(["timesheet_only", "punches"]),
    day_start_time: hhmm,
    full_day_minutes: z.coerce.number().int().min(60, "At least 1 hour").max(1440),
    half_day_minutes: z.coerce.number().int().min(30, "At least 30 minutes").max(1440),
    grace_minutes: z.coerce.number().int().min(0).max(240, "At most 4 hours"),
  })
  .refine((v) => v.half_day_minutes < v.full_day_minutes, "A half day must be shorter than a full day");

export async function saveAttendanceSettings(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = settingsSchema.safeParse(formObject(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { companyId, ...values } = parsed.data;
  try {
    const { supabase } = await requireCapability(companyId, "attendance.manage");
    const { error } = await supabase.from("attendance_settings").update(values).eq("company_id", companyId);
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/", "layout");
  return ok(undefined, "Attendance settings saved");
}

// Templates -------------------------------------------------------------------------------------

const list = (v: string | undefined) =>
  (v ?? "")
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);

export async function saveTemplate(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const f = formObject(form);
  const base = z
    .object({
      companyId: uuid,
      id: uuid.optional().or(z.literal("")),
      name: z.string().trim().min(1, "Name the template").max(80),
      file_type: z.enum(["csv", "xlsx"]),
      date_format: z.enum(DATE_FORMATS),
    })
    .safeParse(f);
  if (!base.success) return fail(firstIssue(base.error));
  const blank = (k: string) => (f[k]?.trim() ? f[k].trim() : undefined);
  const mapping = mappingSchema.safeParse(
    f.layout === "day"
      ? { layout: "day", pin: blank("pin"), date: blank("date"), in: blank("in"), out: blank("out") }
      : {
          layout: "punch",
          pin: blank("pin"),
          datetime: blank("datetime"),
          date: blank("date"),
          time: blank("time"),
          direction: blank("direction"),
          in_values: list(f.in_values),
          out_values: list(f.out_values),
        },
  );
  if (!mapping.success) return fail("Fill in the column names the layout needs.");
  if (mapping.data.layout === "punch" && !mapping.data.datetime && !(mapping.data.date && mapping.data.time)) {
    return fail("Give a date-time column, or both a date column and a time column.");
  }
  const { companyId, id, ...rest } = base.data;
  try {
    const { supabase } = await requireCapability(companyId, "attendance.manage");
    const values = { ...rest, column_mapping: mapping.data as unknown as { [key: string]: Json } };
    const { error } = id
      ? await supabase.from("import_templates").update(values).eq("id", id).eq("company_id", companyId)
      : await supabase.from("import_templates").insert({ company_id: companyId, ...values });
    if (error) return fail(error.code === "23505" ? "A template with this name exists." : friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/attendance/import");
  return ok(undefined, "Template saved");
}

// Import ----------------------------------------------------------------------------------------

export interface ImportSummary {
  fileName: string;
  rowsRead: number;
  punches: number;
  added: number;
  duplicate: number;
  failed: number;
  errors: { row: number; error: string }[];
  unknownPins: { pin: string; punches: number }[];
  previousImport: { file_name: string; created_at: string } | null;
}

async function parseUpload(form: FormData) {
  const f = formObject(form);
  const ids = z.object({ companyId: uuid, templateId: uuid, deviceId: uuid.optional().or(z.literal("")) }).safeParse(f);
  if (!ids.success) throw new Error("Choose a template.");
  const { supabase } = await requireCapability(ids.data.companyId, "attendance.manage");
  const { data: tpl } = await supabase
    .from("import_templates")
    .select("id, file_type, column_mapping, date_format")
    .eq("id", ids.data.templateId)
    .eq("company_id", ids.data.companyId)
    .single();
  if (!tpl) throw new Error("Template not found.");
  const file = form.get("file");
  if (!(file instanceof File)) throw new Error("Choose a file.");
  const { rows, hash, name } = await readImportFile(file, tpl.file_type as "csv" | "xlsx");
  const parsed = parsePunchTable(
    rows,
    tpl.column_mapping as unknown as Mapping,
    tpl.date_format as (typeof DATE_FORMATS)[number],
  );
  return { ...ids.data, deviceId: ids.data.deviceId || null, supabase, hash, name, parsed };
}

type DbSummary = {
  added: number;
  duplicate: number;
  failed: number;
  errors: { row: number; error: string }[];
  unknown_pins: { pin: string; punches: number }[];
  previous_import?: { file_name: string; created_at: string } | null;
  import_id?: string;
};

export async function previewImport(form: FormData): Promise<ActionResult<ImportSummary>> {
  try {
    const u = await parseUpload(form);
    const { unique, duplicates } = dedupe(u.parsed.punches);
    const { data, error } = await u.supabase.rpc("preview_punch_import", {
      p_company: u.companyId,
      p_device: u.deviceId as string, // null = no device; the generated type omits null
      p_file_hash: u.hash,
      p_rows: unique as unknown as Json,
    });
    if (error) return fail(friendlyError(error));
    const s = data as unknown as DbSummary;
    return ok({
      fileName: u.name,
      rowsRead: u.parsed.total,
      punches: u.parsed.punches.length,
      added: s.added,
      duplicate: s.duplicate + duplicates,
      failed: s.failed + u.parsed.errors.length,
      errors: [...u.parsed.errors, ...s.errors].sort((a, b) => a.row - b.row).slice(0, 200),
      unknownPins: s.unknown_pins,
      previousImport: s.previous_import ?? null,
    });
  } catch (error) {
    return fail(error instanceof Error && !(error instanceof ForbiddenError) ? error.message : friendlyError(error));
  }
}

export async function commitImport(form: FormData): Promise<ActionResult<ImportSummary>> {
  try {
    const u = await parseUpload(form);
    const { data, error } = await u.supabase.rpc("commit_punch_import", {
      p_company: u.companyId,
      p_device: u.deviceId as string, // null = no device; the generated type omits null
      p_template: u.templateId,
      p_file_name: u.name,
      p_file_hash: u.hash,
      p_rows: u.parsed.punches as unknown as Json,
      p_rows_total: u.parsed.total,
      p_rows_failed: u.parsed.errors.length,
    });
    if (error) return fail(friendlyError(error));
    const s = data as unknown as DbSummary;
    revalidatePath("/attendance", "layout");
    return ok(
      {
        fileName: u.name,
        rowsRead: u.parsed.total,
        punches: u.parsed.punches.length,
        added: s.added,
        duplicate: s.duplicate,
        failed: s.failed + u.parsed.errors.length,
        errors: [...u.parsed.errors, ...s.errors].sort((a, b) => a.row - b.row).slice(0, 200),
        unknownPins: s.unknown_pins,
        previousImport: null,
      },
      `Imported ${s.added} new punch${s.added === 1 ? "" : "es"}`,
    );
  } catch (error) {
    return fail(error instanceof Error && !(error instanceof ForbiddenError) ? error.message : friendlyError(error));
  }
}

// Devices and pins ------------------------------------------------------------------------------

const deviceSchema = z.object({
  companyId: uuid,
  name: z.string().trim().min(1, "Name the device").max(80),
  serial: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9._:-]{3,64}$/, "Serial number: 3-64 letters, digits, dots, dashes or colons"),
  location: z.string().trim().max(120).optional(),
  vendor: z.string().trim().max(60).optional(),
  model: z.string().trim().max(60).optional(),
});

export async function registerDevice(
  _prev: ActionResult<{ secret: string; serial: string }> | null,
  form: FormData,
): Promise<ActionResult<{ secret: string; serial: string }>> {
  const parsed = deviceSchema.safeParse(formObject(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  const { secret, hash } = newDeviceSecret();
  try {
    const { supabase } = await requireCapability(v.companyId, "attendance.manage");
    const { error } = await supabase.rpc("register_device", {
      p_company: v.companyId,
      p_name: v.name,
      p_serial: v.serial,
      p_secret_hash: hash,
      p_location: v.location || undefined,
      p_vendor: v.vendor || undefined,
      p_model: v.model || undefined,
    });
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/attendance/devices");
  return ok({ secret, serial: v.serial }, "Device registered");
}

export async function rotateDeviceSecret(
  companyId: string,
  deviceId: string,
): Promise<ActionResult<{ secret: string }>> {
  const { secret, hash } = newDeviceSecret();
  try {
    const { supabase } = await requireCapability(companyId, "attendance.manage");
    const { error } = await supabase.rpc("rotate_device_secret", { p_device: deviceId, p_secret_hash: hash });
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  return ok({ secret }, "New secret created; the old one no longer works");
}

export async function setDeviceStatus(
  companyId: string,
  deviceId: string,
  status: "active" | "disabled",
): Promise<ActionResult> {
  try {
    const { supabase } = await requireCapability(companyId, "attendance.manage");
    const { error } = await supabase
      .from("attendance_devices")
      .update({ status })
      .eq("id", deviceId)
      .eq("company_id", companyId);
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/attendance/devices");
  return ok(undefined, status === "disabled" ? "Device disabled" : "Device enabled");
}

const mapSchema = z.object({
  companyId: uuid,
  pin: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9._-]{1,32}$/, "Enter the pin as the device shows it"),
  deviceId: uuid.optional().or(z.literal("")),
  employeeId: z.uuid({ message: "Choose a person" }),
  validFrom: isoDate.optional().or(z.literal("")),
});

export async function mapPin(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = mapSchema.safeParse(formObject(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  try {
    const { supabase } = await requireCapability(v.companyId, "attendance.manage");
    const { error } = await supabase.from("device_user_map").insert({
      company_id: v.companyId,
      device_pin: v.pin,
      device_id: v.deviceId || null,
      employee_id: v.employeeId,
      ...(v.validFrom ? { valid_from: v.validFrom } : {}),
    });
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/attendance", "layout");
  return ok(undefined, `Pin ${v.pin} mapped; their days were recalculated`);
}

export async function endMapping(companyId: string, mapId: string, validTo: string): Promise<ActionResult> {
  if (!isoDate.safeParse(validTo).success) return fail("Choose a date.");
  try {
    const { supabase } = await requireCapability(companyId, "attendance.manage");
    const { error } = await supabase
      .from("device_user_map")
      .update({ valid_to: validTo })
      .eq("id", mapId)
      .eq("company_id", companyId);
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/attendance", "layout");
  return ok(undefined, "Mapping ended");
}

// Review and corrections ------------------------------------------------------------------------

const reviewSchema = z.object({
  companyId: uuid,
  dayId: uuid,
  note: z.string().trim().min(3, "Add a short note").max(500),
  absence: z.enum(["", "1", "0.5"]).default(""),
});

export async function reviewDay(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = reviewSchema.safeParse(formObject(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  try {
    const { supabase } = await requireCapability(v.companyId, "attendance.manage");
    const { error } = await supabase.rpc("review_attendance_day", {
      p_day: v.dayId,
      p_note: v.note,
      p_absence: v.absence ? Number(v.absence) : undefined,
    });
    if (error) return fail(friendlyError(error));
    if (v.absence) {
      const { data: day } = await supabase
        .from("attendance_days")
        .select("employee_id, date")
        .eq("id", v.dayId)
        .single();
      const user = day ? await userOfEmployee(day.employee_id) : null;
      if (user && day) {
        await notify({
          companyId: v.companyId,
          userIds: [user],
          type: "time.absence_confirmed",
          title: `An absence was recorded for ${formatDate(day.date)}`,
          link: "/time/absences",
        });
      }
    }
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/attendance", "layout");
  return ok(undefined, v.absence ? "Reviewed; absence confirmed" : "Reviewed");
}

const punchSchema = z.object({
  companyId: uuid,
  employeeId: uuid.optional(),
  date: isoDate,
  time: hhmm,
  direction: z.enum(["in", "out"]),
  reason: z.string().trim().min(5, "Say why (at least 5 characters)").max(500),
});

export async function addManualPunch(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = punchSchema.safeParse(formObject(form));
  if (!parsed.success || !parsed.data.employeeId)
    return fail(parsed.success ? "Choose a person" : firstIssue(parsed.error));
  const v = parsed.data;
  try {
    const { supabase } = await requireCapability(v.companyId, "attendance.manage");
    const { error } = await supabase.rpc("add_manual_punch", {
      p_employee: v.employeeId!,
      p_time: `${v.date}T${v.time}:00`,
      p_direction: v.direction,
      p_reason: v.reason,
    });
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/attendance", "layout");
  return ok(undefined, "Punch added");
}

export async function voidPunch(companyId: string, punchId: string, reason: string): Promise<ActionResult> {
  const r = z.string().trim().min(3, "Give a reason").max(500).safeParse(reason);
  if (!r.success) return fail(firstIssue(r.error));
  try {
    const { supabase } = await requireCapability(companyId, "attendance.manage");
    const { error } = await supabase.rpc("void_punch", { p_punch: punchId, p_reason: r.data });
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/attendance", "layout");
  return ok(undefined, "Punch voided");
}

export async function requestPunch(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = punchSchema.omit({ employeeId: true }).safeParse(formObject(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  try {
    const session = await getSession();
    if (!session?.companies.some((c) => c.companyId === v.companyId && c.status === "active")) {
      throw new ForbiddenError();
    }
    const supabase = await createClient();
    const { error } = await supabase.rpc("request_punch", {
      p_company: v.companyId,
      p_time: `${v.date}T${v.time}:00`,
      p_direction: v.direction,
      p_reason: v.reason,
    });
    if (error) return fail(friendlyError(error));
    await notify({
      companyId: v.companyId,
      userIds: (await adminUsers(v.companyId)).filter((u) => u !== session.userId),
      type: "attendance.punch_requested",
      title: `${session.fullName || session.email} asked for a missed punch on ${formatDate(v.date)}`,
      link: "/attendance/exceptions",
    });
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/attendance");
  return ok(undefined, "Request sent to your admin");
}

export async function decidePunchRequest(
  companyId: string,
  requestId: string,
  approve: boolean,
  note: string,
): Promise<ActionResult> {
  try {
    const { supabase } = await requireCapability(companyId, "attendance.manage");
    const { error } = await supabase.rpc("decide_punch_request", {
      p_request: requestId,
      p_approve: approve,
      p_note: note.trim() || undefined,
    });
    if (error) return fail(friendlyError(error));
    const { data: req } = await supabase
      .from("punch_requests")
      .select("employee_id, punched_at")
      .eq("id", requestId)
      .single();
    const user = req ? await userOfEmployee(req.employee_id) : null;
    if (user && req) {
      await notify({
        companyId,
        userIds: [user],
        type: approve ? "attendance.punch_approved" : "attendance.punch_rejected",
        title: `Your missed punch was ${approve ? "added" : "declined"}`,
        link: "/attendance",
      });
    }
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/attendance", "layout");
  return ok(undefined, approve ? "Punch added" : "Request declined");
}

export async function recalculate(companyId: string, from: string, to: string): Promise<ActionResult<number>> {
  if (!isoDate.safeParse(from).success || !isoDate.safeParse(to).success) return fail("Choose dates.");
  try {
    const { supabase } = await requireCapability(companyId, "attendance.manage");
    const { data, error } = await supabase.rpc("rebuild_attendance", { p_company: companyId, p_from: from, p_to: to });
    if (error) return fail(friendlyError(error));
    revalidatePath("/attendance", "layout");
    return ok(data ?? 0, "Attendance recalculated");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

// Register export -------------------------------------------------------------------------------

const CODES: Record<string, string> = {
  present: "P",
  half_day: "HD",
  short: "S",
  missing_punch: "MP",
  no_punch: "NP",
  leave: "L",
  holiday: "H",
  weekly_off: "WO",
};

/** Monthly register as CSV (every cell neutralised against formula injection). The download is audited. */
export async function exportRegister(
  companyId: string,
  month: string,
  timezone: string,
): Promise<ActionResult<{ csv: string; fileName: string }>> {
  if (!/^\d{4}-\d{2}$/.test(month)) return fail("Choose a month.");
  const from = `${month}-01`;
  const [y, m] = month.split("-").map(Number) as [number, number];
  const to = `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
  try {
    const { supabase } = await requireCapability(companyId, "attendance.manage");
    const [{ data: people }, { data: days }] = await Promise.all([
      supabase.rpc("company_directory", { p_company_id: companyId }),
      supabase
        .from("attendance_days")
        .select("employee_id, date, status, first_in, last_out, worked_minutes")
        .eq("company_id", companyId)
        .gte("date", from)
        .lte("date", to)
        .order("date")
        .limit(20000),
    ]);
    const names = new Map((people ?? []).map((p) => [p.employee_id, [p.code, p.full_name || p.email] as const]));
    const rows: (string | number)[][] = [["Code", "Name", "Date", "Status", "First in", "Last out", "Worked (h:mm)"]];
    for (const d of days ?? []) {
      const [code, name] = names.get(d.employee_id) ?? ["", ""];
      rows.push([
        code,
        name,
        d.date,
        CODES[d.status] ?? d.status,
        d.first_in ? formatDateTime(new Date(d.first_in), timezone) : "",
        d.last_out ? formatDateTime(new Date(d.last_out), timezone) : "",
        `${Math.floor(d.worked_minutes / 60)}:${String(d.worked_minutes % 60).padStart(2, "0")}`,
      ]);
    }
    await audit({
      companyId,
      action: "attendance.register_exported",
      entity: "attendance_days",
      details: { month, rows: rows.length - 1 },
    });
    return ok({ csv: toCsv(rows), fileName: `attendance-${month}.csv` });
  } catch (error) {
    return fail(friendlyError(error));
  }
}
