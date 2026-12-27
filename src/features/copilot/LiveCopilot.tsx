import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Badge,
  Button,
  DataTable,
  Empty,
  ErrorState,
  LoadingState,
  Panel,
  Select,
} from "../../components/ui";
import { LiveApiError } from "../../services/backend/errors";
import { loadLiveIncidents } from "../../services/incidents/live";
import { LIVE_API_ENABLED } from "../../services/live/access";
import {
  archiveConversation,
  createConversation,
  loadConversation,
  loadConversations,
  loadCopilotModels,
  sendCopilotMessage,
  type CopilotAnswer,
  type CopilotModel,
} from "../../services/copilot/live";
import { download } from "../../utils/export";

const QUESTIONS = [
  "Summarise the current Kubernetes estate health.",
  "Which pods have restarted recently?",
  "Show active incidents and anomalies.",
  "Explain an existing incident using stored evidence.",
  "What should I investigate next?",
  "Prepare a Jira ticket from an evidence-backed incident.",
];

function statusTone(status: string) {
  if (status === "LIVE AI") return "green";
  if (status === "DETERMINISTIC") return "blue";
  if (status === "MODEL UNAVAILABLE" || status === "NOT CONFIGURED") return "amber";
  return "purple";
}

function modelLabel(model: CopilotModel) {
  return model.display_name || model.label;
}

