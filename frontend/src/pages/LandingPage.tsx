import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { Link } from "react-router-dom";
import { BRAND_NAME, BRAND_TAGLINE } from "../brand";
import { useAuth } from "../auth/useAuth";
import { portalPathForRole } from "../auth/portal";
import { LoadingState } from "../components/States";
import TrackingLookup from "../components/TrackingLookup";
import TruckScene from "../components/TruckScene";
import { getLandingMotion } from "./landingMotion";
import "./LandingPage.css";

const TruckScene3D = lazy(() => import("../components/TruckScene3D"));

const chapters = [
  {
    frame: 0,
    targetProgress: 0,
    marker: "01 / WAYBILL",
    shortLabel: "Waybill",
    telemetry: "ORIGIN BAY",
    title: "At your service.",
    caption: "Follow recorded scans from collection to delivery.",
  },
  {
    frame: 25,
    targetProgress: 0.24,
    marker: "02 / BOOKED",
    shortLabel: "Booked",
    telemetry: "EXPRESS CORRIDOR",
    title: "The route begins.",
    caption: "A shipment is booked and ready to move.",
  },
  {
    frame: 50,
    targetProgress: 0.56,
    marker: "03 / PICKED UP",
    shortLabel: "Hub Scan",
    telemetry: "HUB GANTRY 500·560·600",
    title: "Scanned at the hub.",
    caption: "Each handoff leaves a clear, time-stamped trail.",
  },
  {
    frame: 75,
    targetProgress: 0.76,
    marker: "04 / OUT FOR DELIVERY",
    shortLabel: "Doorstep",
    telemetry: "LAST-MILE APPROACH",
    title: "At the doorstep.",
    caption: "A one-time code protects the final handoff.",
  },
  {
    frame: 100,
    targetProgress: 1,
    marker: "05 / DELIVERED",
    shortLabel: "Delivered",
    telemetry: "DELIVERY CONFIRMED",
    title: "Delivery complete.",
    caption: "Choose a workspace to book, deliver or coordinate.",
  },
] as const;

function scrollStoryboardToProgress(
  root: HTMLElement,
  targetProgress: number,
  hash?: string,
) {
  const region = root.querySelector<HTMLElement>(".storyboard-scroll-region");
  if (!region) {
    return;
  }

  const start = window.scrollY + region.getBoundingClientRect().top;
  const maxScroll = Math.max(
    0,
    region.getBoundingClientRect().height - window.innerHeight,
  );
  if (hash) {
    window.history.pushState(null, "", hash);
  }
  window.scrollTo({
    top: Math.max(0, start + maxScroll * targetProgress),
    behavior: "smooth",
  });
}

function handlePortalsNavigation(event: ReactMouseEvent<HTMLAnchorElement>) {
  const root = event.currentTarget.closest<HTMLElement>(".landing-storyboard");
  if (!root?.classList.contains("is-animated")) {
    return;
  }

  event.preventDefault();
  scrollStoryboardToProgress(root, 1, "#storyboard-portals");
}

function handleChapterNavigation(
  event: ReactMouseEvent<HTMLAnchorElement>,
  targetProgress: number,
  isFinale: boolean,
) {
  const root = event.currentTarget.closest<HTMLElement>(".landing-storyboard");
  if (!root?.classList.contains("is-animated")) {
    return;
  }

  event.preventDefault();
  scrollStoryboardToProgress(
    root,
    targetProgress,
    isFinale ? "#storyboard-portals" : undefined,
  );
}

function LandingHeader() {
  const { user, loading } = useAuth();

  return (
    <header className="landing-header">
      <Link className="landing-header__brand" to="/">
        {BRAND_NAME}
      </Link>
      <nav aria-label="Landing" className="landing-header__nav">
        <a href="#storyboard-track">Track</a>
        {loading ? (
          <span aria-live="polite">Checking session</span>
        ) : user ? (
          <Link to={portalPathForRole(user.role)}>My portal</Link>
        ) : (
          <Link to="/login">Sign in</Link>
        )}
      </nav>
    </header>
  );
}

