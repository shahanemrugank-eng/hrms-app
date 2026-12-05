"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Field, FormError, SubmitButton, useActionToast, useFormAction } from "@/components/shared/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { commitImport, previewImport, saveTemplate, type ImportSummary } from "@/features/attendance/actions";
import { DATE_FORMATS, DEFAULT_IN_VALUES, DEFAULT_OUT_VALUES, type Mapping } from "@/features/attendance/parse";

export function ImportWizard({
  companyId,
  templates,
  devices,
}: {
  companyId: string;
  templates: { id: string; name: string; fileType: string }[];
  devices: { id: string; name: string }[];
}) {
  const form = useRef<HTMLFormElement>(null);
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "");
  const [summary, setSummary] = useState<(ImportSummary & { done: boolean }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fileType = templates.find((t) => t.id === templateId)?.fileType ?? "csv";

  const run = (commit: boolean) => {
    if (!form.current) return;
    const data = new FormData(form.current);
    start(async () => {
      const res = await (commit ? commitImport(data) : previewImport(data));
      if (res.ok) {
        setError(null);
        setSummary({ ...res.data!, done: commit });
        if (commit) toast.success(res.message ?? "Imported");
      } else {
        setError(res.error);
        setSummary(null);
      }
    });
  };

  if (!templates.length) {
    return (
      <section className="grid gap-2">
        <h2 className="text-lg font-semibold">Import a file</h2>
        <p className="text-sm text-muted-foreground">First add a template below: it says which columns hold what.</p>
      </section>
    );
  }

  return (
    <section className="grid gap-4">
      <h2 className="text-lg font-semibold">Import a file</h2>
      <form
        ref={form}
        className="grid max-w-3xl gap-3 rounded-md border p-4 sm:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(false);
        }}
      >
        <input type="hidden" name="companyId" value={companyId} />
        <Field label="Template" htmlFor="imp-tpl">
          <NativeSelect
            id="imp-tpl"
            name="templateId"
            value={templateId}
            onChange={(e) => {
              setTemplateId(e.target.value);
              setSummary(null);
            }}
          >
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} (.{t.fileType})
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Device (optional)" htmlFor="imp-dev" hint="Which device the file came from, if registered.">
          <NativeSelect id="imp-dev" name="deviceId" defaultValue="" onChange={() => setSummary(null)}>
            <option value="">Not a registered device</option>
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="File" htmlFor="imp-file" hint={`.${fileType}, up to 5 MB and 10,000 punches`}>
          <Input
            id="imp-file"
            name="file"
            type="file"
            accept={`.${fileType}`}
            required
            onChange={() => setSummary(null)}
          />
        </Field>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
          <SubmitButton pending={pending && !summary} variant={summary && !summary.done ? "outline" : "default"}>
            Preview
          </SubmitButton>
          {summary && !summary.done ? (
            <Button type="button" disabled={pending || summary.added === 0} onClick={() => run(true)}>
              {pending ? "Importing…" : `Import ${summary.added} new punch${summary.added === 1 ? "" : "es"}`}
            </Button>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </div>
      </form>

      {summary ? (
        <div className="grid max-w-3xl gap-3 rounded-md border p-4 text-sm" data-testid="import-summary">
          <p className="font-medium">
            {summary.done ? "Imported" : "Preview of"} {summary.fileName}
          </p>
          {summary.previousImport && !summary.done ? (
            <p className="text-amber-700 dark:text-amber-400">
              This file was imported before ({summary.previousImport.file_name}). Only punches not already saved will be
              added.
            </p>
          ) : null}
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4">
            <dt className="text-muted-foreground">Rows read</dt>
            <dd className="tabular-nums">{summary.rowsRead}</dd>
            <dt className="text-muted-foreground">{summary.done ? "Added" : "New punches"}</dt>
            <dd className="tabular-nums" data-testid="summary-added">
              {summary.added}
            </dd>
            <dt className="text-muted-foreground">Already saved</dt>
            <dd className="tabular-nums" data-testid="summary-duplicate">
              {summary.duplicate}
            </dd>
            <dt className="text-muted-foreground">Rows with errors</dt>
            <dd className="tabular-nums">{summary.failed}</dd>
          </dl>
          {summary.unknownPins.length ? (
            <div>
              <p className="font-medium">Unknown pins</p>
              <p className="text-muted-foreground">
                These punches are {summary.done ? "kept" : "imported"} but count for nobody until the pin is mapped.
              </p>
              <ul className="mt-1 flex flex-wrap gap-2">
                {summary.unknownPins.map((p) => (
                  <li key={p.pin}>
                    <Link
                      href={`/attendance/devices?pin=${encodeURIComponent(p.pin)}#map`}
                      className="inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono hover:bg-accent"
                    >
                      {p.pin} <Badge variant="secondary">{p.punches}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {summary.errors.length ? (
            <div>
              <p className="font-medium">Rows that will not be imported</p>
              <ul className="mt-1 max-h-48 overflow-y-auto text-muted-foreground">
                {summary.errors.map((e, i) => (
                  <li key={`${e.row}-${i}`}>
                    Row {e.row}: {e.error}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

type Template = {
  id: string;
  name: string;
  file_type: string;
  date_format: string;
  active: boolean;
  column_mapping: Mapping;
};

function TemplateForm({
  companyId,
  template,
  onDone,
}: {
  companyId: string;
  template?: Template;
  onDone?: () => void;
}) {
  const [state, onSubmit, pending] = useFormAction(saveTemplate);
  useActionToast(state);
  const m = template?.column_mapping;
  const [layout, setLayout] = useState<"punch" | "day">(m?.layout ?? "punch");
  const v = (k: string) => (m ? ((m as Record<string, unknown>)[k] as string | undefined) : undefined) ?? "";
  const listValue = (k: "in_values" | "out_values") => (m?.layout === "punch" && m[k]?.length ? m[k]!.join(", ") : "");
  const id = template?.id ?? "new";
  useEffect(() => {
    if (state?.ok) onDone?.();
  }, [state, onDone]);
  return (
    <form onSubmit={onSubmit} className="grid max-w-3xl gap-3 rounded-md border p-4 sm:grid-cols-3">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="id" value={template?.id ?? ""} />
      <Field label="Name" htmlFor={`t-name-${id}`}>
        <Input
          id={`t-name-${id}`}
          name="name"
          required
          maxLength={80}
          defaultValue={template?.name}
          placeholder="Front gate export"
        />
      </Field>
      <Field label="File type" htmlFor={`t-type-${id}`}>
        <NativeSelect id={`t-type-${id}`} name="file_type" defaultValue={template?.file_type ?? "csv"}>
          <option value="csv">CSV (.csv)</option>
          <option value="xlsx">Excel (.xlsx)</option>
        </NativeSelect>
      </Field>
      <Field label="Date format" htmlFor={`t-fmt-${id}`} hint="How dates are written in the file">
        <NativeSelect id={`t-fmt-${id}`} name="date_format" defaultValue={template?.date_format ?? "DD/MM/YYYY"}>
          {DATE_FORMATS.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Layout" htmlFor={`t-layout-${id}`}>
        <NativeSelect
          id={`t-layout-${id}`}
          name="layout"
          value={layout}
          onChange={(e) => setLayout(e.target.value as "punch" | "day")}
        >
          <option value="punch">One row per punch</option>
          <option value="day">One row per day (in and out columns)</option>
        </NativeSelect>
      </Field>
      <Field label="Pin column" htmlFor={`t-pin-${id}`} hint="The user number on the device">
        <Input id={`t-pin-${id}`} name="pin" required defaultValue={v("pin")} placeholder="Emp Code" />
      </Field>
      {layout === "punch" ? (
        <>
          <Field label="Date-time column" htmlFor={`t-dt-${id}`} hint="Or leave empty and give date + time">
            <Input id={`t-dt-${id}`} name="datetime" defaultValue={v("datetime")} placeholder="Punch Time" />
          </Field>
          <Field label="Date column" htmlFor={`t-d-${id}`}>
            <Input id={`t-d-${id}`} name="date" defaultValue={v("date")} />
          </Field>
          <Field label="Time column" htmlFor={`t-t-${id}`}>
            <Input id={`t-t-${id}`} name="time" defaultValue={v("time")} />
          </Field>
          <Field label="Direction column (optional)" htmlFor={`t-dir-${id}`}>
            <Input id={`t-dir-${id}`} name="direction" defaultValue={v("direction")} placeholder="Status" />
          </Field>
          <Field
            label="Values meaning in"
            htmlFor={`t-in-${id}`}
            hint={`Default: ${DEFAULT_IN_VALUES.slice(0, 4).join(", ")}…`}
          >
            <Input
              id={`t-in-${id}`}
              name="in_values"
              defaultValue={listValue("in_values")}
              placeholder="comma separated"
            />
          </Field>
          <Field
            label="Values meaning out"
            htmlFor={`t-out-${id}`}
            hint={`Default: ${DEFAULT_OUT_VALUES.slice(0, 4).join(", ")}…`}
          >
            <Input
              id={`t-out-${id}`}
              name="out_values"
              defaultValue={listValue("out_values")}
              placeholder="comma separated"
            />
          </Field>
        </>
      ) : (
        <>
          <Field label="Date column" htmlFor={`t-d-${id}`}>
            <Input id={`t-d-${id}`} name="date" required defaultValue={v("date")} placeholder="Date" />
          </Field>
          <Field label="In time column" htmlFor={`t-i-${id}`}>
            <Input id={`t-i-${id}`} name="in" required defaultValue={v("in")} placeholder="In" />
          </Field>
          <Field label="Out time column" htmlFor={`t-o-${id}`} hint="An out before the in is the next morning">
            <Input id={`t-o-${id}`} name="out" required defaultValue={v("out")} placeholder="Out" />
          </Field>
        </>
      )}
      <div className="flex items-center gap-3 sm:col-span-3">
        <SubmitButton pending={pending} pendingLabel="Saving…">
          Save template
        </SubmitButton>
        <FormError state={state} />
      </div>
    </form>
  );
}

export function Templates({
  companyId,
  canWrite,
  templates,
}: {
  companyId: string;
  canWrite: boolean;
  templates: Template[];
}) {
  const [editing, setEditing] = useState<string | null>(templates.length ? null : "new");
  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">Templates</h2>
        {canWrite && editing !== "new" ? (
          <Button size="sm" variant="outline" onClick={() => setEditing("new")}>
            Add template
          </Button>
        ) : null}
      </div>
      <p className="text-sm text-muted-foreground">
        A template maps one device&apos;s export to pin, time and direction. Columns are matched by their header name.
      </p>
      {editing === "new" && canWrite ? <TemplateForm companyId={companyId} onDone={() => setEditing(null)} /> : null}
      {templates.length ? (
        <ul className="max-w-3xl divide-y rounded-md border text-sm">
          {templates.map((t) => (
            <li key={t.id} className="grid gap-2 p-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-medium">{t.name}</span>
                <span className="text-muted-foreground">
                  .{t.file_type} · {t.column_mapping.layout === "day" ? "one row per day" : "one row per punch"} ·{" "}
                  {t.date_format}
                </span>
                {canWrite ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ml-auto"
                    onClick={() => setEditing(editing === t.id ? null : t.id)}
                  >
                    {editing === t.id ? "Close" : "Edit"}
                  </Button>
                ) : null}
              </div>
              {editing === t.id ? <TemplateForm companyId={companyId} template={t} /> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
