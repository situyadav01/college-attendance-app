import { Router, type Response } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import {
  changePasswordSchema,
  claimAccountSchema,
  emailSchema,
  forgotPasswordSchema,
  loginSchema,
  normalizeRole,
  otpVerifySchema,
  passwordSchema,
  registerPendingUserSchema,
  resendOtpSchema,
  resetPasswordSchema,
} from "@attendance/shared";
import { getEnv, parseCorsOrigins } from "../../core/env";
import { runWithContext } from "../../core/context";
import { validate } from "../../core/middleware/validate";
import { authenticateV2 } from "../../core/middleware/authV2";
import { badRequest, forbidden, tooManyRequests, unauthorized } from "../../core/errors";
import {
  decryptSecret,
  encryptSecret,
  generateOpaqueToken,
  generateOtp,
  hashToken,
  parseDeviceLabel,
  safeEqual,
} from "../../core/utils/crypto";
import { buildTotpUri, createTotpSecret, generateTotpQrDataUrl, verifyTotpCode } from "../../core/utils/totp";
import { normalizeActivationCode } from "../../core/utils/activation";
import { buildResetCodeEmailHtml, queueEmail } from "../../core/mail";
import { logger } from "../../core/logger";
import { CollegeModel } from "../colleges/college.model";
import { RefreshTokenModel } from "./refreshToken.model";
import { AuthTokenModel } from "./authToken.model";
import { recordAudit } from "../audit/audit.service";

const User = require("../../../models/User");

const REFRESH_COOKIE = "attendance_refresh";
const ACCESS_EXPIRES = "15m";
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_FAILED_LOGINS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;

const activateAccountSchema = z
  .object({
    email: emailSchema,
    activationCode: z.string().trim().min(6).max(20),
    newPassword: passwordSchema,
  })
  .strict();

function signAccessToken(
  user: {
    _id: unknown;
    role: string;
    collegeId?: unknown;
    departmentId?: unknown;
  },
  sessionId?: string | null,
  activeRole?: string | null
): string {
  const env = getEnv();
  return jwt.sign(
    {
      sub: String(user._id),
      role: normalizeRole(user.role),
      activeRole: activeRole ? normalizeRole(activeRole) : normalizeRole(user.role),
      collegeId: user.collegeId ? String(user.collegeId) : null,
      departmentId: user.departmentId ? String(user.departmentId) : null,
      sid: sessionId || null,
      type: "access",
    },
    env.JWT_SECRET,
    { expiresIn: ACCESS_EXPIRES }
  );
}

function setRefreshCookie(res: Response, rawToken: string): void {
  const env = getEnv();
  res.cookie(REFRESH_COOKIE, rawToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" || env.COOKIE_SAMESITE === "none",
    sameSite: env.COOKIE_SAMESITE,
    path: "/api/v1/auth",
    maxAge: REFRESH_TTL_MS,
  });
}

function assertCsrfOrigin(origin: string | undefined): boolean {
  if (!origin) return true; // non-browser / same-origin CLI
  const env = getEnv();
  const allowed = new Set(parseCorsOrigins(env.CLIENT_URL));
  return allowed.has(origin);
}

function safeUser(u: Record<string, unknown>) {
  const out = { ...u };
  delete out.password;
  delete out.totpSecretEncrypted;
  delete out.totpPendingSecretEncrypted;
  return out;
}

const router = Router();

