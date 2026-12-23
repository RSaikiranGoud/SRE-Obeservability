import { z } from "zod";
import type { Dashboard } from "../../types";
import { importSchema } from "./Catalogue";

const draftSchema = importSchema.extend({
  title: z.string(),
});

function key(routeId: string) {
  return `sentinel-studio-draft:${routeId}`;
}

export function readStudioDraft(routeId: string): Dashboard | undefined {
  try {
    const raw = sessionStorage.getItem(key(routeId));
    if (!raw) return;
    const parsed = draftSchema.safeParse(JSON.parse(raw));
    return parsed.success ? (parsed.data as Dashboard) : undefined;
  } catch {
    return;
  }
}

export function writeStudioDraft(routeId: string, draft: Dashboard) {
  const parsed = draftSchema.safeParse(draft);
  if (!parsed.success) return;
  sessionStorage.setItem(key(routeId), JSON.stringify(parsed.data));
}

export function clearStudioDraft(routeId: string) {
  sessionStorage.removeItem(key(routeId));
}
