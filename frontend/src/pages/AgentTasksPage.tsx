import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import {
  LogisticsHeader,
  LogisticsPage,
  LogisticsState,
  StatusBadge,
} from "../components/LogisticsUI";

export default function AgentTasksPage() {
  const tasks = useQuery({ queryKey: ["agent-tasks"], queryFn: api.tasks });
  if (tasks.isPending) {
    return (
      <LogisticsPage>
        <LogisticsState title="Loading tasks" kind="loading" busy />
      </LogisticsPage>
    );
  }
  if (tasks.isError) {
    return (
      <LogisticsPage>
        <LogisticsState
          title="Could not load tasks"
          message={tasks.error.message}
          kind="error"
          retry={() => void tasks.refetch()}
          busy={tasks.isFetching}
        />
      </LogisticsPage>
    );
  }

  return (
    <LogisticsPage className="agent-tasks-page">
      <LogisticsHeader eyebrow="Delivery worklist" title="My tasks">
        <span className="logistics-label">{tasks.data.length} active</span>
      </LogisticsHeader>
      {tasks.data.length === 0 ? (
        <div className="shipments-empty">
          <LogisticsState
            title="No active tasks"
            message="Assigned pickup and delivery work will appear here."
          />
        </div>
      ) : (
        <ul className="logistics-list agent-task-list" aria-label="Active tasks">
          {tasks.data.map((task) => (
            <li key={task.id}>
              <Link className="logistics-list__link agent-task-row" to={`/app/shipments/${task.id}`}>
                <span className="logistics-list__title logistics-tracking">
                  {task.tracking_number}
                </span>
                <span className="logistics-list__meta">
                  {task.task_kind === "PICKUP" ? "Pickup task" : "Delivery task"}
                </span>
                <span className="logistics-list__aside">
                  <StatusBadge status={task.status} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </LogisticsPage>
  );
}
