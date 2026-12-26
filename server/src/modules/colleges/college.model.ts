import mongoose, { type Document } from "mongoose";
import { DEFAULT_COLLEGE_SETTINGS, type CollegeSettings } from "@attendance/shared";

export interface ICollege extends Document {
  name: string;
  code: string;
  city: string;
  status: "active" | "suspended";
  settings: CollegeSettings;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const collegeSettingsSubSchema = new mongoose.Schema<CollegeSettings>(
  {
    minAttendancePct: { type: Number, default: DEFAULT_COLLEGE_SETTINGS.minAttendancePct, min: 1, max: 100 },
    editWindowDays: { type: Number, default: DEFAULT_COLLEGE_SETTINGS.editWindowDays, min: 0, max: 30 },
    periodsPerDay: { type: Number, default: DEFAULT_COLLEGE_SETTINGS.periodsPerDay, min: 1, max: 12 },
    semestersCount: { type: Number, default: DEFAULT_COLLEGE_SETTINGS.semestersCount, min: 1, max: 12 },
    workingDays: {
      type: [String],
      default: [...DEFAULT_COLLEGE_SETTINGS.workingDays],
    },
    rollNoRegex: { type: String, default: "^[A-Z0-9-]{4,30}$" },
    beuRegNoRegex: { type: String, default: "^[A-Z0-9-]{4,30}$" },
    leaveCountsAsPresent: { type: Boolean, default: DEFAULT_COLLEGE_SETTINGS.leaveCountsAsPresent },
    emailSenderName: { type: String, default: "College Attendance" },
    timezone: { type: String, default: DEFAULT_COLLEGE_SETTINGS.timezone },
    allowedDomains: { type: [String], default: [] },
  },
  { _id: false }
);

const collegeSchema = new mongoose.Schema<ICollege>(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    city: { type: String, required: true, trim: true },
    status: { type: String, enum: ["active", "suspended"], default: "active" },
    settings: { type: collegeSettingsSubSchema, default: () => ({}) },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

collegeSchema.index({ status: 1, deletedAt: 1 });

export const CollegeModel =
  mongoose.models.College || mongoose.model<ICollege>("College", collegeSchema);
