import nodemailer from "nodemailer";
import { jobQueue } from "./queue/queue";
import { logger } from "./logger";
import { escapeHtml } from "./utils/safeOutput";
import { NotificationModel } from "../modules/notifications/notification.model";

export interface MailJobInput {
  to: string;
  subject: string;
  html: string;
  collegeId?: string | null;
  recipientId?: string | null;
  type?: "system" | "approval" | "monthly_report" | "announcement";
}

function getTransporter() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) {
    return null;
  }
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
}

export async function sendMailDirect(opts: { to: string; subject: string; html: string }): Promise<{ skipped?: boolean; messageId?: string }> {
  const transporter = getTransporter();
  if (!transporter) {
    logger.warn({ subject: opts.subject }, "SMTP not configured; email delivery skipped");
    return { skipped: true };
  }
  const from = process.env.MAIL_FROM || "College Attendance <no-reply@college.edu>";
  const info = await transporter.sendMail({
    from,
    to: opts.to,
    subject: opts.subject,
    html: opts.html,
  });
  return { messageId: info.messageId };
}

jobQueue.register("send-email", async (data) => {
  const payload = data as unknown as MailJobInput;
  try {
    const res = await sendMailDirect({
      to: payload.to,
      subject: payload.subject,
      html: payload.html,
    });
    if (payload.recipientId) {
      await NotificationModel.create({
        collegeId: payload.collegeId || null,
        recipientId: payload.recipientId,
        channel: "email",
        type: payload.type || "system",
        title: payload.subject,
        body: res.skipped ? "SMTP not configured (email skipped)" : "Email dispatched successfully",
        deliveryStatus: res.skipped ? "queued" : "sent",
        sentAt: res.skipped ? null : new Date(),
      });
    }
    return res;
  } catch (err) {
    if (payload.recipientId) {
      await NotificationModel.create({
        collegeId: payload.collegeId || null,
        recipientId: payload.recipientId,
        channel: "email",
        type: payload.type || "system",
        title: payload.subject,
        body: "Email delivery failed after retry",
        deliveryStatus: "failed",
        error: err instanceof Error ? err.message : "SMTP error",
      }).catch(() => {});
    }
    throw err;
  }
});

export async function queueEmail(input: MailJobInput) {
  return jobQueue.enqueue("send-email", input as unknown as Record<string, unknown>, {
    maxRetries: 2,
  });
}

export function buildActivationEmailHtml(opts: {
  name: string;
  collegeName: string;
  code: string;
  expiresDays: number;
}): string {
  return `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;line-height:1.5">
  <h2>${escapeHtml(opts.collegeName)} — Activate your account</h2>
  <p>Hello <b>${escapeHtml(opts.name)}</b>,</p>
  <p>Your account has been created. Use the one-time activation code below on the <b>Claim account</b> page to set your own password:</p>
  <p style="font-size:24px;font-weight:bold;letter-spacing:2px;background:#eff6ff;border:1px solid #bfdbfe;padding:12px 16px;text-align:center;border-radius:8px">${escapeHtml(opts.code)}</p>
  <p style="color:#475569;font-size:13px">This code expires in ${escapeHtml(opts.expiresDays)} days and can only be used once. Do not share it with anyone.</p>
</div>`;
}

export function buildResetCodeEmailHtml(opts: {
  name: string;
  collegeName: string;
  codeOrToken: string;
  expiresLabel: string;
}): string {
  return `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;line-height:1.5">
  <h2>${escapeHtml(opts.collegeName)} — Password Reset</h2>
  <p>Hello <b>${escapeHtml(opts.name)}</b>,</p>
  <p>Use the one-time reset token below to set a new password:</p>
  <p style="font-size:16px;font-weight:bold;word-break:break-all;background:#f8fafc;border:1px solid #cbd5e1;padding:12px;border-radius:8px">${escapeHtml(opts.codeOrToken)}</p>
  <p style="color:#475569;font-size:13px">Valid for ${escapeHtml(opts.expiresLabel)}. If you did not request this, you can safely ignore this email.</p>
</div>`;
}
