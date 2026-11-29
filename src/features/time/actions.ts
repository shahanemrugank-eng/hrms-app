"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { errorHint, fail, ForbiddenError, friendlyError, ok, type ActionResult } from "@/lib/action";
import { requireCapability } from "@/lib/auth/require";
import { getSession } from "@/lib/auth/session";
import { formatDate } from "@/lib/dates";
import { notify } from "@/lib/notify";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

import { firstIssue } from "../auth/schemas";

/** Time is the user's own: the database (RLS + guards) enforces every rule; this just checks membership. */
async function member(companyId: string) {
  const session = await getSession();
  const membership = session?.companies.find((c) => c.companyId === companyId && c.status === "active");
  if (!session || !membership) throw new ForbiddenError();
  return { session, membership, supabase: await createClient() };
}

async function userOfMembership(id: string | null) {
  if (!id) return null;
  const { data } = await createAdminClient().from("memberships").select("user_id").eq("id", id).single();
  return data?.user_id ?? null;
}

async function userOfEmployee(id: string) {
  const { data } = await createAdminClient().from("employees").select("membership_id").eq("id", id).single();
  return userOfMembership(data?.membership_id ?? null);
}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const cellSchema = z
  .object({
    task_id: z.uuid().optional(),
    category_id: z.uuid().optional(),
    work_date: isoDate,
    minutes: z.number().int().min(0).max(1440),
    note: z.string().max(500).optional(),
  })
  .refine((c) => !!c.task_id !== !!c.category_id, "Each cell needs a task or a category");

