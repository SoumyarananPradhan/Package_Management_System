import { useEffect, useState } from "react";

export default function ColdStartNotice() {
  const [show, setShow] = useState(false);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => setShow(true), 4000);
    const timeout = window.setTimeout(() => setSlow(true), 8000);
    fetch("/healthz")
      .catch(() => undefined)
      .finally(() => {
        if (active) {
          window.clearTimeout(timer);
          window.clearTimeout(timeout);
          setShow(false);
          setSlow(false);
        }
      });
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.clearTimeout(timeout);
    };
  }, []);

  if (!show) return null;
  return (
    <p
      className={`cold-start-notice${slow ? " cold-start-notice--slow" : ""}`}
      role="status"
    >
      {slow
        ? "The server may be cold-starting. This can take a moment."
        : "Checking the server…"}
    </p>
  );
}
