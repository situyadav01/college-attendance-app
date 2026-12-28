/**
 * Migration 002 — Single-college cleanup
 *
 * Converts the multi-college demo database into ONE college:
 *   "Government Engineering College, West Champaran" (code: GECWC)
 * Removes BCE-DEMO college + its tenant data and any super_admin users.
 * Migrates subjectcatalogs -> subjectmasters (college-scoped) and beuRegNo -> registrationNo.
 * NEVER drops or wipes the database, and preserves immutable auditlogs untouched.
 *
 * Usage:
 *   npx tsx src/migrations/002_single_college_cleanup.ts --dry-run   (default)
 *   npx tsx src/migrations/002_single_college_cleanup.ts --apply
 */
import "dotenv/config";
import mongoose from "mongoose";

const isApply = process.argv.includes("--apply");
const TARGET_NAME = "Government Engineering College, West Champaran";
const TARGET_CODE = "GECWC";
const TARGET_CITY = "West Champaran";

const TENANT_COLLECTIONS = [
  "users",
  "departments",
  "academicsessions",
  "batches",
  "semesters",
  "sections",
  "subjectofferings",
  "enrollments",
  "timetableslots",
  "calendarevents",
  "substituteassignments",
  "attendancesessions",
  "attendancesummaries",
  "attendancecorrectionrequests",
  "leaverequests",
  "importbatches",
  "notifications",
  "studentprofiles",
  "teacherprofiles",
  "authtokens",
];

async function run() {
  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) throw new Error("MONGO_URI is required");
  await mongoose.connect(mongoUri);
  const db = mongoose.connection.db!;

  console.log(`=== Migration 002: Single-College Cleanup [${isApply ? "APPLY" : "DRY RUN"}] ===`);

  const collegesCol = db.collection("colleges");
  const gec = await collegesCol.findOne({ code: { $in: ["GEC-DEMO", TARGET_CODE] } });
  const bce = await collegesCol.findOne({ code: "BCE-DEMO" });

  if (!gec) {
    throw new Error("Could not find GEC-DEMO or GECWC college document to keep.");
  }

  console.log(`KEEP & RENAME: ${gec.name} (${gec.code}) -> ${TARGET_NAME} (${TARGET_CODE}, ${TARGET_CITY})`);
  console.log(`REMOVE college: ${bce ? `${bce.name} (${bce.code})` : "none found"}`);

  const superAdmins = await db.collection("users").countDocuments({ role: "super_admin" });
  const bceCounts: Record<string, number> = {};
  if (bce) {
    for (const colName of TENANT_COLLECTIONS) {
      const n = await db.collection(colName).countDocuments({ collegeId: bce._id });
      if (n > 0) bceCounts[colName] = n;
    }
  }
  const gecUsersCount = await db.collection("users").countDocuments({ collegeId: gec._id });
  const catalogDocs = await db.collection("subjectcatalogs").find({}).toArray();
  const regNoDocs = await db.collection("studentprofiles").countDocuments({ beuRegNo: { $exists: true } });
  const auditCount = await db.collection("auditlogs").countDocuments();

  console.log("\n--- Planned actions ---");
  console.log(`- Super Admin users to remove: ${superAdmins}`);
  console.log(`- BCE-DEMO documents to remove:`, JSON.stringify(bceCounts, null, 2));
  console.log(`- GEC users preserved (incl. Excel imports): ${gecUsersCount}`);
  console.log(`- subjectcatalogs -> subjectmasters docs to migrate: ${catalogDocs.length}`);
  console.log(`- studentprofiles.beuRegNo -> registrationNo fields to rename: ${regNoDocs}`);
  console.log(`- immutable auditlogs preserved untouched: ${auditCount}`);

  if (!isApply) {
    console.log("\nDry-run complete. ZERO documents were modified. Re-run with --apply after confirmation.");
    await mongoose.disconnect();
    return;
  }

  // 1. Update kept college to GECWC with singletonKey: "primary"
  const oldSettings = (gec.settings || {}) as Record<string, unknown>;
  const newSettings: Record<string, unknown> = { ...oldSettings };
  if ("beuRegNoRegex" in newSettings) {
    newSettings.registrationNoRegex = newSettings.beuRegNoRegex;
    delete newSettings.beuRegNoRegex;
  }

  await collegesCol.updateOne(
    { _id: gec._id },
    {
      $set: {
        name: TARGET_NAME,
        code: TARGET_CODE,
        city: TARGET_CITY,
        singletonKey: "primary",
        settings: newSettings,
      },
    }
  );

  // 2. Migrate subjectcatalogs -> subjectmasters (college-scoped)
  const masterCol = db.collection("subjectmasters");
  for (const cat of catalogDocs) {
    await masterCol.updateOne(
      {
        collegeId: gec._id,
        code: cat.code,
        branchCode: cat.branchCode,
        semester: cat.semester,
        syllabusVersion: cat.syllabusVersion || "V1",
      },
      {
        $setOnInsert: {
          collegeId: gec._id,
          code: cat.code,
          name: cat.name,
          branchCode: cat.branchCode,
          semester: cat.semester,
          credits: cat.credits ?? 3,
          type: cat.type || "theory",
          syllabusVersion: cat.syllabusVersion || "V1",
          deletedAt: null,
          createdAt: cat.createdAt || new Date(),
          updatedAt: new Date(),
        },
      },
      { upsert: true }
    );
  }

  // 3. Rename studentprofiles.beuRegNo -> registrationNo
  await db.collection("studentprofiles").dropIndex("collegeId_1_beuRegNo_1").catch(() => {});
  if (regNoDocs > 0) {
    await db.collection("studentprofiles").updateMany(
      { beuRegNo: { $exists: true } },
      { $rename: { beuRegNo: "registrationNo" } }
    );
  }

  // 4. Delete BCE-DEMO tenant documents & BCE-DEMO college doc
  const deletedUserIds: unknown[] = [];
  if (bce) {
    const bceUsers = await db.collection("users").find({ collegeId: bce._id }).project({ _id: 1 }).toArray();
    deletedUserIds.push(...bceUsers.map((u: unknown) => (u as { _id: unknown })._id));
    for (const colName of TENANT_COLLECTIONS) {
      await db.collection(colName).deleteMany({ collegeId: bce._id });
    }
    await collegesCol.deleteOne({ _id: bce._id });
  }

  // 5. Delete super_admin users and revoke tokens for any deleted users
  const saUsers = await db.collection("users").find({ role: "super_admin" }).project({ _id: 1 }).toArray();
  deletedUserIds.push(...saUsers.map((u: unknown) => (u as { _id: unknown })._id));
  await db.collection("users").deleteMany({ role: "super_admin" });

  if (deletedUserIds.length > 0) {
    await db.collection("refreshtokens").deleteMany({ userId: { $in: deletedUserIds } });
    await db.collection("authtokens").deleteMany({ userId: { $in: deletedUserIds } });
  }

  console.log("\nMigration 002 applied cleanly! Verify with /ready and admin login.");
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error("Migration 002 failed:", err);
  process.exit(1);
});
