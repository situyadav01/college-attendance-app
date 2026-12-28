import { test, expect, type Page } from "@playwright/test";

async function loginAs(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: /^login$/i }).click();
}

test.describe("Task G1 — Design system, app shell, command palette & mobile 360px", () => {
  test("style-guide renders components, attendance scale, table and lazy charts without errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/style-guide");
    await expect(page.getByRole("heading", { name: /Design System & Component Library/i })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("85% and above", { exact: true })).toBeVisible();
    await expect(page.getByText("75% to 84%", { exact: true })).toBeVisible();
    await expect(page.getByText("Below 75%", { exact: true })).toBeVisible();
    await expect(page.getByText("Aarav Kumar").first()).toBeVisible();
    await expect(page.getByText("Department Average")).toBeVisible({ timeout: 15_000 });
    expect(errors).toEqual([]);
  });

  test("login and college_admin shell have zero horizontal overflow at 360px and show bottom nav + More drawer", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: /Sign in/i })).toBeVisible({ timeout: 15_000 });

    const loginOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(loginOverflow).toBe(false);

    await loginAs(page, "admin.gec@demo.edu", "Password123");
    await expect(page).toHaveURL(/\/college-admin$/, { timeout: 15_000 });

    const mobileNav = page.getByRole("navigation", { name: "Mobile navigation" });
    await expect(mobileNav).toBeVisible();
    const navButtons = mobileNav.locator("button");
    await expect(navButtons).toHaveCount(5);

    const shellOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(shellOverflow).toBe(false);

    // Principal has 5 focused tabs so Settings is directly in the mobile bottom bar
    await expect(mobileNav.getByRole("tab", { name: "Settings" })).toBeVisible();
    await mobileNav.getByRole("tab", { name: "Settings" }).click();
    await expect(page.getByRole("heading", { name: "College Profile & Attendance Rules" }).first()).toBeVisible();
  });

  test("desktop sidebar collapses and Ctrl+K command palette opens & navigates", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await loginAs(page, "hod.cse.gec@demo.edu", "Password123");
    await expect(page).toHaveURL(/\/hod$/, { timeout: 15_000 });

    // Collapse & expand sidebar
    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
    await page.getByRole("button", { name: "Expand sidebar" }).click();

    // Command palette via Ctrl+K
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: "Command palette" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("option", { name: "Students" }).click();
    await expect(page.getByRole("button", { name: /Add student/i })).toBeVisible({ timeout: 10_000 });

    // 200% zoom equivalent (640px CSS width on 1280px display) has no horizontal overflow
    await page.setViewportSize({ width: 640, height: 480 });
    const zoomOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(zoomOverflow).toBe(false);
  });

  test("P6 redesigned teacher and student dashboards render cleanly at 360px with zero overflow", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await loginAs(page, "student5.gec@demo.edu", "Password123");
    await expect(page).toHaveURL(/\/student$/, { timeout: 15_000 });
    await expect(page.getByRole("button", { name: /Download Statement \(PDF\)/i })).toBeVisible({ timeout: 15_000 });
    const stuOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(stuOverflow).toBe(false);

    // Log out and inspect TeacherDashboard
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Logout" }).click();
    await expect(page).toHaveURL(/\/login$/);

    await loginAs(page, "teacher.gec@demo.edu", "Password123");
    await expect(page).toHaveURL(/\/teacher$/, { timeout: 15_000 });
    await expect(page.getByText("Classes Today")).toBeVisible({ timeout: 15_000 });
    const teacherOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(teacherOverflow).toBe(false);
  });
});
