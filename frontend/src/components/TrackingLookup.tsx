import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";

const trackingNumberPattern = /^CT[0-9A-HJKMNP-TV-Z]{12}$/;

export default function TrackingLookup({ className = "" }: { className?: string }) {
  const navigate = useNavigate();
  const [trackingNumber, setTrackingNumber] = useState("");
  const [error, setError] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedNumber = trackingNumber.trim().toUpperCase();
    if (!trackingNumberPattern.test(normalizedNumber)) {
      setError("Enter a valid CT tracking number");
      return;
    }

    navigate(`/track/${normalizedNumber}`);
  }

  return (
    <form
      className={`logistics-form-actions track-form ${className}`}
      onSubmit={handleSubmit}
    >
      <label className="logistics-field-stack track-form__field" htmlFor="tracking-number">
        Tracking number
        <input
          id="tracking-number"
          className="logistics-control logistics-tracking"
          placeholder="CT0123456789AB"
          type="text"
          inputMode="text"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "tracking-error" : undefined}
          value={trackingNumber}
          onChange={(event) => {
            setTrackingNumber(event.target.value);
            setError("");
          }}
        />
      </label>
      <button className="logistics-button logistics-button--primary" type="submit">
        Track
      </button>
      {error && (
        <p id="tracking-error" className="logistics-validation track-form__error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
