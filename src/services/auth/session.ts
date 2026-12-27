import { authConfigSchema, liveSessionSchema } from "../backend/schemas";

export type AuthConfig = {
  configured: boolean;
  providerName: string;
  loginPath: string;
};

export type LiveCapabilities = {
  telemetry_query: boolean;
  alertmanager_query: boolean;
  inventory_query: boolean;
  loki_query: boolean;
  live_investigate: boolean;
  analysis_run: boolean;
};

export type AuthSession = {
  authenticated: boolean;
  authorised: boolean;
  role: string | null;
  subject?: string;
  name?: string;
  capabilities?: LiveCapabilities;
};

export function safeNextPath(value: string | null | undefined): string {
  if (!value) return "/overview";
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\") || value.includes("://"))
    return "/overview";
  if (value.startsWith("/login") || value.startsWith("/oauth2")) return "/overview";
  return value;
}

export async function loadAuthConfig(fetcher: typeof fetch = fetch): Promise<AuthConfig | null> {
  try {
    const response = await fetcher("/api/sentinel/auth-config", {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!response.ok) return null;
    const parsed = authConfigSchema.safeParse(await response.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function loadAuthSession(
  fetcher: typeof fetch = fetch,
): Promise<{ status: "ok" | "unauthenticated" | "unauthorised" | "unavailable"; session?: AuthSession }> {
  try {
    const response = await fetcher("/api/sentinel/session", {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (response.status === 401) return { status: "unauthenticated" };
    if (response.status === 403) return { status: "unauthorised" };
    if (!response.ok) return { status: "unavailable" };
    const parsed = liveSessionSchema.safeParse(await response.json());
    if (!parsed.success) return { status: "unavailable" };
    return { status: "ok", session: parsed.data };
  } catch {
    return { status: "unavailable" };
  }
}
