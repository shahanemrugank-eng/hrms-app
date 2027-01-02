import { Badge } from "@/components/ui/badge";

type Tone = "default" | "secondary" | "destructive" | "success" | "warning" | "outline";

/**
 * One colour per status, shared across modules. Add statuses here, not inline.
 * Unknown statuses fall back to a neutral badge.
 */
const tones: Record<string, Tone> = {
  active: "success",
  approved: "success",
  done: "success",
  invited: "secondary",
  pre_joining: "secondary",
  // Onboarding
  open: "warning",
  verified: "success",
  completed: "success",
  waived: "outline",
  draft: "secondary",
  todo: "secondary",
  submitted: "warning",
  pending: "warning",
  in_progress: "warning",
  in_review: "warning",
  on_hold: "warning",
  rejected: "destructive",
  blocked: "destructive",
  suspended: "destructive",
  inactive: "outline",
  cancelled: "outline",
  closed: "outline",
  exited: "outline",
  // Attendance days
  present: "success",
  half_day: "warning",
  short: "warning",
  missing_punch: "destructive",
  no_punch: "destructive",
  leave: "secondary",
  holiday: "outline",
  weekly_off: "outline",
  // Expenses
  finance_checked: "success",
  reimbursed: "outline",
  settled: "outline",
  recovered: "outline",
  // Exit
  accepted: "warning",
  withdrawn: "outline",
  not_applicable: "outline",
  computed: "secondary",
  reviewed: "secondary",
  paid: "success",
};

const labels: Record<string, string> = {
  pre_joining: "Joining soon",
  finance_checked: "Checked by finance",
  not_applicable: "Not needed",
};

export function statusLabel(status: string): string {
  if (labels[status]) return labels[status];
  const s = status.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return <Badge variant={tones[status] ?? "outline"}>{label ?? statusLabel(status)}</Badge>;
}
