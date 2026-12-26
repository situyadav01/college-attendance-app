import mongoose from "mongoose";
import { DAYS } from "@attendance/shared";
import { tenantPlugin } from "../../core/plugins/tenantPlugin";

const timetableSlotSchema = new mongoose.Schema(
  {
    academicSessionId: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicSession", required: true },
    offeringId: { type: mongoose.Schema.Types.ObjectId, ref: "SubjectOffering", required: true },
    sectionId: { type: mongoose.Schema.Types.ObjectId, ref: "Section", required: true },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    day: { type: String, enum: [...DAYS], required: true },
    period: { type: Number, required: true, min: 1, max: 12 },
    startTime: { type: String, default: null },
    endTime: { type: String, default: null },
    room: { type: String, trim: true, default: null },
    effectiveFrom: { type: String, default: null },
    effectiveTo: { type: String, default: null },
    active: { type: Boolean, default: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
timetableSlotSchema.plugin(tenantPlugin);
// Prevents double-booking a section/class at the same day+period
timetableSlotSchema.index(
  { collegeId: 1, academicSessionId: 1, sectionId: 1, day: 1, period: 1 },
  { unique: true, partialFilterExpression: { active: true, deletedAt: null } }
);
// Prevents double-booking a teacher across two sections/branches at the same day+period!
timetableSlotSchema.index(
  { collegeId: 1, academicSessionId: 1, teacherId: 1, day: 1, period: 1 },
  { unique: true, partialFilterExpression: { active: true, deletedAt: null } }
);

const calendarEventSchema = new mongoose.Schema(
  {
    academicSessionId: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicSession", default: null },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    endDate: { type: String, match: /^\d{4}-\d{2}-\d{2}$/, default: null },
    type: { type: String, enum: ["holiday", "exam", "event"], required: true },
    title: { type: String, required: true, trim: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Department", default: null },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
calendarEventSchema.plugin(tenantPlugin);
calendarEventSchema.index({ collegeId: 1, date: 1, type: 1 });

const substituteAssignmentSchema = new mongoose.Schema(
  {
    timetableSlotId: { type: mongoose.Schema.Types.ObjectId, ref: "TimetableSlot", required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    originalTeacherId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    substituteTeacherId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    reason: { type: String, required: true, trim: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "approved" },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
substituteAssignmentSchema.plugin(tenantPlugin);
substituteAssignmentSchema.index({ collegeId: 1, timetableSlotId: 1, date: 1 }, { unique: true });
substituteAssignmentSchema.index({ collegeId: 1, date: 1, substituteTeacherId: 1 });

export const TimetableSlotModel =
  mongoose.models.TimetableSlot || mongoose.model("TimetableSlot", timetableSlotSchema);
export const CalendarEventModel =
  mongoose.models.CalendarEvent || mongoose.model("CalendarEvent", calendarEventSchema);
export const SubstituteAssignmentModel =
  mongoose.models.SubstituteAssignment ||
  mongoose.model("SubstituteAssignment", substituteAssignmentSchema);
