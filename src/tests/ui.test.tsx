import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Button, Modal, SearchInput } from "../components/ui";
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
});
