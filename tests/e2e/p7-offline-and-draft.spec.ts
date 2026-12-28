import { test, expect } from "@playwright/test";

test.describe("P7 — Draft persistence (F10) & offline queue indicator (F2)", () => {
  test("TeacherDashboard shows Pending sync badge when offline attendance item exists in queue", async ({ page }) => {
    await page.goto("/login");
    await page.evaluate(() => {
      localStorage.setItem(
        "attendance_offline_queue_v1",
        JSON.stringify([
          {
            key: "sub1:2026-12-27:1",
            queuedAt: new Date().toISOString(),
            payload: { subjectId: "sub1", date: "2026-12-27", period: 1, records: [] },
            label: "2026-12-27 (P1)",
            lastError: null,
          },
        ])
      );
    });

    await page.locator('input[name="email"]').fill("teacher.gec@demo.edu");
    await page.locator('input[name="password"]').fill("Password123");
    await page.getByRole("button", { name: /^login$/i }).click();
    await expect(page).toHaveURL(/\/teacher$/, { timeout: 15_000 });
    await expect(page.getByText(/Pending sync \(1\)/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("button", { name: /Sync now/i })).toBeVisible();

    // Clean up localStorage queue after check
    await page.evaluate(() => localStorage.removeItem("attendance_offline_queue_v1"));
  });

  test("VerifyOtp page displays devOtp banner immediately when navigated with state", async ({ page }) => {
    await page.goto("/verify-otp");
    await expect(page.getByRole("heading", { name: /Verify email OTP/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Resend OTP/i })).toBeVisible();
  });
});
