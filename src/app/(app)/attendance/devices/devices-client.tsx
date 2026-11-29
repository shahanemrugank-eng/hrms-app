"use client";

import { useActionState, useState, useTransition } from "react";
import { toast } from "sonner";

import { Field, FormError, SubmitButton, useFormAction } from "@/components/shared/form";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { endMapping, mapPin, registerDevice, rotateDeviceSecret, setDeviceStatus } from "@/features/attendance/actions";
import type { ActionResult } from "@/lib/action";

function SecretOnce({ serial, secret, endpoint }: { serial: string; secret: string; endpoint?: string }) {
  return (
    <div
      className="grid gap-2 rounded-md border border-amber-500/50 bg-amber-50 p-3 text-sm dark:bg-amber-950/30"
      role="status"
    >
      <p className="font-medium">Copy this secret now: it is shown only once.</p>
      <code className="break-all rounded bg-background px-2 py-1 font-mono text-xs" data-testid="device-secret">
        {secret}
      </code>
      {endpoint ? (
        <pre className="overflow-x-auto rounded bg-background p-2 text-xs">{`curl -X POST ${endpoint} \\
  -H "X-Device-Serial: ${serial}" \\
  -H "Authorization: Bearer ${secret}" \\
  -H "Content-Type: application/json" \\
  -d '{"punches":[{"pin":"1001","time":"2026-11-18T09:00:00","direction":"in"}]}'`}</pre>
      ) : null}
    </div>
  );
}

export function DeviceList({
  companyId,
  canWrite,
  devices,
}: {
  companyId: string;
  canWrite: boolean;
  devices: { id: string; name: string; serial: string; detail: string; status: string; lastSeen: string | null }[];
}) {
  const [pending, start] = useTransition();
  const [secret, setSecret] = useState<{ id: string; serial: string; secret: string } | null>(null);
  if (!devices.length) return <EmptyState title="No devices yet" description="Register one to let it send punches." />;
  return (
    <ul className="max-w-3xl divide-y rounded-md border text-sm">
      {devices.map((d) => (
        <li key={d.id} className="grid gap-2 p-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-medium">{d.name}</span>
            <span className="font-mono text-xs">{d.serial}</span>
            <StatusBadge status={d.status} />
            <span className="text-muted-foreground">
              {d.detail ? `${d.detail} · ` : ""}
              {d.lastSeen ? `last seen ${d.lastSeen}` : "never seen"}
            </span>
            {canWrite ? (
              <span className="ml-auto flex gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => {
                    if (!window.confirm("Create a new secret? The device stops working until it has the new one."))
                      return;
                    start(async () => {
                      const res = await rotateDeviceSecret(companyId, d.id);
                      if (res.ok) {
                        setSecret({ id: d.id, serial: d.serial, secret: res.data!.secret });
                        toast.success(res.message ?? "New secret");
                      } else toast.error(res.error);
                    });
                  }}
                >
                  New secret
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const res = await setDeviceStatus(companyId, d.id, d.status === "active" ? "disabled" : "active");
                      if (res.ok) toast.success(res.message ?? "Saved");
                      else toast.error(res.error);
                    })
                  }
                >
                  {d.status === "active" ? "Disable" : "Enable"}
                </Button>
              </span>
            ) : null}
          </div>
          {secret?.id === d.id ? <SecretOnce serial={secret.serial} secret={secret.secret} /> : null}
        </li>
      ))}
    </ul>
  );
}

