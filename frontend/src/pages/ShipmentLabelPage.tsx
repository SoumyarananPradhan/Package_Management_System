import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import { api, ApiError } from "../api/client";
import { LogisticsPage, LogisticsState } from "../components/LogisticsUI";
import "./shipment-label.css";

export default function ShipmentLabelPage() {
  const id = Number(useParams().id);
  const { user } = useAuth();
  useEffect(() => {
    document.body.classList.add("printing-shipment-label");
    return () => document.body.classList.remove("printing-shipment-label");
  }, []);

  const detail = useQuery({
    queryKey: ["shipment", id],
    queryFn: () => api.shipment(id),
    enabled: Number.isSafeInteger(id) && id > 0,
  });
  const shipment = detail.data;

  if (!Number.isSafeInteger(id) || id < 1) {
    return (
      <LogisticsPage>
        <LogisticsState title="Shipment not found" kind="error" />
      </LogisticsPage>
    );
  }
  if (detail.isPending) {
    return (
      <LogisticsPage>
        <LogisticsState title="Loading shipment label" kind="loading" busy />
      </LogisticsPage>
    );
  }
  if (detail.isError || !shipment) {
    const notFound = detail.error instanceof ApiError && detail.error.status === 404;
    return (
      <LogisticsPage>
        <LogisticsState
          title={notFound ? "Shipment not found" : "Could not load shipment"}
          message={detail.error?.message}
          kind="error"
          retry={() => void detail.refetch()}
          busy={detail.isFetching}
        />
      </LogisticsPage>
    );
  }

  const canPrint =
    user?.role === "OPS" ||
    user?.role === "OWNER" ||
    (user?.role === "CUSTOMER" && shipment.customer === user.id);
  if (!canPrint) {
    return (
      <LogisticsPage>
        <LogisticsState title="Shipment not found" kind="error" />
      </LogisticsPage>
    );
  }

  const publicTrackingUrl = new URL(
    `/track/${encodeURIComponent(shipment.tracking_number)}`,
    window.location.origin,
  ).toString();

  return (
    <LogisticsPage className="shipment-label-page">
      <div className="shipment-label-actions">
        <Link
          className="logistics-button"
          to={`/app/shipments/${shipment.id}`}
        >
          Back to shipment
        </Link>
        <button
          className="logistics-button logistics-button--primary"
          type="button"
          onClick={() => window.print()}
        >
          Print
        </button>
      </div>

      <article className="shipment-label-sheet" aria-label="Shipment label">
        <header className="shipment-label-header">
          <p>Shipment label</p>
          <h1>{shipment.tracking_number}</h1>
        </header>

        <section className="shipment-label-hubs" aria-label="Shipment hubs">
          <div>
            <h2>Origin hub</h2>
            <p>Hub {shipment.origin_hub}</p>
          </div>
          <div>
            <h2>Destination hub</h2>
            <p>Hub {shipment.destination_hub}</p>
          </div>
        </section>

        <div className="shipment-label-parties">
          <section aria-label="Sender">
            <h2>Sender</h2>
            <address>
              <strong>{shipment.sender_name}</strong>
              <br />
              <span className="shipment-label-address">
                {shipment.sender_address}
              </span>
              <br />
              PIN {shipment.sender_pincode}
            </address>
          </section>
          <section aria-label="Recipient">
            <h2>Recipient</h2>
            <address>
              <strong>{shipment.recipient_name}</strong>
              <br />
              <span className="shipment-label-address">
                {shipment.recipient_address}
              </span>
              <br />
              PIN {shipment.recipient_pincode}
            </address>
          </section>
        </div>

        <footer className="shipment-label-footer">
          <div className="shipment-label-qr">
            <QRCodeSVG
              value={publicTrackingUrl}
              size={128}
              level="M"
              marginSize={4}
              title="QR code for public tracking"
            />
            <p>Scan for public tracking</p>
          </div>
          <p className="shipment-label-weight">
            <span>Weight</span>
            {shipment.weight_grams.toLocaleString("en-IN")} g
          </p>
        </footer>
      </article>
    </LogisticsPage>
  );
}
