import { test, expect, type Page } from "@playwright/test";

async function loginAs(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: /^login$/i }).click();
}

test.describe("Auth v2 role redirects, route guards & tenant isolation", () => {
  test("super_admin logs in, redirects to /super-admin, and cannot visit /college-admin", async ({ page }) => {
    await loginAs(page, "superadmin@beu-platform.edu", "SuperAdmin123");
    await expect(page).toHaveURL(/\/super-admin$/, { timeout: 15_000 });
    await expect(page.getByText("Super Admin Panel")).toBeVisible();
    await expect(page.getByText("GEC-DEMO")).toBeVisible();
    await expect(page.getByText("BCE-DEMO")).toBeVisible();

    // Unauthorized role route & unknown route redirect back to own home
    await page.goto("/college-admin");
    await expect(page).toHaveURL(/\/super-admin$/);
    await page.goto("/does-not-exist");
    await expect(page).toHaveURL(/\/super-admin$/);
  });

  test("college_admin (GEC-DEMO) redirects to /college-admin and sees NO BCE-DEMO data", async ({ page }) => {
    await loginAs(page, "admin.gec@demo.edu", "Password123");
    await expect(page).toHaveURL(/\/college-admin$/, { timeout: 15_000 });
    await expect(page.getByText("Admin / HOD Panel")).toBeVisible();

    // Access token must NOT be stored in localStorage
    const storedToken = await page.evaluate(() => localStorage.getItem("token"));
    expect(storedToken).toBeNull();

    // Navigate to Students tab and prove tenant isolation in UI
    await page.getByRole("button", { name: "Students", exact: true }).click();
    await expect(page.getByText("student1.gec@demo.edu")).toBeVisible();
    await expect(page.getByText("student1.bce@demo.edu")).toHaveCount(0);

    // Unauthorized route redirects to own home
    await page.goto("/super-admin");
    await expect(page).toHaveURL(/\/college-admin$/);

    // Logout revokes refresh session
    await page.getByRole("button", { name: "Logout" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.reload();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("college_admin (BCE-DEMO) sees ONLY BCE-DEMO students", async ({ page }) => {
    await loginAs(page, "admin.bce@demo.edu", "Password123");
    await expect(page).toHaveURL(/\/college-admin$/, { timeout: 15_000 });
    await page.getByRole("button", { name: "Students", exact: true }).click();
    await expect(page.getByText("student1.bce@demo.edu")).toBeVisible();
    await expect(page.getByText("student1.gec@demo.edu")).toHaveCount(0);
  });

  test("hod (GEC-DEMO) redirects to /hod and sees NO BCE-DEMO users", async ({ page }) => {
    await loginAs(page, "hod.cse.gec@demo.edu", "Password123");
    await expect(page).toHaveURL(/\/hod$/, { timeout: 15_000 });
    await expect(page.getByText("HOD Panel")).toBeVisible();
    await expect(page.getByText("hod.cse.gec@demo.edu")).toBeVisible();
    await expect(page.getByText("hod.cse.bce@demo.edu")).toHaveCount(0);

    await page.goto("/student");
    await expect(page).toHaveURL(/\/hod$/);
  });

  test("teacher redirects to /teacher and cannot access /hod", async ({ page }) => {
    await loginAs(page, "teacher.gec@demo.edu", "Password123");
    await expect(page).toHaveURL(/\/teacher$/, { timeout: 15_000 });
    await expect(page.getByText("Teacher Panel")).toBeVisible();
    await page.goto("/hod");
    await expect(page).toHaveURL(/\/teacher$/);
  });

  test("student redirects to /student and cannot access /teacher", async ({ page }) => {
    await loginAs(page, "student1.gec@demo.edu", "Password123");
    await expect(page).toHaveURL(/\/student$/, { timeout: 15_000 });
    await expect(page.getByText("Student Panel")).toBeVisible();
    await page.goto("/teacher");
    await expect(page).toHaveURL(/\/student$/);
  });
});
