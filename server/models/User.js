const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

// One auth identity collection for all roles (legacy MVP + v2 multi-tenant fields).
// StudentProfile / TeacherProfile hold role-specific academic details in Phase 3+.
const userSchema = new mongoose.Schema(
  {
    collegeId: { type: mongoose.Schema.Types.ObjectId, ref: "College", default: null, index: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Department", default: null },

    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, default: null },
    role: {
      type: String,
      enum: ["college_admin", "hod", "admin", "teacher", "student"],
      required: true,
    },

    status: {
      type: String,
      enum: ["pending", "invited", "active", "suspended"],
      default: "active",
    },
    emailVerified: { type: Boolean, default: false },
    mustChangePassword: { type: Boolean, default: false },
    failedLoginAttempts: { type: Number, default: 0 },
    lockUntil: { type: Date, default: null },
    totpEnabled: { type: Boolean, default: false },
    totpSecretEncrypted: { type: String, default: null },
    totpPendingSecretEncrypted: { type: String, default: null },
    lastActiveAt: { type: Date, default: null },
    secondaryRoles: { type: [String], default: [] },
    isReadOnly: { type: Boolean, default: false },
    alumniUntil: { type: Date, default: null },
    enrollmentStartDate: { type: String, default: null },
    exitDate: { type: String, default: null },
    repeatFlag: { type: Boolean, default: false },
    claimedAt: { type: Date, default: null },
    requestedSubjectIds: { type: [String], default: [] },
    claimPendingReview: { type: Boolean, default: false },
    pendingClaimEmail: { type: String, lowercase: true, trim: true, default: null },

    // legacy student fields (migrated to StudentProfile in Phase 3)
    rollNo: { type: String, trim: true },
    branch: { type: String, trim: true },
    batch: { type: String, trim: true },
    semester: { type: Number, min: 1, max: 12 },

    // legacy teacher fields (migrated to TeacherProfile in Phase 3)
    department: { type: String, trim: true },

    importBatchId: { type: mongoose.Schema.Types.ObjectId, ref: "ImportBatch", default: null },
    active: { type: Boolean, default: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

userSchema.index({ rollNo: 1 }, { unique: true, sparse: true });
userSchema.index({ collegeId: 1, role: 1, status: 1, deletedAt: 1 });
userSchema.index({ collegeId: 1, departmentId: 1, role: 1 });

userSchema.pre("save", async function (next) {
  if (!this.isModified("password") || !this.password) return next();
  // bcrypt cost 12 for strong password hashing (cost 4 in test for speed)
  const cost = process.env.NODE_ENV === "test" ? 4 : 12;
  this.password = await bcrypt.hash(this.password, cost);
  next();
});

userSchema.methods.matchPassword = function (plain) {
  if (!this.password) return Promise.resolve(false);
  return bcrypt.compare(plain, this.password);
};

module.exports = mongoose.model("User", userSchema);