/** Save changed cells of a week in one transaction (all or nothing). */
export async function saveWeek(
  companyId: string,
  weekStart: string,
  cells: unknown,
): Promise<ActionResult<{ timesheetId: string }>> {
  const parsed = z.array(cellSchema).max(500).safeParse(cells);
  if (!parsed.success || !isoDate.safeParse(weekStart).success) return fail("Some cells are not valid.");
  try {
    const { supabase } = await member(companyId);
    const { data: timesheetId, error } = await supabase.rpc("my_timesheet", {
      p_company: companyId,
      p_week_start: weekStart,
    });
    if (error) return fail(friendlyError(error));
    if (parsed.data.length) {
      const { error: saveError } = await supabase.rpc("save_time_cells", {
        p_timesheet: timesheetId,
        p_cells: parsed.data,
      });
      if (saveError) return fail(friendlyError(saveError), errorHint(saveError));
    }
    revalidatePath("/time");
    return ok({ timesheetId }, "Saved");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function submitWeek(companyId: string, timesheetId: string): Promise<ActionResult> {
  try {
    const { supabase, session } = await member(companyId);
    const { error } = await supabase.rpc("submit_timesheet", { p_timesheet: timesheetId });
    if (error) return fail(friendlyError(error), errorHint(error));
    const { data: sheet } = await supabase
      .from("timesheets")
      .select("approver_id, week_start")
      .eq("id", timesheetId)
      .single();
    const approver = await userOfMembership(sheet?.approver_id ?? null);
    if (approver && sheet) {
      await notify({
        companyId,
        userIds: [approver],
        type: "time.submitted",
        title: `${session.fullName || session.email} submitted the week of ${formatDate(sheet.week_start)}`,
        link: "/approvals",
      });
    }
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/time");
  return ok(undefined, "Week submitted");
}

export async function withdrawWeek(companyId: string, timesheetId: string): Promise<ActionResult> {
  try {
    const { supabase } = await member(companyId);
    const { error } = await supabase.rpc("withdraw_timesheet", { p_timesheet: timesheetId });
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/time");
  return ok(undefined, "Week withdrawn; you can edit it again");
}

export async function decideTimesheet(
  companyId: string,
  timesheetId: string,
  approve: boolean,
  note: string,
): Promise<ActionResult> {
  try {
    const { supabase } = await member(companyId);
    const { error } = await supabase.rpc("decide_timesheet", {
      p_timesheet: timesheetId,
      p_approve: approve,
      p_note: note.trim() || undefined,
    });
    if (error) return fail(friendlyError(error));
    const { data: sheet } = await supabase
      .from("timesheets")
      .select("employee_id, week_start")
      .eq("id", timesheetId)
      .single();
    if (sheet) {
      const user = await userOfEmployee(sheet.employee_id);
      if (user) {
        await notify({
          companyId,
          userIds: [user],
          type: approve ? "time.approved" : "time.returned",
          title: `Your week of ${formatDate(sheet.week_start)} was ${approve ? "approved" : "returned"}`,
          link: `/time?week=${sheet.week_start}`,
        });
      }
    }
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/approvals");
  return ok(undefined, approve ? "Week approved" : "Week returned");
}

export async function requestCorrection(companyId: string, weekStart: string, reason: string): Promise<ActionResult> {
  const r = z.string().trim().min(5, "Say what needs correcting (at least 5 characters)").max(1000).safeParse(reason);
  if (!r.success) return fail(firstIssue(r.error));
  try {
    const { supabase } = await member(companyId);
    const { error } = await supabase.rpc("request_time_correction", {
      p_company: companyId,
      p_week_start: weekStart,
      p_reason: r.data,
    });
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/time");
  return ok(undefined, "Correction requested");
}

export async function decideCorrection(
  companyId: string,
  requestId: string,
  approve: boolean,
  note: string,
): Promise<ActionResult> {
  try {
    const { supabase } = await member(companyId);
    const { error } = await supabase.rpc("decide_time_correction", {
      p_request: requestId,
      p_approve: approve,
      p_note: note.trim() || undefined,
    });
    if (error) return fail(friendlyError(error));
    const { data: req } = await supabase
      .from("correction_requests")
      .select("employee_id, week_start")
      .eq("id", requestId)
      .single();
    if (req) {
      const user = await userOfEmployee(req.employee_id);
      if (user) {
        await notify({
          companyId,
          userIds: [user],
          type: approve ? "time.correction_approved" : "time.correction_rejected",
          title: approve
            ? `You can now correct the week of ${formatDate(req.week_start)}`
            : `Your correction for the week of ${formatDate(req.week_start)} was declined`,
          link: `/time?week=${req.week_start}`,
        });
      }
    }
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/approvals");
  return ok(undefined, approve ? "Correction approved" : "Correction declined");
}

// Timer ---------------------------------------------------------------------------------------------

/** key: "task:<uuid>" or "cat:<uuid>" */
export async function startTimer(companyId: string, key: string): Promise<ActionResult> {
  const m = key.match(/^(task|cat):([0-9a-f-]{36})$/);
  if (!m) return fail("Choose what you are working on.");
  try {
    const { supabase } = await member(companyId);
    const { error } = await supabase.rpc("start_timer", {
      p_company: companyId,
      p_task: m[1] === "task" ? m[2] : undefined,
      p_category: m[1] === "cat" ? m[2] : undefined,
    });
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/", "layout");
  return ok(undefined, "Timer started");
}

export async function previewTimer(companyId: string): Promise<ActionResult<{ work_date: string; minutes: number }[]>> {
  try {
    const { supabase } = await member(companyId);
    const { data, error } = await supabase.rpc("timer_preview", { p_company: companyId });
    if (error) return fail(friendlyError(error));
    return ok(data ?? []);
  } catch (error) {
    return fail(friendlyError(error));
  }
}

/** Stop and log. Over 12 hours, the database asks for review (code "timer_review"): pass the reviewed segments. */
export async function stopTimer(
  companyId: string,
  segments?: { work_date: string; minutes: number }[],
): Promise<ActionResult<number>> {
  try {
    const { supabase } = await member(companyId);
    const { data, error } = await supabase.rpc("stop_timer", {
      p_company: companyId,
      p_segments: segments ?? undefined,
    });
    if (error) return fail(friendlyError(error), errorHint(error));
    revalidatePath("/", "layout");
    return ok(data ?? 0, `Logged ${Math.floor((data ?? 0) / 60)}:${String((data ?? 0) % 60).padStart(2, "0")}`);
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function discardTimer(companyId: string): Promise<ActionResult> {
  try {
    const { supabase } = await member(companyId);
    const { error } = await supabase.rpc("discard_timer", { p_company: companyId });
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/", "layout");
  return ok(undefined, "Timer discarded");
}

// Absences (admins) -------------------------------------------------------------------------------

const absenceSchema = z.object({
  companyId: z.uuid(),
  employeeId: z.uuid(),
  date: isoDate,
  fraction: z.enum(["1", "0.5"]),
  reason: z.string().trim().min(3, "Give a reason").max(500),
});

export async function confirmAbsence(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = absenceSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  try {
    const { supabase } = await requireCapability(v.companyId, "time.absences");
    const { error } = await supabase.rpc("confirm_absence", {
      p_employee: v.employeeId,
      p_date: v.date,
      p_fraction: Number(v.fraction),
      p_reason: v.reason,
    });
    if (error) return fail(friendlyError(error));
    const user = await userOfEmployee(v.employeeId);
    if (user) {
      await notify({
        companyId: v.companyId,
        userIds: [user],
        type: "time.absence_confirmed",
        title: `An absence was recorded for ${formatDate(v.date)}`,
        link: "/time/absences",
      });
    }
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/time/team");
  return ok(undefined, "Absence confirmed");
}

export async function revokeAbsence(companyId: string, absenceId: string, reason: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireCapability(companyId, "time.absences");
    const { error } = await supabase.rpc("revoke_absence", { p_absence: absenceId, p_reason: reason });
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/time/team");
  return ok(undefined, "Absence revoked");
}

// Categories (admins) -----------------------------------------------------------------------------

export async function saveCategory(
  companyId: string,
  id: string | null,
  name: string,
  active: boolean,
): Promise<ActionResult> {
  const n = z.string().trim().min(1, "Enter a name").max(60).safeParse(name);
  if (!n.success) return fail(firstIssue(n.error));
  try {
    const { supabase } = await requireCapability(companyId, "time.categories");
    const { error } = id
      ? await supabase.from("time_categories").update({ name: n.data, active }).eq("id", id).eq("company_id", companyId)
      : await supabase.from("time_categories").insert({ company_id: companyId, name: n.data });
    if (error) return fail(error.code === "23505" ? "That category exists." : friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/time-categories");
  return ok(undefined, "Saved");
}
