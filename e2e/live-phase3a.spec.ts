import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const credsPath = path.join(process.env.TEMP || "", "sentinel-phase3a-ad", "credentials.json");
const live = process.env.SENTINEL_PHASE3A_E2E === "1";
const origin = process.env.SENTINEL_BASE_URL || "https://sentinel.k8s.ad.aurowise.com";

const CONFIRMED_ID = "064d858d-7292-42e6-afe4-75d9e31d0e96";
const PROBABLE_ID = "07b81568-6064-40bf-9f32-86481beeb164";
const INSUFFICIENT_ID = "f5252b73-fb56-4685-b5cb-fd0eb22f537d";
const LLM_ID = "3d4bdf56-f5c6-4f32-92c6-d2ccbbefdaf3";
const EMPTY_ID = "acdfbdf2-8ea5-4a6e-affb-4965a454514e";

type InvestigationPayload = {
  incident_id: string;
  status?: string;
  revision?: number;
  id?: string;
  created_at?: number;
  observed_at?: number;
  model_source?: string;
  rca?: {
    diagnosis_status?: string;
    most_likely_root_cause?: string;
    supporting_evidence?: unknown[];
    affected_resources?: unknown[];
  };
  diagnosis?: { source?: string };
  revisions?: Array<{ id: string; revision: number; created_at: number; status: string }>;
};

function formatBackendTimestamp(unix: number): string {
  return new Date(unix * 1000).toISOString().replace(".000Z", "Z");
}

function readCreds(): Record<string, string> {
  return JSON.parse(fs.readFileSync(credsPath, "utf8").replace(/^\uFEFF/, "")) as Record<string, string>;
}

async function signIn(page: Page, username: string, password: string) {
  await page.goto("/login?next=/overview");
  await page.getByRole("link", { name: "Sign in with SSO" }).click();
  await page.getByLabel("Username or email").fill(username);
  await page.getByRole("textbox", { name: "Password" }).fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page.getByRole("heading", { name: "Operations command centre" })).toBeVisible({
    timeout: 30000,
  });
}

async function setTheme(page: Page, theme: "dark" | "light") {
  const current = await page.locator("html").getAttribute("data-theme");
  if (current !== theme) {
    await page.getByRole("button", { name: "Toggle theme" }).click();
  }
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
}

async function csrfToken(page: Page): Promise<string> {
  const cookies = await page.context().cookies();
  const csrf = cookies.find((cookie) => cookie.name === "sentinel_csrf")?.value;
  expect(csrf).toBeTruthy();
  return csrf as string;
}

async function loadInvestigation(page: Page, incidentId: string): Promise<InvestigationPayload> {
  const response = await page.request.get(`/api/v1/incidents/${incidentId}/investigation`);
  expect(response.status()).toBe(200);
  return (await response.json()) as InvestigationPayload;
}

async function expectStoredRca(page: Page, payload: InvestigationPayload, statusLabel: string) {
  await expect(page.getByText("STORED RECORD")).toBeVisible();
  await expect(page.getByText(statusLabel, { exact: true })).toBeVisible();
  await expect(page.getByText(payload.incident_id, { exact: true }).first()).toBeVisible();
  if (payload.revision != null) {
    await expect(page.getByText(`Revision`, { exact: true })).toBeVisible();
    await expect(page.locator("dd").filter({ hasText: String(payload.revision) }).first()).toBeVisible();
  }
  if (payload.created_at != null) {
    await expect(page.getByText("Investigated", { exact: true })).toBeVisible();
    await expect(
      page.locator("dd").filter({ hasText: formatBackendTimestamp(payload.created_at) }).first(),
    ).toBeVisible();
  }
  await expect(page.getByText("INC-2041")).toHaveCount(0);
  await expect(page.getByText("SIMULATED · READ ONLY")).toHaveCount(0);
  await expect(page.getByText("Memory pressure on worker-03")).toHaveCount(0);
}

