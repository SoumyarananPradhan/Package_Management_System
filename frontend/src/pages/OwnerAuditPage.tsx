import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, type AuditFilters } from "../api/client";
import { LogisticsHeader, LogisticsPage } from "../components/LogisticsUI";

type AuditFilterDraft = {
  action: string;
  actorId: string;
  targetType: string;
  fromTime: string;
  toTime: string;
};

const emptyDraft: AuditFilterDraft = {
  action: "",
  actorId: "",
  targetType: "",
  fromTime: "",
  toTime: "",
};

export default function OwnerAuditPage() {
  const [draft, setDraft] = useState(emptyDraft);
  const [filters, setFilters] = useState<AuditFilters>({ page: 1 });
  const auditQuery = useQuery({
    queryKey: ["audit-events", filters],
    queryFn: () => api.auditEvents(filters),
  });

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFilters({
      action: draft.action || undefined,
      actor_id: draft.actorId ? Number(draft.actorId) : undefined,
      target_type: draft.targetType || undefined,
      from_time: draft.fromTime
        ? new Date(draft.fromTime).toISOString()
        : undefined,
      to_time: draft.toTime ? new Date(draft.toTime).toISOString() : undefined,
      page: 1,
    });
  }

  return (
    <LogisticsPage>
      <LogisticsHeader eyebrow="Organization" title="Audit log" />
      <p className="logistics-auth-intro">
        Review organization activity. Entries are retained for 365 days.
      </p>
      <form className="logistics-simple-form" onSubmit={applyFilters}>
        <div className="logistics-field-stack">
          <label htmlFor="audit-action">Action</label>
          <input
            id="audit-action"
            className="logistics-control"
            value={draft.action}
            onChange={(event) =>
              setDraft({ ...draft, action: event.target.value })
            }
          />
        </div>
        <div className="logistics-field-stack">
          <label htmlFor="audit-actor">Actor ID</label>
          <input
            id="audit-actor"
            className="logistics-control"
            inputMode="numeric"
            value={draft.actorId}
            onChange={(event) =>
              setDraft({ ...draft, actorId: event.target.value })
            }
          />
        </div>
        <div className="logistics-field-stack">
          <label htmlFor="audit-target-type">Target type</label>
          <input
            id="audit-target-type"
            className="logistics-control"
            value={draft.targetType}
            onChange={(event) =>
              setDraft({ ...draft, targetType: event.target.value })
            }
          />
        </div>
        <div className="logistics-field-stack">
          <label htmlFor="audit-from">From</label>
          <input
            id="audit-from"
            type="datetime-local"
            className="logistics-control"
            value={draft.fromTime}
            onChange={(event) =>
              setDraft({ ...draft, fromTime: event.target.value })
            }
          />
        </div>
        <div className="logistics-field-stack">
          <label htmlFor="audit-to">To</label>
          <input
            id="audit-to"
            type="datetime-local"
            className="logistics-control"
            value={draft.toTime}
            onChange={(event) =>
              setDraft({ ...draft, toTime: event.target.value })
            }
          />
        </div>
        <button className="logistics-button logistics-button--primary" type="submit">
          Apply filters
        </button>
      </form>

      {auditQuery.isPending && <p role="status">Loading audit events…</p>}
      {auditQuery.isError && (
        <p role="alert">Audit events could not be loaded.</p>
      )}
      {auditQuery.data && (
        <>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr>
                  <th scope="col">Time</th>
                  <th scope="col">Actor ID</th>
                  <th scope="col">Action</th>
                  <th scope="col">Target</th>
                  <th scope="col">Request ID</th>
                </tr>
              </thead>
              <tbody>
                {auditQuery.data.results.map((event) => (
                  <tr key={event.id}>
                    <td>{new Date(event.created_at).toLocaleString()}</td>
                    <td>{event.actor_id ?? "Unknown"}</td>
                    <td>{event.action}</td>
                    <td>
                      {event.target_type}
                      {event.target_id ? ` #${event.target_id}` : ""}
                    </td>
                    <td>{event.request_id}</td>
                  </tr>
                ))}
                {auditQuery.data.results.length === 0 && (
                  <tr>
                    <td colSpan={5}>No audit events match these filters.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <nav aria-label="Audit log pagination" className="flex items-center gap-3 py-4">
            <button
              type="button"
              className="logistics-button"
              disabled={!auditQuery.data.previous}
              onClick={() =>
                setFilters((current) => ({
                  ...current,
                  page: Math.max(1, (current.page ?? 1) - 1),
                }))
              }
            >
              Previous
            </button>
            <span>Page {filters.page ?? 1} of {Math.max(1, Math.ceil(auditQuery.data.count / 20))}</span>
            <button
              type="button"
              className="logistics-button"
              disabled={!auditQuery.data.next}
              onClick={() =>
                setFilters((current) => ({
                  ...current,
                  page: (current.page ?? 1) + 1,
                }))
              }
            >
              Next
            </button>
          </nav>
        </>
      )}
    </LogisticsPage>
  );
}
