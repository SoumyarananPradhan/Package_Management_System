import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "./useAuth";
import { portalPathForRole } from "./portal";
import { LoadingState } from "../components/States";

export function PublicOnlyRoute() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingState label="Checking session…" />;
  if (user) {
    return <Navigate to={portalPathForRole(user.role)} replace state={{ from: location }} />;
  }
  return <Outlet />;
}

export function ProtectedRoute({
  roles,
}: {
  roles?: Array<"CUSTOMER" | "AGENT" | "OPS" | "OWNER">;
}) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingState label="Checking session…" />;
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/track" replace />;
  }
  return <Outlet />;
}
