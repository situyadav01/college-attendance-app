import {
  createCorrectionRequestSchema,
  createLeaveRequestSchema,
  rejectUserSchema,
  reviewRequestSchema,
} from "@attendance/shared";

describe("Task C — Approvals & Requests Zod validation", () => {
  it("requires a rejection reason of at least 3 characters on reviewRequestSchema", () => {
    expect(reviewRequestSchema.safeParse({ decision: "approved" }).success).toBe(true);
    expect(reviewRequestSchema.safeParse({ decision: "rejected" }).success).toBe(false);
    expect(reviewRequestSchema.safeParse({ decision: "rejected", reviewNote: "no" }).success).toBe(false);
    expect(
      reviewRequestSchema.safeParse({ decision: "rejected", reviewNote: "No supporting proof provided" }).success
    ).toBe(true);
  });

  it("requires a rejection reason on rejectUserSchema", () => {
    expect(rejectUserSchema.safeParse({ reason: "" }).success).toBe(false);
    expect(rejectUserSchema.safeParse({ reason: "Not enrolled in this batch" }).success).toBe(true);
  });

  it("validates correction request reason length and ObjectId", () => {
    expect(
      createCorrectionRequestSchema.safeParse({
        sessionId: "507f1f77bcf86cd799439011",
        proposedStatus: "present",
        reason: "hi",
      }).success
    ).toBe(false);
    expect(
      createCorrectionRequestSchema.safeParse({
        sessionId: "507f1f77bcf86cd799439011",
        proposedStatus: "present",
        reason: "Attended full lecture, marked absent by mistake",
      }).success
    ).toBe(true);
  });

  it("rejects leave requests where toDate is before fromDate", () => {
    expect(
      createLeaveRequestSchema.safeParse({
        fromDate: "2026-12-28",
        toDate: "2026-12-26",
        type: "medical",
        reason: "Fever and doctor advice",
      }).success
    ).toBe(false);
    expect(
      createLeaveRequestSchema.safeParse({
        fromDate: "2026-12-26",
        toDate: "2026-12-28",
        type: "medical",
        reason: "Fever and doctor advice",
      }).success
    ).toBe(true);
  });
});
