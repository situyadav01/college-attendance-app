import { test, expect, type Page } from "@playwright/test";

async function loginAs(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: /^login$/i }).click();
}

test.describe("Task C — End-to-End Approvals, Requests, Notifications & Dept Isolation", () => {
  test("student requests correction, other-dept HOD cannot see it, CSE HOD approves, student sees notification and updated %", async ({
    page,
  }) => {
    const uniqueReason = `E2E attended lecture ${Date.now()}`;

    // 1. Student5 logs in (starts at 50% -> 2/4 classes)
    await loginAs(page, "student5.gec@demo.edu", "Password123");
    await expect(page).toHaveURL(/\/student$/, { timeout: 15_000 });
    await expect(page.getByText("Student Panel")).toBeVisible();
    await expect(page.getByText("50%").first()).toBeVisible({ timeout: 15_000 });

    // 2. Open History -> Request correction on first absent session
    await page.getByRole("tab", { name: /History/i }).click();
    const absentCard = page.locator(".panel", { hasText: "absent" }).first();
    await expect(absentCard).toBeVisible({ timeout: 15_000 });
    await absentCard.getByRole("button", { name: /Request correction/i }).click();
    await page.locator("#corr-status").selectOption("present");
    await page.locator("#corr-reason").fill(uniqueReason);
    await page.getByRole("button", { name: /Submit correction request/i }).click();

    // Redirects to My Requests and shows pending entry
    await expect(page.getByText(uniqueReason)).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Logout" }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 3. ECE HOD (different department!) logs in -> MUST NOT see CSE student's request
    await loginAs(page, "hod.ece.gec@demo.edu", "Password123");
    await expect(page).toHaveURL(/\/hod$/, { timeout: 15_000 });
    await page.getByRole("tab", { name: /Attendance Corrections/i }).click();
    await expect(page.getByText(uniqueReason)).toHaveCount(0);
    await page.getByRole("button", { name: "Logout" }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 4. CSE HOD logs in -> sees badge & request -> approves it
    await loginAs(page, "hod.cse.gec@demo.edu", "Password123");
    await expect(page).toHaveURL(/\/hod$/, { timeout: 15_000 });
    await page.getByRole("tab", { name: /Attendance Corrections/i }).click();
    const reqCard = page.locator(".panel", { hasText: uniqueReason });
    await expect(reqCard).toBeVisible({ timeout: 15_000 });
    await reqCard.getByRole("button", { name: /^Approve$/i }).click();
    await expect(reqCard.getByText("approved", { exact: true })).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Logout" }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 5. Student5 logs back in -> sees notification & updated attendance % (50% -> 75%!)
    await loginAs(page, "student5.gec@demo.edu", "Password123");
    await expect(page).toHaveURL(/\/student$/, { timeout: 15_000 });
    await expect(page.getByText("75%").first()).toBeVisible({ timeout: 15_000 });

    // Check in-app notification bell
    await page.getByRole("button", { name: /Notifications/i }).click();
    await expect(page.getByText(/Correction request approved/i).first()).toBeVisible({ timeout: 10_000 });

    // Check My Requests shows approved
    await page.getByRole("tab", { name: /My Requests/i }).click();
    const myCard = page.locator(".panel", { hasText: uniqueReason });
    await expect(myCard.getByText("approved", { exact: true })).toBeVisible({ timeout: 10_000 });
  });
});
