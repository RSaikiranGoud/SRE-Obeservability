import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  loadAuthConfig,
  loadAuthSession,
  type AuthConfig,
  type AuthSession,
} from "../../services/auth/session";

type AuthState = {
  ready: boolean;
  demo: boolean;
  config: AuthConfig | null;
  session: AuthSession | null;
  status: "demo" | "authenticated" | "unauthenticated" | "unauthorised" | "unavailable";
};

const AuthContext = createContext<AuthState>({
  ready: false,
  demo: true,
  config: null,
  session: null,
  status: "demo",
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    ready: false,
    demo: true,
    config: null,
    session: null,
    status: "demo",
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const config = await loadAuthConfig();
      if (!config?.configured) {
        if (!cancelled)
          setState({
            ready: true,
            demo: true,
            config,
            session: null,
            status: "demo",
          });
        return;
      }
      const result = await loadAuthSession();
      if (cancelled) return;
      if (result.status === "ok" && result.session)
        setState({
          ready: true,
          demo: false,
          config,
          session: result.session,
          status: "authenticated",
        });
      else
        setState({
          ready: true,
          demo: false,
          config,
          session: null,
          status: result.status === "ok" ? "unavailable" : result.status,
        });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const value = useMemo(() => state, [state]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
