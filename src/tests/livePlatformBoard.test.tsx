import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { LivePlatformBoard } from "../features/dashboards/LivePlatformBoard";

vi.mock("../services/boundary", () => ({
  liveServices: () => ({
    intelligence: async () => ({
      kafka: {
        configured: true,
        health: "ok",
        snapshot: {
          brokers_online: 3,
          consumers_available: 0,
          partition_count: 51,
        },
        findings: [
          {
            category: "kafka_missing_consumers",
            severity: "critical",
            summary: "Topics are present and no consumer groups are available.",
          },
        ],
      },
      postgresql: { configured: false, health: "unconfigured", findings: [] },
    }),
  }),
}));

vi.mock("../services/live/access", () => ({
  LIVE_API_ENABLED: true,
}));

function renderBoard(dashboardId: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <LivePlatformBoard dashboardId={dashboardId} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("live platform board", () => {
  it("renders genuine Kafka snapshot evidence without demonstration values", async () => {
    renderBoard("dash-9");
    expect(await screen.findByRole("heading", { name: "Kafka live snapshot" })).toBeVisible();
    expect(screen.getByText("brokers online")).toBeVisible();
    expect(screen.getByText("3")).toBeVisible();
    expect(screen.getByText("Topics are present and no consumer groups are available.")).toBeVisible();
    expect(screen.queryByText("orders-consumer")).not.toBeInTheDocument();
    expect(screen.queryByText(/Demonstration data/)).not.toBeInTheDocument();
  });

  it("keeps unconfigured PostgreSQL labelled and empty", async () => {
    renderBoard("dash-6");
    expect(
      await screen.findByText(
        "This platform integration is unconfigured. Demonstration values were not loaded.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("heading", { name: "PostgreSQL is not connected" })).toBeVisible();
    expect(screen.queryByText("pg-prod-02")).not.toBeInTheDocument();
  });
});
