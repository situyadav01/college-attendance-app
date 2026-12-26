/**
 * Server-side CLI ONLY (never exposed over HTTP):
 *   npm run admin:reset-password -- --email admin@college.edu
 *   (Reads new password interactively from stdin or --password <value> flag)
 */
import "dotenv/config";
import readline from "readline";
import mongoose from "mongoose";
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

async function main() {
  const email = getArg("email")?.trim().toLowerCase();
  if (!email) {
    console.error("Usage: npm run admin:reset-password -- --email <admin-email>");
    process.exit(1);
  }

  let newPassword = getArg("password");
  if (!newPassword) {
    newPassword = await promptPassword("Enter new password (min 6 characters): ");
  }
  if (!newPassword || newPassword.length < 6) {
    console.error("Password must be at least 6 characters.");
    process.exit(1);
  }

  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) {
    console.error("MONGO_URI is required in server/.env");
    process.exit(1);
  }

  await mongoose.connect(mongoUri);
  try {
    const user = await User.findOne({ email, deletedAt: null });
    if (!user) {
      console.error(`No active user found for email: ${email}`);
      process.exit(1);
    }
    if (!["college_admin", "admin"].includes(user.role)) {
      console.error(`User ${email} has role "${user.role}" (expected college_admin).`);
      process.exit(1);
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

    console.log(`Password reset successfully for ${email}. Active sessions revoked.`);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error("CLI reset failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