export default function LiveCopilot() {
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const selectedIncident = params.get("incident") ?? "";
  const selectedConversation = params.get("conversation") ?? "";
  const [question, setQuestion] = useState("");
  const [selectedModel, setSelectedModel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const modelsQuery = useQuery({
    queryKey: ["copilot-models"],
    queryFn: loadCopilotModels,
    retry: false,
  });
  const conversationsQuery = useQuery({
    queryKey: ["copilot-conversations"],
    queryFn: loadConversations,
    retry: false,
  });
  const conversationQuery = useQuery({
    queryKey: ["copilot-conversation", selectedConversation],
    queryFn: () => loadConversation(selectedConversation),
    enabled: Boolean(selectedConversation),
    retry: false,
  });
  const incidentsQuery = useQuery({
    queryKey: ["live-incidents", "open"],
    queryFn: () => loadLiveIncidents("open"),
    retry: false,
  });
  const models = modelsQuery.data?.models ?? [];
  const selectableModels = models.filter((item) => item.selectable !== false && item.available);
  const grok = models.find((item) => item.provider === "grok");
  const chosen =
    selectableModels.find((item) => modelLabel(item) === selectedModel) ??
    selectableModels.find((item) => item.default) ??
    selectableModels[0];
  const messages = conversationQuery.data?.messages ?? [];
  const latestAnswer = useMemo(() => {
    const assistant = [...messages].reverse().find((item) => item.role === "assistant");
    return assistant as CopilotAnswer | undefined;
  }, [messages]);

  if (!LIVE_API_ENABLED) {
    return (
      <ErrorState
        title="Live Copilot unavailable"
        description="Live API access is disabled. Simulated Copilot answers are not shown in live mode."
      />
    );
  }
  if (modelsQuery.isLoading || conversationsQuery.isLoading) {
    return <LoadingState label="Loading live Copilot" />;
  }
  if (modelsQuery.isError) {
    return (
      <ErrorState
        title="AI provider unavailable"
        description="The live model catalogue could not be loaded. Simulated answers were not shown."
      />
    );
  }

  async function ensureConversation() {
    if (selectedConversation) return selectedConversation;
    const created = await createConversation({
      title: "New conversation",
      incident_id: selectedIncident || undefined,
      model_id: chosen?.id,
    });
    setParams({
      ...(selectedIncident ? { incident: selectedIncident } : {}),
      conversation: created.id,
    });
    await queryClient.invalidateQueries({ queryKey: ["copilot-conversations"] });
    return created.id;
  }

  async function ask(text: string) {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      if (!chosen?.available) {
        setError("The selected model is unavailable. Another model was not substituted.");
        return;
      }
      const conversationId = await ensureConversation();
      await sendCopilotMessage(conversationId, {
        question: text.trim(),
        provider: chosen.provider,
        model: chosen.model ?? undefined,
        incident_id: selectedIncident || undefined,
      });
      setQuestion("");
      await queryClient.invalidateQueries({ queryKey: ["copilot-conversation", conversationId] });
      await queryClient.invalidateQueries({ queryKey: ["copilot-conversations"] });
    } catch (caught) {
      setError(
        caught instanceof LiveApiError
          ? caught.message
          : "The live Copilot request failed. Simulated answers were not loaded.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="copilot-layout live-copilot">
      <Panel className="conversation-history" title="Conversations">
        <Button
          variant="default"
          onClick={() => {
            setParams(selectedIncident ? { incident: selectedIncident } : {});
            setQuestion("");
          }}
        >
          New conversation
        </Button>
        {(conversationsQuery.data ?? []).map((item) => (
          <button
            key={item.id}
            className="conversation-item"
            onClick={() =>
              setParams({
                conversation: item.id,
                ...(item.incident_id ? { incident: item.incident_id } : {}),
              })
            }
          >
            <span>{item.title}</span>
          </button>
        ))}
        {!conversationsQuery.data?.length && (
          <Empty
            title="No conversations"
            description="Start a conversation to ask a grounded infrastructure question."
          />
        )}
        <div className="divider" />
        <Select
          label="Incident context"
          value={selectedIncident}
          onChange={(value) =>
            setParams({
              ...(selectedConversation ? { conversation: selectedConversation } : {}),
              ...(value ? { incident: value } : {}),
            })
          }
          options={["", ...(incidentsQuery.data ?? []).map((item) => item.id)]}
        />
      </Panel>
      <div className="conversation-workspace">
        <Panel
          title="AI Copilot"
          subtitle="Answers use live evidence. Infrastructure access is read only."
          action={
            <div className="toolbar">
              <Badge tone="green">READ ONLY</Badge>
              {latestAnswer?.status && (
                <Badge tone={statusTone(latestAnswer.status)}>{latestAnswer.status}</Badge>
              )}
            </div>
          }
        >
          <div className="copilot-model-row">
            <Select
              label="AI model"
              value={chosen ? modelLabel(chosen) : ""}
              onChange={setSelectedModel}
              options={selectableModels.map(modelLabel)}
            />
            {chosen && (
              <Badge tone={chosen.available ? "green" : "amber"}>
                {chosen.available ? "AVAILABLE" : "UNAVAILABLE"}
              </Badge>
            )}
          </div>
          {chosen && (
            <p className="fine-print">
              {chosen.provider} · {chosen.available ? "available" : chosen.availability || "unavailable"}
              {chosen.capability ? ` · ${chosen.capability}` : ""}
              {chosen.default ? " · default" : ""}
              {chosen.restrictions ? ` · ${chosen.restrictions}` : ""}
            </p>
          )}
          {grok && (grok.selectable === false || !grok.available) && (
            <p role="status" className="fine-print">
              {grok.configuration ||
                "Grok 4.7 is not configured for server-side use. It is not selectable."}
            </p>
          )}
          <div className="suggested-questions live-suggested-questions">
            {QUESTIONS.map((item) => (
              <button key={item} type="button" onClick={() => void ask(item)}>
                {item}
              </button>
            ))}
          </div>
          <div className="copilot-composer">
            <label>
              Ask a question
              <textarea
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                rows={3}
              />
            </label>
            <div className="toolbar">
              <Button variant="default" disabled={busy || !question.trim()} onClick={() => void ask(question)}>
                {busy ? "Collecting evidence" : "Send"}
              </Button>
              <Button
                disabled={!question && !busy}
                onClick={() => {
                  setQuestion("");
                  setError("");
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
          {busy && <p role="status">Collecting evidence and requesting the selected model.</p>}
          {error && <p role="alert">{error}</p>}
        </Panel>
        {messages.map((item, index) => (
          <Panel
            key={`${item.role}-${index}`}
            title={item.role === "user" ? "Question" : "Answer"}
          >
            {item.role === "user" ? (
              <p>{String(item.question ?? "")}</p>
            ) : (
              <AnswerView answer={item as unknown as CopilotAnswer} />
            )}
          </Panel>
        ))}
        {selectedConversation && (
          <div className="toolbar">
            <Button
              onClick={() =>
                download(
                  "sentinel-conversation.json",
                  JSON.stringify(conversationQuery.data ?? {}, null, 2),
                )
              }
            >
              Export conversation
            </Button>
            <Button
              onClick={() => {
                void archiveConversation(selectedConversation).then(() => {
                  setParams({});
                  return queryClient.invalidateQueries({ queryKey: ["copilot-conversations"] });
                });
              }}
            >
              Archive conversation
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function AnswerView({ answer }: { answer: CopilotAnswer }) {
  return (
    <div>
      <p>
        <Badge tone={statusTone(answer.status)}>{answer.status}</Badge>{" "}
        <strong>{answer.summary}</strong>
      </p>
      <p className="fine-print">
        Model {answer.model || answer.model_name || "unavailable"}
        {answer.investigated_at
          ? ` · ${new Date(answer.investigated_at * 1000).toISOString()}`
          : ""}
        {answer.confidence ? ` · ${answer.confidence}` : ""}
      </p>
      <h3>Observed facts</h3>
      <ul>
        {(answer.observed_facts ?? []).map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <h3>Root cause</h3>
      <p>{answer.root_cause}</p>
      {answer.inferred && <p className="fine-print">This conclusion includes inferred analysis.</p>}
      <h3>Recommended next actions</h3>
      <ul>
        {(answer.recommended_actions ?? []).map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      {(answer.limitations ?? []).length > 0 && (
        <>
          <h3>Limitations</h3>
          <ul>
            {answer.limitations?.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </>
      )}
      {(answer.tables ?? []).map((table) => (
        <DataTable key={table.name}>
          <thead>
            <tr>
              {Object.keys(table.rows[0] ?? { value: "" }).map((key) => (
                <th key={key}>{key}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, index) => (
              <tr key={`${table.name}-${index}`}>
                {Object.values(row).map((value, cell) => (
                  <td key={`${table.name}-${index}-${cell}`}>{String(value ?? "")}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </DataTable>
      ))}
      {answer.jira_preview && (
        <Panel title="Jira ticket preview">
          <p>{answer.jira_preview.summary}</p>
          <pre className="jira-preview-text">{answer.jira_preview.description}</pre>
          <p className="fine-print">Review and confirm on the incident page before a ticket is created.</p>
        </Panel>
      )}
      <p>
        {(answer.links ?? []).map((link) => (
          <Link key={link} to={link}>
            {link}{" "}
          </Link>
        ))}
      </p>
    </div>
  );
}

export function LiveSavedInvestigations() {
  const conversations = useQuery({
    queryKey: ["copilot-conversations"],
    queryFn: loadConversations,
    retry: false,
  });
  if (conversations.isLoading) return <LoadingState label="Loading conversations" />;
  if (conversations.isError) {
    return (
      <ErrorState
        title="Conversation history unavailable"
        description="Live conversation history could not be loaded. Simulated investigations were not shown."
      />
    );
  }
  return (
    <Panel title="Saved investigations">
      {(conversations.data ?? []).length ? (
        <ul>
          {conversations.data?.map((item) => (
            <li key={item.id}>
              <Link to={`/copilot?conversation=${item.id}`}>{item.title}</Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty
          title="No live conversations"
          description="Ask Copilot a question to persist a conversation."
        />
      )}
    </Panel>
  );
}
