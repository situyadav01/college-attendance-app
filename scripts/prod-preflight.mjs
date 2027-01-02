/**
 * Production Preflight Validator (Read-Only — never prints secrets or personal emails).
 *
 * Checks:
 *  1. Environment security checks (NODE_ENV, JWT_SECRET, ADMIN_SECRET, CLIENT_URL, TRUST_PROXY,
 *     ENABLE_API_DOCS, SMTP_ENABLED / ALLOW_NO_SMTP, COOKIE_SAMESITE).
 *  2. Audit allowlist expiry warnings / failures.
 *  3. Optional read-only database readiness checks via MONGO_URI (skip with --env-only):
 *     - College count === 1
 *     - Zero @demo.edu accounts
 *     - At least 1 active college_admin (warns if none have TOTP 2FA enabled)
 *
 * Usage:
 *   npm run prod:preflight
 *   node scripts/prod-preflight.mjs --env-only
 */
import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { fileURLToPath } from "url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, "..");
const serverRequire = createRequire(path.resolve(rootDir, "server/package.json"));
const dotenv = serverRequire("dotenv");
const mongoose = serverRequire("mongoose");

const envPath = path.resolve(rootDir, "server/.env");
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath, override: false });
}

const envOnly = process.argv.includes("--env-only");
const results = [];

function check(label, ok, detail, severity = "fail") {
  results.push({ label, ok, detail, severity });
}

function isPlaceholder(value) {
  if (!value) return true;
  return /change_this|example|placeholder|replace_me|your_|default_secret/i.test(value);
}

// 1. Environment checks
const nodeEnv = process.env.NODE_ENV || "";
check("NODE_ENV is production", nodeEnv === "production", `got "${nodeEnv || "(unset)"}"`);

const jwtSecret = process.env.JWT_SECRET || "";
check(
  "JWT_SECRET >= 32 chars & non-placeholder",
  jwtSecret.length >= 32 && !isPlaceholder(jwtSecret),
  `length=${jwtSecret.length}, placeholder=${isPlaceholder(jwtSecret)}`
);

const adminSecret = process.env.ADMIN_SECRET || "";
check(
  "ADMIN_SECRET >= 16 chars & non-placeholder",
  adminSecret.length >= 16 && !isPlaceholder(adminSecret),
  `length=${adminSecret.length}, placeholder=${isPlaceholder(adminSecret)}`
);

const clientUrl = process.env.CLIENT_URL || "";
const origins = clientUrl
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const originsOk =
  origins.length > 0 &&
  origins.every((o) => o.startsWith("https://") && !o.includes("*") && !/localhost|127\.0\.0\.1/i.test(o));
check(
  "CLIENT_URL uses HTTPS, no wildcard, no localhost",
  originsOk,
  origins.length ? `${origins.length} origin(s) configured` : "missing"
);

const trustProxy = Number(process.env.TRUST_PROXY || 0);
check("TRUST_PROXY >= 1 behind reverse proxy", trustProxy >= 1, `TRUST_PROXY=${trustProxy}`);

const enableDocs = (process.env.ENABLE_API_DOCS || "false").toLowerCase() === "true";
check("ENABLE_API_DOCS is disabled", !enableDocs, `ENABLE_API_DOCS=${enableDocs}`);

const smtpEnabled = (process.env.SMTP_ENABLED || "false").toLowerCase() === "true";
const allowNoSmtp = (process.env.ALLOW_NO_SMTP || "false").toLowerCase() === "true";
const smtpReady =
  smtpEnabled &&
  Boolean((process.env.SMTP_HOST || "").trim()) &&
  Boolean((process.env.SMTP_USER || "").trim()) &&
  Boolean((process.env.SMTP_PASS || "").trim());
