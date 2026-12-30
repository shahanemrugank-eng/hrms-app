"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Field, FormError, SubmitButton, useFormAction } from "@/components/shared/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import {
  acknowledgeLetter,
  acknowledgeTask,
  onboardingDocumentLink,
  saveOnboardingForm,
  uploadOnboardingDocument,
} from "@/features/onboarding/actions";
import type { ActionResult } from "@/lib/action";

/** Toast here, not in an effect: a successful save re-renders the page and may remove this form. */
function withToast(action: (prev: ActionResult | null, form: FormData) => Promise<ActionResult>) {
  return async (prev: ActionResult | null, form: FormData) => {
    const res = await action(prev, form);
    if (res.ok) toast.success(res.message ?? "Saved");
    return res;
  };
}

const saveForm = withToast(saveOnboardingForm);
const upload = withToast(uploadOnboardingDocument);

export function OpenDocument({
  companyId,
  documentId,
  label = "View",
}: {
  companyId: string;
  documentId: string;
  label?: string;
}) {
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await onboardingDocumentLink(companyId, documentId);
          if (res.ok) window.open(res.data, "_blank", "noopener");
          else toast.error(res.error);
        })
      }
    >
      {label}
    </Button>
  );
}

export function UploadForm({ companyId, taskId, hint }: { companyId: string; taskId: string; hint?: string }) {
  const [state, onSubmit, pending] = useFormAction(upload);
  return (
    <form onSubmit={onSubmit} className="grid gap-2">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="taskId" value={taskId} />
      <Field label="File (PDF, JPG or PNG, up to 10 MB)" htmlFor={`file-${taskId}`} hint={hint}>
        <Input id={`file-${taskId}`} name="file" type="file" accept="application/pdf,image/png,image/jpeg" required />
      </Field>
      <FormError state={state} />
      <div>
        <SubmitButton pending={pending} pendingLabel="Uploading…" size="sm">
          Upload
        </SubmitButton>
      </div>
    </form>
  );
}

export function AcknowledgeButton({ companyId, taskId, label }: { companyId: string; taskId: string; label: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await acknowledgeTask(companyId, taskId);
          if (res.ok) toast.success(res.message ?? "Done");
          else toast.error(res.error);
        })
      }
    >
      {label}
    </Button>
  );
}

export function AcknowledgeLetterButton({ companyId, letterId }: { companyId: string; letterId: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await acknowledgeLetter(companyId, letterId);
          if (res.ok) toast.success("Thank you. Your acknowledgement is recorded.");
          else toast.error(res.error);
        })
      }
    >
      I have read and accept this letter
    </Button>
  );
}

// --- Forms, one per section ---------------------------------------------------------------------------------------

export function SectionForm({ companyId, taskId, section }: { companyId: string; taskId: string; section: string }) {
  const [state, onSubmit, pending] = useFormAction(saveForm);
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="taskId" value={taskId} />
      <input type="hidden" name="section" value={section} />
      <SectionFields section={section} id={taskId} />
      <FormError state={state} />
      <div>
        <SubmitButton pending={pending} pendingLabel="Saving…" size="sm">
          Save for review
        </SubmitButton>
      </div>
    </form>
  );
}

