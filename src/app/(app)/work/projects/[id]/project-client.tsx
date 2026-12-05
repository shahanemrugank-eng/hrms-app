"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Paperclip } from "lucide-react";
import { toast } from "sonner";

import { useConfirm } from "@/components/shared/confirm-dialog";
import { Field, FormError, SubmitButton, useActionToast } from "@/components/shared/form";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import {
  addComment,
  addProjectMember,
  archiveTask,
  attachmentLink,
  removeProjectMember,
  saveTask,
  setTaskStatus,
  uploadTaskAttachment,
} from "@/features/work/actions";
import { dueGroup, STATUS_LABELS, TASK_STATUSES, type TaskStatus } from "@/features/work/schemas";
import type { ActionResult } from "@/lib/action";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";

import { ProjectForm, type ProjectValues } from "../../project-forms";

export interface TaskRow {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  blocked_reason: string | null;
  priority: "low" | "medium" | "high";
  due_date: string | null;
  estimate_minutes: number | null;
  assignee_id: string | null;
  assigneeName: string | null;
  archived_at: string | null;
}

function report(res: ActionResult<unknown>) {
  if (res.ok) toast.success(res.message ?? "Saved");
  else toast.error(res.error);
}

function hours(minutes: number | null) {
  return minutes ? `${Math.round((minutes / 60) * 10) / 10} h` : null;
}

function DueLabel({ due, done, today }: { due: string | null; done: boolean; today: string }) {
  if (!due) return null;
  const overdue = !done && dueGroup(due, today) === "overdue";
  return (
    <span className={overdue ? "font-medium text-destructive" : undefined}>
      {overdue ? "Overdue · " : ""}
      {formatDate(due)}
    </span>
  );
}

function TaskCard({ task, href, today }: { task: TaskRow; href: string; today: string }) {
  return (
    <Link
      href={href}
      scroll={false}
      className={cn(
        "grid gap-1 rounded-md border bg-background p-3 text-sm shadow-xs hover:bg-accent",
        task.archived_at && "opacity-60",
      )}
    >
      <span className="font-medium">{task.title}</span>
      <span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
        {task.assigneeName ?? "Unassigned"}
        <DueLabel due={task.due_date} done={task.status === "done"} today={today} />
        {task.priority === "high" ? <span className="text-destructive">High</span> : null}
        {hours(task.estimate_minutes)}
      </span>
    </Link>
  );
}

export function Board({ tasks, base, today }: { tasks: TaskRow[]; base: string; today: string }) {
  return (
    <div className="grid gap-3 overflow-x-auto md:grid-cols-5" role="list" aria-label="Board">
      {TASK_STATUSES.map((s) => {
        const col = tasks.filter((t) => t.status === s);
        return (
          <section
            key={s}
            role="listitem"
            aria-label={STATUS_LABELS[s]}
            className="grid min-w-52 content-start gap-2 rounded-md bg-muted/40 p-2"
          >
            <h2 className="flex items-center justify-between px-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {STATUS_LABELS[s]} <span>{col.length}</span>
            </h2>
            {col.map((t) => (
              <TaskCard key={t.id} task={t} href={`${base}&task=${t.id}`} today={today} />
            ))}
          </section>
        );
      })}
    </div>
  );
}

