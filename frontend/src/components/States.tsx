export function LoadingState({ label = "Loading" }: { label?: string }) {
  return (
    <div className="logistics-state logistics-state--loading" role="status" aria-busy="true">
      <h2>{label}</h2>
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
    <div className="logistics-state logistics-state--error" role="alert">
      <h2>{title}</h2>
      {message && <p>{message}</p>}
      {retry && (
        <button className="logistics-button" type="button" onClick={retry}>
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
    <div className="logistics-state logistics-state--empty" role="status">
      <h2>{title}</h2>
      <p>{message}</p>
    </div>
  );
}
