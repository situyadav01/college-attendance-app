import { test, expect, type Page } from "@playwright/test";

type AuditIssue = { page: string; kind: string; detail: string };

function attachCollectors(page: Page, issues: AuditIssue[], getLabel: () => string) {
  page.on("pageerror", (err) => {
    issues.push({ page: getLabel(), kind: "pageerror", detail: err.message });
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      // Expected unauthenticated refresh probe on /login before logging in
      if (text.includes("401") && text.includes("Unauthorized")) return;
      if (text.includes("Failed to load resource: the server responded with a status of 401")) return;
      issues.push({ page: getLabel(), kind: "console.error", detail: text });
    }
  });
  page.on("response", (res) => {
    const status = res.status();
    const url = res.url();
    if (status === 401 && url.includes("/auth/v2/refresh")) return;
    if (status >= 400) {
      issues.push({ page: getLabel(), kind: `http-${status}`, detail: `${res.request().method()} ${url}` });
    }
  });
}

async function checkImagesAndOverflow(page: Page, issues: AuditIssue[], label: string) {
  const res = await page.evaluate(() => {
    const brokenImgs = Array.from(document.querySelectorAll("img"))
      .filter((img) => {
        const style = window.getComputedStyle(img);
        if (style.display === "none" || style.visibility === "hidden") return false;
        return !img.complete || img.naturalWidth === 0;
      })
      .map((img) => img.getAttribute("src") || "(no src)");
    const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
    const scrollW = document.documentElement.scrollWidth;
    const innerW = window.innerWidth;
    return { brokenImgs, overflow, scrollW, innerW };
  });
  for (const src of res.brokenImgs) {
    issues.push({ page: label, kind: "broken-image", detail: src });
  }
  if (res.overflow) {
    issues.push({ page: label, kind: "horizontal-overflow", detail: `scrollWidth=${res.scrollW} > innerWidth=${res.innerW}` });
  }
}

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

