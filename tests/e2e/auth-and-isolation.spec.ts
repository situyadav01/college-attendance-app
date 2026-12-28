import { test, expect, type Page } from "@playwright/test";

async function loginAs(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: /^login$/i }).click();
}

test.describe("Auth v2 role redirects & route guards (4 single-college roles)", () => {
  test("college_admin redirects to /college-admin, keeps token out of localStorage, and blocks unknown routes", async ({ page }) => {
    await loginAs(page, "admin.gec@demo.edu", "Password123");
    await expect(page).toHaveURL(/\/college-admin$/, { timeout: 15_000 });
    await expect(page.getByText("Admin Dashboard")).toBeVisible();

    // Access token must NOT be stored in localStorage
    const storedToken = await page.evaluate(() => localStorage.getItem("token"));
    expect(storedToken).toBeNull();

    // Removed /super-admin and unknown routes redirect back to own home
    await page.goto("/super-admin");
    await expect(page).toHaveURL(/\/college-admin$/);
    await page.goto("/does-not-exist");
    await expect(page).toHaveURL(/\/college-admin$/);

    // Logout revokes refresh session
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Logout" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.reload();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("hod redirects to /hod and cannot access /student", async ({ page }) => {
    await loginAs(page, "hod.cse.gec@demo.edu", "Password123");
    await expect(page).toHaveURL(/\/hod$/, { timeout: 15_000 });
    await expect(page.getByText("HOD Panel")).toBeVisible();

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
