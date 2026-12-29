import crypto from "crypto";
import { Router, type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { z } from "zod";
import { objectIdSchema } from "@attendance/shared";
import { authenticateV2 } from "../../core/middleware/authV2";
import { requireRoles } from "../../core/middleware/rbac";
import { validate } from "../../core/middleware/validate";
import { badRequest, conflict, forbidden, notFound } from "../../core/errors";
import { getContext, runWithContext } from "../../core/context";
import { buildXlsxFromAoA, buildXlsxFromObjects, readSpreadsheetBuffer } from "../../core/utils/excel";
import { generateActivationCode, generateTempPassword, normalizeActivationCode } from "../../core/utils/activation";
import { buildActivationEmailHtml, queueEmail } from "../../core/mail";
import { recordAudit } from "../audit/audit.service";
import { AuthTokenModel } from "../auth/authToken.model";
import { RefreshTokenModel } from "../auth/refreshToken.model";
import { CollegeModel } from "../colleges/college.model";
import { DepartmentModel } from "../academics/models";
import { assertAttendanceDateRules, getTodayIso } from "../attendance/attendance.service";
import { CalendarEventModel } from "../timetable/models";

const User = require("../../../models/User");
const Subject = require("../../../models/Subject");
const Timetable = require("../../../models/Timetable");
const Attendance = require("../../../models/Attendance");
const { getStudentSummary, pct } = require("../../../utils/attendanceCalc");
const monthlyReport = require("../../../jobs/monthlyReport");

const router = Router();
router.use(authenticateV2);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = /\.(xlsx|xls|csv)$/i.test(file.originalname);
    if (!ok) return cb(new Error("Only .xlsx, .xls, or .csv files are allowed"));
    cb(null, true);
  },
});

const idParam = z.object({ id: objectIdSchema }).strict();
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ymSchema = z.string().regex(/^\d{4}-\d{2}$/, "Month must be YYYY-MM");
const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

async function sendXlsx(
  res: import("express").Response,
  rows: Array<Record<string, unknown>> | Array<Array<string | number | boolean | null>>,
  sheetName: string,
  filename: string,
  isAoa = false
) {
  const buf = isAoa
    ? await buildXlsxFromAoA(rows as Array<Array<string | number | boolean | null>>, sheetName)
    : await buildXlsxFromObjects(rows as Array<Record<string, unknown>>, sheetName);
  res.setHeader("Content-Disposition", `attachment; filename="${filename.replace(/"/g, "")}"`);
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.send(buf);
}

function restoreContextFromReq(req: Request, _res: Response, next: NextFunction): void {
  if (getContext()?.collegeId || !req.user) return next();
  const u = req.user as {
    _id: unknown;
    role: string;
    collegeId?: unknown;
    departmentId?: unknown;
  };
  runWithContext(
    {
      requestId: req.id,
      userId: String(u._id),
      role: u.role as never,
      collegeId: u.collegeId ? String(u.collegeId) : undefined,
      departmentId: u.departmentId ? String(u.departmentId) : undefined,
      ip: req.ip,
      userAgent: req.header("user-agent"),
      bypassTenantScope: false,
    },
    () => next()
  );
}

interface DeptScope {
  departmentId: string;
  code: string;
  name: string;
}

/**
 * Returns null for college_admin (whole-college oversight), or strict DeptScope for HOD.
 * Fails closed if an HOD has no valid assigned department.
 */
async function resolveDeptScope(): Promise<DeptScope | null> {
  const ctx = getContext();
  if (ctx?.role === "college_admin") return null;
  if (ctx?.role !== "hod") throw forbidden("Insufficient role");
  if (!ctx.departmentId) throw forbidden("HOD account is not assigned to a department");
  const dept = await DepartmentModel.findOne({ _id: ctx.departmentId, deletedAt: null }).lean();
  if (!dept) throw forbidden("Assigned department not found");
  const d = dept as unknown as { _id: unknown; code: string; name: string };
  return { departmentId: String(d._id), code: d.code, name: d.name };
}

function userMatchesDept(u: { departmentId?: unknown; branch?: string; department?: string }, scope: DeptScope): boolean {
  if (u.departmentId && String(u.departmentId) === scope.departmentId) return true;
  const code = scope.code.trim().toLowerCase();
  const name = scope.name.trim().toLowerCase();
  const branch = (u.branch || "").trim().toLowerCase();
  const dept = (u.department || "").trim().toLowerCase();
  return branch === code || branch === name || dept === code || dept === name;
}

function deptUserMatch(scope: DeptScope): Record<string, unknown> {
  const rx = new RegExp(`^${escapeRegex(scope.code)}$`, "i");
  return {
    $or: [{ departmentId: scope.departmentId }, { branch: rx }, { department: rx }],
  };
}

function assertBranchInScope(branch: string | undefined, scope: DeptScope | null): string {
  if (!scope) {
    if (!branch) throw badRequest("Branch is required");
    return branch;
  }
  if (branch && branch.trim().toLowerCase() !== scope.code.trim().toLowerCase() && branch.trim().toLowerCase() !== scope.name.trim().toLowerCase()) {
    throw forbidden(`You can only access ${scope.code} department records`);
  }
  return scope.code;
}

function collegeUserFilter(extra: Record<string, unknown> = {}) {
  const ctx = getContext();
  return { collegeId: ctx?.collegeId, deletedAt: null, ...extra };
}

/* ==================== ADMIN (college_admin) & DEPARTMENT HEAD (hod) ==================== */
router.get("/admin/departments", requireRoles("college_admin", "hod"), async (_req, res, next) => {
  try {
    const scope = await resolveDeptScope();
    if (scope) {
      return res.json([{ _id: scope.departmentId, code: scope.code, name: scope.name }]);
    }
    const depts = await DepartmentModel.find({ deletedAt: null }).select("name code hodUserId").sort({ code: 1 }).lean();
    res.json(depts);
  } catch (e) {
    next(e);
  }
});

