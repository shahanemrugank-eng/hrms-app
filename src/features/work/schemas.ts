import { z } from "zod";

const optionalDate = z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal("")]);

export const projectSchema = z
  .object({
    companyId: z.uuid(),
    id: z.union([z.uuid(), z.literal("")]).optional(),
    name: z.string().trim().min(1, "Enter a name").max(120),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z][A-Z0-9]{1,9}$/, "Code: 2–10 capital letters or digits, starting with a letter"),
    description: z.string().trim().max(5000).optional().default(""),
    ownerId: z.union([z.uuid(), z.literal("")]).optional(),
    status: z.enum(["active", "on_hold", "closed"]).default("active"),
    startDate: optionalDate.default(""),
    endDate: optionalDate.default(""),
  })
  .refine((v) => !v.startDate || !v.endDate || v.endDate >= v.startDate, {
    message: "The end date is before the start date",
    path: ["endDate"],
  });

export const TASK_STATUSES = ["todo", "in_progress", "in_review", "blocked", "done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "To do",
  in_progress: "In progress",
  in_review: "In review",
  blocked: "Blocked",
  done: "Done",
};

/** "1.5" hours → 90 minutes; "" → null. */
export const hoursToMinutes = z
  .union([z.literal(""), z.coerce.number().positive("Estimate must be positive").max(1000)])
  .transform((h) => (h === "" ? null : Math.round(h * 60)));

export const taskSchema = z.object({
  companyId: z.uuid(),
  projectId: z.uuid(),
  id: z.union([z.uuid(), z.literal("")]).optional(),
  title: z.string().trim().min(1, "Enter a title").max(200),
  description: z.string().trim().max(10000).optional().default(""),
  assigneeId: z.union([z.uuid(), z.literal("")]).default(""),
  priority: z.enum(["low", "medium", "high"]).default("medium"),
  dueDate: optionalDate.default(""),
  estimateHours: hoursToMinutes.default(null),
});

export const statusSchema = z
  .object({
    status: z.enum(TASK_STATUSES),
    blockedReason: z.string().trim().max(500).optional().default(""),
  })
  .refine((v) => v.status !== "blocked" || v.blockedReason.length > 0, {
    message: "Say what is blocking it",
    path: ["blockedReason"],
  });

export const commentSchema = z.string().trim().min(1, "Write a comment").max(5000);

/** "Overdue" / "Today" / "Later" grouping for My tasks. */
export function dueGroup(due: string | null, today: string): "overdue" | "today" | "later" {
  if (!due) return "later";
  if (due < today) return "overdue";
  if (due === today) return "today";
  return "later";
}
