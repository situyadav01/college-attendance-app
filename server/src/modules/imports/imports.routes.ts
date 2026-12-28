import { Router, type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import crypto from "crypto";
import { objectIdSchema } from "@attendance/shared";
import { z } from "zod";
import { authenticateV2 } from "../../core/middleware/authV2";
import { authorizePermission } from "../../core/middleware/rbac";
import { validate } from "../../core/middleware/validate";
import { badRequest, forbidden, notFound } from "../../core/errors";
import { getContext, runWithContext } from "../../core/context";
import { readSpreadsheetBuffer, buildXlsxFromAoA, buildXlsxFromObjects } from "../../core/utils/excel";
import { csvEscape } from "../../core/utils/safeOutput";
import { generateActivationCode, normalizeActivationCode } from "../../core/utils/activation";
import { buildActivationEmailHtml, queueEmail } from "../../core/mail";
import { AuthTokenModel } from "../auth/authToken.model";
import { CollegeModel } from "../colleges/college.model";
import { DepartmentModel } from "../academics/models";
import { recordAudit } from "../audit/audit.service";
import { ImportBatchModel } from "./importBatch.model";

const User = require("../../../models/User");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = /\.(xlsx|xls|csv)$/i.test(file.originalname);
    if (!ok) return cb(new Error("Only .xlsx, .xls, or .csv files are allowed"));
    cb(null, true);
  },
});

const normKeys = (row: Record<string, unknown>) => {
  const out: Record<string, string> = {};
  for (const k of Object.keys(row)) {
    out[k.trim().toLowerCase().replace(/[\s_.]+/g, "")] = String(row[k] ?? "").trim();
  }
  return out;
};

const router = Router();
router.use(authenticateV2);

const idParam = z.object({ id: objectIdSchema }).strict();

async function getHodDepartment(departmentId: string | undefined) {
  if (!departmentId) return null;
  const dept = await DepartmentModel.findOne({ _id: departmentId, deletedAt: null }).lean();
  return dept as { _id: unknown; name: string; code: string } | null;
}

function isSameDept(input: string, dept: { name: string; code: string }): boolean {
  const norm = input.trim().toLowerCase();
  return norm === dept.code.trim().toLowerCase() || norm === dept.name.trim().toLowerCase();
}

