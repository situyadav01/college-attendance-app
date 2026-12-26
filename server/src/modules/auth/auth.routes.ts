import { Router, type Response } from "express";
import jwt from "jsonwebtoken";
import {
  acceptInviteSchema,
  changePasswordSchema,
  claimAccountSchema,
  forgotPasswordSchema,
  loginSchema,
  normalizeRole,
  otpVerifySchema,
  registerPendingUserSchema,
  resendOtpSchema,
  resetPasswordSchema,
} from "@attendance/shared";
import { getEnv } from "../../core/env";
import { validate } from "../../core/middleware/validate";
import { authenticateV2 } from "../../core/middleware/authV2";
import { badRequest, conflict, forbidden, unauthorized } from "../../core/errors";
import { generateOpaqueToken, generateOtp, hashToken } from "../../core/utils/crypto";
import { logger } from "../../core/logger";
import { CollegeModel } from "../colleges/college.model";
import { RefreshTokenModel } from "./refreshToken.model";
import { AuthTokenModel } from "./authToken.model";
import { recordAudit } from "../audit/audit.service";

const User = require("../../../models/User");

const REFRESH_COOKIE = "beu_refresh";
const ACCESS_EXPIRES = "15m";
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_FAILED_LOGINS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

function signAccessToken(user: {
  _id: unknown;
  role: string;
  collegeId?: unknown;
  departmentId?: unknown;
}): string {
  const env = getEnv();
  return jwt.sign(
    {
      sub: String(user._id),
      role: normalizeRole(user.role),
      collegeId: user.collegeId ? String(user.collegeId) : null,
      departmentId: user.departmentId ? String(user.departmentId) : null,
      type: "access",
    },
    env.JWT_SECRET,
    { expiresIn: ACCESS_EXPIRES }
  );
}

function setRefreshCookie(res: Response, rawToken: string): void {
  res.cookie(REFRESH_COOKIE, rawToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/v1/auth",
    maxAge: REFRESH_TTL_MS,
  });
}

function safeUser(u: Record<string, unknown>) {
  const out = { ...u };
  delete out.password;
  return out;
}

const router = Router();

// v2 Login: lockout protection + pending/suspended block + 15m access JWT + rotating httpOnly refresh cookie
router.post("/login", validate({ body: loginSchema }), async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email: email.toLowerCase(), deletedAt: null });
    if (!user) return next(unauthorized("Invalid email or password"));

    if (user.lockUntil && user.lockUntil.getTime() > Date.now()) {
      return next(forbidden("Account temporarily locked due to failed login attempts. Try again later."));
    }

    const ok = await user.matchPassword(password);
    if (!ok) {
      user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
      if (user.failedLoginAttempts >= MAX_FAILED_LOGINS) {
        user.lockUntil = new Date(Date.now() + LOCK_DURATION_MS);
        user.failedLoginAttempts = 0;
      }
      await user.save();
      return next(unauthorized("Invalid email or password"));
    }

    const status = user.status || (user.active === false ? "suspended" : "active");
    if (status === "pending") return next(forbidden("Account is pending HOD/Admin approval"));
    if (status === "suspended" || user.active === false) return next(forbidden("Account is suspended"));

    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    await user.save();

    const rawRefresh = generateOpaqueToken(32);
    const familyId = generateOpaqueToken(16);
    await RefreshTokenModel.create({
      userId: user._id,
      tokenHash: hashToken(rawRefresh),
      familyId,
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
      userAgent: req.header("user-agent"),
      ip: req.ip,
    });

    setRefreshCookie(res, rawRefresh);
    const accessToken = signAccessToken(user);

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

