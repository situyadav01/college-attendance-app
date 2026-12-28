import mongoose from "mongoose";
import { tenantPlugin } from "../../core/plugins/tenantPlugin";

/* ---------- Department ---------- */
const departmentSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    hodUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    active: { type: Boolean, default: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
departmentSchema.plugin(tenantPlugin);
departmentSchema.index({ collegeId: 1, code: 1 }, { unique: true });

/* ---------- AcademicSession ---------- */
const academicSessionSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true }, // e.g. "2026-27"
    term: { type: String, enum: ["odd", "even"], required: true },
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    status: { type: String, enum: ["upcoming", "active", "closed"], default: "upcoming" },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
academicSessionSchema.plugin(tenantPlugin);
academicSessionSchema.index({ collegeId: 1, label: 1, term: 1 }, { unique: true });
academicSessionSchema.index({ collegeId: 1, status: 1 });

/* ---------- Batch ---------- */
const batchSchema = new mongoose.Schema(
  {
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Department", required: true },
    label: { type: String, required: true, trim: true }, // e.g. "2k25-29"
    startYear: { type: Number, required: true },
    endYear: { type: Number, required: true },
    currentSemester: { type: Number, min: 1, max: 12, default: 1 },
    status: { type: String, enum: ["active", "graduated"], default: "active" },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
batchSchema.plugin(tenantPlugin);
batchSchema.index({ collegeId: 1, departmentId: 1, label: 1 }, { unique: true });

/* ---------- Semester ---------- */
const semesterSchema = new mongoose.Schema(
  {
    academicSessionId: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicSession", required: true },
    number: { type: Number, required: true, min: 1, max: 12 },
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    status: { type: String, enum: ["open", "closed"], default: "open" },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
semesterSchema.plugin(tenantPlugin);
semesterSchema.index({ collegeId: 1, academicSessionId: 1, number: 1 }, { unique: true });

/* ---------- Section (including Lab groups A1/A2) ---------- */
const sectionSchema = new mongoose.Schema(
  {
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Department", required: true },
    batchId: { type: mongoose.Schema.Types.ObjectId, ref: "Batch", required: true },
    semesterNumber: { type: Number, required: true, min: 1, max: 12 },
    name: { type: String, required: true, uppercase: true, trim: true },
    type: { type: String, enum: ["theory", "lab"], default: "theory" },
    parentSectionId: { type: mongoose.Schema.Types.ObjectId, ref: "Section", default: null },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
sectionSchema.plugin(tenantPlugin);
sectionSchema.index({ collegeId: 1, batchId: 1, semesterNumber: 1, name: 1 }, { unique: true });

/* ---------- SubjectMaster (college-owned subject master list) ---------- */
const subjectMasterSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    branchCode: { type: String, required: true, uppercase: true, trim: true },
    semester: { type: Number, required: true, min: 1, max: 12 },
    credits: { type: Number, default: 3 },
    type: { type: String, enum: ["theory", "lab"], default: "theory" },
    syllabusVersion: { type: String, default: "V1" },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
subjectMasterSchema.plugin(tenantPlugin);
subjectMasterSchema.index(
  { collegeId: 1, code: 1, branchCode: 1, semester: 1, syllabusVersion: 1 },
  { unique: true }
);

/* ---------- SubjectOffering (tenant-scoped course instance) ---------- */
const subjectOfferingSchema = new mongoose.Schema(
  {
    subjectMasterId: { type: mongoose.Schema.Types.ObjectId, ref: "SubjectMaster", default: null },
    code: { type: String, required: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: ["theory", "lab"], default: "theory" },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Department", required: true },
    academicSessionId: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicSession", required: true },
    batchId: { type: mongoose.Schema.Types.ObjectId, ref: "Batch", required: true },
    semesterNumber: { type: Number, required: true, min: 1, max: 12 },
    sectionId: { type: mongoose.Schema.Types.ObjectId, ref: "Section", required: true },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    coTeacherIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }], default: [] },
    isCommonFirstYear: { type: Boolean, default: false },
    sharedBranchCodes: { type: [String], default: [] },
    active: { type: Boolean, default: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
subjectOfferingSchema.plugin(tenantPlugin);
subjectOfferingSchema.index({ collegeId: 1, academicSessionId: 1, code: 1, sectionId: 1 }, { unique: true });
subjectOfferingSchema.index({ collegeId: 1, teacherId: 1, academicSessionId: 1 });
subjectOfferingSchema.index({ collegeId: 1, departmentId: 1, semesterNumber: 1 });

/* ---------- Enrollment (student x offering) ---------- */
const enrollmentSchema = new mongoose.Schema(
  {
    academicSessionId: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicSession", required: true },
    offeringId: { type: mongoose.Schema.Types.ObjectId, ref: "SubjectOffering", required: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    status: { type: String, enum: ["enrolled", "dropped", "repeat"], default: "enrolled" },
    enrolledAt: { type: Date, default: Date.now },
    startDate: { type: String, default: null },
    endDate: { type: String, default: null },
    isBacklog: { type: Boolean, default: false },
    importBatchId: { type: mongoose.Schema.Types.ObjectId, ref: "ImportBatch", default: null },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
enrollmentSchema.plugin(tenantPlugin);
enrollmentSchema.index({ collegeId: 1, offeringId: 1, studentId: 1 }, { unique: true });
enrollmentSchema.index({ collegeId: 1, studentId: 1, academicSessionId: 1 });

export const DepartmentModel =
  mongoose.models.Department || mongoose.model("Department", departmentSchema);
export const AcademicSessionModel =
  mongoose.models.AcademicSession || mongoose.model("AcademicSession", academicSessionSchema);
export const BatchModel = mongoose.models.Batch || mongoose.model("Batch", batchSchema);
export const SemesterModel = mongoose.models.Semester || mongoose.model("Semester", semesterSchema);
export const SectionModel = mongoose.models.Section || mongoose.model("Section", sectionSchema);
export const SubjectMasterModel =
  mongoose.models.SubjectMaster || mongoose.model("SubjectMaster", subjectMasterSchema);
export const SubjectOfferingModel =
  mongoose.models.SubjectOffering || mongoose.model("SubjectOffering", subjectOfferingSchema);
export const EnrollmentModel =
  mongoose.models.Enrollment || mongoose.model("Enrollment", enrollmentSchema);
