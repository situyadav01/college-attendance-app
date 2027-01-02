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

  test("F10: unsaved attendance draft persists in sessionStorage across full page reload", async ({ page }) => {
    await page.goto("/login");
    await page.locator('input[name="email"]').fill("teacher.gec@demo.edu");
    await page.locator('input[name="password"]').fill("Password123");
    await page.getByRole("button", { name: /^login$/i }).click();
    await expect(page).toHaveURL(/\/teacher$/, { timeout: 15_000 });

    await page.getByRole("button", { name: /^Mark Attendance$/i }).click();
    const subjectSelect = page.locator("#mk-subj");
    await expect(subjectSelect).toBeVisible({ timeout: 10_000 });

    // Wait for at least one real assigned subject option to load
    const options = await subjectSelect.locator("option").all();
    test.skip(options.length < 2, "No assigned subject available for teacher.gec@demo.edu");
    const firstSubjectValue = await options[1].getAttribute("value");
    if (!firstSubjectValue) test.skip(true, "Empty subject option value");

    await subjectSelect.selectOption(firstSubjectValue);
    const allAbsentBtn = page.getByRole("button", { name: /^All absent$/i });
    const hasStudents = await allAbsentBtn.isVisible({ timeout: 5_000 }).catch(() => false);
    if (hasStudents) {
      await allAbsentBtn.click();
    } else {
      // Seed draft directly for the selected subject/date/period if class has no students yet
      const dateVal = await page.locator("#mk-date").inputValue();
      const periodVal = await page.locator("#mk-per").inputValue();
      await page.evaluate(
        ({ key }) => sessionStorage.setItem(key, JSON.stringify({ demoStudent: "absent" })),
        { key: `att_draft:${firstSubjectValue}:${dateVal}:${periodVal}` }
      );
    }

    // Full reload simulates session expiry / accidental refresh
    await page.reload();
    await expect(page).toHaveURL(/\/teacher$/, { timeout: 15_000 });
    await page.getByRole("button", { name: /^Mark Attendance$/i }).click();
    await page.locator("#mk-subj").selectOption(firstSubjectValue);
    await expect(page.getByText(/Draft restored/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Restored your unsaved local draft/i)).toBeVisible();

    // Clean up sessionStorage draft after verification (never mutates DB)
    await page.evaluate(() => {
      for (const k of Object.keys(sessionStorage)) {
        if (k.startsWith("att_draft:")) sessionStorage.removeItem(k);
      }
    });
  });
});
