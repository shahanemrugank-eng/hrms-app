"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { fail, friendlyError, ok, type ActionResult } from "@/lib/action";
import { requireCapability } from "@/lib/auth/require";

import { firstIssue } from "../auth/schemas";

/**
 * Weekly offs from the form: for each weekday, "work", "all" or a list of Saturdays/Sundays… of the
 * month ("1,3"). Stored as {"0": "all", "6": [2, 4]}.
 */
/** Not exported: an exported function in a "use server" file becomes a public endpoint. */
async function parseWeeklyOffs(form: FormData): Promise<Record<string, "all" | number[]>> {
  const offs: Record<string, "all" | number[]> = {};
  for (let d = 0; d < 7; d++) {
    const mode = String(form.get(`day_${d}`) ?? "work");
    if (mode === "all") offs[String(d)] = "all";
    if (mode === "some") {
      const weeks = form
        .getAll(`weeks_${d}`)
        .map(Number)
        .filter((n) => n >= 1 && n <= 5);
      if (weeks.length) offs[String(d)] = [...new Set(weeks)].sort();
    }
  }
  return offs;
}

const weekSchema = z.object({
  companyId: z.uuid(),
  id: z.union([z.uuid(), z.literal("")]).optional(),
  name: z.string().trim().min(1, "Enter a name").max(80),
  hours_per_day: z.coerce.number().gt(0, "Hours must be more than 0").max(24, "At most 24 hours"),
});

export async function saveWorkWeek(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = weekSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  const weekly_offs = await parseWeeklyOffs(form);
  if (Object.keys(weekly_offs).length === 7 && Object.values(weekly_offs).every((x) => x === "all")) {
    return fail("At least one day must be a working day.");
  }
  try {
    const { supabase } = await requireCapability(v.companyId, "calendar.manage");
    const row = { name: v.name, hours_per_day: v.hours_per_day, weekly_offs };
    const { error } = v.id
      ? await supabase.from("work_weeks").update(row).eq("id", v.id).eq("company_id", v.companyId)
      : await supabase.from("work_weeks").insert({ company_id: v.companyId, ...row });
    if (error) return fail(error.code === "23505" ? "A work week with that name exists." : friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/work-weeks");
  return ok(undefined, "Work week saved");
}

export async function setDefaultWorkWeek(companyId: string, id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireCapability(companyId, "calendar.manage");
    const { error } = await supabase.rpc("set_default_work_week", { p_work_week_id: id });
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/work-weeks");
  return ok(undefined, "Default work week changed");
}

export async function deleteWorkWeek(companyId: string, id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireCapability(companyId, "calendar.manage");
    const { error } = await supabase.from("work_weeks").delete().eq("id", id).eq("company_id", companyId);
    if (error)
      return fail(error.code === "23503" ? "Some people use this work week. Move them first." : friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/work-weeks");
  return ok(undefined, "Work week removed");
}

const holidaySchema = z.object({
  companyId: z.uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date"),
  name: z.string().trim().min(1, "Enter a name").max(120),
  state: z.union([
    z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/, "Use a two-letter state code, e.g. MH"),
    z.literal(""),
  ]),
});

export async function addHoliday(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = holidaySchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  try {
    const { supabase } = await requireCapability(v.companyId, "calendar.manage");
    const { error } = await supabase
      .from("holidays")
      .insert({ company_id: v.companyId, date: v.date, name: v.name, state: v.state || null });
    if (error) return fail(error.code === "23505" ? "There is already a holiday on that date." : friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/holidays");
  return ok(undefined, "Holiday added");
}

export async function deleteHoliday(companyId: string, id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireCapability(companyId, "calendar.manage");
    const { error } = await supabase.from("holidays").delete().eq("id", id).eq("company_id", companyId);
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/holidays");
  return ok(undefined, "Holiday removed");
}