router.get("/admin/stats", requireRoles("college_admin", "hod"), async (_req, res, next) => {
  try {
    const scope = await resolveDeptScope();
    const baseUser = collegeUserFilter(scope ? deptUserMatch(scope) : {});
    const subFilter = scope ? { branch: scope.code } : {};
    const matchClasses: Record<string, unknown> = {
      collegeId: baseUser.collegeId,
      deletedAt: null,
      role: "student",
      active: true,
      ...(scope ? { branch: scope.code } : {}),
    };

    const [students, teachers, subjects, hods, classes] = await Promise.all([
      User.countDocuments({ ...baseUser, role: "student", active: true }),
      User.countDocuments({ ...baseUser, role: "teacher", active: true }),
      Subject.countDocuments(subFilter),
      scope ? Promise.resolve(1) : User.countDocuments({ ...collegeUserFilter(), role: "hod", active: true }),
      User.aggregate([
        { $match: matchClasses },
        { $group: { _id: { branch: "$branch", semester: "$semester" }, count: { $sum: 1 } } },
        { $sort: { "_id.branch": 1, "_id.semester": 1 } },
      ]),
    ]);
    res.json({
      department: scope ? { code: scope.code, name: scope.name } : null,
      students,
      teachers,
      subjects,
      hods,
      classes: classes.map((c: { _id: { branch: string; semester: number }; count: number }) => ({
        branch: c._id.branch,
        semester: c._id.semester,
        count: c.count,
      })),
    });
  } catch (e) {
    next(e);
  }
});

const optionalSemesterQuery = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? undefined : v),
  z.coerce.number().int().min(1).max(12).optional()
);

const listUsersQuery = z
  .object({
    role: z.enum(["student", "teacher", "hod", "college_admin"]).optional(),
    branch: z.string().trim().max(40).optional(),
    batch: z.string().trim().max(40).optional(),
    semester: optionalSemesterQuery,
    q: z.string().trim().max(120).optional(),
  })
  .strict();

function buildUserFilter(q: z.infer<typeof listUsersQuery>, scope: DeptScope | null) {
  const andClauses: Array<Record<string, unknown>> = [collegeUserFilter()];
  if (scope) {
    andClauses.push(deptUserMatch(scope));
    if (q.branch) assertBranchInScope(q.branch, scope);
  } else if (q.branch) {
    andClauses.push({ branch: q.branch });
  }
  if (q.role) {
    if (scope && (q.role === "college_admin" || q.role === "hod")) {
      andClauses.push({ _id: null }); // HOD never lists admins/other HODs
    } else {
      andClauses.push({ role: q.role });
    }
  } else if (scope) {
    andClauses.push({ role: { $in: ["student", "teacher"] } });
  }
  if (q.batch) andClauses.push({ batch: q.batch });
  if (q.semester) andClauses.push({ semester: q.semester });
  if (q.q) {
    const rx = new RegExp(escapeRegex(q.q), "i");
    andClauses.push({ $or: [{ name: rx }, { rollNo: rx }, { email: rx }] });
  }
  return andClauses.length === 1 ? andClauses[0] : { $and: andClauses };
}

router.get("/admin/users", requireRoles("college_admin", "hod"), validate({ query: listUsersQuery }), async (req, res, next) => {
  try {
    const scope = await resolveDeptScope();
    const q = req.query as unknown as z.infer<typeof listUsersQuery>;
    const users = await User.find(buildUserFilter(q, scope))
      .select("-password")
      .sort({ semester: 1, rollNo: 1, name: 1 })
      .limit(500)
      .lean();
    res.json(users);
  } catch (e) {
    next(e);
  }
});

const createUserBody = z
  .object({
    name: z.string().trim().min(1).max(120),
    email: z.string().trim().toLowerCase().email().max(254),
    role: z.enum(["student", "teacher", "hod"]),
    rollNo: z.string().trim().toUpperCase().max(40).optional(),
    branch: z.string().trim().max(40).optional(),
    batch: z.string().trim().max(40).optional(),
    semester: z.coerce.number().int().min(1).max(12).optional(),
    department: z.string().trim().max(60).optional(),
    departmentCode: z.string().trim().toUpperCase().max(20).optional(),
    password: z.string().min(6).max(128).optional().or(z.literal("")),
  })
  .strict();

