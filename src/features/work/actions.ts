"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { fail, ForbiddenError, friendlyError, ok, type ActionResult } from "@/lib/action";
import { getSession } from "@/lib/auth/session";
import { notify } from "@/lib/notify";
import { checkFile, signedUrl, uploadFile } from "@/lib/storage";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

import { firstIssue } from "../auth/schemas";
import { commentSchema, projectSchema, statusSchema, taskSchema } from "./schemas";

/**
 * Work actions run as the signed-in user: row-level security and the task triggers decide who may do
 * what (owner/admin vs assignee vs member). These checks only make sure the user is an active member.
 */
async function member(companyId: string) {
  const session = await getSession();
  const membership = session?.companies.find((c) => c.companyId === companyId && c.status === "active");
  if (!session || !membership) throw new ForbiddenError();
  const supabase = await createClient();
  const { data: employeeId } = await supabase.rpc("my_employee_id", { p_company_id: companyId });
  return { session, membership, supabase, employeeId: employeeId ?? null };
}

async function usersOfEmployees(employeeIds: (string | null | undefined)[]): Promise<string[]> {
  const ids = [...new Set(employeeIds.filter((x): x is string => !!x))];
  if (!ids.length) return [];
  const admin = createAdminClient();
  const { data: emps } = await admin.from("employees").select("membership_id").in("id", ids);
  const { data: ms } = await admin
    .from("memberships")
    .select("user_id")
    .in(
      "id",
      (emps ?? []).map((e) => e.membership_id),
    )
    .eq("status", "active");
  return (ms ?? []).map((m) => m.user_id);
}

function revalidateWork(projectId?: string) {
  revalidatePath("/work");
  revalidatePath("/work/my-tasks");
  if (projectId) revalidatePath(`/work/projects/${projectId}`);
}

// Projects ----------------------------------------------------------------------------------------

export async function saveProject(_prev: ActionResult<string> | null, form: FormData): Promise<ActionResult<string>> {
  const parsed = projectSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  try {
    const { supabase, employeeId, membership } = await member(v.companyId);
    const fields = {
      name: v.name,
      description: v.description || null,
      status: v.status,
      start_date: v.startDate || null,
      end_date: v.endDate || null,
    };
    if (v.id) {
      const update = membership.role === "admin" && v.ownerId ? { ...fields, owner_id: v.ownerId } : fields;
      const { error } = await supabase.from("projects").update(update).eq("id", v.id).eq("company_id", v.companyId);
      if (error) return fail(friendlyError(error));
      revalidateWork(v.id);
      return ok(v.id, "Project saved");
    }
    const ownerId = membership.role === "admin" && v.ownerId ? v.ownerId : employeeId;
    if (!ownerId) return fail("You need an employee record to own a project.");
    const { data, error } = await supabase
      .from("projects")
      .insert({ company_id: v.companyId, code: v.code, owner_id: ownerId, ...fields })
      .select("id")
      .single();
    if (error) return fail(error.code === "23505" ? "That project code is already used." : friendlyError(error));
    revalidateWork();
    return ok(data.id, "Project created");
  } catch (error) {
    return fail(friendlyError(error));
  }
}

