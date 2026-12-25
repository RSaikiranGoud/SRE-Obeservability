import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { Setup } from "../features/setup/Setup";

describe("first-time setup", () => {
  it("walks through workspace setup without collecting credentials", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Setup />
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { name: "First-time setup" })).toBeVisible();
    expect(screen.getByLabelText("Workspace name")).toBeVisible();
    expect(screen.queryByLabelText(/password|token|dsn/i)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByLabelText("Environment name")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByText(/Tenant isolation is not claimed/)).toBeVisible();
  });
});
