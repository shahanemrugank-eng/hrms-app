import "server-only";

import nodemailer, { type Transporter } from "nodemailer";

import { serverEnv } from "@/lib/env/server";

let transporter: Transporter | null = null;

export interface Email {
  to: string;
  subject: string;
  text: string;
}

/**
 * Send a plain-text email. Emails carry a link, never sensitive content (salaries, PAN, reasons).
 * Without SMTP_URL the email is printed to the server console (useful in development).
 */
export async function sendEmail(email: Email): Promise<void> {
  if (!serverEnv.SMTP_URL) {
    console.info(`[email] to=${email.to} subject="${email.subject}"\n${email.text}`);
    return;
  }
  // A small pool with timeouts: bursts share a few connections, and a stuck server fails fast
  // instead of hanging the request.
  if (!transporter) {
    // nodemailer reads transport options from the URL's query string.
    const url = new URL(serverEnv.SMTP_URL);
    for (const [k, v] of Object.entries({
      pool: "true",
      maxConnections: "3",
      connectionTimeout: "10000",
      greetingTimeout: "10000",
      socketTimeout: "20000",
    })) {
      if (!url.searchParams.has(k)) url.searchParams.set(k, v);
    }
    transporter = nodemailer.createTransport(url.toString());
  }
  await transporter.sendMail({ from: serverEnv.EMAIL_FROM, ...email });
}

export function appUrl(path: string): string {
  return new URL(path, serverEnv.NEXT_PUBLIC_APP_URL).toString();
}
