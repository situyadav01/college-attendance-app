/**
 * Single-college demo seed (refuses to run when NODE_ENV=production).
 *
 * Run: npm run seed --workspace=@attendance/server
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
  SubjectMasterModel,
  SubjectOfferingModel,
} from "../modules/academics/models";
import { StudentProfileModel, TeacherProfileModel } from "../modules/users/profiles.model";
import { TimetableSlotModel } from "../modules/timetable/models";
import { AttendanceSessionModel, AttendanceSummaryModel } from "../modules/attendance/models";

const User = require("../../models/User");

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to run demo seed script when NODE_ENV=production.");
  process.exit(1);
}

async function upsertUser(data: Record<string, unknown>) {
  const existing = await User.findOne({ email: String(data.email).toLowerCase() });
  if (existing) return existing;
  return User.create(data);
}

async function main() {
  const uri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/attendance_app";
  await mongoose.connect(uri);

  await runWithoutTenantScope(async () => {
    const college =
      (await CollegeModel.findOne({ deletedAt: null })) ||
      (await CollegeModel.create({
        singletonKey: "primary",
        name: "Demo Engineering College",
        code: "DEMO",
        city: "Sample City",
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

    const deptCodes = ["CSE", "ECE", "ME", "CE", "EE"];
    const depts = new Map<string, { _id: unknown }>();
    for (const dc of deptCodes) {
      const d =
        (await DepartmentModel.findOne({ collegeId: college._id, code: dc })) ||
        (await DepartmentModel.create({ collegeId: college._id, name: `${dc} Department`, code: dc }));
      depts.set(dc, d);
    }

    const cseDept = depts.get("CSE")!;
    const eceDept = depts.get("ECE")!;

    await upsertUser({
      collegeId: college._id,
      name: "College Admin",
      email: "admin@demo.edu",
      password: "Password123",
      role: "college_admin",
      status: "active",
      active: true,
      emailVerified: true,
    });

    await upsertUser({
      collegeId: college._id,
      departmentId: cseDept._id,
      name: "CSE HOD",
      email: "hod.cse@demo.edu",
      password: "Password123",
      role: "hod",
      status: "active",
      active: true,
      emailVerified: true,
    });

    await upsertUser({
      collegeId: college._id,
      departmentId: eceDept._id,
      name: "ECE HOD",
      email: "hod.ece@demo.edu",
      password: "Password123",
      role: "hod",
      status: "active",
      active: true,
      emailVerified: true,
    });

    const teacher = await upsertUser({
      collegeId: college._id,
      departmentId: cseDept._id,
      name: "Prof. Demo Teacher",
      email: "teacher@demo.edu",
      password: "Password123",
      role: "teacher",
      department: "CSE",
      status: "active",
      active: true,
      emailVerified: true,
    });

    await TeacherProfileModel.findOneAndUpdate(
      { collegeId: college._id, userId: teacher._id },
      { $setOnInsert: { departmentId: cseDept._id, employeeCode: "EMP-DEMO-001" } },
      { upsert: true }
    );

    await SubjectMasterModel.findOneAndUpdate(
      { collegeId: college._id, code: "CSE301", branchCode: "CSE", semester: 3, syllabusVersion: "V1" },
      { $setOnInsert: { name: "Data Structures & Algorithms", credits: 4, type: "theory" } },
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
      const roll = `25CSE00${i}`;
      const st = await upsertUser({
        collegeId: college._id,
        departmentId: cseDept._id,
        name: `Demo Student ${i}`,
        email: `student${i}@demo.edu`,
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

    console.log(`Seed complete for single demo college: ${college.name} (${college.code})`);
    console.log("Logins (password: Password123): admin@demo.edu | hod.cse@demo.edu | hod.ece@demo.edu | teacher@demo.edu | student1..5@demo.edu");
  });

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