router.post("/admin/users", requireRoles("college_admin", "hod"), validate({ body: createUserBody }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const scope = await resolveDeptScope();
    const { role, email, name, rollNo, branch, batch, semester, department, departmentCode, password } = req.body;

    // Strict split: Admin creates/manages HODs; HOD creates/manages own dept students & teachers
    if (ctx?.role === "college_admin" && role !== "hod") {
      return next(forbidden("Admin manages HOD accounts. Students and teachers are added by their HOD."));
    }
    if (ctx?.role === "hod" && role === "hod") {
      return next(forbidden("Only Admin (College Admin) can create HOD accounts."));
    }

    let resolvedDeptId: string | undefined;
    let resolvedDeptCode: string | undefined;
    if (role === "hod") {
      const code = (departmentCode || department || branch || "").trim().toUpperCase();
      if (!code) return next(badRequest("Department code is required for an HOD account"));
      let dept = await DepartmentModel.findOne({ code, deletedAt: null }).lean();
      if (!dept) {
        const createdDept = await DepartmentModel.create({ name: code, code, active: true });
        dept = createdDept.toObject();
      }
      resolvedDeptId = String((dept as unknown as { _id: unknown })._id);
      resolvedDeptCode = (dept as unknown as { code: string }).code;
    } else if (scope) {
      if (branch) assertBranchInScope(branch, scope);
      if (department && department.trim().toLowerCase() !== scope.code.trim().toLowerCase() && department.trim().toLowerCase() !== scope.name.trim().toLowerCase()) {
        return next(forbidden(`You can only add users to the ${scope.code} department`));
      }
      resolvedDeptId = scope.departmentId;
      resolvedDeptCode = scope.code;
    }

    const finalBranch = role === "student" ? resolvedDeptCode || branch : undefined;
    const finalDept = role === "teacher" || role === "hod" ? resolvedDeptCode || department : undefined;

    if (role === "student" && (!rollNo || !finalBranch || !batch || !semester)) {
      return next(badRequest("Roll no, branch, batch and semester are required"));
    }
    const existing = await User.findOne({ email }).lean();
    if (existing) return next(conflict("Email already registered"));

    // NO predictable roll-number fallback password! If blank, generate an activation code.
    const hasPw = Boolean(password && password.length >= 6);
    const user = await User.create({
      collegeId: ctx?.collegeId,
      departmentId: resolvedDeptId,
      name,
      email,
      rollNo: role === "student" ? rollNo : undefined,
      branch: finalBranch,
      batch: role === "student" ? batch : undefined,
      semester: role === "student" ? semester : undefined,
      department: finalDept,
      password: hasPw ? password : null,
      role,
      status: hasPw ? "active" : "invited",
      active: hasPw,
      mustChangePassword: hasPw,
    });

    let activationCode: string | undefined;
    if (!hasPw) {
      activationCode = generateActivationCode();
      await AuthTokenModel.create({
        userId: user._id,
        collegeId: ctx?.collegeId || null,
        email: user.email,
        type: "activation",
        tokenHash: crypto.createHash("sha256").update(normalizeActivationCode(activationCode)).digest("hex"),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      });
      const college = ctx?.collegeId ? await CollegeModel.findById(ctx.collegeId).lean() : null;
      const collegeName = (college as unknown as { name?: string } | null)?.name || "College Attendance Portal";
      await queueEmail({
        to: user.email,
        subject: `${collegeName} — Activate your account`,
        html: buildActivationEmailHtml({ name, collegeName, code: activationCode, expiresDays: 7 }),
        collegeId: ctx?.collegeId || null,
        recipientId: String(user._id),
        type: "system",
      });
    }

    await recordAudit({
      action: "user.create",
      entityType: "User",
      entityId: String(user._id),
      newValue: { role, email, department: finalDept || finalBranch, hasActivationCode: Boolean(activationCode) },
    });

    const out = user.toObject();
    delete out.password;
    res.status(201).json({ ...out, ...(activationCode ? { activationCode } : {}) });
  } catch (e) {
    next(e);
  }
});

const updateUserBody = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    email: z.string().trim().toLowerCase().email().max(254).optional(),
    rollNo: z.string().trim().toUpperCase().max(40).optional(),
    branch: z.string().trim().max(40).optional(),
    batch: z.string().trim().max(40).optional(),
    semester: z.coerce.number().int().min(1).max(12).optional(),
    department: z.string().trim().max(60).optional(),
    active: z.boolean().optional(),
  })
  .strict();

router.put("/admin/users/:id", requireRoles("college_admin", "hod"), validate({ params: idParam, body: updateUserBody }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const scope = await resolveDeptScope();
    const user = await User.findOne(collegeUserFilter({ _id: req.params.id }));
    if (!user || ["admin", "college_admin"].includes(user.role)) return next(notFound("User not found"));

    if (ctx?.role === "college_admin" && user.role !== "hod") {
      return next(forbidden("Admin edits HOD accounts. Students and teachers are managed by their HOD."));
    }
    if (scope) {
      if (user.role === "hod" || !userMatchesDept(user, scope)) {
        return next(forbidden("You can only edit students and teachers in your own department"));
      }
      if (req.body.branch) assertBranchInScope(req.body.branch, scope);
      delete req.body.department;
      if (user.role === "student") req.body.branch = scope.code;
    }

    Object.assign(user, req.body);
    if (req.body.active === false) {
      user.status = "suspended";
      await RefreshTokenModel.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
    } else if (req.body.active === true && user.password) {
      user.status = "active";
    }
    await user.save();
    await recordAudit({ action: "user.update", entityType: "User", entityId: String(user._id), newValue: req.body });
    const out = user.toObject();
    delete out.password;
    res.json(out);
  } catch (e) {
    next(e);
  }
});

// Random temporary password reset (never rollNo!), revokes active sessions, forces change at login
router.post("/admin/users/:id/reset-password", requireRoles("college_admin", "hod"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const scope = await resolveDeptScope();
    const user = await User.findOne(collegeUserFilter({ _id: req.params.id }));
    if (!user || ["admin", "college_admin"].includes(user.role)) return next(notFound("User not found"));

    if (ctx?.role === "college_admin" && user.role !== "hod") {
      return next(forbidden("Admin resets HOD passwords. Students and teachers are managed by their HOD."));
    }
    if (scope && (user.role === "hod" || !userMatchesDept(user, scope))) {
      return next(forbidden("You can only reset passwords for your own department"));
    }

    const tempPassword = generateTempPassword(12);
    user.password = tempPassword;
    user.mustChangePassword = true;
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    user.status = "active";
    user.active = true;
    await user.save();

    await RefreshTokenModel.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
    await recordAudit({ action: "auth.admin_reset_password", entityType: "User", entityId: String(user._id) });

    res.json({
      message: `Temporary password generated (shown once — user must change it at login): ${tempPassword}`,
      tempPassword,
      mustChangePassword: true,
    });
  } catch (e) {
    next(e);
  }
});

