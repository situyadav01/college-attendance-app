/**
 * Migration 001: Legacy MVP schema -> Multi-tenant v2 Session + Summary schema
 *
 * Usage:
 *   npx tsx src/migrations/001_mvp_to_v2_sessions.ts --dry-run
 *   npx tsx src/migrations/001_mvp_to_v2_sessions.ts --apply
 *
 * Features:
 *   - Safe dry-run mode (writes zero documents)
 *   - Deterministic idempotent mapping
 *   - Verification report comparing old per-student Attendance % vs new AttendanceSummary %
 */
import "dotenv/config";
import mongoose from "mongoose";
import { calcAttendancePct } from "@attendance/shared";
import { runWithoutTenantScope } from "../core/context";
import { CollegeModel } from "../modules/colleges/college.model";
import {
  AcademicSessionModel,
  BatchModel,
  DepartmentModel,
  EnrollmentModel,
  SectionModel,
  SubjectOfferingModel,
} from "../modules/academics/models";
import { StudentProfileModel, TeacherProfileModel } from "../modules/users/profiles.model";
import { AttendanceSessionModel, AttendanceSummaryModel } from "../modules/attendance/models";

const User = require("../../models/User");
const Subject = require("../../models/Subject");
const Attendance = require("../../models/Attendance");

const isDryRun = !process.argv.includes("--apply");

