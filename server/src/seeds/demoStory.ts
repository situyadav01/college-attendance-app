/**
 * Development-only Demo Story Seed (OPS-07).
 * Strictly refuses to run when NODE_ENV === "production".
 *
 * Sets up a clean storytelling dataset inside a local/dev database:
 *   - 1 College (Demo Institute) + 1 Department (CSE)
 *   - 1 HOD (hod.story@demo.edu), 2 Teachers (t1.story@demo.edu, t2.story@demo.edu)
 *   - 1 Closed past session (2025-26 even) with frozen AttendanceSnapshot rows
 *   - 1 Active session (2026-27 odd) with a Batch ready for rollover + 3 students
 *
 * Run:
 *   cd server && npx tsx src/seeds/demoStory.ts
 */
import dotenv from "dotenv";
import mongoose from "mongoose";
import { runWithContext } from "../core/context";
import { CollegeModel } from "../modules/colleges/college.model";
import {
  AcademicSessionModel,
  BatchModel,
  DepartmentModel,
  EnrollmentModel,
  SectionModel,
  SubjectOfferingModel,
} from "../modules/academics/models";
import { AttendanceSnapshotModel } from "../modules/lifecycle/models";

const User = require("../../models/User");

dotenv.config();

export function assertNonProduction(nodeEnv = process.env.NODE_ENV): void {
  if (nodeEnv === "production") {
    throw new Error("Refusing to run demoStory seed in production (NODE_ENV=production)");
  }
}

async function seedStory() {
  assertNonProduction();
  const uri = process.env.DEMO_MONGO_URI || process.env.MONGO_URI;
  if (!uri) throw new Error("MONGO_URI (or DEMO_MONGO_URI) is required");

  await mongoose.connect(uri);
  try {
    let college = await CollegeModel.findOne({ deletedAt: null });
    if (!college) {
      college = await CollegeModel.create({
        name: "Demo Engineering College",
        code: "DEMO-EC",
        city: "Sample City",
      });
    }
    const collegeId = String(college._id);

    await runWithContext(
      { requestId: "demo-story-seed", collegeId, role: "college_admin", bypassTenantScope: false },
      async () => {
        const dept = await DepartmentModel.findOneAndUpdate(
          { code: "CSE" },
          { $setOnInsert: { name: "Computer Science & Engineering", code: "CSE" } },
          { upsert: true, new: true }
        );

        const upsertUser = async (email: string, doc: Record<string, unknown>) => {
          const existing = await User.findOne({ email });
          if (existing) return existing;
          return User.create({ collegeId, departmentId: dept._id, email, ...doc });
        };

        const hod = await upsertUser("hod.story@demo.edu", { name: "Story HOD", password: "Password123!", role: "hod", status: "active", active: true });
        const t1 = await upsertUser("t1.story@demo.edu", { name: "Prof. Outgoing", password: "Password123!", role: "teacher", status: "active", active: true });
        await upsertUser("t2.story@demo.edu", { name: "Prof. Incoming", password: "Password123!", role: "teacher", status: "active", active: true });

        const s1 = await upsertUser("stu1.story@demo.edu", { name: "Aarav Verma", password: "Password123!", role: "student", rollNo: "STORY001", branch: "CSE", batch: "2k24-28", semester: 3, status: "active", active: true });
        const s2 = await upsertUser("stu2.story@demo.edu", { name: "प्रिया शर्मा", password: "Password123!", role: "student", rollNo: "STORY002", branch: "CSE", batch: "2k24-28", semester: 3, status: "active", active: true });
        await upsertUser("stu3.story@demo.edu", { name: "Kabir Das", password: "Password123!", role: "student", rollNo: "STORY003", branch: "CSE", batch: "2k24-28", semester: 3, status: "active", active: true });

        const pastSession = await AcademicSessionModel.findOneAndUpdate(
          { label: "2025-26", term: "even" },
          { $setOnInsert: { startDate: "2026-01-05", endDate: "2026-05-30", status: "closed" } },
          { upsert: true, new: true }
        );
        const curSession = await AcademicSessionModel.findOneAndUpdate(
          { label: "2026-27", term: "odd" },
          { $setOnInsert: { startDate: "2026-07-01", endDate: "2026-12-20", status: "active" } },
          { upsert: true, new: true }
        );

        const batch = await BatchModel.findOneAndUpdate(
          { departmentId: dept._id, label: "2k24-28" },
          { $setOnInsert: { startYear: 2024, endYear: 2028, currentSemester: 3, status: "active" } },
          { upsert: true, new: true }
        );
        const sec = await SectionModel.findOneAndUpdate(
          { departmentId: dept._id, batchId: batch._id, semesterNumber: 3, name: "A" },
          { $setOnInsert: { type: "theory" } },
          { upsert: true, new: true }
        );

        const pastOff = await SubjectOfferingModel.findOneAndUpdate(
          { academicSessionId: pastSession._id, code: "CS201", sectionId: sec._id },
          { $setOnInsert: { name: "Discrete Mathematics", type: "theory", departmentId: dept._id, batchId: batch._id, semesterNumber: 2, teacherId: t1._id } },
          { upsert: true, new: true }
        );
        const curOff = await SubjectOfferingModel.findOneAndUpdate(
          { academicSessionId: curSession._id, code: "CS301", sectionId: sec._id },
          { $setOnInsert: { name: "Data Structures", type: "theory", departmentId: dept._id, batchId: batch._id, semesterNumber: 3, teacherId: t1._id } },
          { upsert: true, new: true }
        );

        for (const stu of [s1, s2]) {
          await EnrollmentModel.findOneAndUpdate(
            { offeringId: curOff._id, studentId: stu._id },
            { $setOnInsert: { academicSessionId: curSession._id, status: "enrolled" } },
            { upsert: true, new: true }
          );
          await AttendanceSnapshotModel.findOneAndUpdate(
            { studentId: stu._id, academicSessionId: pastSession._id, offeringId: pastOff._id },
            {
              $setOnInsert: {
                semesterNumber: 2,
                offeringCode: "CS201",
                offeringName: "Discrete Mathematics",
                teacherId: t1._id,
                teacherNameSnapshot: "Prof. Outgoing",
                held: 40,
                present: 34,
                absent: 6,
                leave: 0,
                countedAttended: 34,
                percentage: 85,
              },
            },
            { upsert: true, new: true }
          );
        }

        if (!dept.hodUserId) {
          dept.hodUserId = hod._id;
          await dept.save();
        }
        console.log("Demo story seed complete (college:", college.code, "| batch ready for rollover: 2k24-28 Sem 3)");
      }
    );
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1]?.endsWith("demoStory.ts")) {
  seedStory().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
