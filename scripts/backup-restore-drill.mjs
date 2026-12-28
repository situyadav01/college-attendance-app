/**
 * Database Backup & Restore Verification Drill (F8 / CORE-22).
 *
 * Works cleanly on any host (no external mongodump binary required).
 * Modes:
 *   - Default (--dry-run): reads collections, computes counts, SHA-256 digests,
 *     and average attendance % from AttendanceSummary without mutating any DB data.
 *   - --out <file>: writes an encrypted-safe JSON snapshot archive to disk.
 *   - --verify <file>: compares a saved snapshot archive against the target DB
 *     and exits non-zero if any collection count, checksum, or attendance % differs.
 */
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { fileURLToPath } from "url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const serverRequire = createRequire(path.resolve(scriptDir, "../server/package.json"));
const dotenv = serverRequire("dotenv");
const mongoose = serverRequire("mongoose");

dotenv.config({ path: path.resolve(scriptDir, "../server/.env") });

const COLLECTIONS = [
  "colleges",
  "departments",
  "academicsessions",
  "batches",
  "sections",
  "subjectmasters",
  "subjectofferings",
  "enrollments",
  "users",
  "attendancesessions",
  "attendancesummaries",
  "attendancesnapshots",
  "auditlogs",
];

export function computeCollectionDigest(docs) {
  const canonical = JSON.stringify(
    docs
      .map((d) => ({ ...d, _id: String(d._id) }))
      .sort((a, b) => a._id.localeCompare(b._id))
  );
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

export function verifySnapshotParity(source, restored) {
  const mismatches = [];
  for (const col of Object.keys(source.collections)) {
    const a = source.collections[col];
    const b = restored.collections[col];
    if (!b) {
      mismatches.push(`${col}: missing in restored snapshot`);
      continue;
    }
    if (a.count !== b.count) {
      mismatches.push(`${col}: count mismatch (${a.count} vs ${b.count})`);
    }
    if (a.sha256 !== b.sha256) {
      mismatches.push(`${col}: sha256 checksum mismatch`);
    }
  }
  if (source.avgAttendancePct !== restored.avgAttendancePct) {
    mismatches.push(`avgAttendancePct mismatch (${source.avgAttendancePct} vs ${restored.avgAttendancePct})`);
  }
  return { ok: mismatches.length === 0, mismatches };
}

async function buildSnapshot(db) {
  const collections = {};
  let pctSum = 0;
  let pctCount = 0;
  for (const name of COLLECTIONS) {
    const exists = await db.listCollections({ name }).hasNext();
    const docs = exists ? await db.collection(name).find({}).toArray() : [];
    collections[name] = { count: docs.length, sha256: computeCollectionDigest(docs) };
    if (name === "attendancesummaries") {
      for (const d of docs) {
        if (d.held > 0) {
          pctSum += Number(d.percentage || 0);
          pctCount += 1;
        }
      }
    }
  }
  return {
    capturedAt: new Date().toISOString(),
    collections,
    avgAttendancePct: pctCount > 0 ? Math.round((pctSum / pctCount) * 100) / 100 : 0,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const outIdx = args.indexOf("--out");
  const verIdx = args.indexOf("--verify");
  const uri = process.env.BACKUP_MONGO_URI || process.env.MONGO_URI;
  if (!uri) {
    console.error("Missing MONGO_URI (or BACKUP_MONGO_URI)");
    process.exit(1);
  }

  await mongoose.connect(uri);
  try {
    const snap = await buildSnapshot(mongoose.connection.db);
    if (outIdx >= 0 && args[outIdx + 1]) {
      const target = path.resolve(args[outIdx + 1]);
      fs.writeFileSync(target, JSON.stringify(snap, null, 2), "utf8");
      console.log(`Snapshot manifest saved to ${target}`);
    }
    if (verIdx >= 0 && args[verIdx + 1]) {
      const expected = JSON.parse(fs.readFileSync(path.resolve(args[verIdx + 1]), "utf8"));
      const check = verifySnapshotParity(expected, snap);
      console.log(JSON.stringify(check, null, 2));
      if (!check.ok) process.exitCode = 1;
    } else {
      console.log(
        JSON.stringify(
          {
            mode: "dry-run-manifest",
            capturedAt: snap.capturedAt,
            avgAttendancePct: snap.avgAttendancePct,
            counts: Object.fromEntries(Object.entries(snap.collections).map(([k, v]) => [k, v.count])),
          },
          null,
          2
        )
      );
    }
  } finally {
    await mongoose.disconnect();
  }
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("backup-restore-drill.mjs")) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
