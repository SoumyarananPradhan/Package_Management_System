type TruckSceneProps = {
  brandName: string;
  frame: 0 | 25 | 50 | 75 | 100;
};

const frameVisuals = {
  0: {
    skyFill: "#f6f4ef",
    farTravel: 0,
    wheelAngle: 0,
    showScan: false,
    showHeadlights: false,
  },
  25: {
    skyFill: "#f2efe8",
    farTravel: -28,
    wheelAngle: 45,
    showScan: false,
    showHeadlights: false,
  },
  50: {
    skyFill: "#e6d8bf",
    farTravel: -56,
    wheelAngle: 90,
    showScan: true,
    showHeadlights: false,
  },
  75: {
    skyFill: "#d6c8ad",
    farTravel: -84,
    wheelAngle: 135,
    showScan: false,
    showHeadlights: true,
  },
  100: {
    skyFill: "#f6f4ef",
    farTravel: -108,
    wheelAngle: 180,
    showScan: false,
    showHeadlights: false,
  },
} as const;

function Wheel({ className, angle }: { className: string; angle: number }) {
  return (
    <g className={className} transform={`rotate(${angle})`}>
      <circle cx="0" cy="0" r="44" fill="#14171a" />
      <circle
        cx="0"
        cy="0"
        r="26"
        fill="#f6f4ef"
        stroke="#14171a"
        strokeWidth="2"
      />
      <circle
        cx="0"
        cy="0"
        r="8"
        fill="#b8430a"
        stroke="#14171a"
        strokeWidth="2"
      />
      <path
        d="M0-23V-9M23 0H9M0 23V9M-23 0h14"
        fill="none"
        stroke="#14171a"
        strokeWidth="2"
      />
    </g>
  );
}

function HubSign({
  x,
  prefix,
  scale = 1,
}: {
  x: number;
  prefix: string;
  scale?: number;
}) {
  return (
    <g
      className="truck-scene__sign"
      transform={`translate(${x} 0) scale(${scale})`}
    >
      <path d="M50 312v-38" fill="none" stroke="#14171a" strokeWidth="2" />
      <path
        d="M0 218h100v56H0z"
        fill="#fffefa"
        stroke="#14171a"
        strokeWidth="2"
      />
      <path
        d="M8 226h84v40H8z"
        fill="none"
        stroke="#b8430a"
        strokeWidth="2"
      />
      <text
        x="50"
        y="256"
        textAnchor="middle"
        className="truck-scene__sign-number"
      >
        {prefix}
      </text>
    </g>
  );
}

