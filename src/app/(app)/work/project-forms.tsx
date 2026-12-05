"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { Field, FormError, SubmitButton } from "@/components/shared/form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { saveProject } from "@/features/work/actions";
import { toast } from "sonner";

export interface ProjectValues {
  id: string;
  name: string;
  code: string;
  description: string | null;
  owner_id: string;
  status: "active" | "on_hold" | "closed";
  start_date: string | null;
  end_date: string | null;
}

export function ProjectForm({
  companyId,
  project,
  isAdmin,
  people,
  me,
  onDone,
}: {
  companyId: string;
  project?: ProjectValues;
  isAdmin: boolean;
  people: { id: string; label: string }[];
  me: string | null;
  onDone?: (id: string) => void;
}) {
  const [state, action] = useActionState(saveProject, null);
  useEffect(() => {
    if (state?.ok) {
      toast.success(state.message ?? "Saved");
      onDone?.(state.data);
    }
  }, [state, onDone]);
  const k = project?.id ?? "new";
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="id" value={project?.id ?? ""} />
      <Field label="Name" htmlFor={`p-name-${k}`}>
        <Input id={`p-name-${k}`} name="name" defaultValue={project?.name} required />
      </Field>
      <Field label="Code" htmlFor={`p-code-${k}`} hint={project ? "Codes cannot change." : "e.g. WEB"}>
        <Input
          id={`p-code-${k}`}
          name="code"
          defaultValue={project?.code}
          required
          readOnly={!!project}
          maxLength={10}
        />
      </Field>
      <div className="sm:col-span-2">
        <Field label="Description" htmlFor={`p-desc-${k}`}>
          <Textarea id={`p-desc-${k}`} name="description" rows={2} defaultValue={project?.description ?? ""} />
        </Field>
      </div>
      {isAdmin ? (
        <Field label="Owner" htmlFor={`p-owner-${k}`}>
          <NativeSelect id={`p-owner-${k}`} name="ownerId" defaultValue={project?.owner_id ?? me ?? ""} required>
            <option value="" disabled>
              Choose…
            </option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </NativeSelect>
        </Field>
      ) : null}
      {project ? (
        <Field label="Status" htmlFor={`p-status-${k}`} hint="Closed projects take no new tasks.">
          <NativeSelect id={`p-status-${k}`} name="status" defaultValue={project.status}>
            <option value="active">Active</option>
            <option value="on_hold">On hold</option>
            <option value="closed">Closed</option>
          </NativeSelect>
        </Field>
      ) : null}
      <Field label="Start date" htmlFor={`p-start-${k}`}>
        <Input id={`p-start-${k}`} name="startDate" type="date" defaultValue={project?.start_date ?? ""} />
      </Field>
      <Field label="End date" htmlFor={`p-end-${k}`}>
        <Input id={`p-end-${k}`} name="endDate" type="date" defaultValue={project?.end_date ?? ""} />
      </Field>
      <div className="grid gap-2 sm:col-span-2">
        <FormError state={state} />
        <div>
          <SubmitButton pendingLabel="Saving…">{project ? "Save project" : "Create project"}</SubmitButton>
        </div>
      </div>
    </form>
  );
}

export function NewProject(props: {
  companyId: string;
  isAdmin: boolean;
  people: { id: string; label: string }[];
  me: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <div>
        <Button onClick={() => setOpen(true)}>New project</Button>
      </div>
    );
  }
  return (
    <Card>
      <CardHeader className="flex flex-row items-center">
        <CardTitle className="flex-1">New project</CardTitle>
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Close
        </Button>
      </CardHeader>
      <CardContent>
        <ProjectForm {...props} onDone={(id) => router.push(`/work/projects/${id}`)} />
      </CardContent>
    </Card>
  );
}
