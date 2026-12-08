import { lazy, Suspense } from "react";

const LandingPage = lazy(() => import("../pages/LandingPage"));

export default function LandingRoute() {
  return (
    <Suspense fallback={<div className="landing-route-fallback" />}>
      <LandingPage />
    </Suspense>
  );
}
