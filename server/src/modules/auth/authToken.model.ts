import mongoose, { type Document, type Types } from "mongoose";

export type AuthTokenType =
  | "invite"
  | "otp_verify"
  | "password_reset"
  | "password_reset_otp"
  | "claim"
  | "activation";

export interface IAuthToken extends Document {
  userId?: Types.ObjectId | null;
  collegeId?: Types.ObjectId | null;
  email: string;
  role?: string;
  name?: string;
  type: AuthTokenType;
  tokenHash: string;
  attempts: number;
  maxAttempts: number;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

const authTokenSchema = new mongoose.Schema<IAuthToken>(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    collegeId: { type: mongoose.Schema.Types.ObjectId, ref: "College", default: null },
    email: { type: String, required: true, lowercase: true, trim: true },
    role: { type: String },
    name: { type: String },
    type: {
      type: String,
      enum: ["invite", "otp_verify", "password_reset", "password_reset_otp", "claim", "activation"],
      required: true,
    },
    tokenHash: { type: String, required: true, unique: true },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 5 },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

authTokenSchema.index({ email: 1, type: 1 });
authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AuthTokenModel =
  mongoose.models.AuthToken || mongoose.model<IAuthToken>("AuthToken", authTokenSchema);
