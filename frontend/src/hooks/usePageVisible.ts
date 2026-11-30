import { useEffect, useState } from "react";

export function usePageVisible(): boolean {
  const [visible, setVisible] = useState(
    typeof document === "undefined" ? true : !document.hidden,
  );

  useEffect(() => {
    const onVisibility = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () =>
      document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  return visible;
}

export function shouldPollLive(
  status: string | undefined,
  pageVisible: boolean,
): boolean {
  return status === "OUT_FOR_DELIVERY" && pageVisible;
}
