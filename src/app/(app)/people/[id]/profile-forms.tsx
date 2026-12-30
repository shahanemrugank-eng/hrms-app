"use client";

import { useActionState, useState, useTransition } from "react";
import { toast } from "sonner";

import { useConfirm } from "@/components/shared/confirm-dialog";
import { Field, FormError, SubmitButton, useActionToast, useFormAction } from "@/components/shared/form";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  archiveDocument,
  documentLink,
  savePrivateDetails,
  updateEmployee,
  updateEmploymentTerms,
  uploadDocument,
  uploadPhoto,
} from "@/features/people/actions";
import type { DirectoryEntry } from "@/features/people/queries";

export const DOCUMENT_TYPES: Record<string, string> = {
  id_proof: "ID proof",
  address_proof: "Address proof",
  offer_letter: "Offer letter",
  contract: "Contract",
  education: "Education",
  payslip: "Payslip",
  pan_card: "PAN card",
  aadhaar_masked: "Aadhaar (masked)",
  photo: "Photo",
  bank_proof: "Bank proof",
  previous_employment: "Previous employment",
  pf_form_11: "PF Form 11",
  pf_form_2: "PF Form 2",
  gratuity_form_f: "Gratuity Form F",
  esic_declaration: "ESIC declaration",
  bgv_report: "Background verification",
  appointment_letter: "Appointment letter",
  confirmation_letter: "Confirmation letter",
  other: "Other",
};

export interface EmploymentTerms {
  employment_type: string;
  probation_end: string | null;
  contract_end: string | null;
  notice_days: number | null;
  grade: string | null;
  skill_category: string | null;
}

