import { lazy } from "react";

export const LoginPage = lazy(() => import("./LoginPage"));
export const RegisterPage = lazy(() => import("./RegisterPage"));
export const TrackPage = lazy(() => import("./TrackPage"));
export const PublicTrackingPage = lazy(() => import("./PublicTrackingPage"));
export const ShipmentsPage = lazy(() => import("./ShipmentsPage"));
export const NewShipmentPage = lazy(() => import("./NewShipmentPage"));
export const ShipmentDetailPage = lazy(() => import("./ShipmentDetailPage"));
export const ShipmentLabelPage = lazy(() => import("./ShipmentLabelPage"));
export const AgentTasksPage = lazy(() => import("./AgentTasksPage"));
export const OpsPage = lazy(() => import("./OpsPage"));
export const OwnerAuditPage = lazy(() => import("./OwnerAuditPage"));
export const AcceptInvitationPage = lazy(() => import("./AcceptInvitationPage"));
