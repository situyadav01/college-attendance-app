import { Router } from "express";
import multer from "multer";
import crypto from "crypto";
import { objectIdSchema } from "@attendance/shared";
import { z } from "zod";
import { authenticateV2 } from "../../core/middleware/authV2";
import { authorizePermission } from "../../core/middleware/rbac";
import { validate } from "../../core/middleware/validate";
import { badRequest, notFound } from "../../core/errors";
import { getContext } from "../../core/context";
import { readSpreadsheetBuffer } from "../../core/utils/excel";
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

const csvEscape = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;

const router = Router();
router.use(authenticateV2);

const idParam = z.object({ id: objectIdSchema }).strict();

// History of imports
router.get("/", authorizePermission("imports", "read"), async (_req, res, next) => {
  try {
    const data = await ImportBatchModel.find({})
      .select("-validRowsPreview")
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

// Download template (.csv / .xlsx)
router.get("/templates/:type", authorizePermission("imports", "read"), (req, res) => {
  const type = req.params.type;
  const rows =
    type === "teachers"
      ? [
          ["name", "email", "department", "password"],
          ["Prof. Example", "prof@college.edu", "CSE", ""],
        ]
      : [
          ["name", "email", "rollNo", "branch", "batch", "semester", "password"],
          ["Rahul Kumar", "rahul@example.com", "25CSE001", "CSE", "2k25-29", 1, ""],
        ];
  const csv = rows.map((r) => r.map(csvEscape).join(",")).join("\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${type}-template.csv"`);
  res.send(csv);
});

// Step 1: Dry-run preview with SHA-256 idempotency + DB/file duplicate detection
router.post("/preview", authorizePermission("imports", "create"), upload.single("file"), async (req, res, next) => {
  try {
    if (!req.file) return next(badRequest("Upload an .xlsx, .xls, or .csv file"));
    const ctx = getContext();
    const type = (req.body.type || "students") as "students" | "teachers";
    const fileHash = crypto.createHash("sha256").update(req.file.buffer).digest("hex");

    // Idempotency check: prevent accidental duplicate re-upload of an already completed batch
    const duplicateBatch = await ImportBatchModel.findOne({
      fileHash,
      type,
      status: "completed",
    }).lean();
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
    const seenEmails = new Set<string>();
    const seenRolls = new Set<string>();

    const parsed = rawRows.map((r, i) => {
      const n = normKeys(r);
      return {
        row: i + 2,
        name: n.name || "",
        email: (n.email || "").toLowerCase(),
        rollNo: (n.rollno || n.roll || n.rollnumber || "").toUpperCase(),
        branch: n.branch || String(req.body.branch || "").trim(),
        batch: n.batch || String(req.body.batch || "").trim(),
        semester: Number(n.semester || req.body.semester || 1),
        password: n.password || "",
      };
    });

    const existing = await User.find({
      $or: [
        { email: { $in: parsed.map((p) => p.email).filter(Boolean) } },
        { rollNo: { $in: parsed.map((p) => p.rollNo).filter(Boolean) } },
      ],
    })
      .select("email rollNo")
      .lean();
    const existingEmails = new Set(existing.map((u: { email: string }) => u.email));
    const existingRolls = new Set(existing.map((u: { rollNo?: string }) => u.rollNo).filter(Boolean));

    for (const p of parsed) {
      if (!p.name) {
        rowErrors.push({ row: p.row, field: "name", message: "Name is required" });
      } else if (!/^\S+@\S+\.\S+$/.test(p.email)) {
        rowErrors.push({ row: p.row, field: "email", message: "Invalid email" });
      } else if (type === "students" && !p.rollNo) {
        rowErrors.push({ row: p.row, field: "rollNo", message: "Roll no is required" });
      } else if (existingEmails.has(p.email)) {
        rowErrors.push({ row: p.row, field: "email", message: "Email already exists in DB" });
      } else if (type === "students" && existingRolls.has(p.rollNo)) {
        rowErrors.push({ row: p.row, field: "rollNo", message: "Roll no already exists in DB" });
      } else if (seenEmails.has(p.email)) {
        rowErrors.push({ row: p.row, field: "email", message: "Duplicate email inside file" });
      } else if (type === "students" && seenRolls.has(p.rollNo)) {
        rowErrors.push({ row: p.row, field: "rollNo", message: "Duplicate roll no inside file" });
      } else {
        seenEmails.add(p.email);
        if (p.rollNo) seenRolls.add(p.rollNo);
        validRows.push(p);
      }
    }

    const batch = await ImportBatchModel.create({
      type,
      fileName: req.file.originalname,
      fileHash,
      uploadedBy: ctx?.userId,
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
      },
    });
  } catch (err) {
    next(err);
  }
});

// Downloadable error CSV for failed rows
router.get("/:id/errors.csv", authorizePermission("imports", "read"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const batch = await ImportBatchModel.findById(req.params.id).lean();
    if (!batch) return next(notFound("Import batch not found"));
    const header = "row,field,message";
    const lines = ((batch as { rowErrors?: Array<{ row: number; field: string; message: string }> }).rowErrors || []).map(
      (e) => [e.row, e.field, e.message].map(csvEscape).join(",")
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="import-errors-${req.params.id}.csv"`);
    res.send([header, ...lines].join("\n"));
  } catch (err) {
    next(err);
  }
});

// Step 2: Commit previewed batch
router.post("/:id/commit", authorizePermission("imports", "create"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const batch = await ImportBatchModel.findById(req.params.id);
    if (!batch) return next(notFound("Import batch not found"));
    if (batch.status !== "preview") return next(badRequest(`Batch cannot be committed from status "${batch.status}"`));

    batch.status = "processing";
    await batch.save();

    let created = 0;
    const runtimeErrors: Array<{ row: number; field: string; message: string }> = [];
    for (const row of batch.validRowsPreview as Array<Record<string, unknown>>) {
      try {
        await User.create({
          collegeId: ctx?.collegeId,
          importBatchId: batch._id,
          name: row.name,
          email: row.email,
          rollNo: row.rollNo || undefined,
          branch: row.branch || undefined,
          batch: row.batch || undefined,
          semester: row.semester || undefined,
          password: String(row.password || row.rollNo || "ChangeMe123"),
          role: batch.type === "teachers" ? "teacher" : "student",
          status: "active",
          active: true,
          mustChangePassword: !row.password,
        });
        created++;
      } catch (e) {
        runtimeErrors.push({
          row: Number(row.row || 0),
          field: "email",
          message: e instanceof Error ? e.message : "Insert failed",
        });
      }
    }

    batch.status = "completed";
    batch.counts.created = created;
    batch.counts.failed = (batch.counts.failed || 0) + runtimeErrors.length;
    batch.rowErrors.push(...runtimeErrors);
    batch.validRowsPreview = [];
    await batch.save();

    await recordAudit({
      action: "import.commit",
      entityType: "ImportBatch",
      entityId: String(batch._id),
      newValue: batch.counts,
    });

    res.json({ data: batch });
  } catch (err) {
    next(err);
  }
});

// One-click rollback of an entire import batch
router.post("/:id/rollback", authorizePermission("imports", "manage"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const batch = await ImportBatchModel.findById(req.params.id);
    if (!batch) return next(notFound("Import batch not found"));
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

export default router;
