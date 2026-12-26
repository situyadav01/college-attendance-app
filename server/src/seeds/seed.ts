/**
 * Realistic 2-college BEU multi-tenant demo seed:
 *   - College A: GEC Demo (Patna) — GEC-DEMO
 *   - College B: BCE Demo (Bhagalpur) — BCE-DEMO
 *   - Super Admin: superadmin@beu-platform.edu / SuperAdmin123
 *   - College A logins: admin.gec@demo.edu, hod.cse.gec@demo.edu, teacher.gec@demo.edu, student1.gec@demo.edu
 *   - College B logins: admin.bce@demo.edu, teacher.bce@demo.edu, student1.bce@demo.edu
 *
 * Run: npx tsx src/seeds/seed.ts
 */
import "dotenv/config";
import mongoose from "mongoose";
import { runWithoutTenantScope } from "../core/context";
import { CollegeModel } from "../modules/colleges/college.model";
import {
  AcademicSessionModel,
  BatchModel,
  DepartmentModel,
  EnrollmentModel,
  SectionModel,
  SubjectCatalogModel,
  SubjectOfferingModel,
} from "../modules/academics/models";
import { StudentProfileModel, TeacherProfileModel } from "../modules/users/profiles.model";
import { TimetableSlotModel } from "../modules/timetable/models";
import { AttendanceSessionModel, AttendanceSummaryModel } from "../modules/attendance/models";
import { calcAttendancePct } from "@attendance/shared";

const User = require("../../models/User");

async function upsertUser(data: Record<string, unknown>) {
  const existing = await User.findOne({ email: String(data.email).toLowerCase() });
  if (existing) return existing;
  return User.create(data);
}

