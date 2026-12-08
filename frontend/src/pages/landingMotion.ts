export type Vec3 = [number, number, number];

export type LandingChapterId = 0 | 1 | 2 | 3 | 4;

export type LandingMotion = {
  progress: number;
  truckX: number;
  truckPitch: number;
  truckRoll: number;
  wheelRotation: number;
  suspensionY: number;
  cameraPosition: Vec3;
  cameraTarget: Vec3;
  cameraFov: number;
  hubScanProgress: number;
  headlightOpacity: number;
  doorProgress: number;
  parcelProgress: number;
  portalOpacity: number;
  backgroundColor: string;
  isDarkSurface: boolean;
  chapter: LandingChapterId;
  chapterOpacities: [number, number, number, number, number];
  /* Derived 2D compatibility / telemetry values */
  cameraScale: number;
  speedKmh: number;
};

type MotionStop = {
  progress: number;
  truckX: number;
  speedKmh: number;
  /* Camera offset relative to [truckX, 0, 0] */
  camOffset: Vec3;
  targetOffset: Vec3;
  cameraFov: number;
  cameraScale: number;
};

/**
 * World-space corridor milestones (in scene meters):
 *   x = 0   : Origin collection bay (01 / WAYBILL)
 *   x = 38  : Open highway cruise (02 / BOOKED)
 *   x = 68  : QORIVO Hub Gantry scan arch (03 / PICKED UP)
 *   x = 104 : Dusk last-mile approach (04 / OUT FOR DELIVERY)
 *   x = 114 : Doorstep curb & cargo bay arrival (05 / DELIVERED)
 */
export const HUB_GANTRY_X = 62;
export const DOORSTEP_CURB_X = 116;

const stops: readonly MotionStop[] = [
  {
    progress: 0,
    truckX: 0,
    speedKmh: 0,
    camOffset: [10.8, 3.8, 15.6],
    targetOffset: [0.6, 2.25, 0],
    cameraFov: 36,
    cameraScale: 1,
  },
  {
    progress: 0.22,
    truckX: 20,
    speedKmh: 62,
    camOffset: [-6.8, 2.15, 13.4],
    targetOffset: [3.2, 1.55, 0],
    cameraFov: 44,
    cameraScale: 1.08,
  },
  {
    progress: 0.44,
    truckX: 46,
    speedKmh: 84,
    camOffset: [-7.2, 7.6, 14.6],
    targetOffset: [2.8, 2.1, 0],
    cameraFov: 38,
    cameraScale: 1.25,
  },
  {
    progress: 0.58,
    truckX: HUB_GANTRY_X - 1.5,
    speedKmh: 48,
    camOffset: [-8.6, 5.8, 13.8],
    targetOffset: [2.4, 2.15, 0],
    cameraFov: 37,
    cameraScale: 1.42,
  },
  {
    progress: 0.76,
    truckX: 98,
    speedKmh: 36,
    camOffset: [11.8, 2.75, 8.8],
    targetOffset: [0.6, 1.85, 0],
    cameraFov: 40,
    cameraScale: 1.8,
  },
  {
    progress: 0.9,
    truckX: DOORSTEP_CURB_X,
    speedKmh: 0,
    camOffset: [-10.6, 3.35, 9.8],
    targetOffset: [1.9, 2.45, -2.2],
    cameraFov: 38,
    cameraScale: 2.2,
  },
  {
    progress: 1,
    truckX: DOORSTEP_CURB_X,
    speedKmh: 0,
    camOffset: [-11.2, 3.35, 9.8],
    targetOffset: [2.4, 2.55, -2.5],
    cameraFov: 37,
    cameraScale: 2.4,
  },
];

const chapterBoundaries = [0.17, 0.39, 0.63, 0.85] as const;

const colorStops = [
  { progress: 0, color: "#F6F4EF" },
  { progress: 0.34, color: "#F2EFE8" },
  { progress: 0.54, color: "#E6D8BF" },
  { progress: 0.68, color: "#25292E" },
  { progress: 0.84, color: "#14171A" },
  { progress: 1, color: "#14171A" },
] as const;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const smoothstep = (value: number) => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function interpolateColor(start: string, end: string, progress: number) {
  const amount = clamp(progress);
  const startChannels = start.match(/[A-Fa-f0-9]{2}/g);
  const endChannels = end.match(/[A-Fa-f0-9]{2}/g);
  if (!startChannels || !endChannels) {
    throw new Error("Landing background colors must be six-digit hex values.");
  }

  const channels = startChannels.map((channel, index) => {
    const from = Number.parseInt(channel, 16);
    const to = Number.parseInt(endChannels[index] ?? channel, 16);
    return Math.round(from + (to - from) * amount)
      .toString(16)
      .padStart(2, "0");
  });
  return `#${channels.join("")}`.toUpperCase();
}