// History of imports
router.get("/", authorizePermission("imports", "read"), async (_req, res, next) => {
  try {
    const ctx = getContext();
    const filter: Record<string, unknown> = {};
    if (ctx?.role === "hod") {
      if (!ctx.departmentId) return next(forbidden("HOD account is not assigned to a department"));
      filter.type = "teachers";
      filter.departmentId = ctx.departmentId;
    }
    const data = await ImportBatchModel.find(filter)
      .select("-validRowsPreview")
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

// Download template (.csv or .xlsx via ?format=xlsx)
router.get("/templates/:type", authorizePermission("imports", "read"), async (req, res, next) => {
  try {
    const ctx = getContext();
    const type = req.params.type;
    if (type !== "students" && type !== "teachers") {
      return next(badRequest("Template type must be 'students' or 'teachers'"));
    }

    let hodDeptCode = "CSE";
    if (type === "teachers") {
      if (ctx?.role !== "hod") {
        return next(forbidden("Only HOD can access the teacher import template"));
      }
      const dept = await getHodDepartment(ctx.departmentId);
      if (!dept) return next(forbidden("HOD account is not assigned to a department"));
      hodDeptCode = dept.code;
    }

    const rows: Array<Array<string | number>> =
      type === "teachers"
        ? [
            ["name", "email", "department"],
            ["Prof. Example", "prof@gmail.com", hodDeptCode],
          ]
        : [
            ["name", "email", "rollNo", "branch", "batch", "semester"],
            ["Rahul Kumar", "rahul@gmail.com", "25CSE001", "CSE", "2k25-29", 1],
          ];

    if (req.query.format === "xlsx") {
      const buf = await buildXlsxFromAoA(rows, type === "teachers" ? "Teachers" : "Students");
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", `attachment; filename="${type}-template.xlsx"`);
      return res.send(buf);
    }

    const csv = rows.map((r) => r.map(csvEscape).join(",")).join("\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${type}-template.csv"`);
    res.send(csv);
  } catch (err) {
    next(err);
  }
});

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

// Step 1: Dry-run preview with SHA-256 idempotency + DB/file duplicate detection
router.post("/preview", authorizePermission("imports", "create"), upload.single("file"), restoreContextFromReq, async (req, res, next) => {
  try {
    if (!req.file) return next(badRequest("Upload an .xlsx, .xls, or .csv file"));
    const ctx = getContext();
    const rawType = String(req.body.type || "students").trim().toLowerCase();
    if (rawType !== "students" && rawType !== "teachers") {
      return next(badRequest("Import type must be 'students' or 'teachers'"));
    }
    const type = rawType as "students" | "teachers";

    // Strict rule: ONLY HOD can bulk-import teachers, strictly for their own department
    let hodDept: { _id: unknown; name: string; code: string } | null = null;
    if (type === "teachers") {
      if (ctx?.role !== "hod") {
        return next(forbidden("Only HOD can import teachers via Excel"));
      }
      hodDept = await getHodDepartment(ctx.departmentId);
      if (!hodDept) return next(forbidden("HOD account is not assigned to a department"));
    }

    const fileHash = crypto.createHash("sha256").update(req.file.buffer).digest("hex");

    // Idempotency check: prevent accidental duplicate re-upload of an already completed batch
    const duplicateQuery: Record<string, unknown> = {
      fileHash,
      type,
      status: "completed",
    };
    if (type === "teachers" && hodDept) {
      duplicateQuery.departmentId = hodDept._id;
    }
    const duplicateBatch = await ImportBatchModel.findOne(duplicateQuery).lean();
    if (duplicateBatch) {
      return res.json({
        data: {
          duplicate: true,
          message: "This exact file was already imported.",
          existingBatch: duplicateBatch,
        },
      });
    }

    const rawRows = await readSpreadsheetBuffer(req.file.buffer, req.file.originalname);
    if (!rawRows.length) return next(badRequest("Uploaded file has no data rows"));
    if (rawRows.length > 2000) return next(badRequest("Maximum 2000 rows per upload"));

    const rowErrors: Array<{ row: number; field: string; message: string }> = [];
    const validRows: Array<Record<string, unknown>> = [];
    const previewRows: Array<{
      row: number;
      name: string;
      email: string;
      department: string;
      rollNo: string;
      ok: boolean;
      reason: string;
    }> = [];
    const seenEmails = new Set<string>();
    const seenRolls = new Set<string>();

    const parsed = rawRows.map((r, i) => {
      const n = normKeys(r);
      const sheetDept = n.department || n.dept || n.branch || "";
      return {
        row: i + 2,
        name: n.name || "",
        email: (n.email || "").toLowerCase(),
        rollNo: (n.rollno || n.roll || n.rollnumber || "").toUpperCase(),
        department: type === "teachers" ? sheetDept || hodDept?.code || "" : "",
        branch:
          type === "teachers"
            ? hodDept?.code || ""
            : n.branch || String(req.body.branch || "").trim(),
        departmentId: type === "teachers" && hodDept ? String(hodDept._id) : undefined,
        batch: n.batch || String(req.body.batch || "").trim(),
        semester: Number(n.semester || req.body.semester || 1),
        // Imported users never accept passwords from spreadsheets (always one-time activation code)
        password: "",
      };
    });

    const existing = await User.find({
      collegeId: ctx?.collegeId,
      $or: [
        { email: { $in: parsed.map((p) => p.email).filter(Boolean) } },
        ...(type === "students"
          ? [{ rollNo: { $in: parsed.map((p) => p.rollNo).filter(Boolean) } }]
          : []),
      ],
    })
      .select("email rollNo")
      .lean();
    const existingEmails = new Set(existing.map((u: { email: string }) => u.email));
    const existingRolls = new Set(existing.map((u: { rollNo?: string }) => u.rollNo).filter(Boolean));

    for (const p of parsed) {
      let errField = "";
      let errMsg = "";
      if (!p.name) {
        errField = "name";
        errMsg = "Name is required";
      } else if (!/^\S+@\S+\.\S+$/.test(p.email)) {
        errField = "email";
        errMsg = "Invalid email";
      } else if (type === "students" && !p.rollNo) {
        errField = "rollNo";
        errMsg = "Roll no is required";
      } else if (type === "teachers" && hodDept && p.department && !isSameDept(p.department, hodDept)) {
        errField = "department";
        errMsg = `Only ${hodDept.code} teachers allowed for your department`;
      } else if (existingEmails.has(p.email)) {
        errField = "email";
        errMsg = "Email already exists in DB";
      } else if (type === "students" && existingRolls.has(p.rollNo)) {
        errField = "rollNo";
        errMsg = "Roll no already exists in DB";
      } else if (seenEmails.has(p.email)) {
        errField = "email";
        errMsg = "Duplicate email inside file";
      } else if (type === "students" && seenRolls.has(p.rollNo)) {
        errField = "rollNo";
        errMsg = "Duplicate roll no inside file";
      }

      if (errMsg) {
        rowErrors.push({ row: p.row, field: errField, message: errMsg });
        previewRows.push({
          row: p.row,
          name: p.name,
          email: p.email,
          department: type === "teachers" ? p.department : p.branch,
          rollNo: p.rollNo,
          ok: false,
          reason: errMsg,
        });
      } else {
        seenEmails.add(p.email);
        if (type === "students" && p.rollNo) seenRolls.add(p.rollNo);
        validRows.push(p);
        previewRows.push({
          row: p.row,
          name: p.name,
          email: p.email,
          department: type === "teachers" ? hodDept?.code || p.department : p.branch,
          rollNo: p.rollNo,
          ok: true,
          reason: "",
        });
      }
    }

    const batch = await ImportBatchModel.create({
      type,
      fileName: req.file.originalname,
      fileHash,
      uploadedBy: ctx?.userId,
      departmentId: hodDept ? hodDept._id : null,
      status: "preview",
      counts: {
        total: parsed.length,
        valid: validRows.length,
        created: 0,
        skipped: rowErrors.length,
        failed: rowErrors.length,
      },
      rowErrors,
      validRowsPreview: validRows,
    });

    res.status(201).json({
      data: {
        batchId: batch._id,
        duplicate: false,
        counts: batch.counts,
        rowErrors: rowErrors.slice(0, 200),
        previewRows: previewRows.slice(0, 200),
      },
    });
  } catch (err) {
    next(err);
  }
});

// Downloadable error CSV for failed rows
router.get("/:id/errors.csv", authorizePermission("imports", "read"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const batch = await ImportBatchModel.findById(req.params.id).lean();
    if (!batch) return next(notFound("Import batch not found"));
    const b = batch as unknown as {
      type?: string;
      departmentId?: unknown;
      rowErrors?: Array<{ row: number; field: string; message: string }>;
    };
    if (ctx?.role === "hod") {
      if (b.type !== "teachers" || !ctx.departmentId || String(b.departmentId) !== String(ctx.departmentId)) {
        return next(forbidden("You can only access error reports for your department's teacher imports"));
      }
    }
    const header = "row,field,message";
    const lines = (b.rowErrors || []).map((e) => [e.row, e.field, e.message].map(csvEscape).join(","));
    await recordAudit({
      action: "import.errors_export",
      entityType: "ImportBatch",
      entityId: String(req.params.id),
    });
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="import-errors-${req.params.id}.csv"`);
    res.send([header, ...lines].join("\n"));
  } catch (err) {
    next(err);
  }
});

// E4: Progress polling endpoint for queued/large imports
router.get("/:id/status", authorizePermission("imports", "read"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const batch = await ImportBatchModel.findById(req.params.id)
      .select("type status counts progress jobId fileName departmentId createdAt updatedAt")
      .lean();
    if (!batch) return next(notFound("Import batch not found"));
    const b = batch as unknown as { type?: string; departmentId?: unknown };
    if (ctx?.role === "hod") {
      if (b.type !== "teachers" || !ctx.departmentId || String(b.departmentId) !== String(ctx.departmentId)) {
        return next(forbidden("You can only check progress for your department's teacher imports"));
      }
    }
    res.json({ data: batch });
  } catch (err) {
    next(err);
  }
});

// Step 2: Commit previewed batch (auto-async w/ progress for >=200 rows or ?async=true)
router.post("/:id/commit", authorizePermission("imports", "create"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const batch = await ImportBatchModel.findById(req.params.id);
    if (!batch) return next(notFound("Import batch not found"));

    if (batch.type === "teachers") {
      if (ctx?.role !== "hod") {
        return next(forbidden("Only HOD can commit teacher Excel imports"));
      }
      if (!ctx.departmentId || String(batch.departmentId) !== String(ctx.departmentId)) {
        return next(forbidden("You can only commit teacher imports for your own department"));
      }
    }

    if (batch.status !== "preview") return next(badRequest(`Batch cannot be committed from status "${batch.status}"`));

    const rowsToProcess = (batch.validRowsPreview || []) as Array<Record<string, unknown>>;
    const runAsync = req.query.async === "true" || rowsToProcess.length >= 200;
    const jobId = `imp-${crypto.randomBytes(6).toString("hex")}`;

    batch.status = runAsync ? "queued" : "processing";
    batch.jobId = jobId;
    batch.progress = { processed: 0, total: rowsToProcess.length };
    await batch.save();

    const executeBatch = async () => {
      let created = 0;
      let processed = 0;
      const runtimeErrors: Array<{ row: number; field: string; message: string }> = [];
      const college = ctx?.collegeId ? await CollegeModel.findById(ctx.collegeId).lean() : null;
      const collegeName = (college as { name?: string } | null)?.name || "College Attendance Portal";
      const activationRows: Array<{ name: string; email: string; rollNo: string; department: string; code: string }> = [];

      if (batch.status === "queued") {
        batch.status = "processing";
        await batch.save();
      }

      for (const row of rowsToProcess) {
        try {
          const isTeacher = batch.type === "teachers";
          const user = await User.create({
            collegeId: ctx?.collegeId,
            importBatchId: batch._id,
            departmentId: isTeacher ? row.departmentId || batch.departmentId || ctx?.departmentId : undefined,
            name: row.name,
            email: row.email,
            rollNo: isTeacher ? undefined : row.rollNo || undefined,
            branch: row.branch || undefined,
            batch: isTeacher ? undefined : row.batch || undefined,
            semester: isTeacher ? undefined : row.semester || undefined,
            password: null,
            role: isTeacher ? "teacher" : "student",
            status: "invited",
            active: false,
            mustChangePassword: false,
            emailVerified: false,
          });

          const code = generateActivationCode();
          await AuthTokenModel.create({
            userId: user._id,
            collegeId: ctx?.collegeId || null,
            email: user.email,
            type: "activation",
            tokenHash: crypto.createHash("sha256").update(normalizeActivationCode(code)).digest("hex"),
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          });
          activationRows.push({
            name: String(row.name || ""),
            email: String(user.email),
            rollNo: String(row.rollNo || ""),
            department: String(row.branch || ""),
            code,
          });
          await queueEmail({
            to: user.email,
            subject: `${collegeName} — Activate your account`,
            html: buildActivationEmailHtml({
              name: String(row.name || ""),
              collegeName,
              code,
              expiresDays: 7,
            }),
            collegeId: ctx?.collegeId || null,
            recipientId: String(user._id),
            type: "system",
          });
          created++;
        } catch (e) {
          runtimeErrors.push({
            row: Number(row.row || 0),
            field: "email",
            message: e instanceof Error ? e.message : "Insert failed",
          });
        }
        processed++;
        if (runAsync && processed % 50 === 0) {
          await ImportBatchModel.updateOne({ _id: batch._id }, { $set: { "progress.processed": processed } }).catch(() => {});
        }
      }

      batch.status = "completed";
      batch.progress = { processed, total: rowsToProcess.length };
      batch.counts.created = created;
      batch.counts.failed = (batch.counts.failed || 0) + runtimeErrors.length;
      batch.rowErrors.push(...runtimeErrors);
      batch.validRowsPreview = [];
      await batch.save();

      await recordAudit({
        action: "import.commit",
        entityType: "ImportBatch",
        entityId: String(batch._id),
        newValue: {
          type: batch.type,
          departmentId: batch.departmentId ? String(batch.departmentId) : null,
          ...batch.counts,
          activationCodesIssued: activationRows.length,
          async: runAsync,
        },
      });
      return activationRows;
    };

    if (runAsync) {
      setImmediate(() => {
        if (ctx) {
          runWithContext(ctx, () => {
            executeBatch().catch(async () => {
              await ImportBatchModel.updateOne({ _id: batch._id }, { $set: { status: "failed" } }).catch(() => {});
            });
          });
        }
      });
      return res.status(202).json({
        data: batch,
        statusUrl: `/api/v1/imports/${String(batch._id)}/status`,
        message: "Large import queued in background. Poll statusUrl for progress.",
      });
    }

    const activationRows = await executeBatch();
    // Return one-time activation codes so HOD/admin can print/hand out even without email
    res.json({ data: batch, activationCodes: activationRows });
  } catch (err) {
    next(err);
  }
});

// One-click rollback of an entire import batch (HOD strictly scoped to own dept teachers)
router.post("/:id/rollback", authorizePermission("imports", "manage"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const batch = await ImportBatchModel.findById(req.params.id);
    if (!batch) return next(notFound("Import batch not found"));
    if (ctx?.role === "hod") {
      if (batch.type !== "teachers" || !ctx.departmentId || String(batch.departmentId) !== String(ctx.departmentId)) {
        return next(forbidden("You can only roll back teacher imports for your own department"));
      }
    }
    if (batch.status !== "completed") return next(badRequest("Only completed import batches can be rolled back"));

    const result = await User.updateMany(
      { collegeId: ctx?.collegeId, importBatchId: batch._id, deletedAt: null },
      { $set: { deletedAt: new Date(), active: false, status: "suspended" } }
    );

    batch.status = "rolled_back";
    batch.rolledBackAt = new Date();
    batch.rolledBackBy = ctx?.userId as never;
    await batch.save();

    await recordAudit({
      action: "import.rollback",
      entityType: "ImportBatch",
      entityId: String(batch._id),
      newValue: { revertedUsers: result.modifiedCount },
    });

    res.json({ data: { message: `Rolled back ${result.modifiedCount} users`, batch } });
  } catch (err) {
    next(err);
  }
});

