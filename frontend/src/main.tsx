import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createBrowserRouter,
  Navigate,
  RouterProvider,
} from "react-router-dom";
import { AuthProvider } from "./auth/AuthContext";
import { ProtectedRoute, PublicOnlyRoute } from "./auth/RouteGuards";
import Layout from "./components/Layout";
import LandingRoute from "./components/LandingRoute";
import {
  AcceptInvitationPage,
  AgentTasksPage,
  LoginPage,
  NewShipmentPage,
  OpsPage,
  OwnerAuditPage,
  PublicTrackingPage,
  RegisterPage,
  ShipmentDetailPage,
  ShipmentLabelPage,
  ShipmentsPage,
  TrackPage,
} from "./pages/routePages";
import "./style.css";

const queryClient = new QueryClient();
const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { index: true, element: <LandingRoute /> },
      { path: "track", element: <TrackPage /> },
      { path: "track/:number", element: <PublicTrackingPage /> },
      { path: "accept-invitation", element: <AcceptInvitationPage /> },
      {
        element: <PublicOnlyRoute />,
        children: [
          { path: "login", element: <LoginPage /> },
          { path: "register", element: <RegisterPage /> },
        ],
      },
      {
        element: <ProtectedRoute roles={["AGENT"]} />,
        children: [{ path: "app/tasks", element: <AgentTasksPage /> }],
      },
      {
        element: <ProtectedRoute roles={["CUSTOMER", "OPS", "OWNER"]} />,
        children: [
          {
            path: "app/shipments/:id/label",
            element: <ShipmentLabelPage />,
          },
        ],
      },
      {
        element: <ProtectedRoute roles={["CUSTOMER", "AGENT", "OPS", "OWNER"]} />,
        children: [{ path: "app/shipments/:id", element: <ShipmentDetailPage /> }],
      },
      {
        element: (
          <ProtectedRoute roles={["CUSTOMER", "OPS", "OWNER"]} />
        ),
        children: [
          { path: "app/shipments", element: <ShipmentsPage /> },
          { path: "app/shipments/new", element: <NewShipmentPage /> },
          { path: "app/shipments/:id", element: <ShipmentDetailPage /> },
        ],
      },
      { element: <ProtectedRoute roles={["OPS", "OWNER"]} />, children: [{ path: "app/ops", element: <OpsPage /> }] },
      { element: <ProtectedRoute roles={["OWNER"]} />, children: [{ path: "app/audit", element: <OwnerAuditPage /> }] },
      { path: "*", element: <Navigate to="/track" replace /> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
