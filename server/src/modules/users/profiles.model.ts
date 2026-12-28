import mongoose from "mongoose";
import { tenantPlugin } from "../../core/plugins/tenantPlugin";

const studentProfileSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    rollNo: { type: String, required: true, uppercase: true, trim: true },
    registrationNo: { type: String, uppercase: true, trim: true, default: undefined },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Department", required: true },
    batchId: { type: mongoose.Schema.Types.ObjectId, ref: "Batch", required: true },
    currentSemester: { type: Number, required: true, min: 1, max: 12 },
    sectionId: { type: mongoose.Schema.Types.ObjectId, ref: "Section", required: true },
    labGroupId: { type: mongoose.Schema.Types.ObjectId, ref: "Section", default: null },
    guardianEmail: { type: String, lowercase: true, trim: true, default: null },
    status: { type: String, enum: ["active", "detained", "graduated", "alumni", "dropout", "tc"], default: "active" },
    enrollmentStartDate: { type: String, default: null },
    exitDate: { type: String, default: null },
    alumniExpiresAt: { type: Date, default: null },
    repeatFlag: { type: Boolean, default: false },
    importBatchId: { type: mongoose.Schema.Types.ObjectId, ref: "ImportBatch", default: null },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
studentProfileSchema.plugin(tenantPlugin);
studentProfileSchema.index({ collegeId: 1, userId: 1 }, { unique: true });
studentProfileSchema.index({ collegeId: 1, rollNo: 1 }, { unique: true });
studentProfileSchema.index(
  { collegeId: 1, registrationNo: 1 },
  { unique: true, partialFilterExpression: { registrationNo: { $type: "string" } } }
);
studentProfileSchema.index({
  collegeId: 1,
  departmentId: 1,
  batchId: 1,
  currentSemester: 1,
  sectionId: 1,
});

const teacherProfileSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    employeeCode: { type: String, uppercase: true, trim: true, default: undefined },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Department", required: true },
    designation: { type: String, trim: true, default: "Assistant Professor" },
    maxLoadPerDay: { type: Number, min: 1, max: 12, default: 6 },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
teacherProfileSchema.plugin(tenantPlugin);
teacherProfileSchema.index({ collegeId: 1, userId: 1 }, { unique: true });
teacherProfileSchema.index(
  { collegeId: 1, employeeCode: 1 },
  { unique: true, partialFilterExpression: { employeeCode: { $type: "string" } } }
);
teacherProfileSchema.index({ collegeId: 1, departmentId: 1 });

export const StudentProfileModel =
  mongoose.models.StudentProfile || mongoose.model("StudentProfile", studentProfileSchema);
export const TeacherProfileModel =
  mongoose.models.TeacherProfile || mongoose.model("TeacherProfile", teacherProfileSchema);
