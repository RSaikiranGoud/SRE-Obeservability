import { test, expect } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";

let sso: ChildProcess | undefined;

async function signIn(page: import("@playwright/test").Page, identity: string) {
  await page.getByRole("link", { name: "Sign in with SSO" }).click();
  await page.getByRole("link", { name: identity }).click();
}

test.describe("login and SSO", () => {
  test.beforeAll(async () => {
    const python = path.resolve("backend/.venv/Scripts/python.exe");
    sso = spawn(python, ["gateway/tests/run_local_sso.py"], {
      cwd: path.resolve("."),
      stdio: "ignore",
    });
    await expect
      .poll(async () => {
        try {
          const gateway = await fetch("http://127.0.0.1:8081/healthz");
          const idp = await fetch("http://127.0.0.1:8765/.well-known/openid-configuration");
          return gateway.ok && idp.ok;
        } catch {
          return false;
        }
      })
      .toBe(true);
  });

  test.afterAll(() => {
    if (sso?.pid && process.platform === "win32") {
      spawn("taskkill", ["/pid", String(sso.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      sso?.kill();
    }
  });

  test("renders login in dark and light themes", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    await expect(page.getByLabel("Work email")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue with email" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign in with SSO" })).toBeVisible();
    await expect(page.getByText("Mock OIDC")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Sign in required" })).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.screenshot({ path: "test-results/login-dark.png", fullPage: true });
    await page.getByRole("button", { name: "Toggle theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.screenshot({ path: "test-results/login-light.png", fullPage: true });
  });

  test("captures login screenshots at desktop and mobile sizes in both themes", async ({ page }) => {
    const viewports = [
      { width: 1920, height: 1080 },
      { width: 1440, height: 1000 },
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
    ];
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await page.screenshot({
        path: `test-results/login-${viewport.width}x${viewport.height}-dark.png`,
        fullPage: true,
      });
    }
    await page.getByRole("button", { name: "Toggle theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      await page.screenshot({
        path: `test-results/login-${viewport.width}x${viewport.height}-light.png`,
        fullPage: true,
      });
    }
  });

  test("signs in with email through the identity provider", async ({ page }) => {
    await page.goto("/login?next=/overview");
    await page.getByLabel("Work email").fill("alex.morgan@aurowise.com");
    await page.getByRole("button", { name: "Continue with email" }).click();
    await expect(page.getByRole("heading", { name: "Operations command centre" })).toBeVisible();
    await page.getByRole("button", { name: "User profile" }).click();
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  });

  test("protects routes, restores the requested page, and signs out", async ({ page }) => {
    await page.goto("/incidents");
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    await signIn(page, "Continue as Operator");
    await expect(page.getByRole("heading", { name: "Active incidents" })).toBeVisible();
    await page.getByRole("button", { name: "User profile" }).click();
    await expect(page.getByText("Operator · Authenticated")).toBeVisible();
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.goto("/overview");
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  });

  test("rejects an expired session and an unmapped identity", async ({ page }) => {
    await page.goto("/login");
    await signIn(page, "Continue as Operator");
    await expect(page.getByRole("heading", { name: "Operations command centre" })).toBeVisible();
    await page.context().clearCookies();
    await page.goto("/overview");
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    await expect(page.getByText("Session expired")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Sign in required" })).toHaveCount(0);
    await signIn(page, "Continue as unmapped identity");
    await expect(page.getByText("Access denied")).toBeVisible();
  });
});
