// Legacy dev-only script — never run in production (use /setup for real installs).
require("dotenv").config();
if (process.env.NODE_ENV === "production") {
  console.error("Refusing to run legacy seed.js when NODE_ENV=production.");
  process.exit(1);
}
const mongoose = require("mongoose");
const User = require("./models/User");
const Subject = require("./models/Subject");
const Timetable = require("./models/Timetable");

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const make = async (q, data) => (await User.findOne(q)) || User.create(data);

  await make({ email: "admin@college.edu" }, { name: "Admin", email: "admin@college.edu", password: "admin123", role: "admin" });
  const teacher = await make(
    { email: "teacher@college.edu" },
    { name: "Demo Teacher", email: "teacher@college.edu", password: "teacher123", role: "teacher", department: "ECE" }
  );
  await make(
    { email: "student@college.edu" },
    { name: "Demo Student", email: "student@college.edu", password: "student123", role: "student", rollNo: "25ECE001", branch: "ECE", batch: "2k25-29", semester: 1 }
  );

  const subs = [
    { name: "Engineering Mathematics", code: "MATH101" },
    { name: "Engineering Physics", code: "PHY101" },
    { name: "Basic Electronics", code: "ECE101" },
  ];
  const created = [];
  for (const s of subs) {
    const doc =
      (await Subject.findOne({ code: s.code, branch: "ECE", semester: 1 })) ||
      (await Subject.create({ ...s, branch: "ECE", semester: 1, teacher: teacher._id }));
    created.push(doc);
  }

  const slots = [
    ["Mon", 1, 0], ["Mon", 2, 1], ["Tue", 1, 2], ["Wed", 3, 0], ["Thu", 2, 1], ["Fri", 1, 2],
  ];
  for (const [day, period, i] of slots) {
    await Timetable.findOneAndUpdate(
      { branch: "ECE", semester: 1, day, period },
      { branch: "ECE", semester: 1, day, period, subject: created[i]._id, teacher: teacher._id, startTime: `${9 + period}:00`, endTime: `${9 + period}:50` },
      { upsert: true }
    );
  }

  console.log("Seed done.\n admin@college.edu / admin123\n teacher@college.edu / teacher123\n student@college.edu / student123");
  process.exit(0);
})();
