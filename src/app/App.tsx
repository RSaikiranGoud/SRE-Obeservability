import { Component, Suspense, lazy, type ReactNode } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RefreshProvider } from "../features/refresh/RefreshContext";
import { Shell } from "../components/layout/Shell";
import { Button, ErrorState, Skeleton } from "../components/ui";
import { AuthProvider } from "../features/auth/AuthContext";
import { AuthGate } from "../features/auth/AuthGate";
const Login = lazy(() => import("../features/auth/Login"));
const Overview = lazy(() => import("../features/overview/Overview"));
const Catalogue = lazy(() => import("../features/dashboards/Catalogue"));
const DashboardWorkspace = lazy(
  () => import("../features/dashboards/DashboardWorkspace"),
);
const DashboardSettings = lazy(
  () => import("../features/dashboards/DashboardSettings"),
);
const DashboardPanelPage = lazy(
  () => import("../features/dashboards/DashboardPanelPage"),
);
const Explorer = lazy(() => import("../features/explorer/Explorer"));
const Alerts = lazy(() => import("../features/alerts/Alerts"));
const Incidents = lazy(() => import("../features/incidents/Incidents"));
const Copilot = lazy(() => import("../features/copilot/Copilot"));
const Administration = lazy(
  () => import("../features/administration/Administration"),
);
const Setup = lazy(() =>
  import("../features/setup/Setup").then((module) => ({ default: module.Setup })),
);
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30000, retry: 1, refetchOnWindowFocus: false },
  },
});
class ErrorBoundary extends Component<
  { children: ReactNode },
  { error: boolean }
> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  render() {
    return this.state.error ? (
      <ErrorState
        title="Workspace could not load"
        description="Your local configuration is preserved. Reload to try again."
        action={
          <Button variant="default" onClick={() => location.reload()}>
            Reload workspace
          </Button>
        }
      />
    ) : (
      this.props.children
    );
  }
}
function DashboardRoute({ editing = false }: { editing?: boolean }) {
  const location = useLocation();
  return <DashboardWorkspace key={location.pathname} editing={editing} />;
}
export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AuthProvider>
            <Suspense fallback={<Skeleton />}>
              <Routes>
                <Route path="login" element={<Login />} />
                <Route element={<AuthGate />}>
                  <Route
                    element={
                      <RefreshProvider>
                        <Shell />
                      </RefreshProvider>
                    }
                  >
                <Route index element={<Navigate to="/overview" replace />} />
                <Route path="overview" element={<Overview />} />
                <Route path="dashboards" element={<Catalogue />} />
                <Route path="dashboards/:id" element={<DashboardRoute />} />
                <Route
                  path="dashboards/:id/settings"
                  element={<DashboardSettings />}
                />
                <Route
                  path="dashboards/:id/panels/:panelId/edit"
                  element={<DashboardPanelPage />}
                />
                <Route
                  path="dashboards/:id/edit"
                  element={<DashboardRoute editing />}
                />
                <Route path="explore" element={<Explorer />} />
                <Route path="alerts" element={<Alerts />} />
                <Route path="incidents" element={<Incidents />} />
                <Route path="incidents/:id" element={<Incidents />} />
                <Route path="copilot" element={<Copilot />} />
                <Route path="setup" element={<Setup />} />
                <Route path="administration" element={<Administration />} />
                <Route
                  path="administration/:section"
                  element={<Administration />}
                />
                <Route
                  path="*"
                  element={
                    <div className="empty">
                      <h1>Page not found</h1>
                      <a href="/overview">Return to command centre</a>
                    </div>
                  }
                />
                  </Route>
                </Route>
              </Routes>
            </Suspense>
          </AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
