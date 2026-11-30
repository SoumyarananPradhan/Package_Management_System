import { useQuery } from "@tanstack/react-query";

type HealthStatus = {
  status: string;
};

async function fetchHealth(): Promise<HealthStatus> {
  const response = await fetch("/healthz");
  if (!response.ok) {
    throw new Error(`Health check returned HTTP ${response.status}`);
  }
  return response.json() as Promise<HealthStatus>;
}

export default function HealthPage() {
  const health = useQuery({
    queryKey: ["health"],
    queryFn: fetchHealth,
    refetchInterval: 15_000,
  });

  const message = health.isPending
    ? "Checking application status..."
    : health.isError
      ? "Application status unavailable"
      : `Application status: ${health.data.status}`;

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6 text-slate-900">
      <section className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-indigo-600">
          Courier Tracker
        </p>
        <h1 className="mt-3 text-3xl font-semibold">Service status</h1>
        <p
          className="mt-6 rounded-lg bg-slate-100 px-4 py-3 text-sm"
          role="status"
          aria-live="polite"
        >
          {message}
        </p>
      </section>
    </main>
  );
}
