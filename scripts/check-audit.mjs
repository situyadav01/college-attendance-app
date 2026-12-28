import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const allowlistPath = path.resolve("security/audit-allowlist.json");
const allowlist = fs.existsSync(allowlistPath)
  ? JSON.parse(fs.readFileSync(allowlistPath, "utf8"))
  : { entries: [] };

const today = new Date().toISOString().slice(0, 10);
const activeMap = new Map();
const expired = [];

for (const entry of allowlist.entries || []) {
  if (entry.expires < today) {
    expired.push(`${entry.package} (expired ${entry.expires})`);
  } else {
    activeMap.set(entry.package, entry);
  }
}

if (expired.length) {
  console.error("Expired audit allowlist entries:", expired.join(", "));
  process.exit(1);
}

let raw = "";
try {
  raw = execSync("npm audit --omit=dev --json", {
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
  });
} catch (err) {
  raw = err.stdout || "{}";
}

const report = JSON.parse(raw || "{}");
const vulns = Object.values(report.vulnerabilities || {});
const BLOCKED_SEVERITIES = new Set(["high", "critical"]);

const blocked = [];
const allowed = [];

for (const v of vulns) {
  if (!BLOCKED_SEVERITIES.has(v.severity)) continue;
  const entry = activeMap.get(v.name);
  if (entry) {
    allowed.push(`${v.name} (${v.severity}, expires ${entry.expires})`);
  } else {
    blocked.push(`${v.name} (${v.severity})`);
  }
}

console.log(`Audit summary: ${JSON.stringify(report.metadata?.vulnerabilities || {})}`);
if (allowed.length) {
  console.log("Allowlisted (documented & unexpired):", allowed.join(", "));
}
if (blocked.length) {
  console.error("BLOCKED high/critical vulnerabilities:", blocked.join(", "));
  process.exit(1);
}
console.log("Audit gate PASSED.");
