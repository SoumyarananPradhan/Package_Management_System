export function LoadingState({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-6" role="status">
      <p className="text-sm text-slate-600">{label}</p>
    </div>
  );
}

export function ErrorState({
  title = "Could not load this page",
  message,
  retry,
}: {
  title?: string;
  message?: string;
  retry?: () => void;
}) {
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-5" role="alert">
      <h2 className="font-semibold text-red-950">{title}</h2>
      {message && <p className="mt-1 text-sm text-red-800">{message}</p>}
      {retry && (
        <button
          type="button"
          onClick={retry}
          className="mt-3 rounded-md border border-red-300 bg-white px-3 py-2 text-sm font-medium"
        >
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  message,
}: {
  title: string;
  message: string;
}) {
  return (
    <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center">
      <h2 className="font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-slate-600">{message}</p>
    </div>
  );
}
