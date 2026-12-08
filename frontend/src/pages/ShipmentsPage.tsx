import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import {
  LogisticsHeader,
  LogisticsPage,
  LogisticsState,
  StatusBadge,
} from "../components/LogisticsUI";

export default function ShipmentsPage() {
  const query = useQuery({
    queryKey: ["shipments"],
    queryFn: api.shipments,
  });

  if (query.isPending) {
    return (
      <LogisticsPage>
        <LogisticsState title="Loading shipments" kind="loading" busy />
      </LogisticsPage>
    );
  }
  if (query.isError) {
    return (
      <LogisticsPage>
        <LogisticsState
          title="Could not load shipments"
          message={query.error instanceof Error ? query.error.message : undefined}
          kind="error"
          retry={() => void query.refetch()}
          busy={query.isFetching}
        />
      </LogisticsPage>
    );
  }

  return (
    <LogisticsPage className="shipments-page">
      <LogisticsHeader eyebrow="Waybill register" title="Shipments">
        <Link className="logistics-button logistics-button--primary" to="/app/shipments/new">
          New shipment
        </Link>
      </LogisticsHeader>
      {query.data.results.length === 0 ? (
        <div className="shipments-empty">
          <LogisticsState
            title="No shipments yet"
            message="Create the first shipment to see tracking activity."
          />
        </div>
      ) : (
        <ul className="logistics-list" aria-label="Shipment list">
          {query.data.results.map((shipment) => (
            <li key={shipment.id}>
              <Link className="logistics-list__link" to={`/app/shipments/${shipment.id}`}>
                <span className="logistics-list__title logistics-tracking">
                  {shipment.tracking_number}
                </span>
                <span className="logistics-list__meta">
                  {shipment.weight_grams.toLocaleString()} g · {shipment.origin_hub} to {shipment.destination_hub}
                </span>
                <span className="logistics-list__aside">
                  <StatusBadge status={shipment.status} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </LogisticsPage>
  );
}