// Soft-delete ONLY (never hard-delete users or attendance records!)
router.delete("/admin/users/:id", requireRoles("college_admin", "hod"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const scope = await resolveDeptScope();
    const user = await User.findOne(collegeUserFilter({ _id: req.params.id }));
    if (!user || ["admin", "college_admin"].includes(user.role)) return next(notFound("User not found"));

    if (ctx?.role === "college_admin" && user.role !== "hod") {
      return next(forbidden("Admin deactivates HOD accounts. Students and teachers are managed by their HOD."));
    }
    if (scope && (user.role === "hod" || !userMatchesDept(user, scope))) {
      return next(forbidden("You can only deactivate students and teachers in your own department"));
    }

    user.deletedAt = new Date();
    user.active = false;
    user.status = "suspended";
    await user.save();
    await RefreshTokenModel.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
    if (user.role === "teacher") {
      await Subject.updateMany({ teacher: user._id }, { teacher: null });
      await Timetable.updateMany({ teacher: user._id }, { teacher: null });
    }
    await recordAudit({ action: "user.soft_delete", entityType: "User", entityId: String(user._id) });
    res.json({ message: "User deactivated and soft-deleted (attendance history preserved)" });
  } catch (e) {
    next(e);
  }
});

router.get("/admin/students/template", requireRoles("hod"), async (_req, res, next) => {
  try {
    const scope = await resolveDeptScope();
    const code = scope?.code || "CSE";
    await sendXlsx(
      res,
      [
        ["name", "email", "rollNo", "branch", "batch", "semester"],
        ["Rahul Kumar", "rahul@gmail.com", `25${code}001`, code, "2k25-29", 1],
        ["Priya Singh", "priya@gmail.com", `25${code}002`, code, "2k25-29", 1],
      ],
      "Students",
      "students-template.xlsx",
      true
    );
  } catch (e) {
    next(e);
  }
});

router.get("/admin/students/export", requireRoles("college_admin", "hod"), validate({ query: listUsersQuery }), async (req, res, next) => {
  try {
    const scope = await resolveDeptScope();
    const q = { ...(req.query as unknown as z.infer<typeof listUsersQuery>), role: "student" as const };
    const users = await User.find(buildUserFilter(q, scope)).select("-password").sort({ semester: 1, rollNo: 1 }).limit(2000).lean();
    await recordAudit({ action: "export.students", entityType: "User", newValue: { count: users.length } });
    await sendXlsx(
      res,
      users.map((u: Record<string, unknown>) => ({
        name: u.name,
        email: u.email,
        rollNo: u.rollNo,
        branch: u.branch,
        batch: u.batch,
        semester: u.semester,
        status: u.status || "active",
      })),
      "Students",
      "students.xlsx"
    );
  } catch (e) {
    next(e);
  }
});

const normKeys = (row: Record<string, unknown>) => {
  const o: Record<string, unknown> = {};
  Object.keys(row).forEach((k) => {
    o[k.trim().toLowerCase().replace(/[\s_.]+/g, "")] = row[k];
  });
  return o;
};

router.post("/admin/students/bulk", requireRoles("hod"), upload.single("file"), restoreContextFromReq, async (req, res, next) => {
  try {
    if (!req.file) return next(badRequest("Upload an .xlsx or .csv file"));
    const ctx = getContext();
    const scope = await resolveDeptScope();
    if (!scope) return next(forbidden("Only HOD can bulk-import department students"));
    const dryRun = req.body.dryRun === "true";
    const defaults = { branch: scope.code, batch: req.body.batch, semester: req.body.semester };

    const rawRows = await readSpreadsheetBuffer(req.file.buffer, req.file.originalname);
    if (!rawRows.length) return next(badRequest("The file has no rows"));

    const list = rawRows.map((raw, i) => {
      const r = normKeys(raw);
      return {
        row: i + 2,
        name: String(r.name || "").trim(),
        email: String(r.email || "").trim().toLowerCase(),
        rollNo: String(r.rollno || r.roll || r.rollnumber || "").trim().toUpperCase(),
        branch: String(r.branch || defaults.branch || "").trim(),
        batch: String(r.batch || defaults.batch || "").trim(),
        semester: Number(r.semester || defaults.semester),
        password: "",
        ok: true,
        reason: "",
      };
    });

    const emails = list.map((x) => x.email).filter(Boolean);
    const rolls = list.map((x) => x.rollNo).filter(Boolean);
    const existing = await User.find({
      collegeId: ctx?.collegeId,
      $or: [{ email: { $in: emails } }, { rollNo: { $in: rolls } }],
    })
      .select("email rollNo")
      .lean();
    const exEmail = new Set(existing.map((u: { email: string }) => u.email));
    const exRoll = new Set(existing.map((u: { rollNo?: string }) => u.rollNo).filter(Boolean));
    const seenE = new Set<string>();
    const seenR = new Set<string>();

    for (const x of list) {
      let reason = "";
      if (!x.name || !x.email || !x.rollNo) reason = "Name, email and roll no are required";
      else if (!x.batch) reason = "Batch missing";
      else if (x.branch && x.branch.trim().toLowerCase() !== scope.code.trim().toLowerCase() && x.branch.trim().toLowerCase() !== scope.name.trim().toLowerCase()) {
        reason = `Only ${scope.code} students allowed for your department`;
      } else if (!Number.isInteger(x.semester) || x.semester < 1 || x.semester > 8) reason = "Semester must be 1 to 8";
      else if (!/^\S+@\S+\.\S+$/.test(x.email)) reason = "Invalid email";
      else if (exEmail.has(x.email)) reason = "Email already registered";
      else if (exRoll.has(x.rollNo)) reason = "Roll no already exists";
      else if (seenE.has(x.email)) reason = "Duplicate email in file";
      else if (seenR.has(x.rollNo)) reason = "Duplicate roll no in file";
      x.branch = scope.code;
      x.ok = !reason;
      x.reason = reason;
      seenE.add(x.email);
      seenR.add(x.rollNo);
    }

    let created = 0;
    const activationCodes: Array<{ name: string; email: string; rollNo: string; code: string }> = [];
    if (!dryRun) {
      const college = ctx?.collegeId ? await CollegeModel.findById(ctx.collegeId).lean() : null;
      const collegeName = (college as unknown as { name?: string } | null)?.name || "College Attendance Portal";

      for (const x of list.filter((y) => y.ok)) {
        try {
          const u = await User.create({
            collegeId: ctx?.collegeId,
            departmentId: scope.departmentId,
            name: x.name,
            email: x.email,
            rollNo: x.rollNo,
            branch: scope.code,
            batch: x.batch,
            semester: x.semester,
            // Zero roll-number or predictable default passwords!
            password: null,
            role: "student",
            status: "invited",
            active: false,
            mustChangePassword: false,
          });
          const code = generateActivationCode();
          await AuthTokenModel.create({
            userId: u._id,
            collegeId: ctx?.collegeId || null,
            email: u.email,
            type: "activation",
            tokenHash: crypto.createHash("sha256").update(normalizeActivationCode(code)).digest("hex"),
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          });
          activationCodes.push({ name: x.name, email: x.email, rollNo: x.rollNo, code });
          await queueEmail({
            to: x.email,
            subject: `${collegeName} — Activate your account`,
            html: buildActivationEmailHtml({ name: x.name, collegeName, code, expiresDays: 7 }),
            collegeId: ctx?.collegeId || null,
            recipientId: String(u._id),
            type: "system",
          });
          created++;
        } catch (err) {
          x.ok = false;
          x.reason = (err as { code?: number }).code === 11000 ? "Duplicate email or roll no" : "Insert failed";
        }
      }
      await recordAudit({
        action: "import.commit",
        entityType: "User",
        newValue: { type: "students", branch: scope.code, total: list.length, created, activationCodesIssued: activationCodes.length },
      });
    }

    res.json({
      dryRun,
      total: list.length,
      valid: list.filter((x) => x.ok).length,
      invalid: list.filter((x) => !x.ok).length,
      created,
      activationCodes,
      rows: list.map(({ row, name, email, rollNo, branch, batch, semester, ok, reason }) => ({
        row, name, email, rollNo, branch, batch, semester, ok, reason,
      })),
    });
  } catch (e) {
    next(e);
  }
});

