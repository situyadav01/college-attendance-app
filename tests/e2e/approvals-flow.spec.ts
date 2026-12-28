import { test, expect, type Page } from "@playwright/test";

async function loginAs(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: /^login$/i }).click();
}

async function logout(page: Page) {
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Logout" }).click();
  await expect(page).toHaveURL(/\/login$/);
}

async function readOverallPct(page: Page): Promise<number> {
  const cardHeading = page.locator(".cards .card h1").first();
  await expect(cardHeading).toBeVisible({ timeout: 15_000 });
  const text = (await cardHeading.textContent()) || "0%";
  const num = Number(text.replace(/[^0-9.]/g, ""));
  return Number.isFinite(num) ? num : 0;
}

test.describe("Task C — End-to-End Approvals, Requests, Notifications & Dept Isolation", () => {
  test("student requests correction, other-dept HOD cannot see it, reject requires reason, CSE HOD approves, student sees notification and updated %", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const uniqueReason = `E2E correction request ${Date.now()}`;

    // 1. Student5 logs in and reads current attendance %
    await loginAs(page, "student5.gec@demo.edu", "Password123");
    await expect(page).toHaveURL(/\/student$/, { timeout: 15_000 });
    await expect(page.getByText("Student Panel")).toBeVisible();
    const beforePct = await readOverallPct(page);

    // 2. Open History -> Request correction (pick absent -> present if available, else present -> absent)
    await page.getByRole("tab", { name: /History/i }).click();
    await expect(page.getByRole("button", { name: /Request correction/i }).first()).toBeVisible({
      timeout: 15_000,
    });
    const absentCard = page.locator(".panel", { hasText: "absent" }).first();
    const hasAbsent = (await absentCard.count()) > 0;
    const targetCard = hasAbsent ? absentCard : page.locator(".panel", { hasText: "present" }).first();
    const proposedStatus = hasAbsent ? "present" : "absent";

    await expect(targetCard).toBeVisible({ timeout: 15_000 });
    await targetCard.getByRole("button", { name: /Request correction/i }).click();
    await page.locator("#corr-status").selectOption(proposedStatus);
    await page.locator("#corr-reason").fill(uniqueReason);
    await page.getByRole("button", { name: /Submit correction request/i }).click();

    // Redirects to My Requests and shows pending entry
    await expect(page.getByText(uniqueReason)).toBeVisible({ timeout: 15_000 });
    await logout(page);

    // 3. ECE HOD (different department) logs in -> MUST NOT see CSE student's request
    await loginAs(page, "hod.ece.gec@demo.edu", "Password123");
    await expect(page).toHaveURL(/\/hod$/, { timeout: 15_000 });
    await page.getByRole("tab", { name: /Attendance Corrections/i }).click();
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByText(uniqueReason)).toHaveCount(0);
    await logout(page);

    // 4. CSE HOD logs in -> sees request -> verifies Reject requires a reason -> approves it
    await loginAs(page, "hod.cse.gec@demo.edu", "Password123");
    await expect(page).toHaveURL(/\/hod$/, { timeout: 15_000 });
    await page.getByRole("tab", { name: /Attendance Corrections/i }).click();
    const reqCard = page.locator(".panel", { hasText: uniqueReason });
    await expect(reqCard).toBeVisible({ timeout: 15_000 });

    // Confirm Reject dialog blocks short/empty reason
    await reqCard.getByRole("button", { name: /^Reject$/i }).click();
    const rejectInput = page.locator("#reject-reason-input");
    await expect(rejectInput).toBeVisible();
    await rejectInput.fill("no");
    await page.getByRole("button", { name: /Confirm Reject/i }).click();
    await expect(page.getByRole("alert")).toContainText(/at least 3 characters/i);
    await page.getByRole("button", { name: "Cancel" }).first().click();

    // Now Approve
    await reqCard.getByRole("button", { name: /^Approve$/i }).click();
    await expect(reqCard.getByText("approved", { exact: true })).toBeVisible({ timeout: 15_000 });
    await logout(page);

    // 5. Student5 logs back in -> sees updated % & notification
    await loginAs(page, "student5.gec@demo.edu", "Password123");
    await expect(page).toHaveURL(/\/student$/, { timeout: 15_000 });
    const afterPct = await readOverallPct(page);
    if (proposedStatus === "present") {
      expect(afterPct).toBeGreaterThan(beforePct);
    } else {
      expect(afterPct).toBeLessThan(beforePct);
    }

    // Check in-app notification bell
    await page.getByRole("button", { name: /Notifications/i }).click();
    await expect(page.getByText(/Correction request approved/i).first()).toBeVisible({ timeout: 10_000 });

    // Check My Requests shows approved
    await page.getByRole("tab", { name: /My Requests/i }).click();
    const myCard = page.locator(".panel", { hasText: uniqueReason });
    await expect(myCard.getByText("approved", { exact: true })).toBeVisible({ timeout: 10_000 });
  });
});