check(
  "SMTP configured (or ALLOW_NO_SMTP=true explicitly set)",
  smtpReady || allowNoSmtp,
  smtpReady
    ? "SMTP_ENABLED=true with host/user/pass present"
    : allowNoSmtp
      ? "ALLOW_NO_SMTP=true (offline pilot bypass)"
      : "SMTP_ENABLED is false and ALLOW_NO_SMTP is not true"
);
if (!smtpReady && allowNoSmtp) {
  check(
    "Live outbound SMTP enabled",
    false,
    "ALLOW_NO_SMTP=true bypasses email delivery; configure SMTP before real launch",
    "warn"
  );
}

const sentryDsn = (process.env.SENTRY_DSN || "").trim();
check(
  "Error tracking (SENTRY_DSN) configured",
  Boolean(sentryDsn),
  sentryDsn ? "configured" : "empty (5xx errors logged only to stdout)",
  "warn"
);

// 2. Audit allowlist expiry check
const allowlistPath = path.resolve(rootDir, "security/audit-allowlist.json");
if (fs.existsSync(allowlistPath)) {
  const allowlist = JSON.parse(fs.readFileSync(allowlistPath, "utf8"));
  const now = new Date();
  const soonCutoff = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const expired = [];
  const expiringSoon = [];
  for (const entry of allowlist.entries || []) {
    const exp = new Date(entry.expires);
    if (Number.isNaN(exp.getTime()) || exp < now) {
      expired.push(`${entry.package}(${entry.expires})`);
    } else if (exp <= soonCutoff) {
      expiringSoon.push(`${entry.package}(${entry.expires})`);
    }
  }
  check(
    "Audit allowlist has no expired entries",
    expired.length === 0,
    expired.length ? `expired: ${expired.join(", ")}` : "all entries unexpired"
  );
  if (expiringSoon.length) {
    check(
      "Audit allowlist entries expiring within 30 days",
      false,
      expiringSoon.join(", "),
      "warn"
    );
  }
}

// 3. Optional read-only database readiness checks
if (!envOnly && process.env.MONGO_URI) {
  let connected = false;
  try {
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 8000 });
    connected = true;
    const db = mongoose.connection.db;

    const collegeCount = await db.collection("colleges").countDocuments({});
    check("Exactly 1 College configured", collegeCount === 1, `count=${collegeCount}`);

    const demoCount = await db.collection("users").countDocuments({
      email: { $regex: /@demo\.edu$/i },
      deletedAt: null,
    });
    check(
      "Zero @demo.edu accounts in target database",
      demoCount === 0,
      `found=${demoCount} active @demo.edu account(s)`
    );

    const adminCount = await db.collection("users").countDocuments({
      role: { $in: ["college_admin", "admin"] },
      active: true,
      deletedAt: null,
    });
    check("At least 1 active College Admin", adminCount >= 1, `count=${adminCount}`);

    const admin2faCount = await db.collection("users").countDocuments({
      role: { $in: ["college_admin", "admin"] },
      active: true,
      deletedAt: null,
      totpEnabled: true,
    });
    check(
      "College Admin has TOTP 2FA enabled",
      admin2faCount >= 1,
      `${admin2faCount}/${adminCount} active admin(s) have 2FA enabled`,
      "warn"
    );
  } catch (err) {
    check(
      "Database connectivity (read-only)",
      false,
      err instanceof Error ? err.message : String(err)
    );
  } finally {
    if (connected) await mongoose.disconnect();
  }
} else if (!envOnly) {
  check("MONGO_URI present for DB checks", false, "MONGO_URI is unset");
}

// Report
let failCount = 0;
let warnCount = 0;
for (const r of results) {
  const icon = r.ok ? "PASS" : r.severity === "warn" ? "WARN" : "FAIL";
  if (!r.ok && r.severity === "fail") failCount += 1;
  if (!r.ok && r.severity === "warn") warnCount += 1;
  console.log(`[${icon}] ${r.label} — ${r.detail}`);
}

console.log(
  `\nPreflight summary: ${results.length - failCount - warnCount} passed, ${warnCount} warnings, ${failCount} failed.`
);
process.exit(failCount > 0 ? 1 : 0);