test.describe("phase 3A live stored RCA", () => {
  test.skip(!live, "Phase 3A live RCA checks run only with SENTINEL_PHASE3A_E2E=1");
  test.use({ ignoreHTTPSErrors: true, baseURL: origin });
  test.setTimeout(240000);

  test("unauthenticated investigation reads stay closed", async ({ request }) => {
    const investigation = await request.get(`/api/v1/incidents/${CONFIRMED_ID}/investigation`);
    expect(investigation.status()).toBe(401);
    const incidents = await request.get("/api/v1/incidents");
    expect(incidents.status()).toBe(401);
  });

  test("administrator reads consistent stored RCA on incident detail and Copilot", async ({ page }) => {
    const creds = readCreds();
    await signIn(page, "p3a-admin", creds["p3a-admin"]);
    const session = await page.request.get("/api/sentinel/session");
    expect(session.status()).toBe(200);
    const sessionBody = (await session.json()) as { role?: string; authenticated?: boolean };
    expect(sessionBody.role).toBe("Administrator");
    expect(JSON.stringify(sessionBody).toLowerCase()).not.toContain("token");

    await expect(page.getByText("Live incident, anomaly and stored RCA data is active.")).toBeVisible();
    await expect(page.getByRole("button", { name: "AI Mode" })).toHaveCount(0);

    const ready = await page.request.get("/api/sentinel/ready");
    expect(ready.status()).toBe(200);
    const metrics = await page.request.get("/api/v1/metrics/status");
    expect(metrics.status()).toBe(200);
    const metricsBody = (await metrics.json()) as { last_scan?: number; error?: string | null };
    expect(metricsBody.error ?? null).toBeNull();
    expect(metricsBody.last_scan).toBeGreaterThan(Date.now() / 1000 - 900);

    const confirmed = await loadInvestigation(page, CONFIRMED_ID);
    expect(confirmed.rca?.diagnosis_status).toBe("confirmed");
    expect(confirmed.diagnosis?.source ?? confirmed.model_source).toBe("deterministic");
    expect((confirmed.revisions ?? []).length).toBeGreaterThan(1);

    await page.goto(`/incidents/${CONFIRMED_ID}`);
    await expect(page.getByRole("heading", { name: "Stored investigation" })).toBeVisible();
    await expectStoredRca(page, confirmed, "Confirmed finding");
    await expect(page.getByText("Deterministic finding")).toBeVisible();
    await expect(page.getByText("Supporting evidence")).toBeVisible();
    await expect(page.getByText("Affected infrastructure")).toBeVisible();
    await expect(page.getByText("Investigation revisions")).toBeVisible();
    await expect(page.getByText("Executed actions: none")).toBeVisible();
    if (confirmed.rca?.most_likely_root_cause) {
      await expect(page.getByText(confirmed.rca.most_likely_root_cause).first()).toBeVisible();
    }
    const detailRoot = confirmed.rca?.most_likely_root_cause ?? "";
    const detailRevision = String(confirmed.revision ?? "");

    await page.goto(`/copilot?incident=${CONFIRMED_ID}`);
    await expect(page.getByRole("heading", { name: "AI Copilot", exact: true })).toBeVisible();
    await expect(page.getByText("LIVE BACKEND", { exact: true })).toBeVisible();
    await expectStoredRca(page, confirmed, "Confirmed finding");
    await expect(page.getByText("Deterministic finding")).toBeVisible();
    if (detailRoot) await expect(page.getByText(detailRoot).first()).toBeVisible();
    await expect(page.getByText(CONFIRMED_ID).first()).toBeVisible();
    expect(detailRevision).toBe(String(confirmed.revision ?? ""));

    const probable = await loadInvestigation(page, PROBABLE_ID);
    expect(probable.rca?.diagnosis_status).toBe("probable");
    await page.goto(`/incidents/${PROBABLE_ID}`);
    await expectStoredRca(page, probable, "Probable cause");
    await expect(page.getByText("LLM-generated hypothesis")).toBeVisible();
    await expect(page.getByText("ADVISORY").first()).toBeVisible();

    const insufficient = await loadInvestigation(page, INSUFFICIENT_ID);
    expect(insufficient.rca?.diagnosis_status).toBe("insufficient_evidence");
    await page.goto(`/incidents/${INSUFFICIENT_ID}`);
    await expectStoredRca(page, insufficient, "Insufficient evidence");
    await expect(page.getByText("Deterministic finding")).toBeVisible();
    await expect(page.getByText("Investigation revisions")).toBeVisible();

    const llm = await loadInvestigation(page, LLM_ID);
    expect(llm.diagnosis?.source ?? llm.model_source).toBe("model");
    await page.goto(`/copilot?incident=${LLM_ID}`);
    await expect(page.getByText("LLM-generated hypothesis")).toBeVisible();
    await expect(page.getByText("ADVISORY").first()).toBeVisible();

    const empty = await loadInvestigation(page, EMPTY_ID);
    expect(empty.status).toBe("not_investigated");
    await page.goto(`/incidents/${EMPTY_ID}`);
    await expect(page.getByText("No stored investigation")).toBeVisible();
    await expect(page.getByText("Simulated hypotheses were not loaded.")).toBeVisible();
    await page.goto(`/copilot?incident=${EMPTY_ID}`);
    await expect(page.getByText("No stored investigation")).toBeVisible();

    const csrf = await csrfToken(page);
    const investigate = await page.request.post(`/api/v1/incidents/${CONFIRMED_ID}/investigate`, {
      headers: { "X-CSRF-Token": csrf, Origin: origin },
    });
    expect(investigate.status()).toBe(503);
    expect(await investigate.json()).toEqual({ detail: "live_api_disabled" });
    const analysis = await page.request.post("/api/v1/analysis/run", {
      headers: { "X-CSRF-Token": csrf, Origin: origin },
    });
    expect(analysis.status()).toBe(503);
    expect(await analysis.json()).toEqual({ detail: "live_api_disabled" });

    for (const theme of ["dark", "light"] as const) {
      await page.goto(`/incidents/${CONFIRMED_ID}`);
      await expect(page.getByText("Confirmed finding")).toBeVisible();
      await setTheme(page, theme);
      await page.getByRole("heading", { name: "Stored investigation" }).scrollIntoViewIfNeeded();
      await page.screenshot({
        path: `test-results/phase3a-live-incident-${theme}.png`,
      });
      await page.goto(`/copilot?incident=${CONFIRMED_ID}`);
      await expect(page.getByText("Confirmed finding")).toBeVisible();
      await setTheme(page, theme);
      await page.screenshot({
        path: `test-results/phase3a-live-copilot-${theme}.png`,
      });
    }

    const storage = await page.evaluate(() => ({
      local: { ...localStorage },
      session: { ...sessionStorage },
    }));
    const blob = JSON.stringify(storage).toLowerCase();
    expect(blob).not.toContain("bearer");
    expect(blob).not.toContain("access_token");
    expect(blob).not.toContain("sentinel_session");

    const evidence = {
      frontend: "1.7.0",
      digest: "sha256:34ee645d6883b506866a2d19aac65b9a355597a5ac8999ab630a44d916212dcf",
      rollback: "sha256:ae829c63b4f695c28e9d89b12d193ec00a8331a6dacdc36eb46d2e14ece97187",
      confirmed: {
        id: CONFIRMED_ID,
        revision: confirmed.revision,
        created_at: confirmed.created_at,
        status: confirmed.rca?.diagnosis_status,
        source: confirmed.diagnosis?.source ?? confirmed.model_source,
      },
      probable: {
        id: PROBABLE_ID,
        revision: probable.revision,
        created_at: probable.created_at,
        status: probable.rca?.diagnosis_status,
        source: probable.diagnosis?.source ?? probable.model_source,
      },
      insufficient: {
        id: INSUFFICIENT_ID,
        revision: insufficient.revision,
        created_at: insufficient.created_at,
        status: insufficient.rca?.diagnosis_status,
        source: insufficient.diagnosis?.source ?? insufficient.model_source,
      },
      llm: {
        id: LLM_ID,
        revision: llm.revision,
        created_at: llm.created_at,
        status: llm.rca?.diagnosis_status,
        source: llm.diagnosis?.source ?? llm.model_source,
      },
      empty: { id: EMPTY_ID, status: empty.status },
      last_scan: metricsBody.last_scan,
    };
    fs.mkdirSync("test-results", { recursive: true });
    fs.writeFileSync("test-results/phase3a-live-evidence.json", JSON.stringify(evidence, null, 2));
  });

  for (const roleCase of [
    { username: "p3a-viewer", role: "Viewer", investigate: 403, analysis: 403 },
    { username: "p3a-operator", role: "Operator", investigate: 503, analysis: 403 },
  ] as const) {
    test(`${roleCase.role} can read stored RCA and writes stay blocked`, async ({ page }) => {
      const creds = readCreds();
      await signIn(page, roleCase.username, creds[roleCase.username]);
      const session = await page.request.get("/api/sentinel/session");
      expect(session.status()).toBe(200);
      expect(((await session.json()) as { role?: string }).role).toBe(roleCase.role);

      const investigation = await page.request.get(`/api/v1/incidents/${CONFIRMED_ID}/investigation`);
      expect(investigation.status()).toBe(200);
      await page.goto(`/incidents/${CONFIRMED_ID}`);
      await expect(page.getByText("Confirmed finding")).toBeVisible();
      await expect(page.getByText(CONFIRMED_ID).first()).toBeVisible();
      await page.goto(`/copilot?incident=${CONFIRMED_ID}`);
      await expect(page.getByText("Confirmed finding")).toBeVisible();
      await expect(page.getByText("INC-2041")).toHaveCount(0);

      const csrf = await csrfToken(page);
      const investigate = await page.request.post(`/api/v1/incidents/${CONFIRMED_ID}/investigate`, {
        headers: { "X-CSRF-Token": csrf, Origin: origin },
      });
      expect(investigate.status()).toBe(roleCase.investigate);
      const analysis = await page.request.post("/api/v1/analysis/run", {
        headers: { "X-CSRF-Token": csrf, Origin: origin },
      });
      expect(analysis.status()).toBe(roleCase.analysis);
    });
  }
});