// v2 Login: lockout protection + pending/suspended/invited block + 15m access JWT + rotating httpOnly refresh cookie
router.post("/login", validate({ body: loginSchema }), async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email: email.toLowerCase(), deletedAt: null });
    if (!user) {
      await recordAudit({
        collegeId: null,
        actorId: null,
        actorRole: "anonymous",
        action: "auth.login_failed",
        entityType: "User",
        newValue: { reason: "invalid_credentials" },
      });
      return next(unauthorized("Invalid email or password"));
    }

    if (user.lockUntil && user.lockUntil.getTime() > Date.now()) {
      await recordAudit({
        collegeId: user.collegeId ? String(user.collegeId) : null,
        actorId: String(user._id),
        actorRole: normalizeRole(user.role),
        action: "auth.login_failed",
        entityType: "User",
        entityId: String(user._id),
        newValue: { reason: "account_locked" },
      });
      return next(unauthorized("Invalid email or password"));
    }

    if (user.status === "invited" || !user.password) {
      return next(forbidden("Account not activated yet. Use your activation code on the Claim Account page."));
    }

    const ok = await user.matchPassword(password);
    if (!ok) {
      user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
      let locked = false;
      if (user.failedLoginAttempts >= MAX_FAILED_LOGINS) {
        user.lockUntil = new Date(Date.now() + LOCK_DURATION_MS);
        user.failedLoginAttempts = 0;
        locked = true;
      }
      await user.save();

      await recordAudit({
        collegeId: user.collegeId ? String(user.collegeId) : null,
        actorId: String(user._id),
        actorRole: normalizeRole(user.role),
        action: locked ? "auth.account_locked" : "auth.login_failed",
        entityType: "User",
        entityId: String(user._id),
        newValue: { reason: locked ? "max_failed_attempts" : "wrong_password" },
      });
      return next(unauthorized("Invalid email or password"));
    }

    const status = user.status || (user.active === false ? "suspended" : "active");
    if (status === "pending") return next(forbidden("Account is pending HOD/Admin approval"));
    if (status === "suspended" || user.active === false) return next(forbidden("Account is suspended"));
    if (user.isReadOnly && user.alumniUntil && new Date(user.alumniUntil).getTime() < Date.now()) {
      return next(forbidden("Alumni read-only access period has expired"));
    }

    user.failedLoginAttempts = 0;
    user.lockUntil = null;

    // Optional TOTP 2FA verification (enforced whenever enabled on the account)
    if (user.totpEnabled && user.totpSecretEncrypted) {
      const submittedCode = req.body.totpCode ? String(req.body.totpCode).trim() : "";
      if (!submittedCode) {
        return res.status(401).json({
          code: "TOTP_REQUIRED",
          message: "Two-factor verification code required",
          requestId: req.id,
        });
      }
      const decrypted = decryptSecret(user.totpSecretEncrypted, getEnv().JWT_SECRET);
      if (!verifyTotpCode(decrypted, submittedCode)) {
        await recordAudit({
          collegeId: user.collegeId ? String(user.collegeId) : null,
          actorId: String(user._id),
          actorRole: normalizeRole(user.role),
          action: "auth.2fa_failed",
          entityType: "User",
          entityId: String(user._id),
        });
        return next(unauthorized("Invalid two-factor verification code"));
      }
    }

    user.lastActiveAt = new Date();
    await user.save();

    const rawRefresh = generateOpaqueToken(32);
    const familyId = generateOpaqueToken(16);
    const ua = req.header("user-agent");
    await RefreshTokenModel.create({
      userId: user._id,
      tokenHash: hashToken(rawRefresh),
      familyId,
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
      lastUsedAt: new Date(),
      userAgent: ua,
      deviceLabel: parseDeviceLabel(ua),
      ip: req.ip,
    });

    setRefreshCookie(res, rawRefresh);
    const accessToken = signAccessToken(user, familyId);

    await recordAudit({
      collegeId: user.collegeId ? String(user.collegeId) : null,
      actorId: String(user._id),
      actorRole: normalizeRole(user.role),
      action: "auth.login",
      entityType: "User",
      entityId: String(user._id),
    });

    res.json({
      token: accessToken,
      accessToken,
      user: safeUser(user.toObject()),
    });
  } catch (err) {
    next(err);
  }
});

