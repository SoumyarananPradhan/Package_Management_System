import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import {
  LogisticsHeader,
  LogisticsPage,
  LogisticsSection,
  LogisticsState,
  StatusBadge,
} from "../components/LogisticsUI";
import { formatTimestamp } from "../utils/datetime";

export default function PublicTrackingPage() {
  const { number = "" } = useParams();
  const query = useQuery({
    queryKey: ["public-track", number],
    queryFn: () => api.publicTrack(number),
  });

  if (query.isPending) {
    return (
      <LogisticsPage>
        <LogisticsState title="Looking up shipment" kind="loading" busy />
      </LogisticsPage>
    );
  }
  if (query.isError) {
    const unknown = query.error instanceof ApiError && query.error.status === 404;
    return (
      <LogisticsPage>
        <LogisticsState
          title={unknown ? "Tracking number not found" : "Could not load tracking"}
          message={
            unknown
              ? "Check the number and try again."
              : query.error instanceof Error
                ? query.error.message
                : undefined
          }
          kind="error"
          retry={() => void query.refetch()}
          busy={query.isFetching}
        />
      </LogisticsPage>
    );
  }
  if (!query.data) {
    return (
      <LogisticsPage>
        <LogisticsState title="No tracking data" message="Try another number." />
      </LogisticsPage>
    );
  }

  return (
    <LogisticsPage className="public-tracking-page">
      <LogisticsHeader
        eyebrow="Public tracking"
        title="Shipment movement"
        tracking={query.data.tracking_number}
      >
        <StatusBadge status={query.data.status} />
      </LogisticsHeader>
      <div className="public-route-strip" aria-label="Shipment route">
        <div>
          <p className="logistics-label">Origin</p>
          <p className="public-route-strip__city">{query.data.origin_city}</p>
        </div>
        <span className="public-route-strip__line" aria-hidden="true" />
        <div className="public-route-strip__destination">
          <p className="logistics-label">Destination</p>
          <p className="public-route-strip__city">{query.data.destination_city}</p>
        </div>
      </div>
      <LogisticsSection title="Route timeline" detail="Shipment scans">
        {query.data.timeline.length === 0 ? (
          <LogisticsState
            title="No route events yet"
            message="New scans will appear here."
          />
        ) : (
          <ol className="logistics-route" aria-label="Public route timeline">
            {query.data.timeline.map((item, index) => (
              <li className="logistics-route__item" key={`${item.time}-${index}`}>
                <span className="logistics-route__rail" aria-hidden="true">
                  <span className="logistics-route__dot" />
                </span>
                <div className="logistics-route__content">
                  <div className="logistics-route__top">
                    <StatusBadge status={item.status} />
                    <time className="logistics-route__time" dateTime={item.time}>
                      {formatTimestamp(item.time)}
                    </time>
                  </div>
                  {item.public_note && (
                    <p className="logistics-route__note">{item.public_note}</p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </LogisticsSection>
    </LogisticsPage>
  );
}
