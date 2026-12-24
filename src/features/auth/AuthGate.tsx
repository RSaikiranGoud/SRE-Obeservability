import { Navigate, Outlet, useLocation } from "react-router-dom";
import { LoadingState } from "../../components/ui";
import { useAuth } from "./AuthContext";

export function AuthGate() {
  const auth = useAuth();
  const location = useLocation();
  if (!auth.ready) return <LoadingState label="Checking sign-in" />;
  if (auth.demo) return <Outlet />;
  if (auth.status === "authenticated") return <Outlet />;
  const next = `${location.pathname}${location.search}`;
  const error =
    auth.status === "unauthorised"
      ? "unauthorised"
      : auth.status === "unavailable"
        ? "unavailable"
        : "unauthenticated";
  return <Navigate to={`/login?next=${encodeURIComponent(next)}&error=${error}`} replace />;
}