export async function addProjectMember(
  companyId: string,
  projectId: string,
  employeeId: string,
): Promise<ActionResult> {
  try {
    const { supabase } = await member(companyId);
    const { error } = await supabase
      .from("project_members")
      .insert({ project_id: projectId, company_id: companyId, employee_id: employeeId });
    if (error) return fail(error.code === "23505" ? "Already a member." : friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidateWork(projectId);
  return ok(undefined, "Member added");
}

export async function removeProjectMember(
  companyId: string,
  projectId: string,
  employeeId: string,
): Promise<ActionResult> {
  try {
    const { supabase } = await member(companyId);
    const { data, error } = await supabase
      .from("project_members")
      .delete()
      .eq("project_id", projectId)
      .eq("employee_id", employeeId)
      .select("employee_id");
    if (error) return fail(friendlyError(error));
    if (!data?.length) return fail("You don't have permission to do that.");
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidateWork(projectId);
  return ok(undefined, "Member removed");
}

// Tasks -------------------------------------------------------------------------------------------

export async function saveTask(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = taskSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  try {
    const { supabase, session } = await member(v.companyId);
    const fields = {
      title: v.title,
      description: v.description || null,
      assignee_id: v.assigneeId || null,
      priority: v.priority,
      due_date: v.dueDate || null,
      estimate_minutes: v.estimateHours,
    };
    let previousAssignee: string | null = null;
    let taskId = v.id || "";
    if (v.id) {
      const { data: before } = await supabase.from("tasks").select("assignee_id").eq("id", v.id).single();
      previousAssignee = before?.assignee_id ?? null;
      const { error } = await supabase.from("tasks").update(fields).eq("id", v.id).eq("company_id", v.companyId);
      if (error) return fail(friendlyError(error));
    } else {
      const { data, error } = await supabase
        .from("tasks")
        .insert({ company_id: v.companyId, project_id: v.projectId, ...fields })
        .select("id")
        .single();
      if (error) return fail(friendlyError(error));
      taskId = data.id;
    }
    if (fields.assignee_id && fields.assignee_id !== previousAssignee) {
      const users = (await usersOfEmployees([fields.assignee_id])).filter((u) => u !== session.userId);
      await notify({
        companyId: v.companyId,
        userIds: users,
        type: "task.assigned",
        title: `You were assigned: ${v.title}`.slice(0, 200),
        link: `/work/tasks/${taskId}`,
      });
    }
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidateWork(v.projectId);
  return ok(undefined, v.id ? "Task saved" : "Task added");
}

export async function setTaskStatus(
  companyId: string,
  taskId: string,
  status: string,
  blockedReason = "",
): Promise<ActionResult> {
  const parsed = statusSchema.safeParse({ status, blockedReason });
  if (!parsed.success) return fail(firstIssue(parsed.error));
  try {
    const { supabase } = await member(companyId);
    const { data, error } = await supabase
      .from("tasks")
      .update({ status: parsed.data.status, blocked_reason: parsed.data.blockedReason || null })
      .eq("id", taskId)
      .eq("company_id", companyId)
      .select("project_id")
      .single();
    if (error) return fail(friendlyError(error));
    revalidateWork(data.project_id);
  } catch (error) {
    return fail(friendlyError(error));
  }
  return ok(undefined, "Status updated");
}

export async function archiveTask(companyId: string, taskId: string): Promise<ActionResult> {
  try {
    const { supabase } = await member(companyId);
    const { data, error } = await supabase
      .from("tasks")
      .update({ archived_at: new Date().toISOString() })
      .eq("id", taskId)
      .eq("company_id", companyId)
      .select("project_id")
      .single();
    if (error) return fail(friendlyError(error));
    revalidateWork(data.project_id);
  } catch (error) {
    return fail(friendlyError(error));
  }
  return ok(undefined, "Task archived");
}

export async function addComment(companyId: string, taskId: string, body: string): Promise<ActionResult> {
  const parsed = commentSchema.safeParse(body);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  try {
    const { supabase, employeeId, session } = await member(companyId);
    if (!employeeId) return fail("You need an employee record to comment.");
    const { error } = await supabase
      .from("task_comments")
      .insert({ company_id: companyId, task_id: taskId, author_id: employeeId, body: parsed.data });
    if (error) return fail(friendlyError(error));

    const { data: task } = await supabase
      .from("tasks")
      .select("title, assignee_id, project_id, projects(owner_id)")
      .eq("id", taskId)
      .single();
    if (task) {
      const users = (await usersOfEmployees([task.assignee_id, task.projects?.owner_id])).filter(
        (u) => u !== session.userId,
      );
      await notify({
        companyId,
        userIds: users,
        type: "task.comment",
        title: `${session.fullName || "Someone"} commented on: ${task.title}`.slice(0, 200),
        link: `/work/tasks/${taskId}`,
      });
      revalidateWork(task.project_id);
    }
  } catch (error) {
    return fail(friendlyError(error));
  }
  return ok(undefined, "Comment added");
}

export async function uploadTaskAttachment(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const companyId = String(form.get("companyId") ?? "");
  const taskId = String(form.get("taskId") ?? "");
  const file = form.get("file");
  if (!(file instanceof File)) return fail("Choose a file.");
  const problem = checkFile("tasks", file);
  if (problem) return fail(problem);
  try {
    const { supabase, employeeId } = await member(companyId);
    if (!employeeId) return fail("You need an employee record to upload.");
    // Visible task = allowed project; check before writing anything to storage.
    const { data: task } = await supabase
      .from("tasks")
      .select("project_id")
      .eq("id", taskId)
      .eq("company_id", companyId)
      .maybeSingle();
    if (!task) return fail("Task not found.");
    const path = await uploadFile("tasks", companyId, taskId, file);
    const { error } = await supabase.from("task_attachments").insert({
      company_id: companyId,
      task_id: taskId,
      storage_path: path,
      name: file.name.slice(0, 200) || "file",
      size: file.size,
      content_type: file.type,
      uploaded_by: employeeId,
    });
    if (error) return fail(friendlyError(error));
    revalidateWork(task.project_id);
  } catch (error) {
    return fail(friendlyError(error));
  }
  return ok(undefined, "File attached");
}

/** A 60-second link, if the caller can see the attachment (row-level security decides). */
export async function attachmentLink(attachmentId: string): Promise<ActionResult<string>> {
  if (!z.uuid().safeParse(attachmentId).success) return fail("Not found.");
  const supabase = await createClient();
  const { data } = await supabase.from("task_attachments").select("storage_path").eq("id", attachmentId).maybeSingle();
  if (!data) return fail("Not found.");
  const url = await signedUrl("tasks", data.storage_path, 60);
  return url ? ok(url) : fail("Could not create a download link.");
}