// Regenerate & download a fresh printable/Excel activation sheet for invited users of a batch
router.get("/:id/activation-sheet.xlsx", authorizePermission("imports", "read"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const batch = await ImportBatchModel.findById(req.params.id).lean();
    if (!batch) return next(notFound("Import batch not found"));
    const b = batch as unknown as { type?: string; departmentId?: unknown };

    if (ctx?.role === "hod") {
      if (b.type !== "teachers" || !ctx.departmentId || String(b.departmentId) !== String(ctx.departmentId)) {
        return next(forbidden("You can only download activation sheets for your department's teacher imports"));
      }
    } else if (ctx?.role !== "college_admin") {
      return next(forbidden("Not allowed"));
    }

    const invitedUsers = await User.find({
      collegeId: ctx?.collegeId,
      importBatchId: req.params.id,
      status: "invited",
      deletedAt: null,
    })
      .select("_id name email rollNo branch")
      .lean();

    const rows: Array<Record<string, unknown>> = [];
    for (const u of invitedUsers as Array<{ _id: unknown; name: string; email: string; rollNo?: string; branch?: string }>) {
      await AuthTokenModel.updateMany(
        { email: u.email, type: "activation", usedAt: null },
        { $set: { usedAt: new Date() } }
      );
      const code = generateActivationCode();
      await AuthTokenModel.create({
        userId: u._id,
        collegeId: ctx?.collegeId || null,
        email: u.email,
        type: "activation",
        tokenHash: crypto.createHash("sha256").update(normalizeActivationCode(code)).digest("hex"),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      });
      rows.push({
        Name: u.name,
        Email: u.email,
        DepartmentOrRoll: u.rollNo || u.branch || "",
        ActivationCode: code,
        ExpiresIn: "7 days (one-time use)",
      });
    }

    const buf = await buildXlsxFromObjects(rows, "ActivationCodes");
    await recordAudit({
      action: "import.activation_sheet_export",
      entityType: "ImportBatch",
      entityId: String(req.params.id),
      newValue: { issuedCount: rows.length },
    });

    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="activation-sheet-${req.params.id}.xlsx"`);
    res.send(buf);
  } catch (err) {
    next(err);
  }
});

export default router;
