import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { InvestigateControls } from "../components/investigation/InvestigateControls";

vi.mock("../features/auth/AuthContext", () => ({
  useAuth: () => ({
    session: { role: mockRole },
  }),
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

  it("shows investigate and model selection for operators", () => {
    mockRole = "Operator";
    renderControls();
    expect(screen.getByRole("button", { name: "Investigate" })).toBeVisible();
    expect(screen.getByLabelText("Investigation model")).toBeVisible();
  });
});
