import { Component, Suspense, lazy, type ReactNode } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Shell } from "../components/layout/Shell";
import { Skeleton } from "../components/ui";
const Overview = lazy(() => import("../features/overview/Overview"));
const Catalogue = lazy(() => import("../features/dashboards/Catalogue"));
const DashboardWorkspace = lazy(
  () => import("../features/dashboards/DashboardWorkspace"),
);
const Explorer = lazy(() => import("../features/explorer/Explorer"));
const Alerts = lazy(() => import("../features/alerts/Alerts"));
const Incidents = lazy(() => import("../features/incidents/Incidents"));
const Copilot = lazy(() => import("../features/copilot/Copilot"));
const Administration = lazy(
  () => import("../features/administration/Administration"),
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
      <div className="error-state">
        <h1>Workspace could not load</h1>
        <p>Your local configuration is preserved. Reload to try again.</p>
        <button className="btn btn-primary" onClick={() => location.reload()}>
          Reload workspace
        </button>
      </div>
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
          <Suspense fallback={<Skeleton />}>
            <Routes>
              <Route element={<Shell />}>
                <Route index element={<Navigate to="/overview" replace />} />
                <Route path="overview" element={<Overview />} />
                <Route path="dashboards" element={<Catalogue />} />
                <Route path="dashboards/:id" element={<DashboardRoute />} />
                <Route
                  path="dashboards/:id/edit"
                  element={<DashboardRoute editing />}
                />
                <Route path="explore" element={<Explorer />} />
                <Route path="alerts" element={<Alerts />} />
                <Route path="incidents" element={<Incidents />} />
                <Route path="incidents/:id" element={<Incidents />} />
                <Route path="copilot" element={<Copilot />} />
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
            </Routes>
          </Suspense>
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