function ChapterProgress() {
  return (
    <nav aria-label="Story progress" className="storyboard-progress">
      {chapters.map((chapter, index) => (
        <a
          aria-current={index === 0 ? "step" : undefined}
          aria-label={chapter.marker}
          className="storyboard-progress__tick"
          data-progress-index={index}
          onClick={(event) =>
            handleChapterNavigation(
              event,
              chapter.targetProgress,
              chapter.frame === 100,
            )
          }
          href={
            chapter.frame === 100
              ? "#storyboard-portals"
              : `#storyboard-frame-${chapter.frame}`
          }
          key={chapter.frame}
        >
          <span className="storyboard-progress__label" aria-hidden="true">
            {chapter.shortLabel}
          </span>
          <span className="visually-hidden">{chapter.marker}</span>
        </a>
      ))}
    </nav>
  );
}

function PortalLinks() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div data-chapter-portals="">
        <LoadingState label="Checking your session" />
      </div>
    );
  }

  if (user) {
    return (
      <div className="storyboard-signed-in" data-chapter-portals="">
        <p>You're signed in as {user.full_name}.</p>
        <Link
          className="storyboard-action storyboard-action--primary"
          to={portalPathForRole(user.role)}
        >
          Go to my portal
        </Link>
      </div>
    );
  }

  return (
    <ul className="storyboard-portals" data-chapter-portals="">
      <li className="storyboard-portal storyboard-portal--customer">
        <div>
          <h3>Customer</h3>
          <p>Book a shipment and follow every recorded scan.</p>
        </div>
        <div className="storyboard-portal__actions">
          <Link
            className="storyboard-action storyboard-action--primary"
            to="/login?portal=customer"
          >
            Sign in
          </Link>
          <Link className="storyboard-action" to="/register">
            Register
          </Link>
        </div>
      </li>
      <li className="storyboard-portal">
        <div>
          <h3>Delivery agent</h3>
          <p>Open your assigned pickups and deliveries.</p>
        </div>
        <Link
          className="storyboard-action storyboard-action--primary"
          to="/login?portal=delivery-agent"
        >
          Sign in
        </Link>
      </li>
      <li className="storyboard-portal">
        <div>
          <h3>Operations</h3>
          <p>Coordinate shipments, hubs and agent assignments.</p>
        </div>
        <Link
          className="storyboard-action storyboard-action--primary"
          to="/login?portal=operations"
        >
          Sign in
        </Link>
      </li>
    </ul>
  );
}