const bulkUpdateBody = z
  .object({
    ids: z.array(objectIdSchema).min(1).max(200),
    semester: z.coerce.number().int().min(1).max(8),
  })
  .strict();

router.post("/admin/students/bulk-update", requireRoles("hod"), validate({ body: bulkUpdateBody }), async (req, res, next) => {
  try {
    const scope = await resolveDeptScope();
    if (!scope) return next(forbidden("HOD scope required"));
    const r = await User.updateMany(
      { $and: [collegeUserFilter({ _id: { $in: req.body.ids }, role: "student" }), deptUserMatch(scope)] },
      { semester: req.body.semester }
    );
    await recordAudit({
      action: "user.bulk_update_semester",
      entityType: "User",
      newValue: { count: r.modifiedCount, semester: req.body.semester, branch: scope.code },
    });
    res.json({ message: `${r.modifiedCount} students moved to semester ${req.body.semester}` });
  } catch (e) {
    next(e);
  }
});

const bulkDeleteBody = z.object({ ids: z.array(objectIdSchema).min(1).max(200) }).strict();

// Soft-delete ONLY! Preserves attendance records.
router.post("/admin/students/bulk-delete", requireRoles("hod"), validate({ body: bulkDeleteBody }), async (req, res, next) => {
  try {
    const scope = await resolveDeptScope();
    if (!scope) return next(forbidden("HOD scope required"));
    const r = await User.updateMany(
      { $and: [collegeUserFilter({ _id: { $in: req.body.ids }, role: "student" }), deptUserMatch(scope)] },
      { $set: { deletedAt: new Date(), active: false, status: "suspended" } }
    );
    await RefreshTokenModel.updateMany({ userId: { $in: req.body.ids }, revokedAt: null }, { $set: { revokedAt: new Date() } });
    await recordAudit({
      action: "user.bulk_soft_delete",
      entityType: "User",
      newValue: { count: r.modifiedCount, branch: scope.code },
    });
    res.json({ message: `${r.modifiedCount} students deactivated (attendance history preserved)` });
  } catch (e) {
    next(e);
  }
});

/* ---------- Subjects (HOD manages own dept; Admin has read oversight) ---------- */
const subjectQuery = z
  .object({
    branch: z.string().trim().max(40).optional(),
    semester: optionalSemesterQuery,
  })
  .strict();

router.get("/admin/subjects", requireRoles("college_admin", "hod"), validate({ query: subjectQuery }), async (req, res, next) => {
  try {
    const scope = await resolveDeptScope();
    const f: Record<string, unknown> = {};
    if (scope) {
      f.branch = assertBranchInScope(req.query.branch ? String(req.query.branch) : undefined, scope);
    } else if (req.query.branch) {
      f.branch = req.query.branch;
    }
    if (req.query.semester) f.semester = Number(req.query.semester);
    res.json(await Subject.find(f).populate("teacher", "name email").sort({ branch: 1, semester: 1, code: 1 }).limit(500).lean());
  } catch (e) {
    next(e);
  }
});

const subjectBody = z
  .object({
    name: z.string().trim().min(1).max(120),
    code: z.string().trim().toUpperCase().min(1).max(40),
    branch: z.string().trim().min(1).max(40),
    semester: z.coerce.number().int().min(1).max(8),
    teacher: objectIdSchema.optional().or(z.literal("")),
  })
  .strict();