test.describe("Full Button, Card, Tab, Modal & Responsive Audit", () => {
  test("verifies all public pages and all 4 role dashboards cleanly", async ({ page }) => {
    test.setTimeout(180_000);
    const issues: AuditIssue[] = [];
    let label = "init";
    attachCollectors(page, issues, () => label);

    await page.setViewportSize({ width: 1280, height: 800 });

    // 1. Public pages
    const publicRoutes = [
      "/login",
      "/signup",
      "/claim-account",
      "/verify-otp",
      "/forgot-password",
      "/pending-approval",
      "/style-guide",
    ];
    for (const route of publicRoutes) {
      label = `public:${route}`;
      await page.goto(route);
      await page.waitForTimeout(500);
      await checkImagesAndOverflow(page, issues, label);
    }

    // Check Claim Account toggle between Activation code and Email OTP
    label = "public:/claim-account-toggle";
    await page.goto("/claim-account");
    await page.getByRole("button", { name: "Email OTP" }).click();
    await expect(page.getByRole("button", { name: /Send verification OTP/i })).toBeVisible();
    await page.getByRole("button", { name: "Activation code" }).click();
    await expect(page.getByRole("button", { name: /Activate account/i })).toBeVisible();

    // Check Signup selectable student/teacher cards if visible
    label = "public:/signup-toggle";
    await page.goto("/signup");
    const teacherCard = page.getByRole("button", { name: /Teacher/i }).first();
    if (await teacherCard.count()) await teacherCard.click();

    // 2. ADMIN DASHBOARD (1280px)
    label = "admin:login";
    await loginAs(page, "admin.gec@demo.edu", "Password123");
    await expect(page).toHaveURL(/\/college-admin$/, { timeout: 15_000 });
    await page.waitForTimeout(600);
    label = "admin:Overview";
    await checkImagesAndOverflow(page, issues, label);

    // Quick action card click -> Reports
    await page.getByRole("button", { name: /Attendance Reports/i }).click();
    label = "admin:Reports";
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: /Show report/i }).click();
    await page.waitForTimeout(600);
    await page.getByRole("button", { name: /Teacher Compliance/i }).click();
    await page.waitForTimeout(600);
    await checkImagesAndOverflow(page, issues, label);

    // HODs & Staff
    await page.getByRole("tab", { name: "HODs & Staff" }).click();
    label = "admin:HODs";
    await page.waitForTimeout(600);
    await checkImagesAndOverflow(page, issues, label);

    // Audit Logs sub-tabs (Audit History, Recycle Bin, Failed Emails)
    await page.getByRole("tab", { name: "Audit Logs" }).click();
    label = "admin:AuditLogs";
    await page.waitForTimeout(600);
    for (const sub of ["Recycle Bin", "Failed Emails", "Audit History"]) {
      const btn = page.getByRole("button", { name: new RegExp(sub, "i") }).first();
      if (await btn.count()) {
        await btn.click();
        await page.waitForTimeout(400);
      }
    }
    await checkImagesAndOverflow(page, issues, label);

    // Settings sub-tabs
    await page.getByRole("tab", { name: "Settings" }).click();
    label = "admin:Settings";
    await page.waitForTimeout(600);
    const rolloverTab = page.getByRole("button", { name: /Rollover & Academic Year/i }).first();
    if (await rolloverTab.count()) {
      await rolloverTab.click();
      await page.waitForTimeout(500);
    }
    await checkImagesAndOverflow(page, issues, "admin:Settings:Rollover");

    // Top-bar controls: Account Security modal, Change Password modal, Theme toggle, Ctrl+K
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: /Security & Sessions/i }).click();
    label = "admin:SecurityModal";
    await page.waitForTimeout(500);
    await checkImagesAndOverflow(page, issues, label);
    await page.keyboard.press("Escape");
    const closeBtn = page.getByRole("button", { name: /close/i }).first();
    if (await closeBtn.isVisible().catch(() => false)) await closeBtn.click();

    await page.getByRole("button", { name: /Switch to dark mode|Toggle theme/i }).first().click().catch(() => {});
    await page.waitForTimeout(200);
    await page.getByRole("button", { name: /Switch to light mode|Toggle theme/i }).first().click().catch(() => {});

    // Admin 360px overflow check
    await page.setViewportSize({ width: 360, height: 740 });
    await page.waitForTimeout(300);
    await checkImagesAndOverflow(page, issues, "admin:360px");
    await page.setViewportSize({ width: 1280, height: 800 });

    await logout(page);

    // 3. HOD DASHBOARD (1280px + 360px)
    label = "hod:login";
    await loginAs(page, "hod.cse.gec@demo.edu", "Password123");
    await expect(page).toHaveURL(/\/hod$/, { timeout: 15_000 });
    await page.waitForTimeout(600);

    // Approvals sub-tabs
    label = "hod:Approvals";
    for (const sub of ["Attendance Corrections", "Extra-Class Requests", "Leave Requests", "Pending Users"]) {
      const t = page.getByRole("tab", { name: new RegExp(sub, "i") }).first();
      if (await t.count()) {
        await t.click();
        await page.waitForTimeout(400);
      }
    }
    await checkImagesAndOverflow(page, issues, label);

    // Students tab + Add student + Upload Excel toggles
    await page.getByRole("tab", { name: "Students" }).click();
    label = "hod:Students";
    await page.waitForTimeout(600);
    await page.getByRole("button", { name: /Add student/i }).click();
    await page.waitForTimeout(200);
    await page.getByRole("button", { name: /Upload Excel/i }).click();
    await page.waitForTimeout(400);
    await checkImagesAndOverflow(page, issues, label);
    // Open Lifecycle modal on first student row if present
    const lcBtn = page.getByRole("button", { name: /^Lifecycle$/i }).first();
    if (await lcBtn.count()) {
      await lcBtn.click();
      await page.waitForTimeout(500);
      await checkImagesAndOverflow(page, issues, "hod:Students:LifecycleModal");
      const lcClose = page.getByRole("button", { name: /close/i }).first();
      if (await lcClose.isVisible().catch(() => false)) await lcClose.click();
      else await page.keyboard.press("Escape");
    }

    // Teachers tab
    await page.getByRole("tab", { name: "Teachers" }).click();
    label = "hod:Teachers";
    await page.waitForTimeout(600);
    await checkImagesAndOverflow(page, issues, label);

    // Subjects tab
    await page.getByRole("tab", { name: "Subjects" }).click();
    label = "hod:Subjects";
    await page.waitForTimeout(600);
    await checkImagesAndOverflow(page, issues, label);

    // Timetable tab
    await page.getByRole("tab", { name: "Timetable" }).click();
    label = "hod:Timetable";
    await page.waitForTimeout(600);
    await checkImagesAndOverflow(page, issues, label);

    // Reports tab
    await page.getByRole("tab", { name: "Reports" }).click();
    label = "hod:Reports";
    await page.waitForTimeout(600);
    await checkImagesAndOverflow(page, issues, label);

    await page.setViewportSize({ width: 360, height: 740 });
    await page.waitForTimeout(300);
    await checkImagesAndOverflow(page, issues, "hod:360px");
    await page.setViewportSize({ width: 1280, height: 800 });

    await logout(page);

    // 4. TEACHER DASHBOARD (1280px + 360px)
    label = "teacher:login";
    await loginAs(page, "teacher.gec@demo.edu", "Password123");
    await expect(page).toHaveURL(/\/teacher$/, { timeout: 15_000 });
    await page.waitForTimeout(600);
    label = "teacher:Today";
    await checkImagesAndOverflow(page, issues, label);

    await page.getByRole("tab", { name: "Mark Attendance" }).click();
    label = "teacher:MarkAttendance";
    await page.waitForTimeout(500);
    const subjSelect = page.locator("#mk-subj");
    if ((await subjSelect.locator("option").count()) > 1) {
      await subjSelect.selectOption({ index: 1 });
      await page.waitForTimeout(600);
      const allAbsent = page.getByRole("button", { name: "All absent" });
      if (await allAbsent.isVisible().catch(() => false)) {
        await allAbsent.click();
        await page.getByRole("button", { name: "All present" }).click();
      }
      // Clear draft created by toggling
      await page.evaluate(() => sessionStorage.clear());
    }
    await checkImagesAndOverflow(page, issues, label);

    for (const t of ["Correction Requests", "Semester Report", "My Timetable"]) {
      await page.getByRole("tab", { name: t }).click();
      label = `teacher:${t}`;
      await page.waitForTimeout(500);
      await checkImagesAndOverflow(page, issues, label);
    }

    await page.setViewportSize({ width: 360, height: 740 });
    await page.waitForTimeout(300);
    await checkImagesAndOverflow(page, issues, "teacher:360px");
    await page.setViewportSize({ width: 1280, height: 800 });

    await logout(page);

    // 5. STUDENT DASHBOARD (1280px + 360px)
    label = "student:login";
    await loginAs(page, "student5.gec@demo.edu", "Password123");
    await expect(page).toHaveURL(/\/student$/, { timeout: 15_000 });
    await page.waitForTimeout(600);
    label = "student:Attendance";
    await checkImagesAndOverflow(page, issues, label);

    await page.getByRole("tab", { name: "History" }).click();
    label = "student:History";
    await page.waitForTimeout(600);
    await checkImagesAndOverflow(page, issues, label);

    await page.getByRole("tab", { name: "My Requests" }).click();
    label = "student:MyRequests";
    await page.waitForTimeout(500);
    await checkImagesAndOverflow(page, issues, label);

    await page.getByRole("tab", { name: "Timetable" }).click();
    label = "student:Timetable";
    await page.waitForTimeout(500);
    await checkImagesAndOverflow(page, issues, label);

    await page.setViewportSize({ width: 360, height: 740 });
    await page.getByRole("tab", { name: "Attendance" }).click();
    await page.waitForTimeout(400);
    await checkImagesAndOverflow(page, issues, "student:360px");

    console.log("AUDIT_ISSUES_JSON=" + JSON.stringify(issues, null, 2));
    expect(issues).toEqual([]);
  });
});
