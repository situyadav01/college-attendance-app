import mongoose from "mongoose";
import { tenantPlugin } from "../../core/plugins/tenantPlugin";

const attendanceRecordSubSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    status: { type: String, enum: ["present", "absent", "leave"], required: true },
    remark: { type: String, trim: true, default: "" },
  },
  { _id: false }
);

const attendanceSessionSchema = new mongoose.Schema(
  {
    academicSessionId: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicSession", required: true },
    offeringId: { type: mongoose.Schema.Types.ObjectId, ref: "SubjectOffering", required: true },
    sectionId: { type: mongoose.Schema.Types.ObjectId, ref: "Section", required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    period: { type: Number, required: true, min: 1, max: 12 },
    startTime: { type: String, default: null },
    endTime: { type: String, default: null },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    teacherNameSnapshot: { type: String, trim: true, default: "" },
    markedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    isExtraClass: { type: Boolean, default: false },
    extraClassStatus: { type: String, enum: ["approved", "pending", "rejected"], default: "approved" },
    extraClassReviewNote: { type: String, trim: true, default: "" },
    extraClassReviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    extraClassReviewedAt: { type: Date, default: null },
    status: { type: String, enum: ["submitted", "locked", "cancelled", "deleted"], default: "submitted" },
    cancelReason: { type: String, trim: true, default: "" },
    flaggedHoliday: { type: Boolean, default: false },
    flaggedHolidayTitle: { type: String, trim: true, default: "" },
    isLateEntry: { type: Boolean, default: false },
    topic: { type: String, trim: true, default: "" },
    records: { type: [attendanceRecordSubSchema], default: [] },
    counts: {
      present: { type: Number, default: 0 },
      absent: { type: Number, default: 0 },
      leave: { type: Number, default: 0 },
      total: { type: Number, default: 0 },
    },
    clientUpdatedAt: { type: Date, default: null },
    version: { type: Number, default: 1 },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
attendanceSessionSchema.plugin(tenantPlugin);
attendanceSessionSchema.index({ collegeId: 1, offeringId: 1, date: 1, period: 1 }, { unique: true });
attendanceSessionSchema.index({ collegeId: 1, date: 1, teacherId: 1 });
attendanceSessionSchema.index({ collegeId: 1, academicSessionId: 1, status: 1 });
attendanceSessionSchema.index({ collegeId: 1, "records.studentId": 1, date: 1 });

const attendanceSummarySchema = new mongoose.Schema(
  {
    academicSessionId: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicSession", required: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    offeringId: { type: mongoose.Schema.Types.ObjectId, ref: "SubjectOffering", required: true },
    held: { type: Number, default: 0 },
    present: { type: Number, default: 0 },
    absent: { type: Number, default: 0 },
    leave: { type: Number, default: 0 },
    countedAttended: { type: Number, default: 0 },
    percentage: { type: Number, default: 0 },
    lastSessionDate: { type: String, default: null },
    lastReconciledAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
attendanceSummarySchema.plugin(tenantPlugin);
attendanceSummarySchema.index({ collegeId: 1, studentId: 1, offeringId: 1 }, { unique: true });
attendanceSummarySchema.index({ collegeId: 1, offeringId: 1, percentage: 1 });
attendanceSummarySchema.index({ collegeId: 1, academicSessionId: 1, percentage: 1 });

const correctionRequestSchema = new mongoose.Schema(
  {
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: "AttendanceSession", required: true },
    offeringId: { type: mongoose.Schema.Types.ObjectId, ref: "SubjectOffering", required: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    requestedByRole: { type: String, required: true },
    reason: { type: String, required: true, trim: true },
    proposedStatus: { type: String, enum: ["present", "absent", "leave"], default: null },
    proposedRecords: { type: [attendanceRecordSubSchema], default: [] },
    targetApprover: { type: String, enum: ["teacher", "hod"], required: true },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewNote: { type: String, trim: true, default: "" },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
correctionRequestSchema.plugin(tenantPlugin);
correctionRequestSchema.index({ collegeId: 1, status: 1, targetApprover: 1, offeringId: 1 });
correctionRequestSchema.index({ collegeId: 1, requestedBy: 1, createdAt: -1 });

const leaveRequestSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Department", default: null },
    fromDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    toDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    type: { type: String, enum: ["medical", "personal", "official"], required: true },
    reason: { type: String, required: true, trim: true },
    attachmentUrl: { type: String, default: null },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewNote: { type: String, trim: true, default: "" },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
leaveRequestSchema.plugin(tenantPlugin);
leaveRequestSchema.index({ collegeId: 1, departmentId: 1, status: 1 });
leaveRequestSchema.index({ collegeId: 1, studentId: 1, fromDate: -1 });

/* ---------- Condonation Adjustments (HOD/Admin approved, audited) ---------- */
const condonationAdjustmentSchema = new mongoose.Schema(
  {
    academicSessionId: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicSession", required: true },
    offeringId: { type: mongoose.Schema.Types.ObjectId, ref: "SubjectOffering", required: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    addedPresentCount: { type: Number, required: true, min: 1, max: 50 },
    reason: { type: String, required: true, trim: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    approvedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
condonationAdjustmentSchema.plugin(tenantPlugin);
condonationAdjustmentSchema.index({ collegeId: 1, offeringId: 1, studentId: 1 });

export const AttendanceSessionModel =
  mongoose.models.AttendanceSession ||
  mongoose.model("AttendanceSession", attendanceSessionSchema);
export const AttendanceSummaryModel =
  mongoose.models.AttendanceSummary ||
  mongoose.model("AttendanceSummary", attendanceSummarySchema);
export const AttendanceCorrectionRequestModel =
  mongoose.models.AttendanceCorrectionRequest ||
  mongoose.model("AttendanceCorrectionRequest", correctionRequestSchema);
export const LeaveRequestModel =
  mongoose.models.LeaveRequest || mongoose.model("LeaveRequest", leaveRequestSchema);
export const CondonationAdjustmentModel =
  mongoose.models.CondonationAdjustment ||
  mongoose.model("CondonationAdjustment", condonationAdjustmentSchema);