async function seedCollege(cfg: {
  name: string;
  code: string;
  city: string;
  tag: string;
}) {
  const college =
    (await CollegeModel.findOne({ code: cfg.code })) ||
    (await CollegeModel.create({ name: cfg.name, code: cfg.code, city: cfg.city }));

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

  const deptCodes = ["CSE", "ECE", "ME", "CE", "EE"];
  const depts = new Map<string, { _id: unknown }>();
  for (const dc of deptCodes) {
    const d =
      (await DepartmentModel.findOne({ collegeId: college._id, code: dc })) ||
      (await DepartmentModel.create({ collegeId: college._id, name: `${dc} Department`, code: dc }));
    depts.set(dc, d);
  }

  const cseDept = depts.get("CSE")!;
  await upsertUser({
    collegeId: college._id,
    name: `${cfg.code} Admin`,
    email: `admin.${cfg.tag}@demo.edu`,
    password: "Password123",
    role: "college_admin",
    status: "active",
    active: true,
    emailVerified: true,
  });

  const hod = await upsertUser({
    collegeId: college._id,
    departmentId: cseDept._id,
    name: `${cfg.code} CSE HOD`,
    email: `hod.cse.${cfg.tag}@demo.edu`,
    password: "Password123",
    role: "hod",
    status: "active",
    active: true,
    emailVerified: true,
  });

  const teacher = await upsertUser({
    collegeId: college._id,
    departmentId: cseDept._id,
    name: `Prof. Sharma (${cfg.code})`,
    email: `teacher.${cfg.tag}@demo.edu`,
    password: "Password123",
    role: "teacher",
    department: "CSE",
    status: "active",
    active: true,
    emailVerified: true,
  });

  await TeacherProfileModel.findOneAndUpdate(
    { collegeId: college._id, userId: teacher._id },
    { $setOnInsert: { departmentId: cseDept._id, employeeCode: `EMP-${cfg.tag.toUpperCase()}-001` } },
    { upsert: true }
  );

  const batch =
    (await BatchModel.findOne({ collegeId: college._id, departmentId: cseDept._id, label: "2k25-29" })) ||
    (await BatchModel.create({
      collegeId: college._id,
      departmentId: cseDept._id,
      label: "2k25-29",
      startYear: 2025,
      endYear: 2029,
      currentSemester: 3,
    }));

  const sectionA =
    (await SectionModel.findOne({ collegeId: college._id, batchId: batch._id, semesterNumber: 3, name: "A" })) ||
    (await SectionModel.create({
      collegeId: college._id,
      departmentId: cseDept._id,
      batchId: batch._id,
      semesterNumber: 3,
      name: "A",
      type: "theory",
    }));

  const students = [];
  for (let i = 1; i <= 5; i++) {
    const roll = `25CSE${cfg.tag.toUpperCase()}0${i}`;
    const st = await upsertUser({
      collegeId: college._id,
      departmentId: cseDept._id,
      name: `Student ${i} (${cfg.code})`,
      email: `student${i}.${cfg.tag}@demo.edu`,
      password: "Password123",
      role: "student",
      rollNo: roll,
      branch: "CSE",
      batch: "2k25-29",
      semester: 3,
      status: "active",
      active: true,
      emailVerified: true,
    });
    await StudentProfileModel.findOneAndUpdate(
      { collegeId: college._id, userId: st._id },
      { $setOnInsert: { rollNo: roll, departmentId: cseDept._id, batchId: batch._id, currentSemester: 3, sectionId: sectionA._id } },
      { upsert: true }
    );
    students.push(st);
  }

  const off =
    (await SubjectOfferingModel.findOne({ collegeId: college._id, academicSessionId: session._id, code: "CSE301", sectionId: sectionA._id })) ||
    (await SubjectOfferingModel.create({
      collegeId: college._id,
      code: "CSE301",
      name: "Data Structures & Algorithms",
      departmentId: cseDept._id,
      academicSessionId: session._id,
      batchId: batch._id,
      semesterNumber: 3,
      sectionId: sectionA._id,
      teacherId: teacher._id,
    }));

  for (const st of students) {
    await EnrollmentModel.findOneAndUpdate(
      { collegeId: college._id, offeringId: off._id, studentId: st._id },
      { $setOnInsert: { academicSessionId: session._id, status: "enrolled" } },
      { upsert: true }
    );
  }

  await TimetableSlotModel.findOneAndUpdate(
    { collegeId: college._id, academicSessionId: session._id, sectionId: sectionA._id, day: "Mon", period: 1 },
    { $setOnInsert: { offeringId: off._id, teacherId: teacher._id, startTime: "10:00", endTime: "10:50", room: "LH-101" } },
    { upsert: true }
  );

  // Sample attendance sessions (zero-mismatch summaries)
  const sampleDates = ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"];
  for (let dIdx = 0; dIdx < sampleDates.length; dIdx++) {
    const records = students.map((st, sIdx) => ({
      studentId: st._id,
      status: sIdx === 4 && dIdx >= 2 ? "absent" : "present",
    }));
    const present = records.filter((r) => r.status === "present").length;
    await AttendanceSessionModel.findOneAndUpdate(
      { collegeId: college._id, offeringId: off._id, date: sampleDates[dIdx], period: 1 },
      {
        $setOnInsert: {
          academicSessionId: session._id,
          sectionId: sectionA._id,
          teacherId: teacher._id,
          markedBy: teacher._id,
          records,
          counts: { present, absent: records.length - present, leave: 0, total: records.length },
        },
      },
      { upsert: true }
    );
  }

  for (let sIdx = 0; sIdx < students.length; sIdx++) {
    const present = sIdx === 4 ? 2 : 4;
    await AttendanceSummaryModel.findOneAndUpdate(
      { collegeId: college._id, studentId: students[sIdx]._id, offeringId: off._id },
      {
        $set: {
          academicSessionId: session._id,
          held: 4,
          present,
          absent: 4 - present,
          leave: 0,
          countedAttended: present,
          percentage: calcAttendancePct(present, 4),
          lastSessionDate: "2026-12-24",
          lastReconciledAt: new Date(),
        },
      },
      { upsert: true }
    );
  }

  return { collegeCode: college.code, hodEmail: hod.email };
}

async function main() {
  const uri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/attendance_app";
  await mongoose.connect(uri);

  await runWithoutTenantScope(async () => {
    await upsertUser({
      collegeId: null,
      name: "BEU Super Admin",
      email: "superadmin@beu-platform.edu",
      password: "SuperAdmin123",
      role: "super_admin",
      status: "active",
      active: true,
      emailVerified: true,
    });

    await SubjectCatalogModel.findOneAndUpdate(
      { code: "CSE301", branchCode: "CSE", semester: 3, syllabusVersion: "BEU-2024" },
      { $setOnInsert: { name: "Data Structures & Algorithms", credits: 4, type: "theory" } },
      { upsert: true }
    );

    const a = await seedCollege({ name: "GEC Demo Engineering College", code: "GEC-DEMO", city: "Patna", tag: "gec" });
    const b = await seedCollege({ name: "BCE Demo Engineering College", code: "BCE-DEMO", city: "Bhagalpur", tag: "bce" });

    console.log("Seed completed for 2 isolated colleges:", a.collegeCode, b.collegeCode);
    console.log("Super Admin: superadmin@beu-platform.edu / SuperAdmin123");
    console.log("College A: admin.gec@demo.edu | hod.cse.gec@demo.edu | teacher.gec@demo.edu | student1.gec@demo.edu (Password123)");
    console.log("College B: admin.bce@demo.edu | hod.cse.bce@demo.edu | teacher.bce@demo.edu | student1.bce@demo.edu (Password123)");
  });

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
