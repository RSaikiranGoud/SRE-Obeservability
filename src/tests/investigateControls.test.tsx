import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { InvestigateControls } from "../components/investigation/InvestigateControls";

vi.mock("../features/auth/AuthContext", () => ({
  useAuth: () => ({
    session: { role: mockRole },
  }),
}));

vi.mock("../services/live/session", () => ({
  requireLiveSession: async () => ({ role: mockRole }),
}));

vi.mock("../services/live/client", () => ({
  liveBackendService: {
    investigationModels: async () => ({
      default_provider: "litellm",
      models: [
        { id: "deterministic", provider: "deterministic", model: null, available: true, label: "Deterministic playbooks" },
        { id: "litellm", provider: "litellm", model: "gemini/gemini-3.5-flash-lite", available: true, label: "gemini/gemini-3.5-flash-lite" },
        { id: "grok-4.7", provider: "grok", model: "grok-4.7", available: false, label: "Grok 4.7" },
      ],
    }),
    investigate: async () => {
      throw new Error("investigate should not run in this test");
    },
  },
}));

let mockRole = "Viewer";

function renderControls() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <InvestigateControls
        incidentId="3fa85f64-5717-4562-b3fc-2c963f66afa6"
        incidentStatus="open"
        hasRevision={false}
      />
    </QueryClientProvider>,
  );
}

describe("investigate controls", () => {
  it("keeps viewers read-only", () => {
    mockRole = "Viewer";
    renderControls();
    expect(screen.getByText("Viewers can read stored RCA")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Investigate" })).not.toBeInTheDocument();
  });

  it("shows investigate and model selection for operators", async () => {
    mockRole = "Operator";
    renderControls();
    expect(screen.getByRole("button", { name: "Investigate" })).toBeVisible();
    expect(await screen.findByLabelText("Investigation model")).toBeVisible();
    expect(await screen.findByDisplayValue("gemini/gemini-3.5-flash-lite")).toBeVisible();
  });

  it("shows investigate controls for administrators", async () => {
    mockRole = "Administrator";
    renderControls();
    expect(screen.getByRole("button", { name: "Investigate" })).toBeVisible();
    expect(await screen.findByLabelText("Investigation model")).toBeVisible();
  });
});
