import TrackingLookup from "../components/TrackingLookup";
import { LogisticsHeader, LogisticsPage } from "../components/LogisticsUI";

export default function TrackPage() {
  return (
    <LogisticsPage className="track-page">
      <LogisticsHeader eyebrow="Shipment lookup" title="Track a shipment" />
      <section className="logistics-form-panel track-panel">
        <p className="logistics-copy">
          Enter the tracking number printed on your waybill.
        </p>
        <TrackingLookup />
      </section>
    </LogisticsPage>
  );
}
