import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams, Link } from "react-router-dom";
import { useState } from "react";
import { api, ApiError } from "../api/client";
import type {
  BulkAssignmentItem,
  BulkAssignmentResponse,
  Shipment,
} from "../api/client";
import {
  LogisticsHeader,
  LogisticsPage,
  LogisticsSection,
  LogisticsState,
  StatusBadge,
} from "../components/LogisticsUI";
import { humanizeStatus } from "../components/status";
import { formatTimestamp } from "../utils/datetime";

export default function OpsPage() {
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<number | null>(null);
  const [selectedRows, setSelectedRows] = useState<Map<number, Shipment>>(
    new Map(),
  );
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkResult, setBulkResult] =
    useState<BulkAssignmentResponse | null>(null);
  const [agentId, setAgentId] = useState("");
  const [kind, setKind] = useState<"PICKUP" | "DELIVERY">("PICKUP");
  const [message, setMessage] = useState("");
  const qc = useQueryClient();
  const page = Number(params.get("page") || "1");
  const hubId = Number(params.get("hub")) || undefined;
  const list = useQuery({
    queryKey: ["ops-shipments", params.toString()],
    queryFn: () =>
      api.opsShipments({
        status: params.get("status") || undefined,
        hub: hubId,
        origin_hub: Number(params.get("origin_hub")) || undefined,
        destination_hub: Number(params.get("destination_hub")) || undefined,
        tracking_number: params.get("tracking_number") || undefined,
        page,
        page_size: 20,
      }),
  });
  const summary = useQuery({
    queryKey: ["ops-summary", hubId],
    queryFn: () => api.opsSummary(hubId),
  });
  const hubs = useQuery({
    queryKey: ["ops-hubs"],
    queryFn: api.opsHubs,
  });
  const agents = useQuery({
    queryKey: ["ops-agents"],
    queryFn: api.opsAgents,
    enabled: selected !== null || bulkMode,
  });
  const assign = useMutation({
    mutationFn: async () => {
      const shipment = list.data?.results.find((item) => item.id === selected);
      if (!shipment) throw new Error("Shipment is no longer on this page.");
      const current = shipment.active_assignments.find((item) => item.kind === kind);
      return api.assign(shipment.id, {
        kind,
        agent_id: Number(agentId),
        replaces_assignment_id: current?.id ?? null,
      });
    },
    onSuccess: async () => {
      setMessage("Assignment updated.");
      setSelected(null);
      await qc.invalidateQueries({ queryKey: ["ops-shipments"] });
    },
    onError: async (error: unknown) => {
      if (error instanceof ApiError && error.status === 409) {
        setMessage(
          "The active assignment changed while you were assigning this parcel. The shipment list has been refreshed; review it and try again.",
        );
        await qc.invalidateQueries({ queryKey: ["ops-shipments"] });
      } else {
        setMessage(
          error instanceof Error ? error.message : "Assignment failed.",
        );
      }
    },
  });
  const bulkAssign = useMutation({
    mutationFn: (items: BulkAssignmentItem[]) =>
      api.bulkAssign(
        {
          agent_id: Number(agentId),
          kind,
          items,
        },
        crypto.randomUUID(),
      ),
    onSuccess: async (result) => {
      setBulkResult(result);
      setSelected(null);
      setBulkMode(false);
      const failures = new Set(
        result.results
          .filter((item) => !item.ok)
          .map((item) => item.shipment_id),
      );
      setSelectedRows((current) =>
        new Map(
          [...current.entries()].filter(([id]) => failures.has(id)),
        ),
      );
      const succeeded = result.results.filter((item) => item.ok).length;
      setMessage(
        `${succeeded} assigned; ${result.results.length - succeeded} failed.`,
      );
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["ops-shipments"] }),
        qc.invalidateQueries({ queryKey: ["ops-summary"] }),
      ]);
    },
  });

  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    setParams(next);
  };

  const statusHref = (status: string) => {
    const query = new URLSearchParams();
    query.set("status", status);
    if (hubId !== undefined) query.set("hub", String(hubId));
    return `/app/ops?${query.toString()}`;
  };

  if (list.isPending || summary.isPending) {
    return (
      <LogisticsPage>
        <LogisticsState title="Loading operations board" kind="loading" busy />
      </LogisticsPage>
    );
  }
  if (list.isError) {
    return (
      <LogisticsPage>
        <LogisticsState
          title="Could not load shipments"
          message={list.error.message}
          kind="error"
          retry={() => void list.refetch()}
          busy={list.isFetching}
        />
      </LogisticsPage>
    );
  }

  const counts = summary.data?.counts ?? {};
  const statuses = [...new Set([
    "CREATED",
    "PICKUP_ASSIGNED",
    "PICKED_UP",
    "IN_TRANSIT",
    "OUT_FOR_DELIVERY",
    "DELIVERY_FAILED",
    "DELIVERED",
    "RTO_IN_TRANSIT",
    "RETURNED",
    "CANCELLED",
    ...Object.keys(counts),
  ])];

  return (
    <LogisticsPage className="logistics-ops">
      <LogisticsHeader eyebrow="Operations desk" title="Shipment board">
        <span className="logistics-label">Live queue · page {page}</span>
      </LogisticsHeader>

      {summary.isError && (
        <div className="ops-summary-error">
          <LogisticsState
            title="Status totals are unavailable"
            message={summary.error.message}
            kind="error"
            retry={() => void summary.refetch()}
            busy={summary.isFetching}
          />
        </div>
      )}
      <div className="ops-filters" aria-label="Shipment filters">
        <input
          aria-label="Tracking number"
          placeholder="Tracking number"
          value={params.get("tracking_number") ?? ""}
          onChange={(event) => update("tracking_number", event.target.value)}
          className="logistics-control logistics-tracking"
        />
        <select
          aria-label="Status"
          value={params.get("status") ?? ""}
          onChange={(event) => update("status", event.target.value)}
          className="logistics-control"
        >
          <option value="">All statuses</option>
          {statuses.map((status) => (
            <option key={status} value={status}>{humanizeStatus(status)}</option>
          ))}
        </select>
        <input
          aria-label="Origin hub ID"
          type="number"
          placeholder="Origin hub"
          value={params.get("origin_hub") ?? ""}
          onChange={(event) => update("origin_hub", event.target.value)}
          className="logistics-control"
        />
        <select
          aria-label="Hub filter"
          value={params.get("hub") ?? ""}
          onChange={(event) => update("hub", event.target.value)}
          className="logistics-control"
          disabled={hubs.isPending || hubs.isError}
        >
          <option value="">
            {hubs.isPending ? "Loading hubs…" : "All hubs"}
          </option>
          {hubs.data?.map((hub) => (
            <option key={hub.id} value={hub.id}>
              {hub.name} · {hub.city}
            </option>
          ))}
        </select>
        <input
          aria-label="Destination hub ID"
          type="number"
          placeholder="Destination hub"
          value={params.get("destination_hub") ?? ""}
          onChange={(event) => update("destination_hub", event.target.value)}
          className="logistics-control"
        />
      </div>

      {hubs.isError && (
        <div className="ops-inline-error" role="alert">
          Could not load hub filters: {hubs.error.message}
        </div>
      )}
      <p className="ops-scope-note">
        Hub scopes the shipment list to routes touching that hub and the agent
        table to agents based there; status and delivery totals remain network-wide.
      </p>
      {message && <p className="logistics-alert" role="status">{message}</p>}

      {summary.data && !summary.isError && (
        <>
          <section
            className="ops-dashboard-section"
            aria-labelledby="ops-status-heading"
          >
            <div className="ops-dashboard-heading">
              <h2 id="ops-status-heading">Shipments by status</h2>
              <p>{summary.data.total.toLocaleString()} total shipments</p>
            </div>
            <div className="ops-status-grid">
              {statuses.map((status) => {
                const count = counts[status] ?? 0;
                const proportion = Math.min(
                  100,
                  Math.round((count / Math.max(summary.data.total, 1)) * 100),
                );
                return (
                  <Link
                    className="ops-status-link"
                    key={status}
                    to={statusHref(status)}
                    aria-label={`${humanizeStatus(status)}: ${count} shipments`}
                  >
                    <span className="ops-status-link__label">
                      <StatusBadge status={status} />
                    </span>
                    <span className="ops-status-link__count">
                      {count.toLocaleString()}
                    </span>
                    <span className="ops-status-track" aria-hidden="true">
                      <span style={{ width: `${proportion}%` }} />
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>

          <section
            className="ops-dashboard-section"
            aria-labelledby="ops-outcomes-heading"
          >
            <div className="ops-dashboard-heading">
              <h2 id="ops-outcomes-heading">Delivery outcomes</h2>
              <p>Asia/Kolkata calendar days</p>
            </div>
            <dl className="ops-metrics">
              <div>
                <dt>Delivered today</dt>
                <dd>{summary.data.delivered_today.toLocaleString()}</dd>
              </div>
              <div>
                <dt>Failed attempts today</dt>
                <dd>{summary.data.failed_attempts_today.toLocaleString()}</dd>
              </div>
              <div>
                <dt>7-day success</dt>
                <dd>
                  {summary.data.success_rate_7d_percent === null
                    ? "No outcomes"
                    : `${summary.data.success_rate_7d_percent.toFixed(1)}%`}
                </dd>
              </div>
              <div>
                <dt>30-day success</dt>
                <dd>
                  {summary.data.success_rate_30d_percent === null
                    ? "No outcomes"
                    : `${summary.data.success_rate_30d_percent.toFixed(1)}%`}
                </dd>
              </div>
            </dl>
          </section>

          <LogisticsSection
            title="No tracking activity for 24 hours"
            detail={`${summary.data.stale_shipments_count.toLocaleString()} shipments`}
          >
            {summary.data.stale_shipments.length === 0 ? (
              <p className="ops-empty-note">
                No non-terminal shipments are stale.
              </p>
            ) : (
              <div className="ops-table-wrap">
                <table className="ops-table">
                  <thead>
                    <tr>
                      <th scope="col">Tracking</th>
                      <th scope="col">Status</th>
                      <th scope="col">Last activity</th>
                      <th scope="col">Open</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.data.stale_shipments.map((shipment) => (
                      <tr key={shipment.id}>
                        <td data-label="Tracking">
                          {shipment.tracking_number}
                        </td>
                        <td data-label="Status">
                          <StatusBadge status={shipment.status} />
                        </td>
                        <td data-label="Last activity">
                          {formatTimestamp(shipment.last_activity_at)}
                        </td>
                        <td data-label="Open">
                          <Link
                            className="ops-table__link"
                            to={`/app/shipments/${shipment.id}`}
                          >
                            View shipment
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </LogisticsSection>

          <LogisticsSection
            title="Active assignments by agent"
            detail={`${summary.data.active_assignments.toLocaleString()} active assignments overall`}
          >
            {summary.data.agents.length === 0 ? (
              <p className="ops-empty-note">
                {hubId === undefined
                  ? "No delivery agents have a hub profile."
                  : "No delivery agents are based at this hub."}
              </p>
            ) : (
              <div className="ops-table-wrap ops-agent-table-wrap">
                <table className="ops-table ops-agent-table">
                  <thead>
                    <tr>
                      <th scope="col">Agent</th>
                      <th scope="col">Hub</th>
                      <th scope="col">Active</th>
                      <th scope="col">Pickup</th>
                      <th scope="col">Delivery</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.data.agents.map((agent) => (
                      <tr key={agent.id}>
                        <td data-label="Agent">
                          <span className="ops-agent-name">
                            {agent.full_name}
                          </span>
                          <span className="ops-agent-email">
                            {agent.email}
                          </span>
                        </td>
                        <td data-label="Hub">{agent.hub_code}</td>
                        <td data-label="Active">
                          {agent.active_assignments}
                        </td>
                        <td data-label="Pickup">
                          {agent.pickup_assignments}
                        </td>
                        <td data-label="Delivery">
                          {agent.delivery_assignments}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </LogisticsSection>
        </>
      )}

      <LogisticsSection title="Shipments" detail={`${list.data.count} records`}>
        <div className="ops-bulk-toolbar" aria-label="Bulk assignment">
          <span>{selectedRows.size} selected (maximum 50)</span>
          <div className="logistics-actions">
            <button
              className="logistics-button logistics-button--primary"
              type="button"
              disabled={selectedRows.size === 0 || selectedRows.size > 50}
              onClick={() => {
                setSelected(null);
                setBulkMode(true);
                setBulkResult(null);
                setMessage("");
              }}
            >
              Assign selected
            </button>
            <button
              className="logistics-button"
              type="button"
              disabled={selectedRows.size === 0}
              onClick={() => setSelectedRows(new Map())}
            >
              Clear selection
            </button>
          </div>
        </div>
        {list.data.results.length === 0 ? (
          <LogisticsState
            title="No shipments match these filters"
            message="Change or clear a filter to see more of the queue."
          />
        ) : (
          <div className="ops-table-wrap">
            <table className="ops-table">
              <thead>
                <tr>
                  <th scope="col">Select</th>
                  <th scope="col">Tracking</th>
                  <th scope="col">Status</th>
                  <th scope="col">Route hubs</th>
                  <th scope="col">Assignment</th>
                </tr>
              </thead>
              <tbody>
                {list.data.results.map((shipment) => (
                  <tr key={shipment.id}>
                    <td data-label="Select">
                      <input
                        type="checkbox"
                        aria-label={`Select ${shipment.tracking_number}`}
                        checked={selectedRows.has(shipment.id)}
                        disabled={
                          !selectedRows.has(shipment.id) &&
                          selectedRows.size >= 50
                        }
                        onChange={(event) => {
                          setSelectedRows((current) => {
                            const next = new Map(current);
                            if (event.target.checked) {
                              next.set(shipment.id, shipment);
                            } else {
                              next.delete(shipment.id);
                            }
                            return next;
                          });
                        }}
                      />
                    </td>
                    <td data-label="Tracking">
                      <Link
                        className="ops-table__link"
                        to={`/app/shipments/${shipment.id}`}
                      >
                        {shipment.tracking_number}
                      </Link>
                    </td>
                    <td data-label="Status">
                      <StatusBadge status={shipment.status} />
                    </td>
                    <td data-label="Route hubs">
                      {shipment.origin_hub} <span aria-label="to">to</span> {shipment.destination_hub}
                    </td>
                    <td data-label="Assignment">
                      <button
                        className="logistics-button"
                        type="button"
                        onClick={() => {
                          setSelected(shipment.id);
                          setBulkMode(false);
                          setMessage("");
                        }}
                      >
                        Assign
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="ops-pagination">
          <span>Page {page} · {list.data.count} shipments</span>
          <div className="ops-pagination__actions">
            <button
              className="logistics-button"
              type="button"
              disabled={!list.data.previous}
              onClick={() =>
                setParams((current) => {
                  const next = new URLSearchParams(current);
                  next.set("page", String(Math.max(1, page - 1)));
                  return next;
                })
              }
            >
              Previous
            </button>
            <button
              className="logistics-button"
              type="button"
              disabled={!list.data.next}
              onClick={() =>
                setParams((current) => {
                  const next = new URLSearchParams(current);
                  next.set("page", String(page + 1));
                  return next;
                })
              }
            >
              Next
            </button>
          </div>
        </div>
      </LogisticsSection>

      {bulkResult && (
        <section
          className="ops-bulk-results"
          aria-label="Bulk assignment result summary"
        >
          <h2>Bulk assignment results</h2>
          <p>
            {bulkResult.results.filter((item) => item.ok).length} succeeded,{" "}
            {bulkResult.results.filter((item) => !item.ok).length} failed.
          </p>
          <ul>
            {bulkResult.results.map((item) => (
              <li key={item.shipment_id}>
                Shipment {item.shipment_id}:{" "}
                {item.ok
                  ? "assigned"
                  : item.error?.message ?? "Assignment failed"}
              </li>
            ))}
          </ul>
          {bulkResult.results.some((item) => !item.ok) && (
            <button
              className="logistics-button"
              type="button"
              onClick={() => {
                setSelected(null);
                setBulkMode(true);
                setBulkResult(null);
                setMessage("");
              }}
            >
              Retry failed items
            </button>
          )}
        </section>
      )}

      {(selected !== null || bulkMode) && (
        <div
          className="ops-modal-backdrop"
          role="presentation"
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="assignment-title"
            className="ops-modal"
          >
            <header className="ops-modal__header">
              <div>
                <p className="logistics-eyebrow">Operations desk</p>
                <h2 id="assignment-title">
                  {bulkMode ? "Assign selected shipments" : "Assign shipment"}
                </h2>
              </div>
              <button
                type="button"
                className="logistics-button logistics-button--quiet"
                aria-label="Close assignment dialog"
                onClick={() => {
                  setSelected(null);
                  setBulkMode(false);
                }}
              >
                Close
              </button>
            </header>
            <form
              className="logistics-form-grid"
              onSubmit={(event) => {
                event.preventDefault();
                if (bulkMode) {
                  const items = [...selectedRows.values()].map((shipment) => ({
                    shipment_id: shipment.id,
                    replaces_assignment_id:
                      shipment.active_assignments.find(
                        (assignment) => assignment.kind === kind,
                      )?.id ?? null,
                  }));
                  bulkAssign.mutate(items);
                } else {
                  assign.mutate();
                }
              }}
            >
              {bulkMode && (
                <p>
                  Confirm assigning {selectedRows.size} selected shipments to
                  one agent. Each shipment will be validated independently.
                </p>
              )}
              <label className="logistics-form-field">
                <span>Assignment type</span>
                <select
                  className="logistics-control"
                  value={kind}
                  onChange={(event) => setKind(event.target.value as "PICKUP" | "DELIVERY")}
                >
                  <option value="PICKUP">Pickup</option>
                  <option value="DELIVERY">Delivery</option>
                </select>
              </label>
              <label className="logistics-form-field">
                <span>Agent</span>
                <select
                  required
                  className="logistics-control"
                  value={agentId}
                  onChange={(event) => setAgentId(event.target.value)}
                  disabled={agents.isPending || agents.isError}
                >
                  <option value="">{agents.isPending ? "Loading agents" : "Choose agent"}</option>
                  {agents.data?.map((agent) => (
                    <option key={agent.id} value={agent.user}>
                      {agent.full_name} · {agent.hub_code}
                    </option>
                  ))}
                </select>
              </label>
              {agents.isError && (
                <LogisticsState
                  title="Could not load agents"
                  message={agents.error.message}
                  kind="error"
                  retry={() => void agents.refetch()}
                  busy={agents.isFetching}
                />
              )}
              {agents.data?.length === 0 && (
                <LogisticsState title="No agents available" message="Try again later." />
              )}
              {!bulkMode && assign.isError && (
                <p role="alert" className="logistics-alert">
                  {assign.error instanceof Error ? assign.error.message : "Assignment failed."}
                </p>
              )}
              {bulkMode && bulkAssign.isError && (
                <p role="alert" className="logistics-alert">
                  {bulkAssign.error instanceof Error
                    ? bulkAssign.error.message
                    : "Bulk assignment failed."}
                </p>
              )}
              <div className="logistics-actions">
                <button
                  className="logistics-button"
                  type="button"
                  onClick={() => {
                    setSelected(null);
                    setBulkMode(false);
                  }}
                >
                  Cancel
                </button>
                <button
                  className="logistics-button logistics-button--primary"
                  type="submit"
                  disabled={
                    assign.isPending ||
                    bulkAssign.isPending ||
                    agents.isPending ||
                    !agentId ||
                    (bulkMode && selectedRows.size === 0)
                  }
                >
                  {assign.isPending || bulkAssign.isPending
                    ? "Assigning"
                    : bulkMode
                      ? `Confirm assignment for ${selectedRows.size}`
                      : "Save assignment"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </LogisticsPage>
  );
}
