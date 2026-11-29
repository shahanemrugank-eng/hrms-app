import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { AttendanceOff, requireAttendancePage } from "@/features/attendance/page";
import { appUrl } from "@/lib/email";
import { formatDate, formatDateTime } from "@/lib/dates";

import { AttendanceTabs } from "../attendance-tabs";
import { DeviceList, PinMapping, RegisterDevice } from "./devices-client";

export const metadata: Metadata = { title: "Devices and pins" };

export default async function DevicesPage({ searchParams }: { searchParams: Promise<{ pin?: string }> }) {
  const { company, supabase, enabled, isAdmin, canWrite } = await requireAttendancePage(
    "attendance.manage",
    "/attendance/devices",
  );
  if (!enabled) return <AttendanceOff isAdmin={isAdmin} />;
  const pin = (await searchParams).pin;
  const [{ data: devices }, { data: maps }, { data: people }] = await Promise.all([
    supabase
      .from("attendance_devices")
      .select("id, name, serial_number, location, vendor, model, adapter, status, last_seen_at")
      .eq("company_id", company.id)
      .order("name"),
    supabase
      .from("device_user_map")
      .select("id, device_pin, device_id, employee_id, valid_from, valid_to")
      .eq("company_id", company.id)
      .order("device_pin"),
    supabase.rpc("company_directory", { p_company_id: company.id }),
  ]);
  const names = new Map((people ?? []).map((p) => [p.employee_id, `${p.full_name || p.email} (${p.code})`]));
  const deviceNames = new Map((devices ?? []).map((d) => [d.id, d.name]));
  const endpoint = appUrl("/api/attendance/v1/punches");

  return (
    <>
      <PageHeader title="Attendance" description="Devices that send punches, and which person each device pin is." />
      <AttendanceTabs current="devices" team admin />
      <div className="grid gap-10">
        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">Devices</h2>
          <p className="max-w-3xl text-sm text-muted-foreground">
            A device (or the relay or vendor software next to it) sends punches to the punch API with its serial number
            and secret. Any make works; files from devices that cannot send can be imported instead.
          </p>
          <DeviceList
            companyId={company.id}
            canWrite={canWrite}
            devices={(devices ?? []).map((d) => ({
              id: d.id,
              name: d.name,
              serial: d.serial_number,
              detail: [d.location, d.vendor, d.model].filter(Boolean).join(" · "),
              status: d.status,
              lastSeen: d.last_seen_at ? formatDateTime(new Date(d.last_seen_at), company.timezone) : null,
            }))}
          />
          {canWrite ? <RegisterDevice companyId={company.id} endpoint={endpoint} /> : null}
        </section>

        <PinMapping
          companyId={company.id}
          canWrite={canWrite}
          initialPin={pin && /^[A-Za-z0-9._-]{1,32}$/.test(pin) ? pin : ""}
          devices={(devices ?? []).map((d) => ({ id: d.id, name: d.name }))}
          people={(people ?? [])
            .filter((p) => p.membership_status === "active" && !p.exit_date)
            .map((p) => ({ id: p.employee_id, label: `${p.full_name || p.email} (${p.code})`, code: p.code }))}
          maps={(maps ?? []).map((m) => ({
            id: m.id,
            pin: m.device_pin,
            device: m.device_id ? (deviceNames.get(m.device_id) ?? "—") : "All devices",
            person: names.get(m.employee_id) ?? "—",
            from: m.valid_from === "2000-01-01" ? "always" : formatDate(m.valid_from),
            to: m.valid_to ? formatDate(m.valid_to) : null,
          }))}
        />
      </div>
    </>
  );
}
