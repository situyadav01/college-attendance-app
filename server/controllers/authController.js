const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const User = require("../models/User");

const sign = (id) => jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: "7d" });
const safe = (u) => {
  const o = u.toObject();
  delete o.password;
  return o;
};

// Constant-time string comparison to avoid timing side-channels and undefined === undefined bypass
function safeSecretEquals(provided, expected) {
  if (typeof provided !== "string" || typeof expected !== "string") return false;
  if (!expected.length || !provided.length) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

exports.signup = async (req, res, next) => {
  try {
    const { name, email, password, role, rollNo, branch, batch, semester, department, adminKey, teacherCode } = req.body;

    if (!name || !email || !password || !role)
      return res.status(400).json({ code: "VALIDATION_ERROR", message: "Name, email, password and role are required" });
    if (!["admin", "teacher", "student"].includes(role))
      return res.status(400).json({ code: "VALIDATION_ERROR", message: "Invalid role" });
    if (password.length < 6)
      return res.status(400).json({ code: "VALIDATION_ERROR", message: "Password must be at least 6 characters" });

    if (role === "admin") {
      if (!process.env.ADMIN_SECRET || !safeSecretEquals(adminKey, process.env.ADMIN_SECRET)) {
        return res.status(403).json({ code: "FORBIDDEN", message: "Invalid admin key" });
      }
    }
    if (role === "teacher" && process.env.TEACHER_CODE && !safeSecretEquals(teacherCode, process.env.TEACHER_CODE)) {
      return res.status(403).json({ code: "FORBIDDEN", message: "Invalid teacher code" });
    }
    if (role === "student" && (!rollNo || !branch || !batch || !semester))
      return res.status(400).json({ code: "VALIDATION_ERROR", message: "Roll no, branch, batch and semester are required for students" });

    if (await User.findOne({ email: email.toLowerCase() }))
      return res.status(409).json({ code: "CONFLICT", message: "Email already registered" });

    const data = { name, email, password, role };
    if (role === "student") Object.assign(data, { rollNo, branch, batch, semester: Number(semester) });
    if (role === "teacher") data.department = department;

    const user = await User.create(data);
    res.status(201).json({ token: sign(user._id), user: safe(user) });
  } catch (e) {
    next(e);
  }
};

exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ message: "Email and password are required" });

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user || !(await user.matchPassword(password)))
      return res.status(401).json({ message: "Invalid email or password" });
    if (!user.active) return res.status(403).json({ message: "Account is deactivated" });

    res.json({ token: sign(user._id), user: safe(user) });
  } catch (e) {
    next(e);
  }
};

exports.me = (req, res) => res.json({ user: req.user });

exports.changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) return res.status(400).json({ message: "Both passwords are required" });
    if (newPassword.length < 6) return res.status(400).json({ message: "New password must be at least 6 characters" });
    const user = await User.findById(req.user._id);
    if (!(await user.matchPassword(currentPassword))) return res.status(400).json({ message: "Current password is wrong" });
    user.password = newPassword;
    await user.save();
    res.json({ message: "Password changed" });
  } catch (e) {
    next(e);
  }
};
