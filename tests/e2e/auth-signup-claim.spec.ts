import { test, expect } from "@playwright/test";

test.describe("Signup, Claim Account, OTP, Login UX & Security", () => {
  test("empty submit keeps other values, shows inline error, and focuses first invalid field", async ({ page }) => {
    await page.goto("/signup");
    await page.locator('input[name="name"]').fill("Ananya Verma");
    await page.locator('input[name="email"]').fill("ananya.test@gmail.com");
    await page.locator('input[name="rollNo"]').fill("25CSE777");
    await page.locator('select[name="batch"]').selectOption("2k25-29");
    // Leave Branch and Password empty
    await page.getByRole("button", { name: /submit request/i }).click();

    await expect(page.getByText(/select your branch/i)).toBeVisible();
    await expect(page.getByText(/create a password/i)).toBeVisible();
    // Previously filled values are preserved
    await expect(page.locator('input[name="name"]')).toHaveValue("Ananya Verma");
    await expect(page.locator('input[name="email"]')).toHaveValue("ananya.test@gmail.com");
    await expect(page.locator('input[name="rollNo"]')).toHaveValue("25CSE777");
    await expect(page.locator('select[name="batch"]')).toHaveValue("2k25-29");
    // Cursor moves to first wrong field (departmentCode)
    const activeName = await page.evaluate(() => document.activeElement?.getAttribute("name"));
    expect(activeName).toBe("departmentCode");
  });

  test("branch & batch dropdowns include all required options and confirm selected branch", async ({ page }) => {
    await page.goto("/signup");
    const collegeCodeInput = page.locator('input[name="collegeCode"]');
    await expect(collegeCodeInput).toHaveValue("146", { timeout: 10000 });
    await expect(collegeCodeInput).toHaveAttribute("readonly", "");

    const branchSelect = page.locator('select[name="departmentCode"]');
    await expect(branchSelect).toBeVisible({ timeout: 10000 });
    const branchValues = await branchSelect.locator("option").evaluateAll((opts) => opts.map((o) => o.value));
    for (const code of ["ECE", "CSE", "ME", "CE", "CYB", "EE"]) {
      expect(branchValues).toContain(code);
    }

    const batchSelect = page.locator('select[name="batch"]');
    const batchValues = await batchSelect.locator("option").evaluateAll((opts) => opts.map((o) => o.value));
    expect(batchValues).toEqual(["", "2k24-28", "2k25-29", "2k26-30", "2k27-31"]);

    await branchSelect.selectOption("CYB");
    await expect(page.getByTestId("branch-confirmed")).toContainText(/cyber security/i, { timeout: 8000 });
    await branchSelect.selectOption("CSE");
    await expect(page.getByTestId("branch-confirmed")).toBeVisible({ timeout: 8000 });
  });

  test("page refresh keeps sessionStorage draft but never stores password or OTP", async ({ page }) => {
    await page.goto("/signup");
    await page.locator('input[name="name"]').fill("Draft Test Student");
    await page.locator('input[name="email"]').fill("draft.student@gmail.com");
    await page.locator('select[name="departmentCode"]').selectOption("CSE");
    await page.locator('input[name="rollNo"]').fill("25CSE888");
    await page.locator('select[name="batch"]').selectOption("2k25-29");
    await page.locator('input[name="password"]').fill("Super$ecret2026");

    const rawDraft = await page.evaluate(() => sessionStorage.getItem("auth_signup_draft_v2") || "");
    expect(rawDraft).toContain("Draft Test Student");
    expect(rawDraft).not.toContain("Super$ecret2026");
    expect(rawDraft.toLowerCase()).not.toContain("password");
    expect(rawDraft.toLowerCase()).not.toContain("otp");

    await page.reload();
    await expect(page.locator('input[name="name"]')).toHaveValue("Draft Test Student");
    await expect(page.locator('input[name="email"]')).toHaveValue("draft.student@gmail.com");
    await expect(page.locator('select[name="departmentCode"]')).toHaveValue("CSE");
    await expect(page.locator('input[name="rollNo"]')).toHaveValue("25CSE888");
    await expect(page.locator('select[name="batch"]')).toHaveValue("2k25-29");
    await expect(page.locator('input[name="password"]')).toHaveValue("");
  });

  test("teacher signup shows ONLY name, email, subjects list, password (no student fields or Claim link)", async ({ page }) => {
    await page.goto("/signup");
    await page.locator('input[type="radio"][value="teacher"]').check({ force: true });

    await expect(page.locator('input[name="name"]')).toBeVisible();
    await expect(page.locator('input[name="email"]')).toBeVisible();
    await expect(page.getByText(/subjects you teach/i)).toBeVisible();
    await expect(page.locator('input[name="password"]')).toBeVisible();
    await expect(page.locator('input[name="rollNo"]')).toHaveCount(0);
    await expect(page.locator('select[name="batch"]')).toHaveCount(0);
    await expect(page.locator('select[name="departmentCode"]')).toHaveCount(0);
    await expect(page.getByRole("link", { name: /claim student account/i })).toHaveCount(0);
  });

  test("claim account uses branch dropdown & blocks claiming non-matching record without mutating real data", async ({ page }) => {
    await page.goto("/claim-account");
    const branchSelect = page.locator('select[name="branchCode"]');
    await expect(branchSelect).toBeVisible({ timeout: 10000 });
    const branchValues = await branchSelect.locator("option").evaluateAll((opts) => opts.map((o) => o.value));
    for (const code of ["ECE", "CSE", "ME", "CE", "CYB", "EE"]) {
      expect(branchValues).toContain(code);
    }

    await branchSelect.selectOption("CSE");
    await expect(page.getByTestId("claim-branch-confirmed")).toBeVisible({ timeout: 8000 });

    await page.locator('input[name="rollNo"]').fill("99NOPE999");
    await page.getByRole("button", { name: /send otp to registered email/i }).click();
    await expect(page.getByText(/no student record found/i)).toBeVisible({ timeout: 8000 });
    await expect(page.locator('input[name="rollNo"]')).toHaveValue("99NOPE999");
  });

  test("verify-otp wrong code shows error without clearing fields & login shows generic 'Wrong ID or password'", async ({ page }) => {
    await page.route("**/api/v1/auth/v2/verify-otp", async (route) => {
      await route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({ message: "Invalid OTP. 4 attempts remaining." }),
      });
    });

    await page.goto("/verify-otp");
    await page.locator('input[type="email"]').fill("otp.check@gmail.com");
    await page.locator('input[inputmode="numeric"]').fill("111111");
    await page.getByRole("button", { name: /^verify otp$/i }).click();
    await expect(page.getByText(/invalid otp/i)).toBeVisible();
    await expect(page.locator('input[type="email"]')).toHaveValue("otp.check@gmail.com");

    await page.goto("/login");
    await page.locator('input[name="email"]').fill("nobody.exists@gmail.com");
    await page.locator('input[name="password"]').fill("WrongPass999!");
    await page.getByRole("button", { name: /^login$/i }).click();
    await expect(page.getByText("Wrong ID or password")).toBeVisible({ timeout: 8000 });
  });

  test("verify-otp success shows dedicated 'sent to HOD' confirmation card without crashing", async ({ page }) => {
    await page.route("**/api/v1/auth/v2/verify-otp", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          verified: true,
          role: "student",
          branchCode: "CSE",
          message: "Email verified! Your request has been sent to your CSE HOD for approval. You can sign in once approved.",
        }),
      });
    });

    await page.goto("/verify-otp");
    await page.locator('input[type="email"]').fill("verified.check@gmail.com");
    await page.locator('input[inputmode="numeric"]').fill("123456");
    await page.getByRole("button", { name: /^verify otp$/i }).click();

    await expect(page.getByText(/email verified — sent to hod/i)).toBeVisible({ timeout: 8000 });
    await expect(page.getByText(/sent to your CSE HOD for approval/i)).toBeVisible();
    await expect(page.getByRole("link", { name: /go to sign in/i })).toBeVisible();
  });
});