// Rotating refresh endpoint with reuse detection
router.post("/refresh", async (req, res, next) => {
  try {
    const raw = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    if (!raw) return next(unauthorized("Refresh token missing"));

    const tokenHash = hashToken(raw);
    const stored = await RefreshTokenModel.findOne({ tokenHash });
    if (!stored) return next(unauthorized("Invalid refresh token"));

    // Reuse detection: if already revoked, revoke entire family
    if (stored.revokedAt) {
      await RefreshTokenModel.updateMany(
        { familyId: stored.familyId, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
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

    const nextRaw = generateOpaqueToken(32);
    const nextHash = hashToken(nextRaw);
    stored.revokedAt = new Date();
    stored.replacedByHash = nextHash;
    await stored.save();

    await RefreshTokenModel.create({
      userId: user._id,
      tokenHash: nextHash,
      familyId: stored.familyId,
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
      userAgent: req.header("user-agent"),
      ip: req.ip,
    });

    setRefreshCookie(res, nextRaw);
    const accessToken = signAccessToken(user);
    res.json({ token: accessToken, accessToken });
  } catch (err) {
    next(err);
  }
});

router.post("/logout", async (req, res, next) => {
  try {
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

// Public v2 signup: students & teachers ONLY, status=pending until HOD/Admin approves
router.post("/register", validate({ body: registerPendingUserSchema }), async (req, res, next) => {
  try {
    const { collegeCode, email, name, password, role, rollNo, batch, semester, departmentCode } = req.body;
    const college = await CollegeModel.findOne({ code: collegeCode.toUpperCase(), status: "active", deletedAt: null });
    if (!college) return next(badRequest("Invalid college code"));

    const exists = await User.findOne({ email: email.toLowerCase() });
    if (exists) return next(conflict("Email already registered"));

    const user = await User.create({
      collegeId: college._id,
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
    await AuthTokenModel.create({
      userId: user._id,
      collegeId: college._id,
      email: user.email,
      type: "otp_verify",
      tokenHash: hashToken(otp),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    });

    logger.info({ userId: String(user._id), type: "otp_verify" }, "Registration OTP generated");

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

// Accept Super Admin invite for College Admin
router.post("/accept-invite", validate({ body: acceptInviteSchema }), async (req, res, next) => {
  try {
    const invite = await AuthTokenModel.findOne({
      tokenHash: hashToken(req.body.token),
      type: "invite",
      usedAt: null,
    });
    if (!invite || invite.expiresAt.getTime() < Date.now()) {
      return next(badRequest("Invalid or expired invite token"));
    }

    const user = await User.create({
      collegeId: invite.collegeId,
      name: invite.name || "College Admin",
      email: invite.email,
      password: req.body.password,
      role: invite.role || "college_admin",
      status: "active",
      active: true,
      emailVerified: true,
    });

    invite.usedAt = new Date();
    await invite.save();

    await recordAudit({
      collegeId: invite.collegeId ? String(invite.collegeId) : null,
      actorId: String(user._id),
      actorRole: normalizeRole(user.role),
      action: "auth.accept_invite",
      entityType: "User",
      entityId: String(user._id),
    });

    res.status(201).json({
      token: signAccessToken(user),
      user: safeUser(user.toObject()),
    });
  } catch (err) {
    next(err);
  }
});

// Pre-registered user account claim (sends OTP)
router.post("/claim", validate({ body: claimAccountSchema }), async (req, res, next) => {
  try {
    const user = await User.findOne({ email: req.body.email.toLowerCase(), deletedAt: null });
    if (user && !user.emailVerified) {
      const otp = generateOtp();
      await AuthTokenModel.create({
        userId: user._id,
        collegeId: user.collegeId || null,
        email: user.email,
        type: "otp_verify",
        tokenHash: hashToken(otp),
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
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
    if (tokenDoc.tokenHash !== hashToken(req.body.otp)) {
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
    const user = await User.findOne({ email: req.body.email.toLowerCase(), deletedAt: null });
    if (user && !user.emailVerified) {
      const otp = generateOtp();
      await AuthTokenModel.create({
        userId: user._id,
        collegeId: user.collegeId || null,
        email: user.email,
        type: "otp_verify",
        tokenHash: hashToken(otp),
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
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
    const user = await User.findOne({ email: req.body.email.toLowerCase(), deletedAt: null });
    if (user) {
      const rawToken = generateOpaqueToken(32);
      await AuthTokenModel.create({
        userId: user._id,
        collegeId: user.collegeId || null,
        email: user.email,
        type: "password_reset",
        tokenHash: hashToken(rawToken),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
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

    const user = await User.findById(doc.userId);
    if (!user) return next(badRequest("User not found"));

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

export default router;
