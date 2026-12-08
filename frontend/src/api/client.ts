import type { components } from "./schema";

export type User = components["schemas"]["User"];
export type Shipment = components["schemas"]["Shipment"];
export type AgentTask = components["schemas"]["AgentTask"];
export type ShipmentDetail = components["schemas"]["ShipmentDetail"];
export type CreateShipment = components["schemas"]["CreateShipment"];
export type QuoteResponse = components["schemas"]["QuoteResponse"];
export type PublicTracking = components["schemas"]["PublicTracking"];
export type ShipmentLive = components["schemas"]["ShipmentLive"];
export type OpsAgent = components["schemas"]["OpsAgent"];
export type HubOption = components["schemas"]["HubOption"];
export type BulkAssignmentRequest = components["schemas"]["BulkAssignment"];
export type BulkAssignmentResponse =
  components["schemas"]["BulkAssignmentResponse"];
export type BulkAssignmentItem = components["schemas"]["BulkAssignmentItem"];
export type AuditEvent = components["schemas"]["AuditEvent"];
export type AuditFilters = {
  action?: string;
  actor_id?: number;
  target_type?: string;
  from_time?: string;
  to_time?: string;
  page?: number;
};
export type OpsFilters = { status?: string; hub?: number; origin_hub?: number; destination_hub?: number; tracking_number?: string; page?: number; page_size?: number };

export type ApiFieldErrors = Record<string, string | string[] | unknown>;

export class ApiError extends Error {
  status: number;
  code: string;
  details: unknown;

  constructor(
    status: number,
    code: string,
    message: string,
    details: unknown = null,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  get fieldErrors(): ApiFieldErrors {
    if (
      this.details &&
      typeof this.details === "object" &&
      !Array.isArray(this.details)
    ) {
      return this.details as ApiFieldErrors;
    }
    return {};
  }
}

function getCookie(name: string): string | null {
  const entry = document.cookie
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(`${name}=`));
  if (!entry) return null;
  return decodeURIComponent(entry.slice(name.length + 1));
}

async function parseResponse(response: Response): Promise<unknown> {
  if (response.status === 204) return null;
  const text = await response.text();
  if (!text) return null;
  return JSON.parse(text) as unknown;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase();
  const unsafe = !["GET", "HEAD", "OPTIONS"].includes(method);
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (unsafe) {
    const csrfToken = getCookie("csrftoken");
    if (csrfToken) headers.set("X-CSRFToken", csrfToken);
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...options,
      method,
      headers,
      credentials: "same-origin",
    });
  } catch (error) {
    throw new ApiError(
      0,
      "network_error",
      error instanceof Error
        ? error.message
        : "The server could not be reached.",
    );
  }

  const data = await parseResponse(response);
  if (!response.ok) {
    if (
      data &&
      typeof data === "object" &&
      "error" in data &&
      typeof data.error === "object" &&
      data.error !== null
    ) {
      const envelope = data.error as {
        code?: string;
        message?: string;
        details?: unknown;
      };
      throw new ApiError(
        response.status,
        envelope.code ?? "request_failed",
        envelope.message ?? "Request failed.",
        envelope.details ?? null,
      );
    }
    throw new ApiError(
      response.status,
      "request_failed",
      "Request failed.",
      data,
    );
  }
  return data as T;
}

export const api = {
  csrf: () =>
    apiRequest<components["schemas"]["CSRFResponse"]>(
      "/api/v1/auth/csrf",
    ),
  me: () => apiRequest<User>("/api/v1/auth/me"),
  login: (body: components["schemas"]["Login"]) =>
    apiRequest<User>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  register: (body: components["schemas"]["Register"]) =>
    apiRequest<User>("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  registerOrganization: (
    body: components["schemas"]["RegisterOrganization"],
  ) =>
    apiRequest<User>("/api/v1/auth/register-organization", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  acceptInvitation: (
    body: components["schemas"]["AcceptInvitation"],
  ) =>
    apiRequest<User>("/api/v1/auth/invitations/accept", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  logout: () =>
    apiRequest<null>("/api/v1/auth/logout", {
      method: "POST",
      body: "{}",
    }),
  auditEvents: (filters: AuditFilters) => {
    const query = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== "") query.set(key, String(value));
    });
    return apiRequest<components["schemas"]["PaginatedAuditEventList"]>(
      `/api/v1/org/audit-events?${query.toString()}`,
    );
  },
  inviteMember: (body: components["schemas"]["OrganizationInvitation"]) =>
    apiRequest<components["schemas"]["OrganizationInvitationResponse"]>(
      "/api/v1/org/invitations",
      { method: "POST", body: JSON.stringify(body) },
    ),
  quote: (body: components["schemas"]["Quote"]) =>
    apiRequest<QuoteResponse>("/api/v1/quotes", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  createShipment: (
    body: CreateShipment,
    idempotencyKey: string,
  ) =>
    apiRequest<Shipment>("/api/v1/shipments", {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(body),
    }),
  shipments: () =>
    apiRequest<components["schemas"]["PaginatedShipmentList"]>(
      "/api/v1/shipments",
    ),
  shipment: (id: number) =>
    apiRequest<ShipmentDetail>(`/api/v1/shipments/${id}`),
  transition: (
    id: number,
    body: components["schemas"]["Transition"],
    idempotencyKey: string,
  ) =>
    apiRequest<Shipment>(`/api/v1/shipments/${id}/transitions`, {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(body),
    }),
  live: (id: number) =>
    apiRequest<ShipmentLive>(`/api/v1/shipments/${id}/live`),
  tasks: () => apiRequest<AgentTask[]>("/api/v1/agent/tasks"),
  sendLocation: (body: components["schemas"]["LocationPing"]) =>
    apiRequest<components["schemas"]["LocationPing"]>("/api/v1/agent/location", { method: "POST", body: JSON.stringify(body) }),
  opsShipments: (filters: OpsFilters) => {
    const query = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => { if (value !== undefined && value !== "") query.set(key, String(value)); });
    return apiRequest<components["schemas"]["PaginatedShipmentList"]>(`/api/v1/ops/shipments?${query.toString()}`);
  },
  opsAgents: () => apiRequest<OpsAgent[]>("/api/v1/ops/agents"),
  opsHubs: () => apiRequest<HubOption[]>("/api/v1/ops/hubs"),
  opsSummary: (hub?: number) => {
    const query = new URLSearchParams();
    if (hub !== undefined) query.set("hub", String(hub));
    const suffix = query.toString();
    return apiRequest<components["schemas"]["OpsSummary"]>(
      `/api/v1/ops/summary${suffix ? `?${suffix}` : ""}`,
    );
  },
  assign: (id: number, body: components["schemas"]["Assignment"]) =>
    apiRequest<components["schemas"]["AssignmentResponse"]>(`/api/v1/shipments/${id}/assignments`, { method: "POST", body: JSON.stringify(body) }),
  bulkAssign: (
    body: BulkAssignmentRequest,
    idempotencyKey: string,
  ) =>
    apiRequest<BulkAssignmentResponse>("/api/v1/ops/assignments/bulk", {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(body),
    }),
  publicTrack: (trackingNumber: string) =>
    apiRequest<PublicTracking>(
      `/api/v1/public/track/${encodeURIComponent(trackingNumber)}`,
    ),
};
