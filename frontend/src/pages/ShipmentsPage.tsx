import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { EmptyState, ErrorState, LoadingState } from "../components/States";

export default function ShipmentsPage() {
  const query = useQuery({
    queryKey: ["shipments"],
    queryFn: api.shipments,
  });

  if (query.isPending) return <LoadingState label="Loading shipments…" />;
  if (query.isError) {
    return (
      <ErrorState
        title="Could not load shipments"
        message={query.error instanceof Error ? query.error.message : undefined}
        retry={() => void query.refetch()}
      />
    );
  }
  if (query.data.results.length === 0) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold">Shipments</h1>
          <Link
            to="/app/shipments/new"
            className="rounded-md bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
          >
            New shipment
          </Link>
        </div>
        <EmptyState
          title="No shipments yet"
          message="Create the first shipment to see tracking activity."
        />
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Shipments</h1>
        <Link
          to="/app/shipments/new"
          className="rounded-md bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
        >
          New shipment
        </Link>
      </div>
      <ul className="mt-6 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
        {query.data.results.map((shipment) => (
          <li key={shipment.id}>
            <Link
              className="block px-4 py-4 hover:bg-slate-50"
              to={`/app/shipments/${shipment.id}`}
            >
              <div className="flex items-center justify-between gap-3">
                <p className="font-medium">{shipment.tracking_number}</p>
                <p className="text-sm text-slate-600">{shipment.status}</p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