router.post("/admin/subjects", requireRoles("hod"), validate({ body: subjectBody }), async (req, res, next) => {
  try {
    const scope = await resolveDeptScope();
    if (!scope) return next(forbidden("HOD scope required"));
    const branch = assertBranchInScope(req.body.branch, scope);
    if (req.body.teacher) {
      const teacher = await User.findOne(collegeUserFilter({ _id: req.body.teacher, role: "teacher" })).lean();
      if (!teacher || !userMatchesDept(teacher, scope)) {
        return next(forbidden(`Assigned teacher must belong to the ${scope.code} department`));
      }
    }
    const data = { ...req.body, branch, teacher: req.body.teacher || null };
    const doc = await Subject.create(data);
    await recordAudit({ action: "subject.create", entityType: "Subject", entityId: String(doc._id), newValue: data });
    res.status(201).json(doc);
  } catch (e) {
    next(e);
  }
});

router.put("/admin/subjects/:id", requireRoles("hod"), validate({ params: idParam, body: subjectBody.partial() }), async (req, res, next) => {
  try {
    const scope = await resolveDeptScope();
    if (!scope) return next(forbidden("HOD scope required"));
    const s = await Subject.findById(req.params.id);
    if (!s) return next(notFound("Subject not found"));
    if (String(s.branch).toLowerCase() !== scope.code.toLowerCase()) {
      return next(forbidden(`You can only edit subjects in the ${scope.code} department`));
    }
    if (req.body.branch) assertBranchInScope(req.body.branch, scope);
    if (req.body.teacher) {
      const teacher = await User.findOne(collegeUserFilter({ _id: req.body.teacher, role: "teacher" })).lean();
      if (!teacher || !userMatchesDept(teacher, scope)) {
        return next(forbidden(`Assigned teacher must belong to the ${scope.code} department`));
      }
    }
    Object.assign(s, req.body);
    s.branch = scope.code;
    if (req.body.teacher === "") s.teacher = null;
    await s.save();
    await Timetable.updateMany({ subject: s._id }, { teacher: s.teacher });
    await recordAudit({ action: "subject.update", entityType: "Subject", entityId: String(s._id), newValue: req.body });
    res.json(s);
  } catch (e) {
    next(e);
  }
});

router.delete("/admin/subjects/:id", requireRoles("hod"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const scope = await resolveDeptScope();
    if (!scope) return next(forbidden("HOD scope required"));
    const s = await Subject.findById(req.params.id);
    if (!s) return next(notFound("Subject not found"));
    if (String(s.branch).toLowerCase() !== scope.code.toLowerCase()) {
      return next(forbidden(`You can only delete subjects in the ${scope.code} department`));
    }
    const attCount = await Attendance.countDocuments({ subject: s._id });
    if (attCount > 0) {
      return next(badRequest("Cannot delete a subject that already has attendance records. Unassign the teacher instead."));
    }
    await Timetable.deleteMany({ subject: s._id });
    await s.deleteOne();
    await recordAudit({ action: "subject.delete", entityType: "Subject", entityId: String(req.params.id) });
    res.json({ message: "Subject deleted" });
  } catch (e) {
    next(e);
  }
});

/* ---------- Timetable (HOD manages own dept; Admin has read oversight) ---------- */
router.get("/admin/timetable", requireRoles("college_admin", "hod"), validate({ query: z.object({ branch: z.string().min(1), semester: z.coerce.number().int().min(1).max(8) }).strict() }), async (req, res, next) => {
  try {
    const scope = await resolveDeptScope();
    const branch = assertBranchInScope(String(req.query.branch), scope);
    const slots = await Timetable.find({ branch, semester: Number(req.query.semester) })
      .populate("subject", "name code")
      .populate("teacher", "name")
      .lean();
    res.json(slots);
  } catch (e) {
    next(e);
  }
});

const slotBody = z
  .object({
    branch: z.string().min(1).max(40),
    semester: z.coerce.number().int().min(1).max(8),
    day: z.enum(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]),
    period: z.coerce.number().int().min(1).max(12),
    subject: objectIdSchema,
    startTime: z.string().max(10).optional(),
    endTime: z.string().max(10).optional(),
  })
  .strict();

router.post("/admin/timetable", requireRoles("hod"), validate({ body: slotBody }), async (req, res, next) => {
  try {
    const scope = await resolveDeptScope();
    if (!scope) return next(forbidden("HOD scope required"));
    const branch = assertBranchInScope(req.body.branch, scope);
    const { semester, day, period, subject, startTime, endTime } = req.body;
    const sub = await Subject.findById(subject);
    if (!sub) return next(notFound("Subject not found"));
    if (String(sub.branch).toLowerCase() !== branch.toLowerCase() || sub.semester !== Number(semester)) {
      return next(badRequest("Subject does not belong to this branch/semester"));
    }
    const slot = await Timetable.findOneAndUpdate(
      { branch, semester, day, period },
      { branch, semester, day, period, subject, teacher: sub.teacher, startTime, endTime },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
    await recordAudit({ action: "timetable.upsert", entityType: "Timetable", entityId: String(slot._id), newValue: req.body });
    res.status(201).json(slot);
  } catch (e) {
    next(e);
  }
});

router.delete("/admin/timetable/:id", requireRoles("hod"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const scope = await resolveDeptScope();
    if (!scope) return next(forbidden("HOD scope required"));
    const slot = await Timetable.findById(req.params.id);
    if (!slot) return next(notFound("Slot not found"));
    if (String(slot.branch).toLowerCase() !== scope.code.toLowerCase()) {
      return next(forbidden(`You can only remove timetable slots in the ${scope.code} department`));
    }
    await slot.deleteOne();
    await recordAudit({ action: "timetable.delete", entityType: "Timetable", entityId: String(req.params.id) });
    res.json({ message: "Slot removed" });
  } catch (e) {
    next(e);
  }
});