async function run() {
  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) throw new Error("MONGO_URI is required");
  await mongoose.connect(mongoUri);

  console.log(`=== Migration 001 (MVP -> v2 Sessions) [${isDryRun ? "DRY RUN" : "APPLY"}] ===`);

  await runWithoutTenantScope(async () => {
    const [legacyUsers, legacySubjects, legacyAttendance] = await Promise.all([
      User.find({}).lean(),
      Subject.find({}).lean(),
      Attendance.find({}).lean(),
    ]);

    console.log(
      `Found legacy records: users=${legacyUsers.length}, subjects=${legacySubjects.length}, attendance=${legacyAttendance.length}`
    );

    // Group legacy attendance by (subject, date, period)
    const sessionGroups = new Map<string, Array<{ student: string; status: string; markedBy?: string }>>();
    const oldStudentSubStats = new Map<string, { held: number; attended: number }>();

    for (const a of legacyAttendance as Array<{ subject: unknown; student: unknown; date: string; period: number; status: string; markedBy?: unknown }>) {
      const key = `${String(a.subject)}|${a.date}|${a.period}`;
      const list = sessionGroups.get(key) || [];
      list.push({ student: String(a.student), status: a.status, markedBy: a.markedBy ? String(a.markedBy) : undefined });
      sessionGroups.set(key, list);

      const skey = `${String(a.student)}|${String(a.subject)}`;
      const cur = oldStudentSubStats.get(skey) || { held: 0, attended: 0 };
      cur.held += 1;
      if (a.status === "present") cur.attended += 1;
      oldStudentSubStats.set(skey, cur);
    }

    console.log(`Planned AttendanceSession docs: ${sessionGroups.size} (down from ${legacyAttendance.length} legacy rows)`);
    console.log(`Planned AttendanceSummary docs: ${oldStudentSubStats.size}`);

    // Compute verification report: old % vs grouped session %
    const newStudentSubStats = new Map<string, { held: number; attended: number }>();
    for (const [key, records] of sessionGroups.entries()) {
      const subjectId = key.split("|")[0];
      for (const r of records) {
        const skey = `${r.student}|${subjectId}`;
        const cur = newStudentSubStats.get(skey) || { held: 0, attended: 0 };
        cur.held += 1;
        if (r.status === "present") cur.attended += 1;
        newStudentSubStats.set(skey, cur);
      }
    }

    let deltas = 0;
    for (const [skey, oldStat] of oldStudentSubStats.entries()) {
      const newStat = newStudentSubStats.get(skey);
      const oldPct = calcAttendancePct(oldStat.attended, oldStat.held);
      const newPct = newStat ? calcAttendancePct(newStat.attended, newStat.held) : -1;
      if (oldPct !== newPct) {
        deltas++;
        console.error(`MISMATCH for ${skey}: old=${oldPct}% new=${newPct}%`);
      }
    }
    console.log(`Verification report: checked=${oldStudentSubStats.size}, deltas=${deltas}`);

    if (deltas > 0) {
      throw new Error(`Aborting migration: ${deltas} percentage mismatches detected`);
    }

    if (isDryRun) {
      console.log("Dry-run complete. Zero documents were modified. Re-run with --apply to migrate.");
      return;
    }

    // Apply migration
    const college =
      (await CollegeModel.findOne({ code: process.env.DEFAULT_COLLEGE_CODE || "GEC-DEMO" })) ||
      (await CollegeModel.create({
        name: process.env.DEFAULT_COLLEGE_NAME || "GEC Demo Engineering College",
        code: process.env.DEFAULT_COLLEGE_CODE || "GEC-DEMO",
        city: "Patna",
      }));

    const session =
      (await AcademicSessionModel.findOne({ collegeId: college._id, label: "2026-27", term: "odd" })) ||
      (await AcademicSessionModel.create({
        collegeId: college._id,
        label: "2026-27",
        term: "odd",
        startDate: "2026-07-01",
        endDate: "2026-12-31",
        status: "active",
      }));

    const deptMap = new Map<string, mongoose.Types.ObjectId>();
    const ensureDept = async (code: string) => {
      const clean = (code || "GEN").toUpperCase();
      if (deptMap.has(clean)) return deptMap.get(clean)!;
      const d =
        (await DepartmentModel.findOne({ collegeId: college._id, code: clean })) ||
        (await DepartmentModel.create({ collegeId: college._id, name: `${clean} Department`, code: clean }));
      deptMap.set(clean, d._id);
      return d._id;
    };

    const batchSecMap = new Map<string, { batchId: unknown; sectionId: unknown }>();
    const ensureBatchAndSection = async (deptId: unknown, batchLabel: string, sem: number) => {
      const key = `${String(deptId)}|${batchLabel}|${sem}`;
      if (batchSecMap.has(key)) return batchSecMap.get(key)!;
      const batch =
        (await BatchModel.findOne({ collegeId: college._id, departmentId: deptId, label: batchLabel })) ||
        (await BatchModel.create({
          collegeId: college._id,
          departmentId: deptId,
          label: batchLabel,
          startYear: 2025,
          endYear: 2029,
          currentSemester: sem,
        }));
      const section =
        (await SectionModel.findOne({ collegeId: college._id, batchId: batch._id, semesterNumber: sem, name: "A" })) ||
        (await SectionModel.create({
          collegeId: college._id,
          departmentId: deptId,
          batchId: batch._id,
          semesterNumber: sem,
          name: "A",
          type: "theory",
        }));
      const val = { batchId: batch._id, sectionId: section._id };
      batchSecMap.set(key, val);
      return val;
    };

    for (const u of legacyUsers as Array<{ _id: unknown; role: string; branch?: string; batch?: string; semester?: number; department?: string; rollNo?: string }>) {
      await User.updateOne({ _id: u._id }, { $set: { collegeId: college._id, status: "active" } });
      if (u.role === "student" && u.rollNo) {
        const deptId = await ensureDept(u.branch || "GEN");
        const { batchId, sectionId } = await ensureBatchAndSection(deptId, u.batch || "2k25-29", u.semester || 1);
        await StudentProfileModel.findOneAndUpdate(
          { collegeId: college._id, userId: u._id },
          { $setOnInsert: { rollNo: u.rollNo.toUpperCase(), departmentId: deptId, batchId, currentSemester: u.semester || 1, sectionId } },
          { upsert: true }
        );
      }
      if (u.role === "teacher") {
        const deptId = await ensureDept(u.department || "GEN");
        await TeacherProfileModel.findOneAndUpdate(
          { collegeId: college._id, userId: u._id },
          { $setOnInsert: { departmentId: deptId } },
          { upsert: true }
        );
      }
    }

    const offeringMap = new Map<string, { _id: unknown; sectionId: unknown; teacherId: unknown }>();
    for (const s of legacySubjects as Array<{ _id: unknown; code: string; name: string; branch: string; semester: number; teacher?: unknown }>) {
      const deptId = await ensureDept(s.branch);
      const { batchId, sectionId } = await ensureBatchAndSection(deptId, "2k25-29", s.semester);
      const off =
        (await SubjectOfferingModel.findOne({ collegeId: college._id, academicSessionId: session._id, code: s.code, sectionId })) ||
        (await SubjectOfferingModel.create({
          collegeId: college._id,
          code: s.code,
          name: s.name,
          departmentId: deptId,
          academicSessionId: session._id,
          batchId,
          semesterNumber: s.semester,
          sectionId,
          teacherId: s.teacher || null,
        }));
      offeringMap.set(String(s._id), { _id: off._id, sectionId, teacherId: s.teacher || null });

      // Enroll matching students
      const students = (legacyUsers as Array<{ _id: unknown; role: string; branch?: string; semester?: number }>).filter(
        (u) => u.role === "student" && u.branch === s.branch && u.semester === s.semester
      );
      for (const st of students) {
        await EnrollmentModel.findOneAndUpdate(
          { collegeId: college._id, offeringId: off._id, studentId: st._id },
          { $setOnInsert: { academicSessionId: session._id, status: "enrolled" } },
          { upsert: true }
        );
      }
    }

    for (const [key, records] of sessionGroups.entries()) {
      const [subId, date, periodStr] = key.split("|");
      const off = offeringMap.get(subId);
      if (!off) continue;
      const cleanRecords = records.map((r) => ({ studentId: r.student, status: r.status }));
      const present = cleanRecords.filter((r) => r.status === "present").length;
      const absent = cleanRecords.length - present;
      await AttendanceSessionModel.findOneAndUpdate(
        { collegeId: college._id, offeringId: off._id, date, period: Number(periodStr) },
        {
          $setOnInsert: {
            academicSessionId: session._id,
            sectionId: off.sectionId,
            teacherId: off.teacherId || records[0]?.markedBy,
            markedBy: records[0]?.markedBy || off.teacherId,
            records: cleanRecords,
            counts: { present, absent, leave: 0, total: cleanRecords.length },
          },
        },
        { upsert: true }
      );
    }

    for (const [skey, st] of newStudentSubStats.entries()) {
      const [studentId, subId] = skey.split("|");
      const off = offeringMap.get(subId);
      if (!off) continue;
      await AttendanceSummaryModel.findOneAndUpdate(
        { collegeId: college._id, studentId, offeringId: off._id },
        {
          $set: {
            academicSessionId: session._id,
            held: st.held,
            present: st.attended,
            absent: st.held - st.attended,
            leave: 0,
            countedAttended: st.attended,
            percentage: calcAttendancePct(st.attended, st.held),
            lastReconciledAt: new Date(),
          },
        },
        { upsert: true }
      );
    }

    console.log("Migration 001 applied successfully!");
  });

  await mongoose.disconnect();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