export function RegisterDevice({ companyId, endpoint }: { companyId: string; endpoint: string }) {
  const [open, setOpen] = useState(false);
  const [state, onSubmit, pending] = useFormAction(registerDevice);
  if (state?.ok && state.data) {
    return (
      <div className="grid max-w-3xl gap-3">
        <SecretOnce serial={state.data.serial} secret={state.data.secret} endpoint={endpoint} />
        <div>
          <Button variant="outline" onClick={() => window.location.reload()}>
            Done
          </Button>
        </div>
      </div>
    );
  }
  if (!open) {
    return (
      <div>
        <Button variant="outline" onClick={() => setOpen(true)}>
          Register a device
        </Button>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} className="grid max-w-3xl gap-3 rounded-md border p-4 sm:grid-cols-3">
      <input type="hidden" name="companyId" value={companyId} />
      <Field label="Name" htmlFor="dv-name">
        <Input id="dv-name" name="name" required maxLength={80} placeholder="Front gate" />
      </Field>
      <Field label="Serial number" htmlFor="dv-serial" hint="As printed on the device">
        <Input id="dv-serial" name="serial" required pattern="[A-Za-z0-9._:\-]{3,64}" />
      </Field>
      <Field label="Location" htmlFor="dv-loc">
        <Input id="dv-loc" name="location" maxLength={120} />
      </Field>
      <Field label="Make (optional)" htmlFor="dv-vendor">
        <Input id="dv-vendor" name="vendor" maxLength={60} />
      </Field>
      <Field label="Model (optional)" htmlFor="dv-model">
        <Input id="dv-model" name="model" maxLength={60} />
      </Field>
      <div className="flex items-center gap-3 sm:col-span-3">
        <SubmitButton pending={pending} pendingLabel="Registering…">
          Register
        </SubmitButton>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <FormError state={state} />
      </div>
    </form>
  );
}

export function PinMapping({
  companyId,
  canWrite,
  initialPin,
  devices,
  people,
  maps,
}: {
  companyId: string;
  canWrite: boolean;
  initialPin: string;
  devices: { id: string; name: string }[];
  people: { id: string; label: string; code: string }[];
  maps: { id: string; pin: string; device: string; person: string; from: string; to: string | null }[];
}) {
  const [pin, setPin] = useState(initialPin);
  // Toast here: a successful mapping reloads the list (and the unknown pin disappears).
  const [state, action] = useActionState(async (prev: ActionResult | null, form: FormData) => {
    const res = await mapPin(prev, form);
    if (res.ok) {
      toast.success(res.message ?? "Mapped");
      setPin("");
    }
    return res;
  }, null);
  const [pending, start] = useTransition();
  const suggested = people.find((p) => p.code.toLowerCase() === pin.trim().toLowerCase())?.id ?? "";
  return (
    <section className="grid gap-3" id="map">
      <h2 className="text-lg font-semibold">Pins</h2>
      <p className="max-w-3xl text-sm text-muted-foreground">
        Each person has a pin (user number) on the device. Mapping a pin, even later, updates the days of punches
        already received.
      </p>
      {canWrite ? (
        <form action={action} className="grid max-w-3xl gap-3 rounded-md border p-4 sm:grid-cols-4">
          <input type="hidden" name="companyId" value={companyId} />
          <Field label="Pin" htmlFor="map-pin">
            <Input
              id="map-pin"
              name="pin"
              required
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              maxLength={32}
            />
          </Field>
          <Field label="Person" htmlFor="map-emp">
            <NativeSelect id="map-emp" name="employeeId" required key={suggested} defaultValue={suggested}>
              <option value="">Choose…</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Device" htmlFor="map-dev">
            <NativeSelect id="map-dev" name="deviceId" defaultValue="">
              <option value="">All devices</option>
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="From (optional)" htmlFor="map-from" hint="Empty = all their punches">
            <Input id="map-from" name="validFrom" type="date" />
          </Field>
          <div className="flex items-center gap-3 sm:col-span-4">
            <SubmitButton pendingLabel="Mapping…">Map pin</SubmitButton>
            <FormError state={state} />
          </div>
        </form>
      ) : null}
      {maps.length ? (
        <ul className="max-w-3xl divide-y rounded-md border text-sm">
          {maps.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 p-3">
              <span className="font-mono font-medium">{m.pin}</span>
              <span>{m.person}</span>
              <span className="text-muted-foreground">
                {m.device} · from {m.from}
                {m.to ? ` to ${m.to}` : ""}
              </span>
              {canWrite && !m.to ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto"
                  disabled={pending}
                  onClick={() => {
                    const to = window.prompt("Last day this pin means this person (YYYY-MM-DD)?") ?? "";
                    if (!to.trim()) return;
                    start(async () => {
                      const res = await endMapping(companyId, m.id, to.trim());
                      if (res.ok) toast.success(res.message ?? "Ended");
                      else toast.error(res.error);
                    });
                  }}
                >
                  End
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