// One-time activation code flow for imported / admin-created users with NO default password
router.post("/activate", validate({ body: activateAccountSchema }), async (req, res, next) => {
  try {
    const email = req.body.email.toLowerCase();
    const normalizedCode = normalizeActivationCode(req.body.activationCode);

    const tokenDoc = await AuthTokenModel.findOne({
      email,
      type: "activation",
      usedAt: null,
    }).sort({ createdAt: -1 });

    if (!tokenDoc || tokenDoc.expiresAt.getTime() < Date.now()) {
      return next(badRequest("Invalid or expired activation code"));
    }
    if (tokenDoc.attempts >= tokenDoc.maxAttempts) {
      return next(forbidden("Maximum activation attempts exceeded. Ask your Admin for a new code."));
    }
    if (!safeEqual(tokenDoc.tokenHash, hashToken(normalizedCode))) {
      tokenDoc.attempts += 1;
      await tokenDoc.save();
      return next(badRequest("Invalid or expired activation code"));
    }

    const user = await User.findOne({ _id: tokenDoc.userId, deletedAt: null });
    if (!user || user.status === "suspended") {
      return next(badRequest("Account is not eligible for activation"));
    }

    tokenDoc.usedAt = new Date();
    await tokenDoc.save();

    user.password = req.body.newPassword;
    user.status = "active";
    user.active = true;
    user.emailVerified = true;
    user.mustChangePassword = false;
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    await user.save();

    await RefreshTokenModel.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });

    await recordAudit({
      collegeId: user.collegeId ? String(user.collegeId) : null,
      actorId: String(user._id),
      actorRole: normalizeRole(user.role),
      action: "auth.activate",
      entityType: "User",
      entityId: String(user._id),
    });

    res.json({ message: "Account activated successfully. You can now sign in." });
  } catch (err) {
    next(err);
  }
});

