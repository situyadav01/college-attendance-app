/**
 * Server-side CLI ONLY (never exposed over HTTP):
 *   npm run admin:reset-password -- --email admin@college.edu
 *   (Reads new password interactively from stdin or --password <value> flag)
 */
import "dotenv/config";
import readline from "readline";
import mongoose from "mongoose";
import { checkStrongPassword } from "@attendance/shared";
import { RefreshTokenModel } from "../modules/auth/refreshToken.model";
import { recordAudit } from "../modules/audit/audit.service";

const User = require("../../models/User");

function getArg(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx === -1) return undefined;
  return process.argv[idx + 1];
}

function promptPassword(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(question, (ans) => {
      rl.close();
      resolve(ans.trim());
    });
  });
}

export async function resetAdminPasswordByEmail(
  emailRaw: string,
  newPassword: string
): Promise<{ userId: string; email: string }> {
  const email = emailRaw.trim().toLowerCase();
  if (!email) {
    throw new Error("Admin email is required.");
  }

  const user = await User.findOne({ email, deletedAt: null });
  if (!user) {
    throw new Error(`No active user found for email: ${email}`);
  }
  if (!["college_admin", "admin"].includes(user.role)) {
    throw new Error(`User ${email} has role "${user.role}" (expected college_admin).`);
  }

  const pwErr = checkStrongPassword(newPassword, { name: user.name, email: user.email });
  if (pwErr) {
    throw new Error(pwErr);
  }

  user.password = newPassword;
  user.mustChangePassword = false;
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  await user.save();

  await RefreshTokenModel.updateMany(
    { userId: user._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );

  await recordAudit({
    collegeId: user.collegeId ? String(user.collegeId) : null,
    actorId: String(user._id),
    actorRole: "system_cli",
    action: "admin.password_reset_cli",
    entityType: "User",
    entityId: String(user._id),
  });

  return { userId: String(user._id), email };
}

async function main() {
  const email = getArg("email")?.trim().toLowerCase();
  if (!email) {
    console.error("Usage: npm run admin:reset-password -- --email <admin-email>");
    process.exit(1);
  }

  let newPassword = getArg("password");
  if (!newPassword) {
    newPassword = await promptPassword("Enter new strong password (min 8 characters): ");
  }
  const prelimErr = checkStrongPassword(newPassword || "", { email });
  if (prelimErr) {
    console.error(prelimErr);
    process.exit(1);
  }

  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) {
    console.error("MONGO_URI is required in server/.env");
    process.exit(1);
  }

  await mongoose.connect(mongoUri);
  try {
    const result = await resetAdminPasswordByEmail(email, newPassword);
    console.log(`Password reset successfully for ${result.email}. Active sessions revoked.`);
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error("CLI reset failed:", err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
