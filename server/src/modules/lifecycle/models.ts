import mongoose from "mongoose";
import { tenantPlugin } from "../../core/plugins/tenantPlugin";

/* ---------- Frozen Attendance Snapshot (created on semester close / rollover) ---------- */
const attendanceSnapshotSchema = new mongoose.Schema(
  {
    academicSessionId: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicSession", required: true },
    semesterId: { type: mongoose.Schema.Types.ObjectId, ref: "Semester", default: null },
    semesterNumber: { type: Number, required: true, min: 1, max: 12 },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    offeringId: { type: mongoose.Schema.Types.ObjectId, ref: "SubjectOffering", required: true },
    offeringCode: { type: String, default: "" },
    offeringName: { type: String, default: "" },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    teacherNameSnapshot: { type: String, default: "" },
    held: { type: Number, default: 0 },
    present: { type: Number, default: 0 },
    absent: { type: Number, default: 0 },
    leave: { type: Number, default: 0 },
    countedAttended: { type: Number, default: 0 },
    percentage: { type: Number, default: 0 },
    frozenAt: { type: Date, default: Date.now },
    frozenBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);
attendanceSnapshotSchema.plugin(tenantPlugin);
attendanceSnapshotSchema.index({ collegeId: 1, studentId: 1, academicSessionId: 1, offeringId: 1 }, { unique: true });
attendanceSnapshotSchema.index({ collegeId: 1, studentId: 1, semesterNumber: 1 });

/* ---------- Batch Rollover & Undo Snapshot (with atomic lockKey for concurrency safety) ---------- */
const rolloverBatchSchema = new mongoose.Schema(
  {
    batchId: { type: mongoose.Schema.Types.ObjectId, ref: "Batch", default: null },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Department", default: null },
    type: { type: String, enum: ["promote", "graduate", "new_year"], required: true },
    lockKey: { type: String, default: null },
    fromSemester: { type: Number, default: null },
    toSemester: { type: Number, default: null },
    promotedStudentIds: { type: [mongoose.Schema.Types.ObjectId], default: [] },
    detainedStudentIds: { type: [mongoose.Schema.Types.ObjectId], default: [] },
    previousStudentStates: { type: [mongoose.Schema.Types.Mixed], default: [] },
    previousBatchState: { type: mongoose.Schema.Types.Mixed, default: null },
    createdOfferingIds: { type: [mongoose.Schema.Types.ObjectId], default: [] },
    undoUntil: { type: Date, default: null },
    status: { type: String, enum: ["processing", "completed", "undone", "failed"], default: "processing" },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    undoneBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    undoneAt: { type: Date, default: null },
  },
  { timestamps: true }
);
rolloverBatchSchema.plugin(tenantPlugin);
rolloverBatchSchema.index(
  { collegeId: 1, lockKey: 1 },
  { unique: true, partialFilterExpression: { status: "processing", lockKey: { $type: "string" } } }
);
rolloverBatchSchema.index({ collegeId: 1, createdAt: -1 });

/* ---------- Student Lifecycle History (immutable event timeline) ---------- */
const studentStatusHistorySchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    eventType: {
      type: String,
      enum: [
        "lateral_entry",
        "dropout",
        "tc",
        "detained",
        "repeat",
        "backlog_enroll",
        "section_transfer",
        "branch_transfer",
        "semester_correction",
        "identity_correction",
        "duplicate_merge",
        "alumni",
      ],
      required: true,
    },
    effectiveDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    oldValue: { type: mongoose.Schema.Types.Mixed, default: null },
    newValue: { type: mongoose.Schema.Types.Mixed, default: null },
    reason: { type: String, trim: true, default: "" },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
studentStatusHistorySchema.plugin(tenantPlugin);
studentStatusHistorySchema.index({ collegeId: 1, studentId: 1, createdAt: -1 });

export const AttendanceSnapshotModel =
  mongoose.models.AttendanceSnapshot || mongoose.model("AttendanceSnapshot", attendanceSnapshotSchema);
export const RolloverBatchModel =
  mongoose.models.RolloverBatch || mongoose.model("RolloverBatch", rolloverBatchSchema);
export const StudentStatusHistoryModel =
  mongoose.models.StudentStatusHistory || mongoose.model("StudentStatusHistory", studentStatusHistorySchema);
