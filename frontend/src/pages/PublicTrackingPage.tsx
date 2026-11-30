import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { EmptyState, ErrorState, LoadingState } from "../components/States";

export default function PublicTrackingPage() {
  const { number = "" } = useParams();
  const query = useQuery({
    queryKey: ["public-track", number],
    queryFn: () => api.publicTrack(number),
  });

  if (query.isPending) return <LoadingState label="Looking up shipment…" />;
  if (query.isError) {
    const unknown =
      query.error instanceof ApiError && query.error.status === 404;
    return (
      <ErrorState
        title={unknown ? "Tracking number not found" : "Could not load tracking"}
        message={
          unknown
            ? "Check the number and try again."
            : query.error instanceof Error
              ? query.error.message
              : undefined
        }
        retry={() => void query.refetch()}
      />
    );
  }
  if (!query.data) {
    return <EmptyState title="No tracking data" message="Try another number." />;
  }

  return (
    <section className="mx-auto max-w-2xl">
      <p className="text-sm font-medium text-slate-500">
        {query.data.tracking_number}
      </p>
      <h1 className="mt-1 text-2xl font-semibold">{query.data.status}</h1>
      <p className="mt-2 text-sm text-slate-600">
        {query.data.origin_city} → {query.data.destination_city}
      </p>
      <ol className="mt-8 space-y-4">
        {query.data.timeline.map((item, index) => (
          <li
            className="border-l-2 border-slate-300 pl-4"
            key={`${item.time}-${index}`}
          >
            <p className="font-medium">{item.status}</p>
            {item.public_note && (
              <p className="mt-1 text-sm text-slate-600">
                {item.public_note}
              </p>
            )}
            <time className="mt-1 block text-xs text-slate-500">
              {new Date(item.time).toLocaleString()}
            </time>
          </li>
        ))}
      </ol>
    </section>
  );
}
