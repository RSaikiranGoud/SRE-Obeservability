import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Moon, Sun } from "lucide-react";
import { Button, ErrorState, LoadingState } from "../../components/ui";
import { useStore } from "../../stores/useStore";
import { loadAuthConfig, safeNextPath } from "../../services/auth/session";

const errorCopy: Record<string, { title: string; description: string }> = {
  unauthenticated: {
    title: "Sign in required",
    description: "Your session is missing or has expired. Sign in to continue.",
  },
  unauthorised: {
    title: "Access denied",
    description: "This identity is authenticated but has no Sentinel Viewer, Operator or Administrator role.",
  },
  failed: {
    title: "Authentication failed",
    description: "The identity provider could not complete sign-in. Try again.",
  },
  unavailable: {
    title: "Identity provider unavailable",
    description: "Sentinel could not reach the configured identity provider.",
  },
};

function isWorkEmail(value: string): boolean {
  const email = value.trim();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export default function Login() {
  const store = useStore();
  const [params] = useSearchParams();
  const [providerName, setProviderName] = useState("Identity provider");
  const [loginPath, setLoginPath] = useState("/oauth2/start");
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [email, setEmail] = useState("");
  const next = safeNextPath(params.get("next"));
  const error = params.get("error");
  const emailReady = isWorkEmail(email);

  useEffect(() => {
    document.documentElement.dataset.theme = store.theme;
    document.title = "Sign in · Aurowise Sentinel";
    return () => {
      document.title = "Aurowise Sentinel | Observability Cloud";
    };
  }, [store.theme]);

  useEffect(() => {
    loadAuthConfig().then((config) => {
      setConfigured(Boolean(config?.configured));
      if (config?.providerName) setProviderName(config.providerName);
      if (config?.loginPath) setLoginPath(config.loginPath);
    });
  }, []);

  const ssoHref = `${loginPath}?next=${encodeURIComponent(next)}`;
  const emailHref = `${ssoHref}&login_hint=${encodeURIComponent(email.trim())}`;

  function startEmailSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (configured && emailReady) window.location.assign(emailHref);
  }

  return (
    <div className="login-page">
      <a className="skip-link" href="#main">
        Skip to sign-in
      </a>
      <header className="login-top">
        <div className="login-brand">
          <span className="login-mark" aria-hidden="true">
            S
          </span>
          <div>
            <strong>AUROWISE SENTINEL</strong>
            <small>Observability Cloud</small>
          </div>
        </div>
        <Button
          variant="ghost"
          aria-label="Toggle theme"
          onClick={() => store.set({ theme: store.theme === "light" ? "dark" : "light" })}
        >
          {store.theme === "light" ? <Moon size={17} /> : <Sun size={17} />}
        </Button>
      </header>
      <main className="login-card" id="main">
        <p className="eyebrow">Enterprise sign-in</p>
        <h1>Sign in to Sentinel</h1>
        <p className="login-lead">
          Sign in with your work email or organisation SSO. Sentinel does not collect or store passwords.
        </p>
        {configured === null ? (
          <LoadingState label="Checking identity provider" />
        ) : error && errorCopy[error] ? (
          <ErrorState title={errorCopy[error].title} description={errorCopy[error].description} />
        ) : null}
        {configured === false && (
          <ErrorState
            title="Identity provider unavailable"
            description="SSO is not configured in this environment. The demonstration console remains available."
          />
        )}
        <p className="login-provider">
          Identity provider: <strong>{providerName}</strong>
        </p>
        <form className="login-email" onSubmit={startEmailSignIn}>
          <label>
            Email
            <input
              type="email"
              name="email"
              autoComplete="username"
              inputMode="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={!configured}
              required
            />
          </label>
          <Button type="submit" variant="default" disabled={!configured || !emailReady}>
            Sign in with email
          </Button>
        </form>
        <p className="login-divider">or</p>
        {configured ? (
          <a className="btn btn-secondary login-sso" href={ssoHref}>
            Sign in with SSO
          </a>
        ) : (
          <span className="btn btn-secondary login-sso" aria-disabled="true">
            Sign in with SSO
          </span>
        )}
        <p className="fine-print">
          Multi-factor authentication and existing SSO sessions are handled by the identity provider.
        </p>
        {configured !== true && (
          <p className="login-demo">
            <span className="badge purple">Demonstration</span>{" "}
            <Link to="/overview">Continue to the demonstration console</Link>
          </p>
        )}
      </main>
    </div>
  );
}
