import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { useAuth } from "../auth/useAuth";
import {
  LogisticsField,
  LogisticsHeader,
  LogisticsPage,
  LogisticsSection,
  LogisticsState,
  StatusBadge,
} from "../components/LogisticsUI";
import { formatTimestamp } from "../utils/datetime";

const labels: Record<string, string> = {
  PICKED_UP: "Mark picked up",
  IN_TRANSIT: "Record hub scan",
  OUT_FOR_DELIVERY: "Start delivery",
  DELIVERED: "Confirm delivery",
  DELIVERY_FAILED: "Mark delivery failed",
  RTO_IN_TRANSIT: "Start return to origin",
  RETURNED: "Mark returned",
  CANCELLED: "Cancel shipment",
};

export default function ShipmentDetailPage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const { user } = useAuth();
  const qc = useQueryClient();
  const detail = useQuery({
    queryKey: ["shipment", id],
    queryFn: () => api.shipment(id),
    enabled: Number.isFinite(id),
  });
  const shipment = detail.data;
  const hubs = useQuery({
    queryKey: ["ops-hubs"],
    queryFn: api.opsHubs,
    enabled:
      (user?.role === "OPS" || user?.role === "OWNER") &&
      Boolean(shipment?.allowed_transitions.includes("IN_TRANSIT")),
  });
  const [otp, setOtp] = useState("");
  const [reason, setReason] = useState("");
  const [hub, setHub] = useState("");
  const [share, setShare] = useState(false);
  const [locationError, setLocationError] = useState("");
  const [actionError, setActionError] = useState("");
  const [sampleBusy, setSampleBusy] = useState(false);
  const keys = useRef(new Map<string, string>());
  const isActiveDelivery =
    shipment?.status === "OUT_FOR_DELIVERY" &&
    shipment.allowed_transitions.includes("DELIVERY_FAILED");

  useEffect(() => {
    if (!share || !isActiveDelivery || !navigator.geolocation) return;
    let stopped = false;
    const send = () =>
      navigator.geolocation.getCurrentPosition(
        (position) => {
          if (stopped) return;
          void api
            .sendLocation({
              lat: String(position.coords.latitude),
              lng: String(position.coords.longitude),
            })
            .catch((error: unknown) =>
              setLocationError(
                error instanceof Error
                  ? error.message
                  : "Could not send location.",
              ),
            );
        },
        (error) => {
          if (stopped) return;
          setLocationError(
            error.code === error.PERMISSION_DENIED
              ? "Location permission was denied. Enable it in browser settings to share."
              : error.message,
          );
          setShare(false);
        },
        { enableHighAccuracy: true, maximumAge: 0 },
      );
    send();
    const timer = window.setInterval(send, 15_000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [share, isActiveDelivery]);

  const transition = useMutation({
    mutationFn: ({ to, key }: { to: string; key: string; intent: string }) =>
      api.transition(
        id,
        {
          to_status: to,
          ...(to === "DELIVERED" ? { otp } : {}),
          ...(to === "DELIVERY_FAILED" ? { reason } : {}),
          ...(to === "IN_TRANSIT"
            ? { hub_id: Number(hub || shipment?.origin_hub) }
            : {}),
        },
        key,
      ),
    onSuccess: async (_, vars) => {
      keys.current.delete(vars.intent);
      setActionError("");
      setOtp("");
      setReason("");
      setLocationError("");
      if (vars.to === "DELIVERED" || vars.to === "DELIVERY_FAILED") {
        setShare(false);
      }
      if (
        user?.role === "AGENT" &&
        (vars.to === "PICKED_UP" || vars.to === "DELIVERED")
      ) {
        await Promise.all([
          qc.invalidateQueries({ queryKey: ["agent-tasks"] }),
          qc.invalidateQueries({ queryKey: ["ops-shipments"] }),
          qc.invalidateQueries({ queryKey: ["ops-summary"] }),
        ]);
        navigate("/app/tasks", { replace: true });
        return;
      }
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["shipment", id] }),
        qc.invalidateQueries({ queryKey: ["agent-tasks"] }),
        qc.invalidateQueries({ queryKey: ["ops-shipments"] }),
        qc.invalidateQueries({ queryKey: ["ops-summary"] }),
      ]);
    },
    onError: async (error: unknown) => {
      setActionError(
        error instanceof ApiError && error.status === 409
          ? "This shipment changed before the action was saved. Latest status and available actions have been refreshed."
          : error instanceof Error
            ? error.message
            : "Action failed.",
      );
      if (error instanceof ApiError && error.status === 409) {
        await detail.refetch();
      }
    },
  });

  const act = (to: string) => {
    const intent = JSON.stringify([
      to,
      to === "DELIVERED" ? otp : "",
      to === "DELIVERY_FAILED" ? reason : "",
      to === "IN_TRANSIT" ? hub : "",
    ]);
    let key = keys.current.get(intent);
    if (!key) {
      key = crypto.randomUUID();
      keys.current.set(intent, key);
    }
    transition.mutate({ to, key, intent });
  };

  const sendSample = async () => {
    setSampleBusy(true);
    setLocationError("");
    try {
      await api.sendLocation({ lat: "12.9716", lng: "77.5946" });
    } catch (error) {
      setLocationError(
        error instanceof Error ? error.message : "Could not send location.",
      );
    } finally {
      setSampleBusy(false);
    }
  };

  if (!Number.isFinite(id)) {
    return (
      <LogisticsPage>
        <LogisticsState title="Invalid shipment" kind="error" />
      </LogisticsPage>
    );
  }
  if (detail.isPending) {
    return (
      <LogisticsPage>
        <LogisticsState title="Loading shipment" kind="loading" busy />
      </LogisticsPage>
    );
  }
  if (detail.isError || !shipment) {
    return (
      <LogisticsPage>
        <LogisticsState
          title="Could not load shipment"
          message={detail.error?.message}
          kind="error"
          retry={() => void detail.refetch()}
          busy={detail.isFetching}
        />
      </LogisticsPage>
    );
  }

  return (
    <LogisticsPage className="logistics-detail">
      <LogisticsHeader
        eyebrow="Shipment record"
        title="Shipment detail"
        tracking={shipment.tracking_number}
      >
        <div className="logistics-detail__header-actions">
          <StatusBadge status={shipment.status} />
          {(user?.role === "OPS" ||
            user?.role === "OWNER" ||
            (user?.role === "CUSTOMER" && shipment.customer === user.id)) && (
            <Link
              className="logistics-button"
              to={`/app/shipments/${id}/label`}
            >
              Print label
            </Link>
          )}
        </div>
      </LogisticsHeader>

      <div className="logistics-detail-grid">
        <div className="logistics-stack">
          <LogisticsSection title="Consignment facts" detail="Recorded shipment data">
            <dl className="logistics-fields">
              <LogisticsField label="Recipient">{shipment.recipient_name}</LogisticsField>
              <LogisticsField label="Weight">{shipment.weight_grams} g</LogisticsField>
              <LogisticsField label="Declared value">
                {"₹"}{(shipment.declared_value_paise / 100).toFixed(2)}
              </LogisticsField>
              <LogisticsField label="Shipping price">
                {"₹"}{(shipment.price_paise / 100).toFixed(2)}
              </LogisticsField>
              <LogisticsField label="Delivery attempts">
                {shipment.delivery_attempts}
              </LogisticsField>
              <LogisticsField label="Origin hub">{shipment.origin_hub}</LogisticsField>
              <LogisticsField label="Destination hub">
                {shipment.destination_hub}
              </LogisticsField>
            </dl>
          </LogisticsSection>

          <LogisticsSection title="Route record" detail="Latest event first">
            {shipment.timeline.length === 0 ? (
              <LogisticsState
                title="No route events yet"
                message="Shipment scans will appear here."
              />
            ) : (
              <ol className="logistics-route" aria-label="Shipment route timeline">
                {shipment.timeline.map((item, index) => (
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
        </div>

        <div className="logistics-stack">
          {shipment.allowed_transitions.length > 0 && (
            <LogisticsSection title="Next action" detail="Available for this shipment">
              <div className="logistics-form-grid">
                {shipment.allowed_transitions.includes("DELIVERED") && (
                  <label className="logistics-form-field">
                    <span>Delivery OTP</span>
                    <input
                      aria-label="Delivery OTP"
                      inputMode="numeric"
                      maxLength={6}
                      value={otp}
                      onChange={(event) => setOtp(event.target.value.replace(/\D/g, ""))}
                      className="logistics-control logistics-tracking"
                      placeholder="6-digit code"
                    />
                  </label>
                )}
                {shipment.allowed_transitions.includes("DELIVERY_FAILED") && (
                  <label className="logistics-form-field">
                    <span>Failure reason</span>
                    <input
                      aria-label="Failure reason"
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      className="logistics-control"
                      placeholder="Reason delivery failed"
                    />
                  </label>
                )}
                {shipment.allowed_transitions.includes("IN_TRANSIT") && (
                  <label className="logistics-form-field">
                    <span>Hub scan</span>
                    <select
                      aria-label="Hub scan"
                      value={hub || String(shipment.origin_hub)}
                      onChange={(event) => setHub(event.target.value)}
                      className="logistics-control"
                      disabled={hubs.isPending || !hubs.data?.length}
                    >
                      <option value={String(shipment.origin_hub)}>
                        {hubs.data?.find((item) => item.id === shipment.origin_hub)
                          ? `${hubs.data.find((item) => item.id === shipment.origin_hub)?.name} · ${hubs.data.find((item) => item.id === shipment.origin_hub)?.city}`
                          : "Loading hub options"}
                      </option>
                      {hubs.data
                        ?.filter((item) => item.id !== shipment.origin_hub)
                        .map((item) => (
                          <option key={item.id} value={String(item.id)}>
                            {item.name} · {item.city}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
              </div>

              {hubs.isError &&
                shipment.allowed_transitions.includes("IN_TRANSIT") && (
                  <p className="logistics-alert" role="alert">
                    Could not load hub options: {hubs.error.message}
                  </p>
                )}
              {actionError && <p className="logistics-alert" role="alert">{actionError}</p>}
              <div className="logistics-actions">
                {shipment.allowed_transitions.map((to) => (
                  <button
                    className={`logistics-button ${to === "CANCELLED" ? "logistics-button--danger" : "logistics-button--primary"}`}
                    key={to}
                    type="button"
                    disabled={
                      transition.isPending ||
                      (to === "DELIVERED" && otp.length !== 6) ||
                      (to === "DELIVERY_FAILED" && !reason.trim()) ||
                      (to === "IN_TRANSIT" && (hubs.isPending || !hubs.data?.length))
                    }
                    onClick={() => act(to)}
                  >
                    {transition.isPending && transition.variables?.to === to
                      ? "Saving"
                      : labels[to] ?? to.replaceAll("_", " ")}
                  </button>
                ))}
              </div>
            </LogisticsSection>
          )}

          {user?.role === "CUSTOMER" && shipment.delivery_otp && (
            <section className="logistics-panel logistics-panel__body" aria-label="Delivery code">
              <p className="logistics-eyebrow">For the customer</p>
              <h2>Delivery OTP</h2>
              <p className="logistics-otp__value" aria-label="Delivery OTP">
                {shipment.delivery_otp}
              </p>
              <p className="logistics-note">Share this code with the delivery agent in person.</p>
            </section>
          )}

          {user?.role === "AGENT" && (
            <LogisticsSection title="Location sharing">
              <p className="logistics-note">
                Your location is sent every 15 seconds while this delivery is active.
              </p>
              <label className="logistics-checkbox-row">
                <input
                  type="checkbox"
                  checked={share && Boolean(isActiveDelivery)}
                  disabled={!isActiveDelivery}
                  onChange={(event) => {
                    if (event.target.checked && !navigator.geolocation) {
                      setLocationError("This browser does not support location sharing.");
                      return;
                    }
                    setLocationError("");
                    setShare(event.target.checked);
                  }}
                />
                Share location
              </label>
              {!isActiveDelivery && (
                <p className="logistics-note">
                  Location sharing is available during an active delivery only.
                </p>
              )}
              {locationError && <p className="logistics-alert" role="alert">{locationError}</p>}
              {import.meta.env.VITE_DEMO_MODE === "true" && (
                <button
                  className="logistics-button"
                  type="button"
                  disabled={!isActiveDelivery || sampleBusy}
                  onClick={() => void sendSample()}
                >
                  {sampleBusy ? "Sending" : "Send sample location"}
                </button>
              )}
            </LogisticsSection>
          )}
        </div>
      </div>
    </LogisticsPage>
  );
}