// Rotating refresh endpoint with reuse detection + Origin CSRF check
router.post("/refresh", async (req, res, next) => {
  try {
    if (!assertCsrfOrigin(req.header("origin"))) {
      return next(forbidden("Invalid origin for token refresh"));
    }

    const raw = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    if (!raw) return next(unauthorized("Refresh token missing"));

    const tokenHash = hashToken(raw);
    const stored = await RefreshTokenModel.findOne({ tokenHash });
    if (!stored) return next(unauthorized("Invalid refresh token"));

    // Reuse detection: if already revoked, revoke entire family and audit
    if (stored.revokedAt) {
      await RefreshTokenModel.updateMany(
        { familyId: stored.familyId, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
      await recordAudit({
        collegeId: null,
        actorId: String(stored.userId),
        actorRole: "system",
        action: "auth.token_reuse_detected",
        entityType: "RefreshToken",
        entityId: stored.familyId,
      });
      res.clearCookie(REFRESH_COOKIE, { path: "/api/v1/auth" });
      return next(unauthorized("Refresh token reuse detected. Please log in again."));
    }

    if (stored.expiresAt.getTime() < Date.now()) {
      return next(unauthorized("Refresh token expired"));
    }

    const user = await User.findById(stored.userId).lean();
    if (!user || user.deletedAt || user.active === false || user.status === "suspended") {
      return next(unauthorized("User is no longer active"));
    }

    // Configurable idle session timeout (College Settings -> idleTimeoutMinutes; 0 disables)
    const college = user.collegeId ? await CollegeModel.findById(user.collegeId).select("settings.idleTimeoutMinutes").lean() : null;
    const idleMins = (college as unknown as { settings?: { idleTimeoutMinutes?: number } } | null)?.settings?.idleTimeoutMinutes ?? 60;
    const lastUsed = stored.lastUsedAt ? new Date(stored.lastUsedAt).getTime() : stored.createdAt.getTime();
    if (idleMins > 0 && Date.now() - lastUsed > idleMins * 60 * 1000) {
      await RefreshTokenModel.updateMany(
        { familyId: stored.familyId, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
      await recordAudit({
        collegeId: user.collegeId ? String(user.collegeId) : null,
        actorId: String(user._id),
        actorRole: normalizeRole(user.role),
        action: "auth.idle_timeout",
        entityType: "RefreshToken",
        entityId: stored.familyId,
      });
      res.clearCookie(REFRESH_COOKIE, { path: "/api/v1/auth" });
      return next(unauthorized("Session timed out due to inactivity. Please log in again."));
    }

    const nextRaw = generateOpaqueToken(32);
    const nextHash = hashToken(nextRaw);
    stored.revokedAt = new Date();
    stored.replacedByHash = nextHash;
    await stored.save();

    const ua = req.header("user-agent") || stored.userAgent;
    await RefreshTokenModel.create({
      userId: user._id,
      tokenHash: nextHash,
      familyId: stored.familyId,
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
      lastUsedAt: new Date(),
      userAgent: ua,
      deviceLabel: parseDeviceLabel(ua),
      ip: req.ip,
    });

    setRefreshCookie(res, nextRaw);
    const accessToken = signAccessToken(user, stored.familyId);
    res.json({ token: accessToken, accessToken });
  } catch (err) {
    next(err);
  }
});

router.post("/logout", async (req, res, next) => {
  try {
    if (!assertCsrfOrigin(req.header("origin"))) {
      return next(forbidden("Invalid origin for logout"));
    }
    const raw = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    if (raw) {
      const stored = await RefreshTokenModel.findOne({ tokenHash: hashToken(raw) });
      if (stored) {
        await RefreshTokenModel.updateMany(
          { familyId: stored.familyId, revokedAt: null },
          { $set: { revokedAt: new Date() } }
        );
      }
    }
    res.clearCookie(REFRESH_COOKIE, { path: "/api/v1/auth" });
    res.json({ message: "Logged out" });
  } catch (err) {
    next(err);
  }
});

// Sign out of ALL devices
router.post("/logout-all", authenticateV2, async (req, res, next) => {
  try {
    await RefreshTokenModel.updateMany(
      { userId: req.user?._id, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    await recordAudit({
      collegeId: req.user?.collegeId ? String(req.user.collegeId) : null,
      actorId: String(req.user?._id),
      actorRole: normalizeRole(req.user?.role || "student"),
      action: "auth.logout_all",
      entityType: "User",
      entityId: String(req.user?._id),
    });
    res.clearCookie(REFRESH_COOKIE, { path: "/api/v1/auth" });
    res.json({ message: "Signed out from all devices" });
  } catch (err) {
    next(err);
  }
});

// Public v2 signup: students & teachers ONLY, status=pending, generic response (no account enumeration)
router.post("/register", validate({ body: registerPendingUserSchema }), async (req, res, next) => {
  try {
    const { collegeCode, email, name, password, role, rollNo, batch, semester, departmentCode } = req.body;
    const college = await CollegeModel.findOne({ code: collegeCode.toUpperCase(), status: "active", deletedAt: null });
    if (!college) return next(badRequest("Invalid college code"));

    const exists = await User.findOne({ email: email.toLowerCase() });
    if (exists) {
      return res.status(200).json({
        message: "If eligible, your registration request has been submitted. Check your email for verification steps.",
      });
    }

    let departmentId = null;
    if (departmentCode) {
      const { DepartmentModel } = await import("../academics/models");
      const dept = await runWithContext(
        { requestId: req.id, collegeId: String(college._id), role: "student", bypassTenantScope: false },
        () =>
          DepartmentModel.findOne({
            collegeId: college._id,
            code: String(departmentCode).toUpperCase(),
            deletedAt: null,
          }).lean()
      );
      if (dept) departmentId = (dept as { _id: unknown })._id;
    }

    const user = await User.create({
      collegeId: college._id,
      departmentId,
      name,
      email: email.toLowerCase(),
      password,
      role,
      status: "pending",
      active: false,
      emailVerified: false,
      rollNo,
      batch,
      semester,
      department: departmentCode,
    });

    const otp = generateOtp();
    await AuthTokenModel.updateMany(
      { email: user.email, type: "otp_verify", usedAt: null },
      { $set: { usedAt: new Date() } }
    );
    await AuthTokenModel.create({
      userId: user._id,
      collegeId: college._id,
      email: user.email,
      type: "otp_verify",
      tokenHash: hashToken(otp),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    });

    logger.info({ userId: String(user._id), type: "otp_verify" }, "Registration OTP generated");
    await queueEmail({
      to: user.email,
      subject: `${college.name} — Verify your email`,
      html: buildResetCodeEmailHtml({
        name: user.name,
        collegeName: college.name,
        codeOrToken: otp,
        expiresLabel: "15 minutes",
      }),
      collegeId: String(college._id),
      recipientId: String(user._id),
      type: "system",
    });

    await recordAudit({
      collegeId: String(college._id),
      actorId: String(user._id),
      actorRole: role,
      action: "auth.register_pending",
      entityType: "User",
      entityId: String(user._id),
    });

    res.status(201).json({
      message: "Registration submitted. Verify your email OTP and wait for HOD/Admin approval.",
      ...(process.env.NODE_ENV !== "production" ? { devOtp: otp } : {}),
    });
  } catch (err) {
    next(err);
  }
});

// Pre-registered user account claim (sends OTP if unverified)
router.post("/claim", validate({ body: claimAccountSchema }), async (req, res, next) => {
  try {
    const email = req.body.email.toLowerCase();
    const user = await User.findOne({ email, deletedAt: null });
    if (user && !user.emailVerified) {
      await AuthTokenModel.updateMany(
        { email, type: "otp_verify", usedAt: null },
        { $set: { usedAt: new Date() } }
      );
      const otp = generateOtp();
      await AuthTokenModel.create({
        userId: user._id,
        collegeId: user.collegeId || null,
        email: user.email,
        type: "otp_verify",
        tokenHash: hashToken(otp),
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      });
      await queueEmail({
        to: user.email,
        subject: "Attendance Portal — Verification OTP",
        html: buildResetCodeEmailHtml({
          name: user.name,
          collegeName: "Attendance Portal",
          codeOrToken: otp,
          expiresLabel: "15 minutes",
        }),
        collegeId: user.collegeId ? String(user.collegeId) : null,
        recipientId: String(user._id),
        type: "system",
      });
      if (process.env.NODE_ENV !== "production") {
        return res.json({ message: "Verification OTP sent.", devOtp: otp });
      }
    }
    res.json({ message: "If the account exists and is unverified, a verification OTP has been sent." });
  } catch (err) {
    next(err);
  }
});

router.post("/verify-otp", validate({ body: otpVerifySchema }), async (req, res, next) => {
  try {
    const tokenDoc = await AuthTokenModel.findOne({
      email: req.body.email.toLowerCase(),
      type: "otp_verify",
      usedAt: null,
    }).sort({ createdAt: -1 });

    if (!tokenDoc || tokenDoc.expiresAt.getTime() < Date.now()) {
      return next(badRequest("OTP expired or not found"));
    }
    if (tokenDoc.attempts >= tokenDoc.maxAttempts) {
      return next(forbidden("Maximum OTP attempts exceeded. Request a new OTP."));
    }
    if (!safeEqual(tokenDoc.tokenHash, hashToken(req.body.otp))) {
      tokenDoc.attempts += 1;
      await tokenDoc.save();
      return next(badRequest("Invalid OTP"));
    }

    tokenDoc.usedAt = new Date();
    await tokenDoc.save();

    if (tokenDoc.userId) {
      await User.findByIdAndUpdate(tokenDoc.userId, { $set: { emailVerified: true } });
    }
    res.json({ message: "Email verified successfully" });
  } catch (err) {
    next(err);
  }
});

router.post("/resend-otp", validate({ body: resendOtpSchema }), async (req, res, next) => {
  try {
    const email = req.body.email.toLowerCase();
    const recent = await AuthTokenModel.findOne({
      email,
      type: "otp_verify",
      createdAt: { $gte: new Date(Date.now() - OTP_RESEND_COOLDOWN_MS) },
    }).lean();
    if (recent) {
      return next(tooManyRequests("Please wait 60 seconds before requesting another OTP."));
    }

    const user = await User.findOne({ email, deletedAt: null });
    if (user && !user.emailVerified) {
      await AuthTokenModel.updateMany(
        { email, type: "otp_verify", usedAt: null },
        { $set: { usedAt: new Date() } }
      );
      const otp = generateOtp();
      await AuthTokenModel.create({
        userId: user._id,
        collegeId: user.collegeId || null,
        email: user.email,
        type: "otp_verify",
        tokenHash: hashToken(otp),
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      });
      await queueEmail({
        to: user.email,
        subject: "Attendance Portal — Verification OTP",
        html: buildResetCodeEmailHtml({
          name: user.name,
          collegeName: "Attendance Portal",
          codeOrToken: otp,
          expiresLabel: "15 minutes",
        }),
        collegeId: user.collegeId ? String(user.collegeId) : null,
        recipientId: String(user._id),
        type: "system",
      });
      if (process.env.NODE_ENV !== "production") {
        return res.json({ message: "OTP resent", devOtp: otp });
      }
    }
    res.json({ message: "If eligible, a new OTP has been sent." });
  } catch (err) {
    next(err);
  }
});

router.post("/forgot-password", validate({ body: forgotPasswordSchema }), async (req, res, next) => {
  try {
    const email = req.body.email.toLowerCase();
    const recent = await AuthTokenModel.findOne({
      email,
      type: "password_reset",
      createdAt: { $gte: new Date(Date.now() - OTP_RESEND_COOLDOWN_MS) },
    }).lean();
    if (recent) {
      return res.json({ message: "If the email is registered, a password reset link has been sent." });
    }

    const user = await User.findOne({ email, deletedAt: null, status: { $ne: "suspended" } });
    if (user) {
      await AuthTokenModel.updateMany(
        { email, type: "password_reset", usedAt: null },
        { $set: { usedAt: new Date() } }
      );
      const rawToken = generateOpaqueToken(32);
      await AuthTokenModel.create({
        userId: user._id,
        collegeId: user.collegeId || null,
        email: user.email,
        type: "password_reset",
        tokenHash: hashToken(rawToken),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      });
      await queueEmail({
        to: user.email,
        subject: "Attendance Portal — Password Reset",
        html: buildResetCodeEmailHtml({
          name: user.name,
          collegeName: "Attendance Portal",
          codeOrToken: rawToken,
          expiresLabel: "1 hour",
        }),
        collegeId: user.collegeId ? String(user.collegeId) : null,
        recipientId: String(user._id),
        type: "system",
      });
      if (process.env.NODE_ENV !== "production") {
        return res.json({ message: "Password reset link issued.", devResetToken: rawToken });
      }
    }
    res.json({ message: "If the email is registered, a password reset link has been sent." });
  } catch (err) {
    next(err);
  }
});

router.post("/reset-password", validate({ body: resetPasswordSchema }), async (req, res, next) => {
  try {
    const doc = await AuthTokenModel.findOne({
      tokenHash: hashToken(req.body.token),
      type: "password_reset",
      usedAt: null,
    });
    if (!doc || doc.expiresAt.getTime() < Date.now()) {
      return next(badRequest("Invalid or expired reset token"));
    }

    const user = await User.findOne({ _id: doc.userId, deletedAt: null, status: { $ne: "suspended" } });
    if (!user) return next(badRequest("Account is not active"));

    user.password = req.body.newPassword;
    user.mustChangePassword = false;
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    await user.save();

    doc.usedAt = new Date();
    await doc.save();

    // Revoke all active refresh tokens on password reset
    await RefreshTokenModel.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });

    await recordAudit({
      collegeId: user.collegeId ? String(user.collegeId) : null,
      actorId: String(user._id),
      actorRole: normalizeRole(user.role),
      action: "auth.password_reset",
      entityType: "User",
      entityId: String(user._id),
    });

    res.json({ message: "Password reset successfully. You can now log in." });
  } catch (err) {
    next(err);
  }
});

router.put("/change-password", authenticateV2, validate({ body: changePasswordSchema }), async (req, res, next) => {
  try {
    const user = await User.findById(req.user?._id);
    if (!user) return next(unauthorized("User not found"));
    if (!(await user.matchPassword(req.body.currentPassword))) {
      return next(badRequest("Current password is wrong"));
    }

    user.password = req.body.newPassword;
    user.mustChangePassword = false;
    await user.save();

    // Revoke existing refresh tokens on password change and issue a fresh pair
    await RefreshTokenModel.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });

    const rawRefresh = generateOpaqueToken(32);
    await RefreshTokenModel.create({
      userId: user._id,
      tokenHash: hashToken(rawRefresh),
      familyId: generateOpaqueToken(16),
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
      userAgent: req.header("user-agent"),
      ip: req.ip,
    });
    setRefreshCookie(res, rawRefresh);

    await recordAudit({
      collegeId: user.collegeId ? String(user.collegeId) : null,
      actorId: String(user._id),
      actorRole: normalizeRole(user.role),
      action: "auth.password_change",
      entityType: "User",
      entityId: String(user._id),
    });

    const accessToken = signAccessToken(user);
    res.json({
      message: "Password changed",
      token: accessToken,
      accessToken,
      user: safeUser(user.toObject()),
    });
  } catch (err) {
    next(err);
  }
});

router.get("/me", authenticateV2, (req, res) => {
  res.json({ user: req.user });
});

/* ---------- B3: Dual-role view switcher (e.g. HOD who is also a Teacher) ---------- */
router.post(
  "/switch-view",
  authenticateV2,
  validate({ body: z.object({ targetRole: z.enum(["hod", "teacher"]) }).strict() }),
  async (req, res, next) => {
    try {
      const user = await User.findById(req.user?._id)
        .select("-password -totpSecretEncrypted -totpPendingSecretEncrypted")
        .lean();
      if (!user) return next(unauthorized("User not found"));
      const dbRole = normalizeRole(user.role);
      const secondary: string[] = Array.isArray(user.secondaryRoles)
        ? user.secondaryRoles.map((r: string) => normalizeRole(r))
        : [];
      const target = normalizeRole(req.body.targetRole);
      if (target !== dbRole && !secondary.includes(target)) {
        return next(forbidden("You do not have permission to switch to this role view"));
      }
      const sid = (req.user as { sessionId?: string | null })?.sessionId || null;
      const accessToken = signAccessToken(user, sid, target);
      await recordAudit({
        collegeId: user.collegeId ? String(user.collegeId) : null,
        actorId: String(user._id),
        actorRole: dbRole,
        action: "auth.switch_view",
        entityType: "User",
        entityId: String(user._id),
        newValue: { targetRole: target },
      });
      res.json({
        accessToken,
        token: accessToken,
        user: { ...user, role: target, primaryRole: dbRole, secondaryRoles: secondary },
      });
    } catch (err) {
      next(err);
    }
  }
);

/* ---------- Active Sessions Management (G1, G2, C12, SEC-07) ---------- */
router.get("/sessions", authenticateV2, async (req, res, next) => {
  try {
    const currentSid = (req.user as { sessionId?: string | null })?.sessionId || null;
    const rows = await RefreshTokenModel.find({
      userId: req.user?._id,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    })
      .select("familyId deviceLabel ip createdAt lastUsedAt expiresAt")
      .sort({ lastUsedAt: -1, createdAt: -1 })
      .limit(50)
      .lean();

    // Deduplicate by familyId (rows sorted by lastUsedAt desc so first seen is latest)
    const seenFamilies = new Set<string>();
    const data: Array<{
      id: string;
      deviceLabel: string;
      ip: string | null;
      createdAt: Date;
      lastUsedAt: Date;
      expiresAt: Date;
      isCurrent: boolean;
    }> = [];
    for (const r of rows) {
      const row = r as unknown as {
        familyId: string;
        deviceLabel?: string;
        ip?: string;
        createdAt: Date;
        lastUsedAt?: Date;
        expiresAt: Date;
      };
      if (seenFamilies.has(row.familyId)) continue;
      seenFamilies.add(row.familyId);
      data.push({
        id: row.familyId,
        deviceLabel: row.deviceLabel || "Unknown device",
        ip: row.ip || null,
        createdAt: row.createdAt,
        lastUsedAt: row.lastUsedAt || row.createdAt,
        expiresAt: row.expiresAt,
        isCurrent: Boolean(currentSid && currentSid === row.familyId),
      });
    }
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

router.delete(
  "/sessions/:id",
  authenticateV2,
  validate({ params: z.object({ id: z.string().min(8).max(128) }).strict() }),
  async (req, res, next) => {
    try {
      const result = await RefreshTokenModel.updateMany(
        { userId: req.user?._id, familyId: req.params.id, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
      if (!result.modifiedCount) {
        return res.status(404).json({ code: "NOT_FOUND", message: "Active session not found" });
      }
      await recordAudit({
        collegeId: req.user?.collegeId ? String(req.user.collegeId) : null,
        actorId: String(req.user?._id),
        actorRole: normalizeRole(String(req.user?.role || "student")),
        action: "auth.session_revoke",
        entityType: "RefreshToken",
        entityId: req.params.id,
      });
      res.json({ message: "Session revoked" });
    } catch (err) {
      next(err);
    }
  }
);

/* ---------- Optional TOTP Two-Factor Authentication for Admin & HOD (SEC-05) ---------- */
const totpCodeBody = z.object({ code: z.string().trim().regex(/^\d{6}$/, "Code must be 6 digits") }).strict();
const totpDisableBody = z
  .object({
    currentPassword: z.string().min(1).max(128),
    code: z.string().trim().regex(/^\d{6}$/, "Code must be 6 digits"),
  })
  .strict();

router.post("/2fa/setup", authenticateV2, async (req, res, next) => {
  try {
    const role = normalizeRole(String(req.user?.role || ""));
    if (role !== "college_admin" && role !== "hod") {
      return next(forbidden("Two-factor authentication setup is available for Admin and HOD accounts"));
    }
    const user = await User.findById(req.user?._id);
    if (!user) return next(unauthorized("User not found"));

    const college = user.collegeId ? await CollegeModel.findById(user.collegeId).select("name code").lean() : null;
    const issuer = (college as unknown as { code?: string; name?: string } | null)?.code || "AttendanceERP";
    const secret = createTotpSecret();
    const uri = buildTotpUri({ issuer, label: user.email, secret });
    const qrDataUrl = await generateTotpQrDataUrl(uri);

    user.totpPendingSecretEncrypted = encryptSecret(secret, getEnv().JWT_SECRET);
    await user.save();

    res.json({ data: { qrDataUrl, manualKey: secret, issuer } });
  } catch (err) {
    next(err);
  }
});

router.post("/2fa/verify", authenticateV2, validate({ body: totpCodeBody }), async (req, res, next) => {
  try {
    const user = await User.findById(req.user?._id);
    if (!user || !user.totpPendingSecretEncrypted) {
      return next(badRequest("Start 2FA setup first"));
    }
    const secret = decryptSecret(user.totpPendingSecretEncrypted, getEnv().JWT_SECRET);
    if (!verifyTotpCode(secret, req.body.code)) {
      return next(badRequest("Invalid verification code. Check your authenticator app clock and try again."));
    }
    user.totpSecretEncrypted = user.totpPendingSecretEncrypted;
    user.totpPendingSecretEncrypted = null;
    user.totpEnabled = true;
    await user.save();

    await recordAudit({
      collegeId: user.collegeId ? String(user.collegeId) : null,
      actorId: String(user._id),
      actorRole: normalizeRole(user.role),
      action: "auth.2fa_enable",
      entityType: "User",
      entityId: String(user._id),
    });
    res.json({ message: "Two-factor authentication enabled", totpEnabled: true });
  } catch (err) {
    next(err);
  }
});

router.post("/2fa/disable", authenticateV2, validate({ body: totpDisableBody }), async (req, res, next) => {
  try {
    const user = await User.findById(req.user?._id);
    if (!user || !user.totpEnabled || !user.totpSecretEncrypted) {
      return next(badRequest("Two-factor authentication is not enabled"));
    }
    if (!(await user.matchPassword(req.body.currentPassword))) {
      return next(badRequest("Current password is wrong"));
    }
    const secret = decryptSecret(user.totpSecretEncrypted, getEnv().JWT_SECRET);
    if (!verifyTotpCode(secret, req.body.code)) {
      return next(badRequest("Invalid two-factor verification code"));
    }
    user.totpEnabled = false;
    user.totpSecretEncrypted = null;
    user.totpPendingSecretEncrypted = null;
    await user.save();

    await recordAudit({
      collegeId: user.collegeId ? String(user.collegeId) : null,
      actorId: String(user._id),
      actorRole: normalizeRole(user.role),
      action: "auth.2fa_disable",
      entityType: "User",
      entityId: String(user._id),
    });
    res.json({ message: "Two-factor authentication disabled", totpEnabled: false });
  } catch (err) {
    next(err);
  }
});

export default router;
