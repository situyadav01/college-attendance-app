import { Router } from "express";
import { setupSchema } from "@attendance/shared";
import { validate } from "../../core/middleware/validate";
import { createAuthRateLimiter } from "../../core/middleware/rateLimit";
import { forbidden, notFound } from "../../core/errors";
import { safeEqual } from "../../core/utils/crypto";
import { runWithoutTenantScope } from "../../core/context";
import { CollegeModel } from "../colleges/college.model";
import { createSingleCollege, getPrimaryCollege } from "../colleges/college.service";
import { recordAudit } from "../audit/audit.service";

const User = require("../../../models/User");

const router = Router();
const setupLimiter = createAuthRateLimiter(10);

// Public branding & initialization status (safe metadata only — zero secrets or PII)
router.get("/status", async (_req, res, next) => {
  try {
    const college = await getPrimaryCollege();
    if (!college) {
      return res.json({ data: { initialized: false, college: null } });
    }
    res.json({
      data: {
        initialized: true,
        college: {
          name: college.name,
          code: college.code,
          city: college.city,
          logoUrl: college.logoUrl || "",
          minAttendancePct: college.settings?.minAttendancePct ?? 75,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// One-time atomic first-run setup; permanently returns 404 once a college exists
router.post("/", setupLimiter, validate({ body: setupSchema }), async (req, res, next) => {
  try {
    const alreadyExists = await CollegeModel.countDocuments({ deletedAt: null });
    if (alreadyExists > 0) {
      return next(notFound("Setup is already complete and permanently disabled"));
    }

    const expectedToken = process.env.SETUP_TOKEN || "";
    if (!expectedToken || !safeEqual(req.body.setupToken, expectedToken)) {
      return next(forbidden("Invalid setup token"));
    }

    let createdCollegeId: string | null = null;
    const result = await runWithoutTenantScope(async () => {
      let college;
      try {
        college = await createSingleCollege({
          name: req.body.collegeName,
          code: req.body.collegeCode,
          city: req.body.collegeCity,
          logoUrl: req.body.logoUrl,
        });
        createdCollegeId = String(college._id);
      } catch (err) {
        // Race condition guard: unique singletonKey index rejected a concurrent setup call
        const code = (err as { code?: number }).code;
        if (code === 11000) {
          throw notFound("Setup is already complete and permanently disabled");
        }
        throw err;
      }

      try {
        const admin = await User.create({
          collegeId: college._id,
          name: req.body.adminName,
          email: req.body.adminEmail.toLowerCase(),
          password: req.body.adminPassword,
          role: "college_admin",
          status: "active",
          active: true,
          emailVerified: true,
        });

        await recordAudit({
          collegeId: String(college._id),
          actorId: String(admin._id),
          actorRole: "college_admin",
          action: "setup.complete",
          entityType: "College",
          entityId: String(college._id),
          newValue: {
            collegeName: college.name,
            collegeCode: college.code,
            collegeCity: college.city,
            adminEmail: admin.email,
          },
        });

        return {
          college: {
            _id: college._id,
            name: college.name,
            code: college.code,
            city: college.city,
            logoUrl: college.logoUrl,
          },
          admin: {
            _id: admin._id,
            name: admin.name,
            email: admin.email,
            role: admin.role,
          },
        };
      } catch (adminErr) {
        // Roll back college creation if creating the first admin failed
        if (createdCollegeId) {
          await CollegeModel.deleteOne({ _id: createdCollegeId });
        }
        throw adminErr;
      }
    });

    res.status(201).json({ data: result });
  } catch (err) {
    next(err);
  }
});

export default router;