/** Terms printed on appointment letters and used by onboarding (probation confirmation) and exit. */
export function TermsForm({
  companyId,
  employeeId,
  terms,
}: {
  companyId: string;
  employeeId: string;
  terms: EmploymentTerms;
}) {
  const [state, onSubmit, pending] = useFormAction(updateEmploymentTerms);
  useActionToast(state?.ok ? state : null);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Employment terms</CardTitle>
        <CardDescription>
          Printed on the appointment letter. A probation end date adds the confirmation step.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="companyId" value={companyId} />
          <input type="hidden" name="employeeId" value={employeeId} />
          <Field label="Employment type" htmlFor="employment_type">
            <NativeSelect id="employment_type" name="employment_type" defaultValue={terms.employment_type}>
              <option value="permanent">Permanent</option>
              <option value="probation">On probation</option>
              <option value="fixed_term">Fixed term</option>
              <option value="intern">Intern</option>
              <option value="consultant">Consultant</option>
            </NativeSelect>
          </Field>
          <Field label="Skill category" htmlFor="skill_category" hint="As in the state's minimum wage notification">
            <NativeSelect id="skill_category" name="skill_category" defaultValue={terms.skill_category ?? ""}>
              <option value="">Not set</option>
              <option value="unskilled">Unskilled</option>
              <option value="semi_skilled">Semi-skilled</option>
              <option value="skilled">Skilled</option>
              <option value="highly_skilled">Highly skilled</option>
            </NativeSelect>
          </Field>
          <Field label="Probation ends" htmlFor="probation_end">
            <Input id="probation_end" name="probation_end" type="date" defaultValue={terms.probation_end ?? ""} />
          </Field>
          <Field label="Contract ends (fixed term)" htmlFor="contract_end">
            <Input id="contract_end" name="contract_end" type="date" defaultValue={terms.contract_end ?? ""} />
          </Field>
          <Field label="Notice period (days)" htmlFor="notice_days">
            <Input
              id="notice_days"
              name="notice_days"
              type="number"
              min={0}
              max={365}
              defaultValue={terms.notice_days ?? ""}
            />
          </Field>
          <Field label="Grade" htmlFor="grade">
            <Input id="grade" name="grade" defaultValue={terms.grade ?? ""} maxLength={40} />
          </Field>
          <div className="sm:col-span-2">
            <FormError state={state} />
            <SubmitButton pending={pending} pendingLabel="Saving…">
              Save terms
            </SubmitButton>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function JobForm({
  companyId,
  person,
  departments,
  workWeeks,
  people,
}: {
  companyId: string;
  person: DirectoryEntry;
  departments: { id: string; name: string }[];
  workWeeks: { id: string; name: string; is_default: boolean }[];
  people: DirectoryEntry[];
}) {
  const [state, onSubmit, pending] = useFormAction(updateEmployee);
  useActionToast(state?.ok ? state : null);
  const needsReplacement = state && !state.ok && state.code === "has_reports";

  return (
    <Card>
      <CardHeader>
        <CardTitle>Edit job details</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="companyId" value={companyId} />
          <input type="hidden" name="employeeId" value={person.employeeId} />
          <Field label="Full name" htmlFor="full_name">
            <Input id="full_name" name="full_name" defaultValue={person.name} required />
          </Field>
          <Field label="Employee code" htmlFor="code">
            <Input id="code" name="code" defaultValue={person.code} required />
          </Field>
          <Field label="Designation" htmlFor="designation">
            <Input id="designation" name="designation" defaultValue={person.designation ?? ""} />
          </Field>
          <Field label="Department" htmlFor="department_id">
            <NativeSelect id="department_id" name="department_id" defaultValue={person.departmentId ?? ""}>
              <option value="">None</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Manager" htmlFor="manager_id">
            <NativeSelect id="manager_id" name="manager_id" defaultValue={person.managerId ?? ""}>
              <option value="">No manager</option>
              {people.map((p) => (
                <option key={p.employeeId} value={p.employeeId}>
                  {p.name} ({p.code})
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Work week" htmlFor="work_week_id">
            <NativeSelect id="work_week_id" name="work_week_id" defaultValue={person.workWeekId ?? ""}>
              <option value="">Company default</option>
              {workWeeks.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                  {w.is_default ? " (default)" : ""}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Work state" htmlFor="work_state" hint="Two letters, e.g. MH. State holidays follow this.">
            <Input id="work_state" name="work_state" defaultValue={person.workState ?? ""} maxLength={2} />
          </Field>
          <Field label="Join date" htmlFor="join_date">
            <Input id="join_date" name="join_date" type="date" defaultValue={person.joinDate} required />
          </Field>
          <Field label="Leaving date" htmlFor="exit_date">
            <Input id="exit_date" name="exit_date" type="date" defaultValue={person.exitDate ?? ""} />
          </Field>
          {needsReplacement ? (
            <Field label="New manager for their reports" htmlFor="replacement_id">
              <NativeSelect id="replacement_id" name="replacement_id" required defaultValue="">
                <option value="" disabled>
                  Choose…
                </option>
                {people.map((p) => (
                  <option key={p.employeeId} value={p.employeeId}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </NativeSelect>
            </Field>
          ) : null}
          <div className="grid gap-2 sm:col-span-2">
            <FormError state={state} />
            <div>
              <SubmitButton pending={pending} pendingLabel="Saving…">
                {needsReplacement ? "Move reports and save" : "Save"}
              </SubmitButton>
            </div>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function PrivateForm({
  companyId,
  employeeId,
  values,
}: {
  companyId: string;
  employeeId: string;
  values: { date_of_birth: string; ifsc: string; uan: string; esi_number: string; hasPan: boolean; hasBank: boolean };
}) {
  const [state, action] = useActionState(savePrivateDetails, null);
  useActionToast(state?.ok ? state : null);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Edit private details</CardTitle>
        <CardDescription>
          PAN and bank account are encrypted and shown only as their last four characters. Leave them blank to keep the
          stored value.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="grid gap-4 sm:grid-cols-2" autoComplete="off">
          <input type="hidden" name="companyId" value={companyId} />
          <input type="hidden" name="employeeId" value={employeeId} />
          <Field label="Date of birth" htmlFor="date_of_birth">
            <Input id="date_of_birth" name="date_of_birth" type="date" defaultValue={values.date_of_birth} />
          </Field>
          <Field label="PAN" htmlFor="pan" hint={values.hasPan ? "A PAN is stored." : undefined}>
            <Input id="pan" name="pan" placeholder={values.hasPan ? "Enter to replace" : "ABCDE1234F"} />
          </Field>
          <Field
            label="Bank account number"
            htmlFor="bank_account"
            hint={values.hasBank ? "An account is stored." : undefined}
          >
            <Input
              id="bank_account"
              name="bank_account"
              inputMode="numeric"
              placeholder={values.hasBank ? "Enter to replace" : ""}
            />
          </Field>
          <Field label="IFSC" htmlFor="ifsc">
            <Input id="ifsc" name="ifsc" defaultValue={values.ifsc} />
          </Field>
          <Field label="UAN" htmlFor="uan">
            <Input id="uan" name="uan" inputMode="numeric" defaultValue={values.uan} />
          </Field>
          <Field label="ESI number" htmlFor="esi_number">
            <Input id="esi_number" name="esi_number" inputMode="numeric" defaultValue={values.esi_number} />
          </Field>
          <div className="grid gap-2 sm:col-span-2">
            <FormError state={state} />
            <div>
              <SubmitButton pendingLabel="Saving…">Save private details</SubmitButton>
            </div>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function PhotoForm({ companyId, employeeId }: { companyId: string; employeeId: string }) {
  const [state, action] = useActionState(uploadPhoto, null);
  useActionToast(state?.ok ? state : null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="employeeId" value={employeeId} />
      <Field label="Photo" htmlFor="photo" hint="PNG, JPEG or WebP, up to 2 MB.">
        <Input
          id="photo"
          name="file"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          required
          className="max-w-xs"
        />
      </Field>
      <SubmitButton variant="outline" pendingLabel="Uploading…">
        Upload photo
      </SubmitButton>
      <FormError state={state} />
    </form>
  );
}

export function DocumentUpload({ companyId, employeeId }: { companyId: string; employeeId: string }) {
  const [state, action] = useActionState(uploadDocument, null);
  useActionToast(state?.ok ? state : null);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Add a document</CardTitle>
        <CardDescription>
          PDF, PNG or JPEG, up to 10 MB. Stored privately; opened through short-lived links.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="companyId" value={companyId} />
          <input type="hidden" name="employeeId" value={employeeId} />
          <Field label="Title" htmlFor="doc-title">
            <Input id="doc-title" name="title" required />
          </Field>
          <Field label="Type" htmlFor="doc-type">
            <NativeSelect id="doc-type" name="type" defaultValue="other">
              {/* Letters are issued from onboarding, not uploaded here. */}
              {Object.entries(DOCUMENT_TYPES)
                .filter(([v]) => !v.endsWith("_letter") || v === "offer_letter")
                .map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
            </NativeSelect>
          </Field>
          <Field label="File" htmlFor="doc-file">
            <Input id="doc-file" name="file" type="file" accept="application/pdf,image/png,image/jpeg" required />
          </Field>
          <div className="grid gap-2 sm:col-span-2">
            <FormError state={state} />
            <div>
              <SubmitButton pendingLabel="Uploading…">Upload</SubmitButton>
            </div>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function DocumentList({
  companyId,
  docs,
  canArchive,
}: {
  companyId: string;
  docs: { id: string; type: string; title: string; uploaded: string; archived_at: string | null }[];
  canArchive: boolean;
}) {
  const [pending, start] = useTransition();
  const [showArchived, setShowArchived] = useState(false);
  const confirm = useConfirm();
  const visible = docs.filter((d) => showArchived || !d.archived_at);
  return (
    <section className="grid gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Documents</h2>
        {docs.some((d) => d.archived_at) ? (
          <Button variant="ghost" size="sm" onClick={() => setShowArchived((v) => !v)}>
            {showArchived ? "Hide archived" : "Show archived"}
          </Button>
        ) : null}
      </div>
      {visible.length ? (
        <ul className="divide-y rounded-md border">
          {visible.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{d.title}</p>
                <p className="text-xs text-muted-foreground">
                  {DOCUMENT_TYPES[d.type] ?? d.type} · {d.uploaded}
                </p>
              </div>
              {d.archived_at ? <StatusBadge status="closed" label="Archived" /> : null}
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const res = await documentLink(d.id);
                    if (res.ok) window.open(res.data, "_blank", "noopener,noreferrer");
                    else toast.error(res.error);
                  })
                }
              >
                Open
              </Button>
              {canArchive && !d.archived_at ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={async () => {
                    if (!(await confirm({ title: `Archive "${d.title}"?`, confirmLabel: "Archive" }))) return;
                    start(async () => {
                      const res = await archiveDocument(companyId, d.id);
                      if (res.ok) toast.success(res.message ?? "Archived");
                      else toast.error(res.error);
                    });
                  }}
                >
                  Archive
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No documents.</p>
      )}
    </section>
  );
}
