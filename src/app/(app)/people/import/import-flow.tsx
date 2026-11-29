"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { commitImport, previewImport, type ImportPreview } from "@/features/people/actions";
import { IMPORT_COLUMNS } from "@/features/people/schemas";
import { cn } from "@/lib/utils";

export function ImportFlow({ companyId }: { companyId: string }) {
  const router = useRouter();
  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [pending, start] = useTransition();

  async function onFile(file: File | undefined) {
    setPreview(null);
    if (!file) return;
    if (file.size > 2_000_000) return toast.error("The file is too large (max 2 MB).");
    const text = await file.text();
    setCsv(text);
    setFileName(file.name);
    start(async () => {
      const res = await previewImport(companyId, text);
      if (res.ok) setPreview(res.data);
      else toast.error(res.error);
    });
  }

  function commit() {
    if (!csv) return;
    start(async () => {
      const res = await commitImport(companyId, csv);
      if (!res.ok) return void toast.error(res.error);
      if (res.data.errors.length) {
        setPreview((p) => (p ? { ...p, errors: res.data.errors } : p));
        return void toast.error("Nothing was imported. Fix the rows marked below.");
      }
      toast.success(res.message ?? "Imported");
      router.push("/people");
    });
  }

  const errorsByRow = new Map<number, string[]>();
  for (const e of preview?.errors ?? []) {
    errorsByRow.set(e.row, [...(errorsByRow.get(e.row) ?? []), `${e.field}: ${e.message}`]);
  }
  const fileErrors = (preview?.errors ?? []).filter((e) => e.row === 0);

  return (
    <div className="grid gap-6">
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>1. Prepare the file</CardTitle>
          <CardDescription>
            Columns: {IMPORT_COLUMNS.join(", ")}. Only email, code and join_date are required. Dates as YYYY-MM-DD;
            manager_code may refer to a row in the same file. Departments and work weeks must already exist.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-4">
          <Button asChild variant="outline">
            <a href="/people/import/template" download>
              <Download /> Download template
            </a>
          </Button>
          <div className="grid gap-2">
            <Label htmlFor="csv-file">2. Choose the CSV</Label>
            <Input id="csv-file" type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} />
          </div>
        </CardContent>
      </Card>

      {pending && !preview ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Checking {fileName}…
        </p>
      ) : null}

      {preview ? (
        <section className="grid gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-semibold">3. Preview</h2>
            <span className="text-sm text-muted-foreground" role="status">
              {preview.rows.length} rows ·{" "}
              {preview.errors.length ? (
                <span className="text-destructive">
                  {errorsByRow.size || 1} with problems — nothing will be imported
                </span>
              ) : (
                "no problems found"
              )}
            </span>
            <Button className="ml-auto" disabled={pending || preview.errors.length > 0} onClick={commit}>
              {pending ? <Loader2 className="animate-spin" /> : null} Import {preview.rows.length} people
            </Button>
          </div>
          {fileErrors.map((e) => (
            <p key={e.message} role="alert" className="text-sm text-destructive">
              {e.message}
            </p>
          ))}
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Row</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Code</TableHead>
                  <TableHead>Manager</TableHead>
                  <TableHead>Join date</TableHead>
                  <TableHead>Problems</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {preview.rows.map((r, i) => {
                  const problems = errorsByRow.get(i + 1);
                  return (
                    <TableRow key={i} className={cn(problems && "bg-destructive/5")}>
                      <TableCell>{i + 1}</TableCell>
                      <TableCell>{r.email}</TableCell>
                      <TableCell>{r.full_name}</TableCell>
                      <TableCell>{r.code}</TableCell>
                      <TableCell>{r.manager_code}</TableCell>
                      <TableCell>{r.join_date}</TableCell>
                      <TableCell className="text-destructive whitespace-normal">{problems?.join("; ") ?? ""}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
