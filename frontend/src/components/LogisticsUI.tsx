import type { ReactNode } from "react";
import { humanizeStatus } from "./status";

export function LogisticsPage({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`logistics-page ${className}`}>
      <div className="logistics-page__inner">{children}</div>
    </div>
  );
}

export function LogisticsHeader({
  eyebrow,
  title,
  tracking,
  children,
}: {
  eyebrow: string;
  title: string;
  tracking?: string;
  children?: ReactNode;
}) {
  return (
    <header className="logistics-page__header">
      <div>
        <p className="logistics-eyebrow">{eyebrow}</p>
        <h1 className="logistics-title">{title}</h1>
        {tracking && <p className="logistics-copy logistics-tracking">{tracking}</p>}
      </div>
      {children}
    </header>
  );
}

export function LogisticsContent({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`logistics-content ${className}`}>{children}</div>;
}

export function LogisticsSection({
  title,
  detail,
  children,
  className = "",
}: {
  title: string;
  detail?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`logistics-panel ${className}`}>
      <div className="logistics-panel__body">
        <div className="logistics-section-heading">
          <h2>{title}</h2>
          {detail && <p>{detail}</p>}
        </div>
        {children}
      </div>
    </section>
  );
}

const statusTone: Record<string, string> = {
  CREATED: "neutral",
  PICKUP_ASSIGNED: "active",
  PICKED_UP: "active",
  IN_TRANSIT: "active",
  OUT_FOR_DELIVERY: "warning",
  DELIVERY_FAILED: "danger",
  DELIVERED: "success",
  RTO_IN_TRANSIT: "warning",
  RETURNED: "neutral",
  CANCELLED: "neutral",
};

export function StatusBadge({ status }: { status: string }) {
  const tone = statusTone[status] ?? "neutral";
  return (
    <span className={`logistics-status logistics-status--${tone}`}>
      {humanizeStatus(status)}
    </span>
  );
}

export function LogisticsState({
  title,
  message,
  kind = "empty",
  retry,
  busy = false,
}: {
  title: string;
  message?: string;
  kind?: "loading" | "empty" | "error";
  retry?: () => void;
  busy?: boolean;
}) {
  return (
    <div
      className={`logistics-state logistics-state--${kind}`}
      role={kind === "error" ? "alert" : "status"}
      aria-busy={busy || undefined}
    >
      <h2>{title}</h2>
      {message && <p>{message}</p>}
      {retry && (
        <button
          className="logistics-button"
          type="button"
          onClick={retry}
          disabled={busy}
        >
          {busy ? "Retrying" : "Try again"}
        </button>
      )}
    </div>
  );
}

export function LogisticsField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="logistics-field">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