export default function LandingPage() {
  const storyboardRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef(0);
  const telemetryRef = useRef<HTMLDivElement>(null);
  const scrollCueRef = useRef<HTMLDivElement>(null);
  const [motionActive, setMotionActive] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);

  const handleWebGLError = useCallback(() => {
    setWebglFailed(true);
  }, []);

  useEffect(() => {
    document.title = `${BRAND_NAME} | ${BRAND_TAGLINE}`;
    const description = document.querySelector<HTMLMetaElement>(
      'meta[name="description"]',
    );
    description?.setAttribute(
      "content",
      `${BRAND_NAME}: follow recorded courier scans from collection to delivery.`,
    );

    const root = storyboardRef.current;
    if (!root || typeof window.matchMedia !== "function") {
      return;
    }

    const motionPreference = window.matchMedia(
      "(min-width: 768px) and (prefers-reduced-motion: no-preference)",
    );
    let disposed = false;
    let requestId = 0;
    let revertMotion: (() => void) | undefined;

    const stopMotion = () => {
      requestId += 1;
      revertMotion?.();
      revertMotion = undefined;
      progressRef.current = 0;
      setMotionActive(false);
      root.classList.remove("is-animated", "is-dark", "is-finale");
      root.style.removeProperty("background-color");
      delete root.dataset.chapter;
      root.querySelectorAll<HTMLElement>(".storyboard-frame").forEach((frame) => {
        frame.inert = false;
        frame.removeAttribute("aria-hidden");
      });
      root
        .querySelectorAll<HTMLAnchorElement>(".storyboard-progress__tick")
        .forEach((tick, index) => {
          if (index === 0) {
            tick.setAttribute("aria-current", "step");
          } else {
            tick.removeAttribute("aria-current");
          }
        });
      root
        .querySelectorAll<HTMLElement>("[data-chapter-overlay]")
        .forEach((overlay) => {
          overlay.style.removeProperty("opacity");
          overlay.style.removeProperty("transform");
          overlay.style.removeProperty("pointer-events");
        });
      root
        .querySelector<HTMLElement>("[data-chapter-portals]")
        ?.style.removeProperty("opacity");
    };

    const startMotion = async () => {
      if (!motionPreference.matches) {
        return;
      }

      const currentRequestId = ++requestId;
      try {
        const [{ gsap }, { ScrollTrigger }] = await Promise.all([
          import("gsap"),
          import("gsap/ScrollTrigger"),
        ]);
        if (
          disposed ||
          currentRequestId !== requestId ||
          !motionPreference.matches
        ) {
          return;
        }

        gsap.registerPlugin(ScrollTrigger);
        const region = root.querySelector<HTMLElement>(
          ".storyboard-scroll-region",
        );
        const scene = root.querySelector<HTMLElement>("[data-pinned-scene]");
        const portalContent = root.querySelector<HTMLElement>(
          "[data-chapter-portals]",
        );
        const frames = root.querySelectorAll<HTMLElement>(".storyboard-frame");
        const overlays = root.querySelectorAll<HTMLElement>(
          "[data-chapter-overlay]",
        );

        if (
          !region ||
          !scene ||
          !portalContent ||
          frames.length !== 5 ||
          overlays.length !== frames.length
        ) {
          throw new Error("The landing scene is missing animation targets.");
        }

        let activeChapter = -1;
        const setActiveChapter = (chapter: number) => {
          if (chapter === activeChapter) {
            return;
          }
          frames.forEach((frame, index) => {
            const active = index === chapter;
            frame.inert = !active;
            if (active) {
              frame.removeAttribute("aria-hidden");
            } else {
              frame.setAttribute("aria-hidden", "true");
            }
            const overlay = overlays.item(index);
            if (overlay) {
              overlay.style.pointerEvents = active ? "auto" : "none";
            }
            const progressTick = root.querySelector<HTMLAnchorElement>(
              `[data-progress-index="${index}"]`,
            );
            if (active) {
              progressTick?.setAttribute("aria-current", "step");
            } else {
              progressTick?.removeAttribute("aria-current");
            }
          });
          activeChapter = chapter;
        };

        const applyProgress = (progress: number) => {
          const normalizedProgress = Math.min(1, Math.max(0, progress));
          progressRef.current = normalizedProgress;
          const motion = getLandingMotion(normalizedProgress);
          const portalOpacity =
            normalizedProgress >= 1 - 1e-6 ? 1 : motion.portalOpacity;

          root.dataset.chapter = String(motion.chapter);
          root.classList.toggle("is-dark", motion.isDarkSurface);
          root.classList.toggle("is-finale", normalizedProgress >= 0.85);
          root.style.backgroundColor = motion.backgroundColor;
          setActiveChapter(motion.chapter);

          overlays.forEach((overlay, index) => {
            const opacity = motion.chapterOpacities[index] ?? 0;
            overlay.style.opacity = String(opacity);
            overlay.style.transform = `translate3d(0, ${(1 - opacity) * 14}px, 0)`;
          });

          portalContent.style.opacity = String(portalOpacity);
          portalContent.style.pointerEvents =
            portalOpacity > 0.25 ? "auto" : "none";

          if (telemetryRef.current) {
            const currentChapter = chapters[motion.chapter];
            const speed = String(motion.speedKmh).padStart(2, "0");
            const stage = currentChapter?.telemetry ?? "TRANSIT";
            telemetryRef.current.textContent = `FLEET 0716 · ${speed} KM/H · ${stage}`;
          }

          if (scrollCueRef.current) {
            const cueOpacity = Math.max(0, 1 - normalizedProgress / 0.06);
            scrollCueRef.current.style.opacity = String(cueOpacity);
          }
        };

        setMotionActive(true);
        root.classList.add("is-animated");
        try {
          applyProgress(0);
          const context = gsap.context(() => {
            const progressState = { value: 0 };
            const timeline = gsap.timeline({
              scrollTrigger: {
                trigger: region,
                start: "top top",
                end: "bottom bottom",
                pin: scene,
                pinSpacing: false,
                scrub: 0.45,
                anticipatePin: 1,
              },
            });
            timeline.to(progressState, {
              value: 1,
              duration: 1,
              ease: "none",
              onUpdate: () => applyProgress(progressState.value),
            });
          }, root);
          revertMotion = () => context.revert();
        } catch (error) {
          stopMotion();
          throw error;
        }
      } catch (error) {
        if (!disposed) {
          console.error(
            "Could not initialize the landing scene animation.",
            error,
          );
        }
      }
    };

    const handleMotionPreference = () => {
      if (motionPreference.matches) {
        void startMotion();
      } else {
        stopMotion();
      }
    };

    motionPreference.addEventListener("change", handleMotionPreference);
    void startMotion();

    return () => {
      disposed = true;
      motionPreference.removeEventListener("change", handleMotionPreference);
      stopMotion();
    };
  }, []);

  const show3D = motionActive && !webglFailed;

  return (
    <div className="landing-storyboard" ref={storyboardRef}>
      <LandingHeader />
      <a
        className="storyboard-skip"
        href="#storyboard-portals"
        onClick={handlePortalsNavigation}
      >
        Skip to sign in
      </a>
      <div className="storyboard-scroll-region">
        {chapters.map((chapter, index) => (
          <section
            aria-labelledby={`storyboard-title-${chapter.frame}`}
            className={`storyboard-frame storyboard-frame--${chapter.frame}`}
            data-frame={chapter.frame}
            data-chapter-index={index}
            id={
              chapter.frame === 100
                ? "storyboard-portals"
                : `storyboard-frame-${chapter.frame}`
            }
            key={chapter.frame}
            tabIndex={chapter.frame === 100 ? -1 : undefined}
          >
            <div className="storyboard-overlay" data-chapter-overlay={index}>
              <header className="storyboard-frame__copy">
                <p className="storyboard-marker">{chapter.marker}</p>
                {chapter.frame === 0 ? (
                  <h1
                    aria-label={`${BRAND_NAME}: ${chapter.caption}`}
                    className="storyboard-promise"
                    id={`storyboard-title-${chapter.frame}`}
                  >
                    <span className="visually-hidden">{BRAND_NAME}: </span>
                    {chapter.caption}
                  </h1>
                ) : (
                  <>
                    <h2 id={`storyboard-title-${chapter.frame}`}>
                      {chapter.title}
                    </h2>
                    <p className="storyboard-caption">{chapter.caption}</p>
                  </>
                )}
              </header>

              {chapter.frame === 0 && (
                <section
                  className="storyboard-track"
                  id="storyboard-track"
                  aria-labelledby="storyboard-track-title"
                >
                  <h2 id="storyboard-track-title">Track a shipment</h2>
                  <p>Enter the number printed on your waybill.</p>
                  <TrackingLookup className="storyboard-track__form" />
                </section>
              )}

              {chapter.frame === 75 && (
                <div
                  className="storyboard-otp"
                  aria-label="One-time delivery code placeholder"
                >
                  <span>DELIVERY CHECK</span>
                  <div aria-hidden="true">
                    {Array.from({ length: 6 }, (_, dot) => (
                      <i key={dot} />
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div
              className="storyboard-scene"
              data-pinned-scene={chapter.frame === 0 ? "" : undefined}
            >
              {chapter.frame === 0 && show3D ? (
                <Suspense
                  fallback={
                    <TruckScene brandName={BRAND_NAME} frame={chapter.frame} />
                  }
                >
                  <TruckScene3D
                    brandName={BRAND_NAME}
                    progressRef={progressRef}
                    onInitError={handleWebGLError}
                  />
                </Suspense>
              ) : (
                <TruckScene brandName={BRAND_NAME} frame={chapter.frame} />
              )}
            </div>

            {chapter.frame === 100 && <PortalLinks />}
          </section>
        ))}
      </div>

      {motionActive && (
        <div className="storyboard-hud-footer" aria-hidden="true">
          <div className="storyboard-telemetry" ref={telemetryRef}>
            FLEET 0716 · 00 KM/H · ORIGIN BAY
          </div>
          <div className="storyboard-scroll-cue" ref={scrollCueRef}>
            <span>SCROLL TO FOLLOW ROUTE</span>
            <span className="storyboard-scroll-cue__arrow">↓</span>
          </div>
        </div>
      )}

      <ChapterProgress />
    </div>
  );
}
