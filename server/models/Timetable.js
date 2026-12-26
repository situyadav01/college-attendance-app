const mongoose = require("mongoose");

const timetableSchema = new mongoose.Schema(
  {
    branch: { type: String, required: true },
    semester: { type: Number, required: true },
    day: { type: String, enum: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], required: true },
    period: { type: Number, required: true, min: 1, max: 8 },
    startTime: String, // "10:00"
    endTime: String, // "10:50"
    subject: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", required: true },
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

// one slot per class (branch+semester) per day+period
timetableSchema.index({ branch: 1, semester: 1, day: 1, period: 1 }, { unique: true });

module.exports = mongoose.model("Timetable", timetableSchema);