router.post("/admin/promote", requireRoles("college_admin"), validate({ body: z.object({ branch: z.string().min(1), batch: z.string().min(1) }).strict() }), async (req, res, next) => {
  try {
    const r = await User.updateMany(
      collegeUserFilter({ role: "student", branch: req.body.branch, batch: req.body.batch, semester: { $lt: 8 } }),
      { $inc: { semester: 1 } }
    );
    await recordAudit({ action: "batch.promote_legacy", entityType: "User", newValue: { ...req.body, modifiedCount: r.modifiedCount } });
    res.json({ message: `${r.modifiedCount} students moved to next semester` });
  } catch (e) {
    next(e);
  }
});

async function buildClassReport(branch: string, semester: number) {
  const students = await User.find(collegeUserFilter({ role: "student", active: true, branch, semester })).sort({ rollNo: 1 }).limit(500).lean();
  const subjects = await Subject.find({ branch, semester }).sort({ code: 1 }).lean();
  const data = await Promise.all(
    students.map(async (s: { _id: unknown; name: string; rollNo?: string }) => {
      const sum = await getStudentSummary(s);
      return { _id: s._id, name: s.name, rollNo: s.rollNo, overall: sum.overall.percentage, held: sum.overall.held, rows: sum.rows };
    })
  );
  return { subjects: subjects.map((s: { _id: unknown; code: string; name: string }) => ({ _id: s._id, code: s.code, name: s.name })), students: data };
}

router.get("/admin/report", requireRoles("college_admin", "hod"), validate({ query: z.object({ branch: z.string().min(1), semester: z.coerce.number().int().min(1).max(8) }).strict() }), async (req, res, next) => {
  try {
    const scope = await resolveDeptScope();
    const branch = assertBranchInScope(String(req.query.branch), scope);
    const rep = await buildClassReport(branch, Number(req.query.semester));
    await recordAudit({ action: "report.generate", entityType: "Report", newValue: { branch, semester: req.query.semester } });
    res.json(rep);
  } catch (e) {
    next(e);
  }
});

router.get("/admin/report/export", requireRoles("college_admin", "hod"), validate({ query: z.object({ branch: z.string().min(1), semester: z.coerce.number().int().min(1).max(8) }).strict() }), async (req, res, next) => {
  try {
    const scope = await resolveDeptScope();
    const branch = assertBranchInScope(String(req.query.branch), scope);
    const semester = Number(req.query.semester);
    const rep = await buildClassReport(branch, semester);
    const rows = rep.students.map((st) => {
      const o: Record<string, unknown> = { Roll: st.rollNo, Name: st.name };
      st.rows.forEach((r: { code: string; held: number; percentage: number }) => {
        o[r.code] = r.held ? `${r.percentage}%` : "-";
      });
      o.Overall = st.held ? `${st.overall}%` : "-";
      return o;
    });
    await recordAudit({ action: "report.export", entityType: "Report", newValue: { branch, semester, count: rows.length } });
    await sendXlsx(res, rows, "Attendance", `attendance-${branch}-sem${semester}.xlsx`);
  } catch (e) {
    next(e);
  }
});

const activeReportDepts = new Set<string>();
router.post("/admin/send-report", requireRoles("hod"), validate({ body: z.object({ month: ymSchema.optional() }).strict() }), async (req, res, next) => {
  try {
    const scope = await resolveDeptScope();
    if (!scope) return next(forbidden("Only HOD can send monthly student attendance reports"));
    if (activeReportDepts.has(scope.code)) {
      return next(conflict(`A monthly report email job for ${scope.code} is already running. Please wait.`));
    }
    const range = req.body.month ? monthlyReport.monthRange(req.body.month) : undefined;
    activeReportDepts.add(scope.code);
    await recordAudit({
      action: "report.email_dispatch",
      entityType: "Report",
      newValue: { branch: scope.code, month: req.body.month || "previous" },
    });
    monthlyReport.sendMonthlyReports(range, { branch: scope.code })
      .catch(() => {})
      .finally(() => {
        activeReportDepts.delete(scope.code);
      });
    res.json({ message: `Monthly attendance report sending started for ${scope.code} students.` });
  } catch (e) {
    next(e);
  }
});

/* ==================== TEACHER (teacher only, strictly own subjects) ==================== */
async function ownSubject(subjectId: string) {
  const ctx = getContext();
  const s = await Subject.findById(subjectId);
  if (!s || String(s.teacher) !== String(ctx?.userId)) return null;
  return s;
}

const classStudents = (s: { branch: string; semester: number }) =>
  User.find(collegeUserFilter({ role: "student", active: true, branch: s.branch, semester: s.semester }))
    .select("name rollNo")
    .sort({ rollNo: 1 })
    .lean();

router.get("/teacher/subjects", requireRoles("teacher"), async (_req, res, next) => {
  try {
    const ctx = getContext();
    res.json(await Subject.find({ teacher: ctx?.userId }).sort({ semester: 1, code: 1 }).lean());
  } catch (e) {
    next(e);
  }
});

router.get("/teacher/timetable", requireRoles("teacher"), async (_req, res, next) => {
  try {
    const ctx = getContext();
    res.json(await Timetable.find({ teacher: ctx?.userId }).populate("subject", "name code").lean());
  } catch (e) {
    next(e);
  }
});

