/**
 * Verifies SMTP configuration by sending one test email:
 *   npm run mail:test -- --to you@gmail.com
 */
import "dotenv/config";
import { sendMailDirect } from "../core/mail";
import { escapeHtml } from "../core/utils/safeOutput";

async function main() {
  const idx = process.argv.indexOf("--to");
  const to = idx !== -1 ? process.argv[idx + 1] : process.env.SMTP_USER;
  if (!to) {
    console.error("Usage: npm run mail:test -- --to <recipient-email>");
    process.exit(1);
  }
  const result = await sendMailDirect({
    to,
    subject: "Attendance Portal — SMTP Test Email",
    html: `<p>SMTP configuration works! Sent at ${escapeHtml(new Date().toISOString())}.</p>`,
  });
  if (result.skipped) {
    console.error("SMTP is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS in server/.env");
    process.exit(1);
  }
  console.log(`Test email sent successfully (messageId: ${result.messageId || "ok"})`);
}

main().catch((err) => {
  console.error("Mail test failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