export function TaskList({ tasks, base, today }: { tasks: TaskRow[]; base: string; today: string }) {
  if (!tasks.length) return <EmptyState title="No tasks yet" />;
  return (
    <ul className="divide-y rounded-md border">
      {tasks.map((t) => (
        <li key={t.id}>
          <Link
            href={`${base}&task=${t.id}`}
            scroll={false}
            className="flex flex-wrap items-center gap-3 p-3 text-sm hover:bg-accent"
          >
            <span className="min-w-0 flex-1 truncate font-medium">{t.title}</span>
            <span className="text-muted-foreground">{t.assigneeName ?? "Unassigned"}</span>
            <span className="w-28 text-xs">
              <DueLabel due={t.due_date} done={t.status === "done"} today={today} />
            </span>
            <StatusBadge status={t.status} label={STATUS_LABELS[t.status]} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function TaskFields({
  companyId,
  projectId,
  members,
  task,
  submitLabel,
}: {
  companyId: string;
  projectId: string;
  members: { id: string; name: string }[];
  task?: TaskRow;
  submitLabel: string;
}) {
  const [state, action] = useActionState(saveTask, null);
  useActionToast(state?.ok ? state : null);
  const k = task?.id ?? "new";
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="id" value={task?.id ?? ""} />
      <div className="sm:col-span-2">
        <Field label="Title" htmlFor={`t-title-${k}`}>
          <Input id={`t-title-${k}`} name="title" defaultValue={task?.title} required maxLength={200} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Description" htmlFor={`t-desc-${k}`}>
          <Textarea id={`t-desc-${k}`} name="description" rows={3} defaultValue={task?.description ?? ""} />
        </Field>
      </div>
      <Field label="Assignee" htmlFor={`t-assignee-${k}`} hint="Only project members can be assigned.">
        <NativeSelect id={`t-assignee-${k}`} name="assigneeId" defaultValue={task?.assignee_id ?? ""}>
          <option value="">Unassigned</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Priority" htmlFor={`t-priority-${k}`}>
        <NativeSelect id={`t-priority-${k}`} name="priority" defaultValue={task?.priority ?? "medium"}>
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </NativeSelect>
      </Field>
      <Field label="Due date" htmlFor={`t-due-${k}`}>
        <Input id={`t-due-${k}`} name="dueDate" type="date" defaultValue={task?.due_date ?? ""} />
      </Field>
      <Field label="Estimate (hours)" htmlFor={`t-est-${k}`}>
        <Input
          id={`t-est-${k}`}
          name="estimateHours"
          type="number"
          step="0.25"
          min="0.25"
          defaultValue={task?.estimate_minutes ? task.estimate_minutes / 60 : ""}
        />
      </Field>
      <div className="grid gap-2 sm:col-span-2">
        <FormError state={state} />
        <div>
          <SubmitButton pendingLabel="Saving…">{submitLabel}</SubmitButton>
        </div>
      </div>
    </form>
  );
}

export function NewTask({
  companyId,
  projectId,
  members,
}: {
  companyId: string;
  projectId: string;
  members: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <div>
        <Button onClick={() => setOpen(true)}>New task</Button>
      </div>
    );
  }
  return (
    <Card>
      <CardHeader className="flex flex-row items-center">
        <CardTitle className="flex-1">New task</CardTitle>
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Close
        </Button>
      </CardHeader>
      <CardContent>
        <TaskFields companyId={companyId} projectId={projectId} members={members} submitLabel="Add task" />
      </CardContent>
    </Card>
  );
}

export function Members({
  companyId,
  projectId,
  ownerId,
  members,
  candidates,
  canManage,
}: {
  companyId: string;
  projectId: string;
  ownerId: string;
  members: { id: string; name: string }[];
  candidates: { id: string; name: string }[];
  canManage: boolean;
}) {
  const [pending, start] = useTransition();
  const [adding, setAdding] = useState("");
  return (
    <section className="grid gap-3">
      <h2 className="text-lg font-semibold">Members</h2>
      <ul className="flex flex-wrap gap-2">
        {members.map((m) => (
          <li key={m.id} className="flex items-center gap-1 rounded-full border px-3 py-1 text-sm">
            {m.name}
            {m.id === ownerId ? <Badge variant="secondary">Owner</Badge> : null}
            {canManage && m.id !== ownerId ? (
              <button
                type="button"
                aria-label={`Remove ${m.name}`}
                className="ml-1 text-muted-foreground hover:text-foreground"
                disabled={pending}
                onClick={() => start(async () => report(await removeProjectMember(companyId, projectId, m.id)))}
              >
                ×
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {canManage && candidates.length ? (
        <div className="flex max-w-md gap-2">
          <NativeSelect aria-label="Add a member" value={adding} onChange={(e) => setAdding(e.target.value)}>
            <option value="">Add a member…</option>
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
          <Button
            variant="outline"
            disabled={!adding || pending}
            onClick={() =>
              start(async () => {
                report(await addProjectMember(companyId, projectId, adding));
                setAdding("");
              })
            }
          >
            Add
          </Button>
        </div>
      ) : null}
    </section>
  );
}

export function ProjectSettings(props: {
  companyId: string;
  isAdmin: boolean;
  project: ProjectValues;
  people: { id: string; label: string }[];
}) {
  return (
    <details className="rounded-md border">
      <summary className="cursor-pointer p-3 text-sm font-medium">Project settings</summary>
      <div className="border-t p-4">
        <ProjectForm
          companyId={props.companyId}
          project={props.project}
          isAdmin={props.isAdmin}
          people={props.people}
          me={null}
        />
      </div>
    </details>
  );
}

function StatusControl({ companyId, task }: { companyId: string; task: TaskRow }) {
  const [status, setStatus] = useState<TaskStatus>(task.status);
  const [reason, setReason] = useState(task.blocked_reason ?? "");
  const [pending, start] = useTransition();
  return (
    <div className="grid gap-2">
      <Field label="Status" htmlFor="task-status">
        <NativeSelect id="task-status" value={status} onChange={(e) => setStatus(e.target.value as TaskStatus)}>
          {TASK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {status === "blocked" ? (
        <Field label="What is blocking it?" htmlFor="task-blocked">
          <Input id="task-blocked" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
        </Field>
      ) : null}
      <div>
        <Button
          size="sm"
          disabled={pending || (status === task.status && (reason || "") === (task.blocked_reason ?? ""))}
          onClick={() => start(async () => report(await setTaskStatus(companyId, task.id, status, reason)))}
        >
          Update status
        </Button>
      </div>
    </div>
  );
}

export function TaskPanel({
  companyId,
  projectId,
  closeHref,
  task,
  canManage,
  isAssignee,
  canComment,
  members,
  comments,
  files,
}: {
  companyId: string;
  projectId: string;
  closeHref: string;
  task: TaskRow;
  canManage: boolean;
  isAssignee: boolean;
  canComment: boolean;
  members: { id: string; name: string }[];
  comments: { id: string; body: string; author: string; when: string }[];
  files: { id: string; name: string; size: number }[];
}) {
  const router = useRouter();
  const confirm = useConfirm();
  const [comment, setComment] = useState("");
  const [pending, start] = useTransition();
  const [fileState, uploadAction] = useActionState(uploadTaskAttachment, null);
  useActionToast(fileState?.ok ? fileState : null);

  return (
    <Sheet open onOpenChange={(open) => !open && router.push(closeHref, { scroll: false })}>
      <SheetContent side="right" className="w-full max-w-lg overflow-y-auto p-6 sm:max-w-lg">
        <SheetTitle className="pr-8 text-lg">{task.title}</SheetTitle>
        <SheetDescription className="flex flex-wrap items-center gap-2">
          <StatusBadge status={task.status} label={STATUS_LABELS[task.status]} />
          <span>{task.assigneeName ?? "Unassigned"}</span>
          {task.due_date ? <span>· due {formatDate(task.due_date)}</span> : null}
          {task.estimate_minutes ? <span>· {hours(task.estimate_minutes)}</span> : null}
          {task.archived_at ? <Badge variant="outline">Archived</Badge> : null}
        </SheetDescription>

        <div className="grid gap-6">
          {task.description ? <p className="text-sm whitespace-pre-wrap">{task.description}</p> : null}
          {task.status === "blocked" && task.blocked_reason ? (
            <p className="rounded-md bg-destructive/10 p-2 text-sm">Blocked: {task.blocked_reason}</p>
          ) : null}

          {(isAssignee || canManage) && !task.archived_at ? (
            <StatusControl key={task.status} companyId={companyId} task={task} />
          ) : null}

          {canManage && !task.archived_at ? (
            <details className="rounded-md border">
              <summary className="cursor-pointer p-3 text-sm font-medium">Edit task</summary>
              <div className="border-t p-4">
                <TaskFields
                  companyId={companyId}
                  projectId={projectId}
                  members={members}
                  task={task}
                  submitLabel="Save task"
                />
                <Button
                  className="mt-4"
                  variant="ghost"
                  size="sm"
                  disabled={pending}
                  onClick={async () => {
                    if (
                      !(await confirm({
                        title: "Archive this task?",
                        description: "It is hidden but kept, with its history.",
                        confirmLabel: "Archive",
                      }))
                    )
                      return;
                    start(async () => {
                      const res = await archiveTask(companyId, task.id);
                      report(res);
                      if (res.ok) router.push(closeHref, { scroll: false });
                    });
                  }}
                >
                  Archive task
                </Button>
              </div>
            </details>
          ) : null}

          <section className="grid gap-2">
            <h3 className="text-sm font-semibold">Attachments</h3>
            {files.length ? (
              <ul className="grid gap-1 text-sm">
                {files.map((f) => (
                  <li key={f.id}>
                    <button
                      type="button"
                      className="flex items-center gap-1 hover:underline"
                      onClick={() =>
                        start(async () => {
                          const res = await attachmentLink(f.id);
                          if (res.ok) window.open(res.data, "_blank", "noopener,noreferrer");
                          else toast.error(res.error);
                        })
                      }
                    >
                      <Paperclip className="size-3" aria-hidden /> {f.name}
                      <span className="text-xs text-muted-foreground">({Math.ceil(f.size / 1024)} KB)</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">None</p>
            )}
            {canComment && !task.archived_at ? (
              <form action={uploadAction} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="companyId" value={companyId} />
                <input type="hidden" name="taskId" value={task.id} />
                <Input name="file" type="file" aria-label="Attach a file" required className="max-w-xs" />
                <SubmitButton size="sm" variant="outline" pendingLabel="Uploading…">
                  Attach
                </SubmitButton>
                <FormError state={fileState} />
              </form>
            ) : null}
          </section>

          <section className="grid gap-2">
            <h3 className="text-sm font-semibold">Comments</h3>
            {comments.length ? (
              <ul className="grid gap-3">
                {comments.map((c) => (
                  <li key={c.id} className="text-sm">
                    <p className="text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">{c.author}</span> · {c.when}
                    </p>
                    <p className="whitespace-pre-wrap">{c.body}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No comments yet.</p>
            )}
            {canComment ? (
              <div className="grid gap-2">
                <Textarea
                  aria-label="Add a comment"
                  rows={2}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  maxLength={5000}
                />
                <div>
                  <Button
                    size="sm"
                    disabled={pending || !comment.trim()}
                    onClick={() =>
                      start(async () => {
                        const res = await addComment(companyId, task.id, comment);
                        report(res);
                        if (res.ok) setComment("");
                      })
                    }
                  >
                    Comment
                  </Button>
                </div>
              </div>
            ) : null}
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}
