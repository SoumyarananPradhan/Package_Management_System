import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { EmptyState, ErrorState, LoadingState } from "../components/States";

export default function AgentTasksPage() {
  const tasks = useQuery({ queryKey: ["agent-tasks"], queryFn: api.tasks });
  if (tasks.isPending) return <LoadingState label="Loading tasks…" />;
  if (tasks.isError) return <ErrorState title="Could not load tasks" message={tasks.error.message} retry={() => void tasks.refetch()} />;
  return <section><h1 className="text-2xl font-semibold">My tasks</h1>{tasks.data.length === 0 ? <EmptyState title="No active tasks" message="Assigned parcels will appear here." /> : <ul className="mt-5 divide-y rounded-lg border bg-white">{tasks.data.map((task) => <li key={task.id}><Link className="block p-4" to={`/app/shipments/${task.id}`}><span className="font-medium">{task.tracking_number}</span><span className="ml-3 text-sm text-slate-600">{task.status}</span></Link></li>)}</ul>}</section>;
}
