import "server-only";

import { signedUrls } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";

export type DirectoryEntry = {
  employeeId: string;
  membershipId: string;
  code: string;
  name: string;
  email: string;
  designation: string | null;
  departmentId: string | null;
  department: string | null;
  managerId: string | null;
  managerName: string | null;
  workState: string | null;
  workWeekId: string | null;
  joinDate: string;
  exitDate: string | null;
  photoPath: string | null;
  photoUrl: string | null;
  status: "invited" | "active" | "inactive" | "pre_joining" | "exited";
};

/** The company directory (row-level security + company_directory decide visibility), with photo links. */
export async function getDirectory(companyId: string, today: string): Promise<DirectoryEntry[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("company_directory", { p_company_id: companyId });
  if (error) throw error;
  const photos = await signedUrls(
    "photos",
    (data ?? []).map((d) => d.photo_path).filter((p): p is string => !!p),
  );
  return (data ?? []).map((d) => ({
    employeeId: d.employee_id,
    membershipId: d.membership_id,
    code: d.code,
    name: d.full_name || d.email,
    email: d.email,
    designation: d.designation,
    departmentId: d.department_id,
    department: d.department,
    managerId: d.manager_id,
    managerName: d.manager_name,
    workState: d.work_state,
    workWeekId: d.work_week_id,
    joinDate: d.join_date,
    exitDate: d.exit_date,
    photoPath: d.photo_path,
    photoUrl: d.photo_path ? (photos.get(d.photo_path) ?? null) : null,
    status: d.exit_date && d.exit_date < today ? "exited" : d.membership_status,
  }));
}
