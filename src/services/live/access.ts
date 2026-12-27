export const LIVE_API_ENABLED = import.meta.env.VITE_LIVE_API_ENABLED === "true";

export const LIVE_API_AUTHORISED_ROLES = [
  "Viewer",
  "Operator",
  "Administrator",
] as const;

export type LiveSession = {
  authenticated: boolean;
  authorised: boolean;
  role: string | null;
  source: "none" | "demo-administration" | "gateway";
};

export type LiveAccessDecision =
  | { allowed: true }
  | {
      allowed: false;
      reason:
        | "live_api_disabled"
        | "unauthenticated"
        | "unauthorised"
        | "demo_identity_not_sufficient";
    };

export function currentLiveSession(): LiveSession {
  // Administration users are local demonstration records. They are not a
  // server-enforced session and cannot authorise live backend access.
  return {
    authenticated: false,
    authorised: false,
    role: null,
    source: "none",
  };
}

export function evaluateLiveAccess(
  session: LiveSession = currentLiveSession(),
  liveApiEnabled = LIVE_API_ENABLED,
): LiveAccessDecision {
  if (!liveApiEnabled) return { allowed: false, reason: "live_api_disabled" };
  if (session.source === "demo-administration")
    return { allowed: false, reason: "demo_identity_not_sufficient" };
  if (!session.authenticated) return { allowed: false, reason: "unauthenticated" };
  if (
    !session.authorised ||
    !session.role ||
    !LIVE_API_AUTHORISED_ROLES.includes(
      session.role as (typeof LIVE_API_AUTHORISED_ROLES)[number],
    )
  )
    return { allowed: false, reason: "unauthorised" };
  return { allowed: true };
}