router.get("/teacher/today", requireRoles("teacher"), validate({ query: z.object({ date: isoDateSchema }).strict() }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const date = String(req.query.date);
    const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(`${date}T00:00:00Z`).getUTCDay()];
    const entries = await Timetable.find({ teacher: ctx?.userId, day }).populate("subject", "name code").sort({ period: 1 }).lean();
    const classes = await Promise.all(
      entries.map(async (e: Record<string, unknown> & { subject: { _id: unknown }; period: number }) => {
        const n = await Attendance.countDocuments({ subject: e.subject._id, date, period: e.period });
        return { ...e, marked: n > 0 };
      })
    );
    res.json({ date, day, classes });
  } catch (e) {
    next(e);
  }
});

router.get("/teacher/subjects/:id/students", requireRoles("teacher"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const s = await ownSubject(req.params.id);
    if (!s) return next(forbidden("This subject is not assigned to you"));
    res.json(await classStudents(s));
  } catch (e) {
    next(e);
  }
});

router.get("/teacher/attendance", requireRoles("teacher"), validate({ query: z.object({ subjectId: objectIdSchema, date: isoDateSchema, period: z.coerce.number().int().min(1).max(12) }).strict() }), async (req, res, next) => {
  try {
    const s = await ownSubject(String(req.query.subjectId));
    if (!s) return next(forbidden("This subject is not assigned to you"));
    res.json(await Attendance.find({ subject: s._id, date: req.query.date, period: Number(req.query.period) }).select("student status").lean());
  } catch (e) {
    next(e);
  }
});

const markBody = z
  .object({
    subjectId: objectIdSchema,
    date: isoDateSchema,
    period: z.coerce.number().int().min(1).max(12),
    records: z.array(z.object({ studentId: objectIdSchema, status: z.enum(["present", "absent"]) }).strict()).min(1).max(300),
  })
  .strict();

router.post("/teacher/attendance", requireRoles("teacher"), validate({ body: markBody }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const { subjectId, date, period, records } = req.body;
    const s = await ownSubject(subjectId);
    if (!s) return next(forbidden("This subject is not assigned to you"));

    const [college, holidayDoc] = await Promise.all([
      CollegeModel.findById(ctx?.collegeId).lean(),
      CalendarEventModel.findOne({
        type: "holiday",
        deletedAt: null,
        date: { $lte: date },
        $or: [{ endDate: null }, { endDate: { $gte: date } }],
      }).lean(),
    ]);
    const settings = (college as unknown as { settings?: { editWindowDays?: number; timezone?: string } } | null)?.settings;
    const holiday = holidayDoc as unknown as { endDate?: string; date: string } | null;
    assertAttendanceDateRules({
      date,
      todayIso: getTodayIso(settings?.timezone || "Asia/Kolkata"),
      editWindowDays: settings?.editWindowDays ?? 3,
      isHoliday: Boolean(holiday && (holiday.endDate ? holiday.endDate >= date : holiday.date === date)),
      semesterClosed: false,
      allowBypassWindow: false,
    });

    const validIds = new Set((await classStudents(s)).map((x: { _id: unknown }) => String(x._id)));
    const ops = records
      .filter((r: { studentId: string }) => validIds.has(String(r.studentId)))
      .map((r: { studentId: string; status: string }) => ({
        updateOne: {
          filter: { subject: s._id, student: r.studentId, date, period },
          update: { $set: { status: r.status, markedBy: ctx?.userId } },
          upsert: true,
        },
      }));
    if (!ops.length) return next(badRequest("No valid student records"));

    await Attendance.bulkWrite(ops);
    await recordAudit({
      action: "attendance.mark",
      entityType: "Subject",
      entityId: String(s._id),
      newValue: { date, period, count: ops.length },
    });
    res.json({ message: `Attendance saved for ${ops.length} students` });
  } catch (e) {
    next(e);
  }
});

router.get("/teacher/subjects/:id/report", requireRoles("teacher"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const s = await ownSubject(req.params.id);
    if (!s) return next(forbidden("This subject is not assigned to you"));
    const [students, agg, classes] = await Promise.all([
      classStudents(s),
      Attendance.aggregate([
        { $match: { subject: s._id } },
        { $group: { _id: "$student", held: { $sum: 1 }, attended: { $sum: { $cond: [{ $eq: ["$status", "present"] }, 1, 0] } } } },
      ]),
      Attendance.aggregate([{ $match: { subject: s._id } }, { $group: { _id: { d: "$date", p: "$period" } } }]),
    ]);
    const map = new Map<string, { held: number; attended: number }>(
      agg.map((a: { _id: unknown; held: number; attended: number }) => [String(a._id), a])
    );
    res.json({
      subject: { _id: s._id, name: s.name, code: s.code, branch: s.branch, semester: s.semester },
      classesTaken: classes.length,
      students: students.map((st: { _id: unknown; name: string; rollNo?: string }) => {
        const a = map.get(String(st._id)) || { held: 0, attended: 0 };
        return { _id: st._id, name: st.name, rollNo: st.rollNo, held: a.held, attended: a.attended, percentage: pct(a.attended, a.held) };
      }),
    });
  } catch (e) {
    next(e);
  }
});

/* ==================== STUDENT (student only, strictly self) ==================== */
router.get("/student/timetable", requireRoles("student"), async (req, res, next) => {
  try {
    const { branch, semester } = req.user as { branch?: string; semester?: number };
    res.json(await Timetable.find({ branch, semester }).populate("subject", "name code").populate("teacher", "name").lean());
  } catch (e) {
    next(e);
  }
});

router.get("/student/attendance", requireRoles("student"), validate({ query: z.object({ month: ymSchema.optional() }).strict() }), async (req, res, next) => {
  try {
    const range = req.query.month ? monthlyReport.monthRange(String(req.query.month)) : {};
    res.json(await getStudentSummary(req.user, range));
  } catch (e) {
    next(e);
  }
});

export default router;
