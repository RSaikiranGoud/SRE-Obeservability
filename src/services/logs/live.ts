import { liveBackendService } from "../live/client";
import { requireLiveSession } from "../live/session";

export type LiveLogEvidence = {
  status: string;
  excerpt: string;
  errorCount: number;
  warningCount: number;
  untrusted: boolean;
};

export function mapLiveLogs(payload: unknown): LiveLogEvidence {
  const body = payload as {
    status?: string;
    excerpt?: string;
    untrusted?: boolean;
    signals?: { error_count?: number; warning_count?: number };
  };
  if (!body || (body.status !== "collected" && body.status !== "empty")) {
    throw new Error("Live logs returned an unexpected result.");
  }
  return {
    status: body.status,
    excerpt: body.excerpt || "",
    errorCount: body.signals?.error_count ?? 0,
    warningCount: body.signals?.warning_count ?? 0,
    untrusted: body.untrusted === true,
  };
}

export async function loadLiveLogs(incidentId: string) {
  const session = await requireLiveSession();
  return mapLiveLogs(await liveBackendService.logs(incidentId, session));
}
