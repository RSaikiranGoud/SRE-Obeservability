import { liveRequest } from "../live/client";
import { requireLiveSession } from "../live/session";

export type CopilotModel = {
  id: string;
  provider: "deterministic" | "litellm" | "grok";
  model: string | null;
  available: boolean;
  label: string;
  display_name?: string;
  capability?: string;
  suitability?: string;
  restrictions?: string;
  default?: boolean;
  availability?: string;
  selectable?: boolean;
  configuration?: string | null;
};

export type CopilotCatalogue = {
  default_provider: string;
  default_model: string | null;
  models: CopilotModel[];
};

export type CopilotAnswer = {
  summary: string;
  observed_facts: string[];
  supporting_evidence: string[];
  affected_resources: string[];
  root_cause: string;
  confidence: string;
  recommended_actions: string[];
  links: string[];
  inferred?: boolean;
  status: string;
  model?: string;
  model_name?: string | null;
  provider?: string;
  investigated_at?: number;
  charts?: { id: string; name?: string; unit?: string; value?: number | null }[];
  tables?: { name: string; rows: Record<string, unknown>[] }[];
  limitations?: string[];
  jira_preview?: {
    summary: string;
    description: string;
    project: string | null;
    requires_confirmation: boolean;
  } | null;
};

export type ConversationSummary = {
  id: string;
  title: string;
  status: string;
  incident_id: string | null;
  model_id: string | null;
  updated_at: number;
};

export type Conversation = ConversationSummary & {
  messages: Array<Record<string, unknown>>;
};

export async function loadCopilotModels(): Promise<CopilotCatalogue> {
  const session = await requireLiveSession();
  return (await liveRequest("/api/v1/copilot/models", {}, session)) as CopilotCatalogue;
}

export async function loadConversations(): Promise<ConversationSummary[]> {
  const session = await requireLiveSession();
  const payload = (await liveRequest("/api/v1/copilot/conversations", {}, session)) as {
    items: ConversationSummary[];
  };
  return payload.items ?? [];
}

export async function createConversation(input: {
  title?: string;
  incident_id?: string;
  model_id?: string;
}): Promise<Conversation> {
  const session = await requireLiveSession();
  return (await liveRequest(
    "/api/v1/copilot/conversations",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    session,
  )) as Conversation;
}

export async function loadConversation(id: string): Promise<Conversation> {
  const session = await requireLiveSession();
  return (await liveRequest(`/api/v1/copilot/conversations/${id}`, {}, session)) as Conversation;
}

export async function sendCopilotMessage(
  id: string,
  input: {
    question: string;
    provider?: string;
    model?: string;
    incident_id?: string;
  },
): Promise<{ conversation: Conversation; answer: CopilotAnswer }> {
  const session = await requireLiveSession();
  return (await liveRequest(
    `/api/v1/copilot/conversations/${id}/messages`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    session,
  )) as { conversation: Conversation; answer: CopilotAnswer };
}

export async function archiveConversation(id: string): Promise<Conversation> {
  const session = await requireLiveSession();
  return (await liveRequest(
    `/api/v1/copilot/conversations/${id}/archive`,
    { method: "POST" },
    session,
  )) as Conversation;
}

export async function loadJiraStatus() {
  const session = await requireLiveSession();
  return liveRequest("/api/v1/integrations/jira", {}, session);
}

export async function testJiraConnection() {
  const session = await requireLiveSession();
  return liveRequest("/api/v1/integrations/jira/test", { method: "POST" }, session);
}

export async function previewIncidentJira(incidentId: string) {
  const session = await requireLiveSession();
  return liveRequest(
    `/api/v1/incidents/${incidentId}/jira/preview`,
    { method: "POST" },
    session,
  );
}

export async function createIncidentJira(
  incidentId: string,
  edits?: { summary?: string; description?: string },
) {
  const session = await requireLiveSession();
  return liveRequest(
    `/api/v1/incidents/${incidentId}/jira/create`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        confirm: true,
        ...(edits?.summary ? { summary: edits.summary } : {}),
        ...(edits?.description ? { description: edits.description } : {}),
      }),
    },
    session,
  );
}

export async function loadIncidentJira(incidentId: string) {
  const session = await requireLiveSession();
  return liveRequest(`/api/v1/incidents/${incidentId}/jira`, {}, session);
}
