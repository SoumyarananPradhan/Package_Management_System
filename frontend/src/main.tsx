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
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import TrackPage from "./pages/TrackPage";
import PublicTrackingPage from "./pages/PublicTrackingPage";
import ShipmentsPage from "./pages/ShipmentsPage";
import NewShipmentPage from "./pages/NewShipmentPage";
import ShipmentDetailPage from "./pages/ShipmentDetailPage";
import AgentTasksPage from "./pages/AgentTasksPage";
import OpsPage from "./pages/OpsPage";
import "./style.css";

const queryClient = new QueryClient();
const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { index: true, element: <Navigate to="/track" replace /> },
      { path: "track", element: <TrackPage /> },
      { path: "track/:number", element: <PublicTrackingPage /> },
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
        element: <ProtectedRoute roles={["CUSTOMER", "AGENT", "OPS"]} />,
        children: [{ path: "app/shipments/:id", element: <ShipmentDetailPage /> }],
      },
      {
        element: (
          <ProtectedRoute roles={["CUSTOMER", "OPS"]} />
        ),
        children: [
          { path: "app/shipments", element: <ShipmentsPage /> },
          { path: "app/shipments/new", element: <NewShipmentPage /> },
          { path: "app/shipments/:id", element: <ShipmentDetailPage /> },
        ],
      },
      { element: <ProtectedRoute roles={["OPS"]} />, children: [{ path: "app/ops", element: <OpsPage /> }] },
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
