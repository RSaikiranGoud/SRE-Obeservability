import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, Fingerprint, Moon, Sun } from "lucide-react";
import { Button, LoadingState } from "../../components/ui";
import { useStore } from "../../stores/useStore";
import { loadAuthConfig, safeNextPath } from "../../services/auth/session";
import { LoginVisual } from "./LoginVisual";
import "../../styles/login.css";

const noticeCopy: Record<string, { title: string; description: string; tone: "amber" | "red" }> = {
  unauthenticated: {
    title: "Session expired",
    description: "Sign in again to continue to your workspace.",
    tone: "amber",
  },
  unauthorised: {
    title: "Access denied",
    description: "This identity is authenticated but has no Sentinel Viewer, Operator or Administrator role.",
    tone: "red",
  },
  failed: {
    title: "Authentication failed",
    description: "The identity provider could not complete sign-in. Try again.",
    tone: "red",
  },
  unavailable: {
    title: "Identity provider unavailable",
    description: "Sentinel could not reach the configured identity provider.",
    tone: "red",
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
  const [submitting, setSubmitting] = useState(false);
  const next = safeNextPath(params.get("next"));
  const error = params.get("error");
  const emailReady = isWorkEmail(email);
  const notice = error ? noticeCopy[error] : undefined;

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
  const canSubmit = Boolean(configured) && emailReady && !submitting;

  function startEmailSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    window.location.assign(emailHref);
  }

  return (
    <div className="login-page">
      <a className="skip-link" href="#main">
        Skip to sign-in
      </a>
      <section className="login-brand-panel">
        <div className="login-brand-lockup">
          <img
            src="/brand/aurowise-logo-lockup-dark-theme.svg"
            alt="Aurowise Lab"
            width={176}
            height={28}
          />
          <span className="login-product-name">Sentinel</span>
        </div>
        <div className="login-brand-copy">
          <p className="login-brand-kicker">AI-powered site reliability engineering</p>
          <h2>Intelligent operations. Reliable infrastructure.</h2>
        </div>
        <LoginVisual />
        <p className="login-brand-foot">Observability · Incident response · Evidence</p>
      </section>
      <section className="login-form-panel">
        <div className="login-form-toolbar">
          <img
            className="login-form-mark"
            src="/brand/sentinel-mark.svg"
            alt=""
            width={28}
            height={28}
          />
          <Button
            variant="ghost"
            aria-label="Toggle theme"
            onClick={() => store.set({ theme: store.theme === "light" ? "dark" : "light" })}
          >
            {store.theme === "light" ? <Moon size={17} /> : <Sun size={17} />}
          </Button>
        </div>
        <main className="login-card" id="main">
          <p className="login-product-label">Sentinel</p>
          <h1>Welcome back</h1>
          <p className="login-lead">Sign in to your workspace.</p>
          {configured === null ? <LoadingState label="Checking identity provider" /> : null}
          {notice ? (
            <div
              className={`login-notice login-notice-${notice.tone}`}
              role={notice.tone === "amber" ? "status" : "alert"}
            >
              <strong>{notice.title}</strong>
              <span>{notice.description}</span>
            </div>
          ) : null}
          {configured === false ? (
            <div className="login-notice login-notice-red" role="alert">
              <strong>Identity provider unavailable</strong>
              <span>SSO is not configured in this environment. The demonstration console remains available.</span>
            </div>
          ) : null}
          {configured ? (
            <p className="login-provider">
              Identity provider: <strong>{providerName}</strong>
            </p>
          ) : null}
          <form className="login-email" onSubmit={startEmailSignIn}>
            <label htmlFor="login-email">
              Work email
              <input
                id="login-email"
                type="email"
                name="email"
                autoComplete="username"
                inputMode="email"
                placeholder="name@company.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={!configured || submitting}
                required
              />
            </label>
            <Button type="submit" variant="default" disabled={!canSubmit}>
              {submitting ? "Continuing…" : "Continue with email"}
              <ArrowRight size={16} />
            </Button>
          </form>
          <p className="login-divider">
            <span>or</span>
          </p>
          {configured ? (
            <a className="btn btn-secondary login-sso" href={ssoHref}>
              <Fingerprint size={16} />
              Sign in with SSO
            </a>
          ) : (
            <span className="btn btn-secondary login-sso" aria-disabled="true">
              <Fingerprint size={16} />
              Sign in with SSO
            </span>
          )}
          <p className="login-secure">Secured by your organisation</p>
          {configured !== true && configured !== null ? (
            <p className="login-demo">
              <span className="badge purple">Demonstration</span>{" "}
              <Link to="/overview">Continue to the demonstration console</Link>
            </p>
          ) : null}
        </main>
        <footer className="login-form-foot">
          <span>Aurowise Lab</span>
          <span>Sentinel</span>
        </footer>
      </section>
    </div>
  );
}
