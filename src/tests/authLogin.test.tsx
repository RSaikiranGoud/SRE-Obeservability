import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import Login from "../features/auth/Login";
import { safeNextPath } from "../services/auth/session";

describe("login and SSO", () => {
  it("rejects open redirects and keeps internal paths", () => {
    expect(safeNextPath("/incidents")).toBe("/incidents");
    expect(safeNextPath("https://evil.example")).toBe("/overview");
    expect(safeNextPath("//evil.example")).toBe("/overview");
  });

  it("renders email sign-in and SSO without password fields", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            configured: true,
            providerName: "Lab SSO",
            loginPath: "/oauth2/start",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );
    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeVisible();
    expect(screen.getByLabelText("Work email")).toBeVisible();
    expect(screen.getByRole("button", { name: "Continue with email" })).toBeDisabled();
    expect(await screen.findByRole("link", { name: "Sign in with SSO" })).toHaveAttribute(
      "href",
      "/oauth2/start?next=%2Foverview",
    );
    await userEvent.type(screen.getByLabelText("Work email"), "alex.morgan@aurowise.com");
    expect(screen.getByRole("button", { name: "Continue with email" })).toBeEnabled();
    expect(screen.queryByText("Sign in required")).not.toBeInTheDocument();
    expect(screen.queryByText("Session expired")).not.toBeInTheDocument();
    expect(await screen.findByText("Lab SSO")).toBeVisible();
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
    expect(screen.queryByText("Demonstration")).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("keeps the demonstration console labelled when SSO is not configured", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("not found", { status: 404 })),
    );
    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Demonstration")).toBeVisible();
    expect(screen.getByRole("link", { name: "Continue to the demonstration console" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Continue with email" })).toBeDisabled();
    vi.unstubAllGlobals();
  });

  it("shows a compact session expiry notice only when the session is missing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            configured: true,
            providerName: "Lab SSO",
            loginPath: "/oauth2/start",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );
    render(
      <MemoryRouter initialEntries={["/login?error=unauthenticated"]}>
        <Login />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("Session expired");
    expect(screen.queryByRole("heading", { name: "Sign in required" })).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});