function getRelativeLuminance(hex: string): number {
  const channels = hex.match(/[A-Fa-f0-9]{2}/g);
  if (!channels) return 1;
  const [r, g, b] = channels.map((c) => {
    const v = Number.parseInt(c, 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

function getBackgroundColor(progress: number): string {
  const nextIndex = colorStops.findIndex((stop) => stop.progress >= progress);
  const endIndex = Math.max(
    1,
    nextIndex === -1 ? colorStops.length - 1 : nextIndex,
  );
  const start = colorStops[endIndex - 1];
  const end = colorStops[endIndex];
  if (!start || !end) {
    throw new Error("Landing background color stops are incomplete.");
  }
  const span = Math.max(1e-6, end.progress - start.progress);
  const segmentProgress = (progress - start.progress) / span;
  return interpolateColor(start.color, end.color, smoothstep(segmentProgress));
}

function getChapter(progress: number): LandingChapterId {
  if (progress < chapterBoundaries[0]) return 0;
  if (progress < chapterBoundaries[1]) return 1;
  if (progress < chapterBoundaries[2]) return 2;
  if (progress < chapterBoundaries[3]) return 3;
  return 4;
}

function getChapterOpacities(
  progress: number,
): [number, number, number, number, number] {
  const opacities: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  const fadeWidth = 0.065;

  for (let index = 0; index < chapterBoundaries.length; index += 1) {
    const boundary = chapterBoundaries[index];
    if (boundary === undefined) continue;

    const start = boundary - fadeWidth / 2;
    const end = boundary + fadeWidth / 2;
    if (progress >= start && progress <= end) {
      const fade = smoothstep((progress - start) / fadeWidth);
      opacities[index] = 1 - fade;
      opacities[index + 1] = fade;
      return opacities;
    }
    if (progress < start) {
      opacities[index] = 1;
      return opacities;
    }
  }

  opacities[4] = 1;
  return opacities;
}

/**
 * Catmull-Rom spline helper across sorted MotionStops for Steadicam-smooth
 * camera trajectories without velocity corners at keyframes.
 */
function sampleCatmullRom(
  p0: number,
  p1: number,
  p2: number,
  p3: number,
  t: number,
): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

export function getLandingMotion(progress: number): LandingMotion {
  const p = clamp(progress);
  const nextStopIndex = stops.findIndex((stop) => stop.progress > p);
  const endIndex = Math.max(
    1,
    nextStopIndex === -1 ? stops.length - 1 : nextStopIndex,
  );
  const s0 = stops[Math.max(0, endIndex - 2)]!;
  const s1 = stops[endIndex - 1]!;
  const s2 = stops[endIndex]!;
  const s3 = stops[Math.min(stops.length - 1, endIndex + 1)]!;

  const span = Math.max(1e-6, s2.progress - s1.progress);
  const rawT = clamp((p - s1.progress) / span);
  const easedT = smoothstep(rawT);

  const truckX = lerp(s1.truckX, s2.truckX, easedT);
  const speedKmh = Math.round(lerp(s1.speedKmh, s2.speedKmh, easedT));

  const camOffset: Vec3 = [
    sampleCatmullRom(
      s0.camOffset[0],
      s1.camOffset[0],
      s2.camOffset[0],
      s3.camOffset[0],
      easedT,
    ),
    sampleCatmullRom(
      s0.camOffset[1],
      s1.camOffset[1],
      s2.camOffset[1],
      s3.camOffset[1],
      easedT,
    ),
    sampleCatmullRom(
      s0.camOffset[2],
      s1.camOffset[2],
      s2.camOffset[2],
      s3.camOffset[2],
      easedT,
    ),
  ];

  const targetOffset: Vec3 = [
    sampleCatmullRom(
      s0.targetOffset[0],
      s1.targetOffset[0],
      s2.targetOffset[0],
      s3.targetOffset[0],
      easedT,
    ),
    sampleCatmullRom(
      s0.targetOffset[1],
      s1.targetOffset[1],
      s2.targetOffset[1],
      s3.targetOffset[1],
      easedT,
    ),
    sampleCatmullRom(
      s0.targetOffset[2],
      s1.targetOffset[2],
      s2.targetOffset[2],
      s3.targetOffset[2],
      easedT,
    ),
  ];

  const cameraPosition: Vec3 = [
    truckX + camOffset[0],
    camOffset[1],
    camOffset[2],
  ];
  const cameraTarget: Vec3 = [
    truckX + targetOffset[0],
    targetOffset[1],
    targetOffset[2],
  ];
  const cameraFov = lerp(s1.cameraFov, s2.cameraFov, easedT);
  const cameraScale = lerp(s1.cameraScale, s2.cameraScale, easedT);

  // Wheel circumference factor: 1 meter of travel -> ~1.67 rad (~95.5 deg)
  const wheelRotation = truckX * 1.67;
  const speedFactor = clamp(speedKmh / 85);
  const suspensionY =
    Math.sin(truckX * 1.4) * 0.022 * speedFactor +
    Math.cos(truckX * 0.65) * 0.012 * speedFactor;
  const truckPitch = Math.sin(truckX * 0.9) * 0.008 * speedFactor;
  const truckRoll = Math.cos(truckX * 0.5) * 0.006 * speedFactor;

  // Hub gantry laser scan activates cleanly as truck crosses HUB_GANTRY_X
  const gantryDistance = Math.abs(truckX - HUB_GANTRY_X);
  const hubScanProgress = clamp(1 - gantryDistance / 11);

  // Warm headlights illuminate as dusk settles and remain lit through doorstep arrival
  const headlightOpacity = smoothstep((p - 0.62) / 0.14);

  // Rear cargo doors swing open smoothly after truck arrives at the doorstep curb
  const doorProgress = smoothstep((p - 0.86) / 0.09);
  const parcelProgress = smoothstep((p - 0.9) / 0.09);
  const portalOpacity = smoothstep((p - 0.85) / 0.08);

  const backgroundColor = getBackgroundColor(p);
  const isDarkSurface = getRelativeLuminance(backgroundColor) < 0.28;

  return {
    progress: p,
    truckX,
    truckPitch,
    truckRoll,
    wheelRotation,
    suspensionY,
    cameraPosition,
    cameraTarget,
    cameraFov,
    hubScanProgress,
    headlightOpacity,
    doorProgress,
    parcelProgress,
    portalOpacity,
    backgroundColor,
    isDarkSurface,
    chapter: getChapter(p),
    chapterOpacities: getChapterOpacities(p),
    cameraScale,
    speedKmh,
  };
}