function SectionFields({ section, id }: { section: string; id: string }) {
  const f = (name: string) => `${id}-${name}`;
  switch (section) {
    case "personal":
      return (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date of birth" htmlFor={f("dob")}>
            <Input id={f("dob")} name="date_of_birth" type="date" required />
          </Field>
          <Field label="Mobile number" htmlFor={f("phone")}>
            <Input id={f("phone")} name="phone" type="tel" placeholder="+91 98765 43210" />
          </Field>
          <Field label="Personal email" htmlFor={f("email")}>
            <Input id={f("email")} name="personal_email" type="email" />
          </Field>
          <Field label="Father's or spouse's name" htmlFor={f("fs")} hint="Needed for your PF declaration">
            <Input id={f("fs")} name="father_or_spouse_name" />
          </Field>
          <Field label="Marital status" htmlFor={f("ms")}>
            <NativeSelect id={f("ms")} name="marital_status" defaultValue="">
              <option value="">Prefer not to say</option>
              <option value="single">Single</option>
              <option value="married">Married</option>
              <option value="widowed">Widowed</option>
              <option value="divorced">Divorced</option>
              <option value="separated">Separated</option>
            </NativeSelect>
          </Field>
          <Field label="Blood group" htmlFor={f("bg")}>
            <NativeSelect id={f("bg")} name="blood_group" defaultValue="">
              <option value="">Not known</option>
              {["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Current address" htmlFor={f("addr")}>
              <Textarea id={f("addr")} name="address_current" rows={3} required />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="same_address" /> My permanent address is the same
          </label>
          <div className="sm:col-span-2">
            <Field label="Permanent address" htmlFor={f("paddr")} hint="Leave empty if you ticked the box above">
              <Textarea id={f("paddr")} name="address_permanent" rows={3} />
            </Field>
          </div>
        </div>
      );
    case "pan":
      return (
        <Field label="PAN" htmlFor={f("pan")} hint="Stored encrypted; only the last 4 characters are shown.">
          <Input id={f("pan")} name="pan" required autoComplete="off" placeholder="ABCDE1234F" maxLength={10} />
        </Field>
      );
    case "aadhaar":
      return (
        <Field
          label="Last 4 digits of your Aadhaar number"
          htmlFor={f("aadhaar")}
          hint="We keep only the last 4 digits. Upload a masked copy below (first 8 digits hidden): download it from the UIDAI website with 'masked Aadhaar' selected."
        >
          <Input id={f("aadhaar")} name="aadhaar_last4" required inputMode="numeric" maxLength={4} autoComplete="off" />
        </Field>
      );
    case "bank":
      return (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Account number" htmlFor={f("acct")} hint="Stored encrypted; only the last 4 digits are shown.">
            <Input id={f("acct")} name="bank_account" required inputMode="numeric" autoComplete="off" />
          </Field>
          <Field label="Account number again" htmlFor={f("acct2")}>
            <Input id={f("acct2")} name="bank_account_confirm" required inputMode="numeric" autoComplete="off" />
          </Field>
          <Field label="IFSC" htmlFor={f("ifsc")}>
            <Input id={f("ifsc")} name="ifsc" required placeholder="HDFC0001234" maxLength={11} />
          </Field>
        </div>
      );
    case "statutory":
      return (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="UAN (if you had PF before)"
            htmlFor={f("uan")}
            hint="12 digits, from your last payslip or the EPFO portal"
          >
            <Input id={f("uan")} name="uan" inputMode="numeric" maxLength={12} />
          </Field>
          <Field label="Previous PF member id (if any)" htmlFor={f("pfid")}>
            <Input id={f("pfid")} name="previous_pf_member_id" />
          </Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="international_worker" /> I am an international worker (not an Indian citizen
            working under an Indian PF)
          </label>
        </div>
      );
    case "emergency":
      return <Rows prefix="contacts" min={1} max={3} label="contact" fields={CONTACT_FIELDS} />;
    case "nominees_pf":
      return (
        <Rows
          prefix="nominees"
          min={1}
          max={10}
          label="nominee"
          fields={NOMINEE_FIELDS}
          scheme={{
            options: [
              ["pf", "PF"],
              ["eps", "EPS (pension)"],
            ],
          }}
          hint="Shares for each scheme must add up to 100%. A nominee under 18 needs a guardian."
        />
      );
    case "nominees_gratuity":
      return (
        <Rows
          prefix="nominees"
          min={1}
          max={10}
          label="nominee"
          fields={NOMINEE_FIELDS}
          hint="Shares must add up to 100%."
        />
      );
    case "nominees_esi":
      return (
        <Rows
          prefix="nominees"
          min={1}
          max={10}
          label="family member"
          fields={NOMINEE_FIELDS.filter((x) => x.name !== "share_percent")}
          hint="Family members covered by ESI (dependants)."
        />
      );
    case "history":
      return <Rows prefix="jobs" min={0} max={10} label="previous job" fields={JOB_FIELDS} />;
    default:
      return null;
  }
}

interface RowField {
  name: string;
  label: string;
  type?: string;
  required?: boolean;
}

const CONTACT_FIELDS: RowField[] = [
  { name: "name", label: "Name", required: true },
  { name: "relationship", label: "Relationship", required: true },
  { name: "phone", label: "Phone", type: "tel", required: true },
];
const NOMINEE_FIELDS: RowField[] = [
  { name: "name", label: "Name", required: true },
  { name: "relationship", label: "Relationship", required: true },
  { name: "date_of_birth", label: "Date of birth", type: "date" },
  { name: "share_percent", label: "Share %", type: "number" },
  { name: "guardian_name", label: "Guardian (if under 18)" },
];
const JOB_FIELDS: RowField[] = [
  { name: "employer", label: "Employer", required: true },
  { name: "designation", label: "Designation" },
  { name: "from_date", label: "From", type: "date", required: true },
  { name: "to_date", label: "To", type: "date" },
  { name: "last_ctc", label: "Last CTC (₹ a year, optional)", type: "number" },
  { name: "reason_for_leaving", label: "Reason for leaving" },
];

function Rows({
  prefix,
  min,
  max,
  label,
  fields,
  scheme,
  hint,
}: {
  prefix: string;
  min: number;
  max: number;
  label: string;
  fields: RowField[];
  scheme?: { options: [string, string][] };
  hint?: string;
}) {
  const [count, setCount] = useState(Math.max(min, 1));
  return (
    <div className="grid gap-4">
      {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
      {Array.from({ length: count }, (_, i) => (
        <fieldset key={i} className="grid gap-3 rounded-md border p-3 sm:grid-cols-2">
          <legend className="px-1 text-sm font-medium">
            {label.charAt(0).toUpperCase() + label.slice(1)} {i + 1}
          </legend>
          {scheme ? (
            <Field label="Scheme" htmlFor={`${prefix}-${i}-scheme`}>
              <NativeSelect
                id={`${prefix}-${i}-scheme`}
                name={`${prefix}.${i}.scheme`}
                defaultValue={scheme.options[0]![0]}
              >
                {scheme.options.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          ) : null}
          {fields.map((fld) => (
            <Field key={fld.name} label={fld.label} htmlFor={`${prefix}-${i}-${fld.name}`}>
              <Input
                id={`${prefix}-${i}-${fld.name}`}
                name={`${prefix}.${i}.${fld.name}`}
                type={fld.type ?? "text"}
                step={fld.type === "number" ? "0.01" : undefined}
                required={fld.required && i < Math.max(min, 1)}
              />
            </Field>
          ))}
        </fieldset>
      ))}
      <div className="flex gap-2">
        {count < max ? (
          <Button type="button" size="sm" variant="outline" onClick={() => setCount((c) => c + 1)}>
            Add another {label}
          </Button>
        ) : null}
        {count > Math.max(min, 1) ? (
          <Button type="button" size="sm" variant="ghost" onClick={() => setCount((c) => c - 1)}>
            Remove the last one
          </Button>
        ) : null}
      </div>
    </div>
  );
}
