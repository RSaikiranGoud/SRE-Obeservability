import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import LiveOverview from "../features/overview/LiveOverview";

function renderLiveOverview() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <LiveOverview />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("live command centre", () => {
  it("keeps the approved operational overview and does not load demonstration data", async () => {
    renderLiveOverview();
    expect(screen.getByRole("heading", { name: "Operations command centre" })).toBeVisible();
    expect(screen.getByText("What is broken")).toBeVisible();
    expect(screen.getByText("What is the impact")).toBeVisible();
    expect(screen.getByText("What to do next")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Estate summary" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Current verified faults" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Historical review queue" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Firing alerts" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Current anomalies" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Latest investigation findings" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "RCA evidence" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Recommended next actions" })).toBeVisible();
    expect(await screen.findAllByRole("heading", { name: "Live incidents unavailable" })).toHaveLength(2);
    expect(await screen.findByRole("heading", { name: "Live alerts unavailable" })).toBeVisible();
    expect(screen.queryByText("INC-2041")).not.toBeInTheDocument();
    expect(screen.queryByText("Memory pressure on worker-03")).not.toBeInTheDocument();
    expect(screen.queryByText("Search incidents…")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Active incidents" })).not.toBeInTheDocument();
  });
});
