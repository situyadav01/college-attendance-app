import mongoose from "mongoose";
import { tenantPlugin } from "../../core/plugins/tenantPlugin";

/* ---------- Dated Department Head (HOD / Acting HOD) Assignment History ---------- */
const deptHeadAssignmentSchema = new mongoose.Schema(
  {
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Department", required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: ["primary", "acting"], default: "primary" },
    startDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    endDate: { type: String, match: /^\d{4}-\d{2}-\d{2}$/, default: null },
    active: { type: Boolean, default: true },
    notes: { type: String, trim: true, default: "" },
    assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    endedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    endedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
deptHeadAssignmentSchema.plugin(tenantPlugin);
deptHeadAssignmentSchema.index({ collegeId: 1, departmentId: 1, active: 1 });
deptHeadAssignmentSchema.index({ collegeId: 1, userId: 1, active: 1 });

/* ---------- One-Day Period Swap Request Between Two Teachers ---------- */
const periodSwapRequestSchema = new mongoose.Schema(
  {
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Department", default: null },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    requesterTeacherId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    requesterSlotId: { type: mongoose.Schema.Types.ObjectId, ref: "TimetableSlot", required: true },
    partnerTeacherId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    partnerSlotId: { type: mongoose.Schema.Types.ObjectId, ref: "TimetableSlot", required: true },
    reason: { type: String, required: true, trim: true },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewNote: { type: String, trim: true, default: "" },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
periodSwapRequestSchema.plugin(tenantPlugin);
periodSwapRequestSchema.index({ collegeId: 1, departmentId: 1, status: 1 });
periodSwapRequestSchema.index({ collegeId: 1, requesterTeacherId: 1, date: -1 });

export const DepartmentHeadAssignmentModel =
  mongoose.models.DepartmentHeadAssignment ||
  mongoose.model("DepartmentHeadAssignment", deptHeadAssignmentSchema);
export const PeriodSwapRequestModel =
  mongoose.models.PeriodSwapRequest ||
  mongoose.model("PeriodSwapRequest", periodSwapRequestSchema);