export default function TruckScene({ brandName, frame }: TruckSceneProps) {
  const { skyFill, farTravel, wheelAngle, showScan, showHeadlights } =
    frameVisuals[frame];
  const doorsOpen = frame === 100;

  return (
    <svg
      className="truck-scene__art"
      viewBox="0 0 1440 600"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
    >
      <rect
        className="truck-scene__sky"
        width="1440"
        height="600"
        fill={skyFill}
      />

      {/* Far architectural skyline */}
      <g
        className="truck-scene__far"
        transform={`translate(${farTravel} 0)`}
      >
        <path d="M-120 412h1760" fill="none" stroke="#9e9a90" strokeWidth="2" />
        <path
          d="M38 412v-82h82v82m18 0v-119h90v119m34 0v-71h113v71"
          fill="none"
          stroke="#77766f"
          strokeWidth="2"
        />
        <path
          d="M148 330h90m-89 17h89m-89 17h89m-89 17h89m-56-70v101m22-101v101"
          fill="none"
          stroke="#77766f"
          strokeWidth="2"
        />
        <path
          d="M356 412v-104h105v104m25 0v-138h81v138m22 0v-90h140v90"
          fill="none"
          stroke="#77766f"
          strokeWidth="2"
        />
        <path
          d="M503 274h53m-46 0v-33h39v33m-31-33v-22h22v22"
          fill="none"
          stroke="#77766f"
          strokeWidth="2"
        />
        <path
          d="M727 412v-122h113v122m18 0v-82h126v82"
          fill="none"
          stroke="#77766f"
          strokeWidth="2"
        />
        <path
          d="M755 313h58m-58 20h58m-58 20h58m-58 20h58m-36-80v100m18-100v100"
          fill="none"
          stroke="#77766f"
          strokeWidth="2"
        />
        <path
          d="M1022 412v-111h123v111m20 0v-79h131v79"
          fill="none"
          stroke="#77766f"
          strokeWidth="2"
        />
        <path
          d="M1060 300v-24h48v24m-43-24v-17h38v17"
          fill="none"
          stroke="#77766f"
          strokeWidth="2"
        />
      </g>

      {/* Midground route signs */}
      <g className="truck-scene__mid">
        <g className="truck-scene__desktop-signs">
          <HubSign x={800} prefix="500" />
          <HubSign x={930} prefix="560" />
          <HubSign x={1060} prefix="600" />
        </g>
        <g className="truck-scene__mobile-signs">
          <HubSign x={590} prefix="500" scale={0.78} />
          <HubSign x={681} prefix="560" scale={0.78} />
          <HubSign x={772} prefix="600" scale={0.78} />
        </g>
      </g>

      {/* Ground road surface */}
      <g className="truck-scene__road">
        <path d="M0 512h1440v88H0z" fill="#d9d5cb" />
        <path
          d="M0 513h1440"
          data-road-baseline=""
          stroke="#14171a"
          strokeWidth="2"
        />
      </g>

      {/* Safe-scaled truck group */}
      <g data-scene-camera="">
        <g className="truck-scene__safe-scale">
          <g data-scene-vehicle="" className="truck-scene__vehicle">
            <ellipse cx="754" cy="506" rx="531" ry="15" fill="#c6c1b6" />
            <rect
              x="270"
              y="286"
              width="692"
              height="203"
              rx="2"
              fill="#b8430a"
              stroke="#14171a"
              strokeWidth="2"
            />
            <path
              d="M284 301h664v174H284z"
              fill="none"
              stroke="#f6f4ef"
              strokeWidth="2"
            />
            <path
              d="M284 469h664"
              fill="none"
              stroke="#14171a"
              strokeWidth="2"
            />
            <text
              x="617"
              y="383"
              textAnchor="middle"
              textLength={doorsOpen ? "490" : "440"}
              lengthAdjust="spacingAndGlyphs"
              className="truck-scene__wordmark"
            >
              {brandName}
            </text>
            <text x="310" y="433" className="truck-scene__fleet">
              FLEET 0716
            </text>
            <path
              d="M278 290v196m12-196v196m644-196v196"
              fill="none"
              stroke="#14171a"
              strokeWidth="2"
            />
            <path
              d="M302 298h24m-24 13h24m-24 13h24"
              stroke="#f6f4ef"
              strokeWidth="2"
            />

            {/* Cab */}
            <path
              d="M962 373h82v116h-82z"
              fill="#14171a"
              stroke="#14171a"
              strokeWidth="2"
            />
            <path
              d="M1044 346h103l83 79v64h-186z"
              fill="#14171a"
              stroke="#14171a"
              strokeWidth="2"
            />
            <path
              d="M1061 359h76l57 56h-133z"
              fill="#d9e0dc"
              stroke="#14171a"
              strokeWidth="2"
            />
            <path
              d="M1202 426h27v34h-27z"
              fill="#b8430a"
              stroke="#f6f4ef"
              strokeWidth="2"
            />
            <path
              d="M1227 417h21v44h-21z"
              fill="#f6f4ef"
              stroke="#14171a"
              strokeWidth="2"
            />
            <path
              d="M1145 347v120m-91-6h187"
              fill="none"
              stroke="#f6f4ef"
              strokeWidth="2"
            />
            <path
              d="M1050 342h-21v-25h39v10"
              fill="#14171a"
              stroke="#14171a"
              strokeWidth="2"
            />
            <path
              d="M1068 317h-36m4 0v-18"
              fill="none"
              stroke="#14171a"
              strokeWidth="2"
            />
            <path
              d="M1247 402h22l-5 17h-17z"
              fill="#b8430a"
              stroke="#14171a"
              strokeWidth="2"
            />

            {/* Clean scan beam for Hub chapter */}
            {showScan && (
              <path
                d="M615 270h6v232h-6z"
                fill="#ff5a1f"
                opacity="0.7"
              />
            )}

            {/* Clean headlight beam projecting forward from cab */}
            {showHeadlights && (
              <path
                d="M1248 424l18-5v24l-18-4z"
                fill="#fff6db"
                opacity="0.6"
              />
            )}

            {/* Open rear door & delivered parcel cleanly behind trailer (no overlap with trailer text) */}
            {doorsOpen ? (
              <g
                className="truck-scene__tailgate-doors"
                data-scene-tailgate-doors=""
              >
                <path
                  d="M270 302l-34 12v168l34-8z"
                  fill="#14171a"
                  stroke="#f6f4ef"
                  strokeWidth="2"
                />
                <path
                  d="M248 330v126"
                  stroke="#b8430a"
                  strokeWidth="2"
                />
                <rect
                  x="182"
                  y="450"
                  width="36"
                  height="34"
                  fill="#e6d8bf"
                  stroke="#14171a"
                  strokeWidth="2"
                />
                <path
                  d="M196 450h8v14h-8z"
                  fill="#b8430a"
                />
              </g>
            ) : (
              <path
                d="M975 378v106m19-106v106"
                fill="none"
                stroke="#f6f4ef"
                strokeWidth="2"
              />
            )}

            <g transform="translate(440 486)">
              <Wheel
                className="truck-scene__wheel truck-scene__wheel--rear"
                angle={wheelAngle}
              />
            </g>
            <g transform="translate(872 486)">
              <Wheel
                className="truck-scene__wheel truck-scene__wheel--trailer"
                angle={wheelAngle}
              />
            </g>
            <g transform="translate(1110 486)">
              <Wheel
                className="truck-scene__wheel truck-scene__wheel--front"
                angle={wheelAngle}
              />
            </g>
            <path d="M306 494h611" stroke="#14171a" strokeWidth="2" />
            <path d="M1210 493h45m-117-13h21" stroke="#14171a" strokeWidth="2" />
          </g>
        </g>
      </g>

      {/* Near road dashes & KM posts */}
      <g className="truck-scene__near">
        <path d="M0 553h1440" stroke="#77766f" strokeWidth="2" />
        <path
          d="M65 545h112m83 0h112m83 0h112m83 0h112m83 0h112m83 0h112m83 0h112"
          stroke="#f6f4ef"
          strokeWidth="2"
        />
        <g className="truck-scene__desktop-posts">
          <g className="truck-scene__km-post" transform="translate(250 520)">
            <path
              d="M0 0h28v64H0z"
              fill="#fffefa"
              stroke="#14171a"
              strokeWidth="2"
            />
            <path
              d="M0 16h28m-28 16h28m-28 16h28"
              stroke="#b8430a"
              strokeWidth="2"
            />
            <text x="14" y="59" textAnchor="middle" className="truck-scene__km">
              KM
            </text>
          </g>
          <g className="truck-scene__km-post" transform="translate(1160 520)">
            <path
              d="M0 0h28v64H0z"
              fill="#fffefa"
              stroke="#14171a"
              strokeWidth="2"
            />
            <path
              d="M0 16h28m-28 16h28m-28 16h28"
              stroke="#b8430a"
              strokeWidth="2"
            />
            <text x="14" y="59" textAnchor="middle" className="truck-scene__km">
              KM
            </text>
          </g>
        </g>
        <g className="truck-scene__mobile-posts">
          <g className="truck-scene__km-post" transform="translate(590 520)">
            <path
              d="M0 0h28v64H0z"
              fill="#fffefa"
              stroke="#14171a"
              strokeWidth="2"
            />
            <path
              d="M0 16h28m-28 16h28m-28 16h28"
              stroke="#b8430a"
              strokeWidth="2"
            />
            <text x="14" y="59" textAnchor="middle" className="truck-scene__km">
              KM
            </text>
          </g>
          <g className="truck-scene__km-post" transform="translate(830 520)">
            <path
              d="M0 0h28v64H0z"
              fill="#fffefa"
              stroke="#14171a"
              strokeWidth="2"
            />
            <path
              d="M0 16h28m-28 16h28m-28 16h28"
              stroke="#b8430a"
              strokeWidth="2"
            />
            <text x="14" y="59" textAnchor="middle" className="truck-scene__km">
              KM
            </text>
          </g>
        </g>
      </g>
    </svg>
  );
}
