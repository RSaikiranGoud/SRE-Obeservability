import { LiveApiError } from "../backend/errors";
import { liveSessionSchema } from "../backend/schemas";
import {
  currentLiveSession,
  evaluateLiveAccess,
  LIVE_API_ENABLED,
  type LiveSession,
} from "./access";

type Fetcher = typeof fetch;

export async function probeLiveSession(
  fetcher: Fetcher = fetch,
  liveApiEnabled = LIVE_API_ENABLED,
): Promise<LiveSession> {
  if (!liveApiEnabled) return currentLiveSession();
  const response = await fetcher("/api/sentinel/session", {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });
  const text = await response.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      throw new LiveApiError(
        "invalid_json",
        "Live session probe returned a non-JSON response.",
        response.status,
      );
    }
  }
  if (response.status === 401)
    throw new LiveApiError("unauthenticated", "Live API access denied: unauthenticated.", 401);
  if (response.status === 403)
    throw new LiveApiError("unauthorised", "Live API access denied: unauthorised.", 403);
  if (!response.ok) {
    throw new LiveApiError(
      "live_api_unavailable",
      `Live session probe failed with ${response.status}.`,
      response.status,
    );
  }
  const parsed = liveSessionSchema.safeParse(body);
  if (!parsed.success) {
    throw new LiveApiError(
      "invalid_session",
      "Live session payload failed validation.",
      response.status,
    );
  }
  return {
    authenticated: parsed.data.authenticated,
    authorised: parsed.data.authorised,
    role: parsed.data.role,
    source: "gateway",
  };
}

export async function requireLiveSession(
  fetcher: Fetcher = fetch,
  liveApiEnabled = LIVE_API_ENABLED,
): Promise<LiveSession> {
  const session = await probeLiveSession(fetcher, liveApiEnabled);
  const access = evaluateLiveAccess(session, liveApiEnabled);
  if (!access.allowed) {
    throw new LiveApiError(
      access.reason,
      `Live API access denied: ${access.reason}.`,
    );
  }
  return session;
}
