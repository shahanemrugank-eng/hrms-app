/**
 * Device simulator for the generic punch API: no hardware needed.
 *
 *   pnpm attendance:simulate --serial SIM-001 --secret hrd_... --pins 1001,1003 [--date 2026-11-18] [--url http://localhost:3000]
 *
 * For each pin it sends an in punch around 09:00 and an out punch around 18:00 (device local time), then sends
 * the same batch again to show that a resend is stored once. Register the device first under
 * Attendance → Devices, and map the pins to people.
 */
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    url: { type: "string", default: "http://localhost:3000" },
    serial: { type: "string" },
    secret: { type: "string" },
    pins: { type: "string", default: "1001" },
    date: { type: "string" },
  },
});

if (!values.serial || !values.secret) {
  console.error("Usage: --serial <serial> --secret <secret> [--pins 1001,1003] [--date YYYY-MM-DD] [--url ...]");
  process.exit(1);
}

const date = values.date ?? new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
const jitter = () => String(Math.floor(Math.random() * 15)).padStart(2, "0");
const punches = values.pins!.split(",").flatMap((pin) => [
  { pin: pin.trim(), time: `${date}T09:${jitter()}:00`, direction: "in" },
  { pin: pin.trim(), time: `${date}T18:${jitter()}:00`, direction: "out" },
]);

async function send(label: string) {
  const res = await fetch(`${values.url}/api/attendance/v1/punches`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Device-Serial": values.serial!,
      Authorization: `Bearer ${values.secret}`,
    },
    body: JSON.stringify({ punches }),
  });
  console.log(label, res.status, await res.text());
  return res.ok;
}

if (await send("first send:")) await send("resend:    ");
