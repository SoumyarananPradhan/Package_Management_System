import type { User } from "../api/client";

const portalPaths: Record<User["role"], string> = {
  CUSTOMER: "/app/shipments",
  AGENT: "/app/tasks",
  OPS: "/app/ops",
  OWNER: "/app/ops",
};

export function portalPathForRole(role: User["role"]) {
  return portalPaths[role];
}
