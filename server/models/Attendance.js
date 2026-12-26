const mongoose = require("mongoose");

const attendanceSchema = new mongoose.Schema(
  {
    subject: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ }, // "YYYY-MM-DD"
    period: { type: Number, required: true, min: 1, max: 8 },
    status: { type: String, enum: ["present", "absent"], required: true },
    markedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

attendanceSchema.index({ subject: 1, student: 1, date: 1, period: 1 }, { unique: true });
attendanceSchema.index({ student: 1, date: 1 });

module.exports = mongoose.model("Attendance", attendanceSchema);
