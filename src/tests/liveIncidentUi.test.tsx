import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import LiveIncidents from "../features/incidents/LiveIncidents";
import LiveAnomalies from "../features/copilot/LiveAnomalies";
import LiveCopilot from "../features/copilot/LiveCopilot";

function renderLive(path: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/incidents" element={<LiveIncidents />} />
          <Route path="/incidents/:id" element={<LiveIncidents />} />
          <Route path="/anomalies" element={<LiveAnomalies />} />
          <Route path="/copilot" element={<LiveCopilot />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("live incident surfaces", () => {
  it("shows an unavailable state and does not render demonstration incidents", () => {
    renderLive("/incidents");
    expect(screen.getByRole("heading", { name: "Live incidents unavailable" })).toBeVisible();
    expect(screen.queryByText("INC-2041")).not.toBeInTheDocument();
    expect(screen.queryByText("Memory pressure on worker-03")).not.toBeInTheDocument();
  });

  it("shows an unavailable anomaly state without demonstration anomalies", () => {
    renderLive("/anomalies");
    expect(screen.getByRole("heading", { name: "Live anomalies unavailable" })).toBeVisible();
    expect(screen.queryByText("worker-03")).not.toBeInTheDocument();
  });

  it("shows an unavailable Copilot investigation state without simulated RCA", () => {
    renderLive("/copilot");
    expect(
      screen.getByRole("heading", { name: "Live investigations unavailable" }),
    ).toBeVisible();
    expect(screen.queryByText("INC-2041")).not.toBeInTheDocument();
    expect(screen.queryByText("Root cause hypotheses")).not.toBeInTheDocument();
  });

  it("rejects a demonstration incident identifier on the live Copilot path", () => {
    renderLive("/copilot?incident=INC-2041");
    expect(
      screen.getByRole("heading", { name: "Live investigations unavailable" }),
    ).toBeVisible();
    expect(screen.queryByText("Loading stored investigation")).not.toBeInTheDocument();
    expect(screen.queryByText("Root cause hypotheses")).not.toBeInTheDocument();
  });
});
