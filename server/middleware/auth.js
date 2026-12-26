const jwt = require("jsonwebtoken");
const User = require("../models/User");

const normalizeLegacyRole = (r) => (r === "college_admin" ? "admin" : r);

// verifies JWT (supports both v2 `sub` and legacy `id` claims) and attaches req.user
exports.protect = async (req, res, next) => {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.split(" ")[1] : null;
    if (!token) return res.status(401).json({ message: "Not authorized, token missing" });

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const userId = decoded.sub || decoded.id;
    const user = await User.findById(userId).select("-password");
    if (!user || !user.active || user.deletedAt || user.status === "suspended" || user.status === "pending") {
      return res.status(401).json({ message: "User not found or inactive" });
    }

    req.user = user;
    next();
  } catch {
    res.status(401).json({ message: "Invalid or expired token" });
  }
};

// role check: authorize("admin") accepts both legacy "admin" and v2 "college_admin"
exports.authorize =
  (...roles) =>
  (req, res, next) => {
    const allowed = roles.map(normalizeLegacyRole);
    const actual = normalizeLegacyRole(req.user.role);
    if (!allowed.includes(actual)) return res.status(403).json({ message: "Access denied" });
    next();
  };
