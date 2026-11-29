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
  transporter ??= nodemailer.createTransport(serverEnv.SMTP_URL);
  await transporter.sendMail({ from: serverEnv.EMAIL_FROM, ...email });
}

export function appUrl(path: string): string {
  return new URL(path, serverEnv.NEXT_PUBLIC_APP_URL).toString();
}
