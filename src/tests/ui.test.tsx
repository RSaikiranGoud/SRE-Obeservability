import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  Button,
  DataTable,
  ErrorState,
  FilterBar,
  Modal,
  SearchInput,
  SeverityBadge,
  StaleBanner,
} from "../components/ui";
describe("accessible UI primitives", () => {
  it("supports labelled search and keyboard action", async () => {
    const change = vi.fn();
    render(
      <SearchInput value="" onChange={change} placeholder="Find telemetry" />,
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: "Find telemetry" }),
      "m",
    );
    expect(change).toHaveBeenCalledWith("m");
  });
  it("exposes a named modal and closes from its control", async () => {
    const close = vi.fn();
    render(
      <Modal open onClose={close} title="Review proposal">
        <Button>Apply proposal</Button>
      </Modal>,
    );
    expect(
      screen.getByRole("dialog", { name: "Review proposal" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Close dialog" }));
    expect(close).toHaveBeenCalled();
  });
  it("maps severity labels onto shared badges", () => {
    render(
      <>
        <SeverityBadge severity="Critical" />
        <SeverityBadge severity="P3" />
      </>,
    );
    expect(screen.getByText("Critical")).toHaveClass("badge", "red");
    expect(screen.getByText("P3")).toHaveClass("badge", "blue");
  });
  it("exposes labelled filters, tables and async states", () => {
    render(
      <>
        <FilterBar label="Alert filters">
          <SearchInput value="" onChange={() => undefined} placeholder="Search alerts…" />
        </FilterBar>
        <DataTable>
          <thead>
            <tr>
              <th>Severity</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Critical</td>
            </tr>
          </tbody>
        </DataTable>
        <ErrorState description="Query failed." />
        <StaleBanner>Snapshot is stale.</StaleBanner>
      </>,
    );
    expect(screen.getByRole("group", { name: "Alert filters" })).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Query failed.");
    expect(screen.getByText("Snapshot is stale.")).toHaveClass("stale-banner");
  });
});
