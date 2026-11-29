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
import { adjustmentSchema, checkbox, leaveRequestSchema, leaveTypeSchema, type LeaveRequestInput } from "./schemas";

/** The signed-in user must be an active member; leave rules themselves are enforced by the database. */
async function memberClient(companyId: string) {
  const session = await getSession();
  const membership = session?.companies.find((c) => c.companyId === companyId && c.status === "active");
  if (!session || !membership) throw new ForbiddenError();
  return { session, membership, supabase: await createClient() };
}

async function userIdOfMembership(membershipId: string): Promise<string | null> {
  const { data } = await createAdminClient().from("memberships").select("user_id").eq("id", membershipId).single();
  return data?.user_id ?? null;
}

async function userIdOfEmployee(employeeId: string): Promise<string | null> {
  const { data } = await createAdminClient().from("employees").select("membership_id").eq("id", employeeId).single();
  return data ? userIdOfMembership(data.membership_id) : null;
}

export interface LeavePreview {
  days: { day: string; fraction: number; leaveYear: number }[];
  total: number;
  byYear: { year: number; needed: number; available: number | null }[];
  teammatesOff: { name: string; day: string }[];
}

/** What a request would count: days, balance per leave year, and who else is off. Writes nothing. */
export async function previewLeave(input: LeaveRequestInput): Promise<ActionResult<LeavePreview>> {
  const parsed = leaveRequestSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  try {
    const { supabase } = await memberClient(v.companyId);
    const { data: employeeId } = await supabase.rpc("my_employee_id", { p_company_id: v.companyId });
    if (!employeeId) return fail("You do not have an employee record in this company.");

    const { data: days, error } = await supabase.rpc("leave_days", {
      p_employee: employeeId,
      p_type: v.leaveTypeId,
      p_from: v.from,
      p_to: v.to,
      p_from_half: v.fromHalf,
      p_to_half: v.toHalf,
    });
    if (error) return fail(friendlyError(error));

    const years = [...new Set((days ?? []).map((d) => d.leave_year))];
    const byYear = await Promise.all(
      years.map(async (year) => {
        const { data: bal } = await supabase.rpc("leave_balances", { p_company: v.companyId, p_year: year });
        const row = (bal ?? []).find((b) => b.leave_type_id === v.leaveTypeId);
        const needed = (days ?? []).filter((d) => d.leave_year === year).reduce((s, d) => s + Number(d.fraction), 0);
        return { year, needed, available: row?.paid ? Number(row.available) : null };
      }),
    );

    const { data: team } = await supabase.rpc("team_leave", { p_company: v.companyId, p_from: v.from, p_to: v.to });
    return ok({
      days: (days ?? []).map((d) => ({ day: d.day, fraction: Number(d.fraction), leaveYear: d.leave_year })),
      total: (days ?? []).reduce((s, d) => s + Number(d.fraction), 0),
      byYear,
      teammatesOff: (team ?? [])
        .filter((t) => t.employee_id !== employeeId)
        .map((t) => ({ name: t.full_name, day: t.day })),
    });
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function applyLeave(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = leaveRequestSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  try {
    const { supabase, session } = await memberClient(v.companyId);
    const { data: requestId, error } = await supabase.rpc("apply_leave", {
      p_company: v.companyId,
      p_type: v.leaveTypeId,
      p_from: v.from,
      p_to: v.to,
      p_from_half: v.fromHalf,
      p_to_half: v.toHalf,
      p_reason: v.reason || undefined,
    });
    if (error) return fail(friendlyError(error), errorHint(error));

    const { data: req } = await supabase
      .from("leave_requests")
      .select("approver_id, days, leave_types(code)")
      .eq("id", requestId)
      .single();
    if (req) {
      const approver = await userIdOfMembership(req.approver_id);
      if (approver) {
        await notify({
          companyId: v.companyId,
          userIds: [approver],
          type: "leave.submitted",
          title: `${session.fullName || session.email} asked for ${req.days} day(s) of ${req.leave_types?.code ?? "leave"}`,
          link: "/approvals",
        });
      }
    }
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/leave");
  return ok(undefined, "Leave requested");
}

export async function cancelLeave(companyId: string, requestId: string): Promise<ActionResult> {
  if (!z.uuid().safeParse(requestId).success) return fail("Not found.");
  try {
    const { supabase } = await memberClient(companyId);
    const { error } = await supabase.rpc("cancel_leave", { p_request: requestId });
    if (error) return fail(friendlyError(error), errorHint(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/leave");
  revalidatePath("/approvals");
  return ok(undefined, "Leave cancelled");
}

export async function decideLeave(
  companyId: string,
  requestId: string,
  approve: boolean,
  note: string,
): Promise<ActionResult> {
  if (!z.uuid().safeParse(requestId).success) return fail("Not found.");
  try {
    const { supabase } = await memberClient(companyId);
    const { error } = await supabase.rpc("decide_leave", {
      p_request: requestId,
      p_approve: approve,
      p_note: note.trim().slice(0, 1000) || undefined,
    });
    if (error) return fail(friendlyError(error), errorHint(error));

    const { data: req } = await supabase
      .from("leave_requests")
      .select("employee_id, from_date, to_date, leave_types(code)")
      .eq("id", requestId)
      .single();
    if (req) {
      const user = await userIdOfEmployee(req.employee_id);
      if (user) {
        await notify({
          companyId,
          userIds: [user],
          type: approve ? "leave.approved" : "leave.rejected",
          title: `Your ${req.leave_types?.code ?? "leave"} from ${formatDate(req.from_date)} was ${approve ? "approved" : "declined"}`,
          link: "/leave",
        });
      }
    }
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/approvals");
  revalidatePath("/leave");
  return ok(undefined, approve ? "Approved" : "Declined");
}

// Admin --------------------------------------------------------------------------------------------

export async function saveLeaveType(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = leaveTypeSchema.safeParse({
    ...Object.fromEntries(form),
    paid: checkbox(form, "paid"),
    allow_half_day: checkbox(form, "allow_half_day"),
    allow_negative: checkbox(form, "allow_negative"),
    count_non_working_days: checkbox(form, "count_non_working_days"),
    active: checkbox(form, "active"),
  });
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { companyId, id, code, ...rest } = parsed.data;
  try {
    const { supabase } = await requireCapability(companyId, "leave.manage");
    const { error } = id
      ? await supabase.from("leave_types").update(rest).eq("id", id).eq("company_id", companyId)
      : await supabase.from("leave_types").insert({ company_id: companyId, code, ...rest });
    if (error) return fail(error.code === "23505" ? "That code is already used." : friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/leave-types");
  return ok(undefined, "Leave type saved");
}

export async function adjustBalance(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = adjustmentSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  try {
    const { supabase } = await requireCapability(v.companyId, "leave.manage");
    const { error } = await supabase.rpc("adjust_leave_balance", {
      p_employee: v.employeeId,
      p_type: v.leaveTypeId,
      p_year: v.year,
      p_delta: v.delta,
      p_note: v.note,
    });
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/leave-balances");
  return ok(undefined, "Balance adjusted");
}

/** The nightly jobs, on demand. Both are idempotent. */
export async function runLeaveJobs(companyId: string, closingYear: number): Promise<ActionResult<number>> {
  try {
    const { supabase } = await requireCapability(companyId, "leave.manage");
    const yearEnd = await supabase.rpc("run_leave_year_end", { p_company: companyId, p_closing_year: closingYear });
    if (yearEnd.error) return fail(friendlyError(yearEnd.error));
    const accrual = await supabase.rpc("run_leave_accrual", { p_company: companyId });
    if (accrual.error) return fail(friendlyError(accrual.error));
    revalidatePath("/settings/leave-balances");
    const rows = (yearEnd.data ?? 0) + (accrual.data ?? 0);
    return ok(rows, rows ? `Done: ${rows} ledger entries written` : "Already up to date: nothing to do");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function setLeaveYearStart(companyId: string, month: number): Promise<ActionResult> {
  if (!Number.isInteger(month) || month < 1 || month > 12) return fail("Choose a month.");
  try {
    const { supabase } = await requireCapability(companyId, "leave.manage");
    const { data: company } = await supabase.from("companies").select("settings").eq("id", companyId).single();
    const settings = {
      ...((company?.settings as Record<string, unknown>) ?? {}),
      leave_year_start_month: String(month),
    };
    const { error } = await supabase.from("companies").update({ settings }).eq("id", companyId);
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/leave-types");
  return ok(undefined, "Leave year saved");
}
