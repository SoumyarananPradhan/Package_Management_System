import { useEffect, useRef } from "react";
import * as THREE from "three";
import {
  DOORSTEP_CURB_X,
  HUB_GANTRY_X,
  getLandingMotion,
} from "../pages/landingMotion";

type TruckScene3DProps = {
  brandName: string;
  progressRef: React.RefObject<number>;
  onInitError?: () => void;
};

function createLiveryTexture(brandName: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 320;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#B8430A";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Architectural white border frame
    ctx.strokeStyle = "#F6F4EF";
    ctx.lineWidth = 4;
    ctx.strokeRect(22, 22, canvas.width - 44, canvas.height - 44);

    // Subtle dark structural seam lines
    ctx.strokeStyle = "#14171A";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(42, 0);
    ctx.lineTo(42, canvas.height);
    ctx.moveTo(canvas.width - 42, 0);
    ctx.lineTo(canvas.width - 42, canvas.height);
    ctx.moveTo(22, canvas.height - 44);
    ctx.lineTo(canvas.width - 22, canvas.height - 44);
    ctx.stroke();

    // Brand wordmark
    ctx.fillStyle = "#FFFEFA";
    ctx.font = '700 128px "IBM Plex Sans Condensed", "IBM Plex Sans", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(brandName, canvas.width / 2, 146, 760);

    // Fleet serial
    ctx.fillStyle = "#14171A";
    ctx.font = '600 26px "IBM Plex Mono", monospace';
    ctx.textAlign = "left";
    ctx.fillText("FLEET 0716", 68, 240);

    // Three vent lines on top-left corner
    ctx.strokeStyle = "#F6F4EF";
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      ctx.moveTo(68, 52 + i * 16);
      ctx.lineTo(108, 52 + i * 16);
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function createBeamTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, "rgba(255, 234, 184, 0.55)");
    grad.addColorStop(0.45, "rgba(255, 234, 184, 0.16)");
    grad.addColorStop(1, "rgba(255, 234, 184, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 256);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createSignTexture(code: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 144;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#FFFEFA";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = "#14171A";
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);

    ctx.strokeStyle = "#B8430A";
    ctx.lineWidth = 6;
    ctx.strokeRect(18, 18, canvas.width - 36, canvas.height - 36);

    ctx.fillStyle = "#14171A";
    ctx.font = '700 66px "IBM Plex Mono", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(code, canvas.width / 2, canvas.height / 2 + 4);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createWheel(
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  hubMat: THREE.Material,
): THREE.Group {
  const wheel = new THREE.Group();

  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(0.54, 0.54, 0.34, 28),
    tireMat,
  );
  tire.rotation.x = Math.PI / 2;
  tire.castShadow = true;
  wheel.add(tire);

  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.32, 0.36, 20),
    rimMat,
  );
  rim.rotation.x = Math.PI / 2;
  wheel.add(rim);

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 0.39, 16),
    hubMat,
  );
  hub.rotation.x = Math.PI / 2;
  wheel.add(hub);

  // Geometric spokes so wheel spin reads clearly at every angle
  const spokeGeo = new THREE.BoxGeometry(0.56, 0.055, 0.375);
  const spokeA = new THREE.Mesh(spokeGeo, tireMat);
  const spokeB = new THREE.Mesh(spokeGeo, tireMat);
  spokeB.rotation.z = Math.PI / 2;
  wheel.add(spokeA, spokeB);

  return wheel;
}

export default function TruckScene3D({
  brandName,
  progressRef,
  onInitError,
}: TruckScene3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch {
      onInitError?.();
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight,
    );
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.className = "truck-scene-3d__canvas";
    renderer.domElement.setAttribute("aria-hidden", "true");
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const initialColor = new THREE.Color("#F6F4EF");
    scene.background = initialColor.clone();
    scene.fog = new THREE.Fog("#F6F4EF", 28, 72);

    const camera = new THREE.PerspectiveCamera(
      36,
      (container.clientWidth || window.innerWidth) /
        (container.clientHeight || window.innerHeight),
      0.2,
      200,
    );

    // Lighting setup
    const hemiLight = new THREE.HemisphereLight("#FFFEFA", "#B5AFA3", 1.15);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight("#FFF9EE", 1.65);
    sunLight.position.set(16, 24, 18);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 75;
    sunLight.shadow.camera.left = -18;
    sunLight.shadow.camera.right = 18;
    sunLight.shadow.camera.top = 14;
    sunLight.shadow.camera.bottom = -14;
    sunLight.shadow.bias = -0.0006;
    scene.add(sunLight);
    scene.add(sunLight.target);

    const rimLight = new THREE.DirectionalLight("#E6D8BF", 0.55);
    rimLight.position.set(-14, 9, -12);
    scene.add(rimLight);

    // Shared materials (tracked for disposal)
    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(item: T): T => {
      disposables.push(item);
      return item;
    };

    const liveryTex = track(createLiveryTexture(brandName));
    const beamTex = track(createBeamTexture());
    const sign500Tex = track(createSignTexture("500"));
    const sign560Tex = track(createSignTexture("560"));
    const sign600Tex = track(createSignTexture("600"));

    const vermilionMat = track(
      new THREE.MeshStandardMaterial({
        color: "#B8430A",
        roughness: 0.36,
        metalness: 0.12,
      }),
    );
    const liverySideMat = track(
      new THREE.MeshStandardMaterial({
        map: liveryTex,
        roughness: 0.42,
        metalness: 0.08,
      }),
    );
    const inkMat = track(
      new THREE.MeshStandardMaterial({
        color: "#181C20",
        roughness: 0.45,
        metalness: 0.25,
      }),
    );
    const paperMat = track(
      new THREE.MeshStandardMaterial({
        color: "#F6F4EF",
        roughness: 0.65,
        metalness: 0.05,
      }),
    );
    const glassMat = track(
      new THREE.MeshStandardMaterial({
        color: "#D9E0DC",
        roughness: 0.14,
        metalness: 0.48,
      }),
    );
    const tireMat = track(
      new THREE.MeshStandardMaterial({
        color: "#14171A",
        roughness: 0.85,
        metalness: 0.05,
      }),
    );
    const roadMat = track(
      new THREE.MeshStandardMaterial({
        color: "#2C3035",
        roughness: 0.88,
        metalness: 0.04,
      }),
    );
    const groundMat = track(
      new THREE.MeshStandardMaterial({
        color: "#EAE6DC",
        roughness: 0.96,
        metalness: 0.0,
      }),
    );
    const buildingMat = track(
      new THREE.MeshStandardMaterial({
        color: "#DDD7CA",
        roughness: 0.9,
        metalness: 0.02,
      }),
    );
    const buildingEdgeMat = track(
      new THREE.LineBasicMaterial({
        color: "#8A867C",
        transparent: true,
        opacity: 0.55,
      }),
    );
    const cargoInteriorMat = track(
      new THREE.MeshStandardMaterial({
        color: "#202428",
        roughness: 0.8,
        side: THREE.DoubleSide,
      }),
    );

    // ------------------------------------------------------------------
    // World Corridor: Ground, Highway, Lane Marks, Skyline, Milestones
    // ------------------------------------------------------------------
    const ground = new THREE.Mesh(
      track(new THREE.PlaneGeometry(420, 240)),
      groundMat,
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(60, -0.02, 0);
    ground.receiveShadow = true;
    scene.add(ground);

    const road = new THREE.Mesh(
      track(new THREE.BoxGeometry(360, 0.06, 5.4)),
      roadMat,
    );
    road.position.set(60, 0, 0);
    road.receiveShadow = true;
    scene.add(road);

    // Crisp road curb rails
    const curbGeo = track(new THREE.BoxGeometry(360, 0.09, 0.16));
    const curbNear = new THREE.Mesh(curbGeo, inkMat);
    curbNear.position.set(60, 0.03, 2.75);
    const curbFar = new THREE.Mesh(curbGeo, inkMat);
    curbFar.position.set(60, 0.03, -2.75);
    scene.add(curbNear, curbFar);

    // Dashed centerline & kilometer markers along far shoulder
    const dashGeo = track(new THREE.PlaneGeometry(2.4, 0.14));
    const dashMat = track(
      new THREE.MeshBasicMaterial({
        color: "#F6F4EF",
        transparent: true,
        opacity: 0.72,
      }),
    );
    for (let x = -20; x <= 145; x += 6) {
      const dash = new THREE.Mesh(dashGeo, dashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(x, 0.035, 0);
      scene.add(dash);
    }

    const postGeo = track(new THREE.BoxGeometry(0.14, 0.9, 0.14));
    const postCapGeo = track(new THREE.BoxGeometry(0.16, 0.18, 0.16));
    for (let x = 8; x <= 128; x += 16) {
      const post = new THREE.Mesh(postGeo, paperMat);
      post.position.set(x, 0.45, -3.5);
      post.castShadow = true;
      const cap = new THREE.Mesh(postCapGeo, vermilionMat);
      cap.position.set(x, 0.78, -3.5);
      scene.add(post, cap);
    }

    // Minimalist architectural skyline on far side (Z = -18 to -30)
    const skylineSpecs: Array<[number, number, number, number, number]> = [
      [-10, -21, 7, 5.2, 5],
      [3, -24, 5.5, 7.6, 6],
      [16, -22, 8, 4.4, 4.5],
      [29, -24, 6.2, 8.2, 6],
      [41, -21, 9, 5.8, 5],
      [53, -25, 6.5, 7.8, 5.5],
      [78, -22, 8.5, 6.8, 5],
      [94, -24, 6, 7.4, 5.5],
      [108, -20, 7.2, 5.4, 5],
      [124, -22, 9, 6.6, 6],
    ];
    for (const [bx, bz, bw, bh, bd] of skylineSpecs) {
      const bGeo = track(new THREE.BoxGeometry(bw, bh, bd));
      const bMesh = new THREE.Mesh(bGeo, buildingMat);
      bMesh.position.set(bx, bh / 2, bz);
      const edges = new THREE.LineSegments(
        track(new THREE.EdgesGeometry(bGeo)),
        buildingEdgeMat,
      );
      edges.position.copy(bMesh.position);
      scene.add(bMesh, edges);
    }

    // Origin loading bay pad at x = 0
    const originPad = new THREE.Mesh(
      track(new THREE.BoxGeometry(9.5, 0.08, 4.6)),
      paperMat,
    );
    originPad.position.set(-0.5, 0.01, -4.4);
    const originStripe = new THREE.Mesh(
      track(new THREE.BoxGeometry(9.5, 0.09, 0.2)),
      vermilionMat,
    );
    originStripe.position.set(-0.5, 0.02, -2.2);
    scene.add(originPad, originStripe);

    // ------------------------------------------------------------------
    // QORIVO Hub Gantry Arch at HUB_GANTRY_X (x = 68)
    // ------------------------------------------------------------------
    const gantryGroup = new THREE.Group();
    gantryGroup.position.set(HUB_GANTRY_X, 0, 0);

    const pillarGeo = track(new THREE.BoxGeometry(0.5, 5.8, 0.5));
    const leftPillar = new THREE.Mesh(pillarGeo, inkMat);
    leftPillar.position.set(0, 2.9, -3.5);
    leftPillar.castShadow = true;
    const rightPillar = new THREE.Mesh(pillarGeo, inkMat);
    rightPillar.position.set(0, 2.9, 3.5);
    rightPillar.castShadow = true;

    const crossBeam = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.7, 0.55, 7.8)),
      inkMat,
    );
    crossBeam.position.set(0, 5.65, 0);
    crossBeam.castShadow = true;
    gantryGroup.add(leftPillar, rightPillar, crossBeam);

    // Three route beacon boards (500 / 560 / 600) mounted cleanly on the gantry
    const signBoardGeo = track(new THREE.BoxGeometry(0.16, 1.05, 1.85));
    const signTextures = [sign500Tex, sign560Tex, sign600Tex];
    [-2.05, 0, 2.05].forEach((sz, idx) => {
      const signTex = signTextures[idx];
      if (!signTex) return;
      const signFaceMat = track(
        new THREE.MeshBasicMaterial({ map: signTex }),
      );
      const board = new THREE.Mesh(signBoardGeo, [
        signFaceMat,
        signFaceMat,
        inkMat,
        inkMat,
        inkMat,
        inkMat,
      ]);
      board.position.set(0.32, 5.65, sz);
      gantryGroup.add(board);
    });

    // Translucent vermilion scan laser plane inside the gantry
    const scanPlaneMat = track(
      new THREE.MeshBasicMaterial({
        color: "#FF5A1F",
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const scanPlane = new THREE.Mesh(
      track(new THREE.PlaneGeometry(6.4, 5.1)),
      scanPlaneMat,
    );
    scanPlane.rotation.y = Math.PI / 2;
    scanPlane.position.set(0, 2.65, 0);
    gantryGroup.add(scanPlane);
    scene.add(gantryGroup);

    // ------------------------------------------------------------------
    // Doorstep Arrival Curb & Delivery Plaza at DOORSTEP_CURB_X (x = 114)
    // ------------------------------------------------------------------
    const doorstepGroup = new THREE.Group();
    doorstepGroup.position.set(DOORSTEP_CURB_X, 0, 0);

    const dropPlatform = new THREE.Mesh(
      track(new THREE.BoxGeometry(3.8, 0.16, 3.2)),
      paperMat,
    );
    dropPlatform.position.set(-6.3, 0.08, -3.4);
    dropPlatform.receiveShadow = true;
    doorstepGroup.add(dropPlatform);

    const stepBollard = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.42, 1.25, 0.42)),
      inkMat,
    );
    stepBollard.position.set(-7.6, 0.62, -4.4);
    stepBollard.castShadow = true;
    const bollardLamp = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.45, 0.14, 0.45)),
      track(
        new THREE.MeshBasicMaterial({
          color: "#FF7B3B",
        }),
      ),
    );
    bollardLamp.position.set(-7.6, 1.28, -4.4);
    doorstepGroup.add(stepBollard, bollardLamp);

    const doorstepGlow = new THREE.PointLight("#FF9A52", 0, 14, 1.6);
    doorstepGlow.position.set(-6.3, 2.4, -2.8);
    doorstepGroup.add(doorstepGlow);

    // Confirmation ring on the drop pad
    const dropRingMat = track(
      new THREE.MeshBasicMaterial({
        color: "#FF5A1F",
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
      }),
    );
    const dropRing = new THREE.Mesh(
      track(new THREE.RingGeometry(0.62, 0.84, 32)),
      dropRingMat,
    );
    dropRing.rotation.x = -Math.PI / 2;
    dropRing.position.set(-6.3, 0.175, -3.1);
    doorstepGroup.add(dropRing);
    scene.add(doorstepGroup);

    // ------------------------------------------------------------------
    // QORIVO Courier Truck Assembly (local origin: center of chassis at ground)
    // ------------------------------------------------------------------
    const truckRoot = new THREE.Group();
    const chassisGroup = new THREE.Group();
    truckRoot.add(chassisGroup);

    // Cargo trailer box: length 6.6m (x: -4.2 to +2.4), height 2.35m, width 2.25m
    const boxMaterials = [
      vermilionMat, // +X front wall
      cargoInteriorMat, // -X open rear opening
      vermilionMat, // +Y roof
      inkMat, // -Y floor
      liverySideMat, // +Z right side facing camera
      liverySideMat, // -Z left side
    ];
    // Build hollow-feeling rear by using side walls + roof + floor + front bulkhead
    const trailerOuter = new THREE.Mesh(
      track(new THREE.BoxGeometry(6.6, 2.35, 2.25)),
      boxMaterials,
    );
    trailerOuter.position.set(-0.9, 2.02, 0);
    trailerOuter.castShadow = true;
    trailerOuter.receiveShadow = true;
    chassisGroup.add(trailerOuter);

    // Dark interior recess box just inside rear doors + warm cargo bay light
    const cargoBayBack = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.2, 2.15, 2.05)),
      cargoInteriorMat,
    );
    cargoBayBack.position.set(-3.4, 2.02, 0);
    const cargoBayLight = new THREE.PointLight("#FFE1B5", 0, 7, 1.5);
    cargoBayLight.position.set(-3.8, 2.65, 0);
    chassisGroup.add(cargoBayBack, cargoBayLight);

    // Stacked interior boxes visible when rear doors swing open
    const kraftMat = track(
      new THREE.MeshStandardMaterial({ color: "#E6D8BF", roughness: 0.78 }),
    );
    const stackBoxA = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.75, 0.75, 0.75)),
      kraftMat,
    );
    stackBoxA.position.set(-3.75, 1.32, -0.52);
    const stackBoxB = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.7, 0.65, 0.72)),
      kraftMat,
    );
    stackBoxB.position.set(-3.75, 1.27, 0.48);
    chassisGroup.add(stackBoxA, stackBoxB);

    // Rear hinged cargo doors at x = -4.2
    const doorGeo = track(new THREE.BoxGeometry(0.08, 2.2, 1.08));
    const doorMaterials = [
      paperMat, // +X inner face visible when swung open
      inkMat, // -X outer rear face
      inkMat,
      inkMat,
      inkMat,
      inkMat,
    ];
    const leftDoorPivot = new THREE.Group();
    leftDoorPivot.position.set(-4.2, 2.0, -1.08);
    const leftDoorMesh = new THREE.Mesh(doorGeo, doorMaterials);
    leftDoorMesh.position.set(0, 0, 0.54);
    leftDoorMesh.castShadow = true;
    const leftDoorStripe = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.11, 1.9, 0.12)),
      vermilionMat,
    );
    leftDoorStripe.position.set(0, 0, 0.85);
    leftDoorPivot.add(leftDoorMesh, leftDoorStripe);

    const rightDoorPivot = new THREE.Group();
    rightDoorPivot.position.set(-4.2, 2.0, 1.08);
    const rightDoorMesh = new THREE.Mesh(doorGeo, doorMaterials);
    rightDoorMesh.position.set(0, 0, -0.54);
    rightDoorMesh.castShadow = true;
    const rightDoorStripe = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.11, 1.9, 0.12)),
      vermilionMat,
    );
    rightDoorStripe.position.set(0, 0, -0.85);
    rightDoorPivot.add(rightDoorMesh, rightDoorStripe);
    chassisGroup.add(leftDoorPivot, rightDoorPivot);

    // Steel chassis frame rail
    const frameRail = new THREE.Mesh(
      track(new THREE.BoxGeometry(8.9, 0.24, 1.65)),
      inkMat,
    );
    frameRail.position.set(0.35, 0.72, 0);
    frameRail.castShadow = true;
    chassisGroup.add(frameRail);

    // Cab assembly (x: +2.45 to +4.75)
    const cabBody = new THREE.Mesh(
      track(new THREE.BoxGeometry(1.75, 1.85, 2.12)),
      inkMat,
    );
    cabBody.position.set(3.32, 1.72, 0);
    cabBody.castShadow = true;
    chassisGroup.add(cabBody);

    // Sloped aerodynamic nose
    const cabNose = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.95, 1.05, 2.08)),
      inkMat,
    );
    cabNose.position.set(4.32, 1.32, 0);
    cabNose.castShadow = true;
    chassisGroup.add(cabNose);

    // Windshield & side windows
    const windshield = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.12, 0.82, 1.84)),
      glassMat,
    );
    windshield.position.set(4.2, 2.15, 0);
    windshield.rotation.z = 0.28;
    const sideWindow = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.95, 0.68, 2.15)),
      glassMat,
    );
    sideWindow.position.set(3.48, 2.08, 0);
    chassisGroup.add(windshield, sideWindow);

    // Roof aero deflector & telemetry mast
    const deflector = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.85, 0.36, 1.8)),
      inkMat,
    );
    deflector.position.set(2.9, 2.82, 0);
    deflector.rotation.z = -0.22;
    const antenna = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.02, 0.02, 0.45, 8)),
      vermilionMat,
    );
    antenna.position.set(2.72, 3.12, 0);
    chassisGroup.add(deflector, antenna);

    // Vermilion front bumper accent & grille
    const frontAccent = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.12, 0.32, 2.02)),
      vermilionMat,
    );
    frontAccent.position.set(4.8, 0.96, 0);
    chassisGroup.add(frontAccent);

    // Headlamps & tail lamps
    const lampMat = track(
      new THREE.MeshBasicMaterial({
        color: "#FFF6DB",
        transparent: true,
        opacity: 0.4,
      }),
    );
    const tailLampMat = track(
      new THREE.MeshBasicMaterial({
        color: "#FF3D1A",
      }),
    );
    [-0.78, 0.78].forEach((lz) => {
      const lamp = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.08, 0.22, 0.32)),
        lampMat,
      );
      lamp.position.set(4.81, 1.18, lz);
      chassisGroup.add(lamp);

      const tail = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.08, 0.18, 0.24)),
        tailLampMat,
      );
      tail.position.set(-4.21, 0.88, lz * 0.92);
      chassisGroup.add(tail);
    });

    // Volumetric headlight cones + SpotLight
    const beamMat = track(
      new THREE.MeshBasicMaterial({
        map: beamTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const beamGeo = track(new THREE.ConeGeometry(1.75, 11.5, 24, 1, true));
    // Tip is at +Y (+5.75), open base at -Y (-5.75); translate so tip sits at origin and rotateZ(+PI/2) -> +X forward!
    beamGeo.translate(0, -5.75, 0);
    beamGeo.rotateZ(Math.PI / 2);

    const beamLeft = new THREE.Mesh(beamGeo, beamMat);
    beamLeft.position.set(4.85, 1.14, -0.78);
    const beamRight = new THREE.Mesh(beamGeo, beamMat);
    beamRight.position.set(4.85, 1.14, 0.78);
    chassisGroup.add(beamLeft, beamRight);

    const headSpot = new THREE.SpotLight("#FFE7B3", 0, 26, Math.PI / 5, 0.6, 1.4);
    headSpot.position.set(4.85, 1.22, 0);
    headSpot.target.position.set(16, 0.2, 0);
    chassisGroup.add(headSpot, headSpot.target);

    // 6 wheels (rear, mid-trailer, front cab, left & right)
    const wheels: THREE.Group[] = [];
    const axleXs = [-3.05, 1.05, 3.65];
    for (const ax of axleXs) {
      for (const az of [-1.02, 1.02]) {
        const w = createWheel(tireMat, paperMat, vermilionMat);
        w.position.set(ax, 0.54, az);
        truckRoot.add(w);
        wheels.push(w);
      }
    }
    scene.add(truckRoot);

    // Hero delivered parcel that slides from cargo bay to doorstep platform
    const parcelGroup = new THREE.Group();
    const parcelBox = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.82, 0.64, 0.82)),
      kraftMat,
    );
    parcelBox.castShadow = true;
    const parcelTape = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.84, 0.12, 0.2)),
      vermilionMat,
    );
    parcelTape.position.y = 0.28;
    parcelGroup.add(parcelBox, parcelTape);
    scene.add(parcelGroup);

    // ------------------------------------------------------------------
    // Animation & Damped Render Loop
    // ------------------------------------------------------------------
    let rafId = 0;
    let disposed = false;
    let smoothedProgress = progressRef.current ?? 0;
    let pointerX = 0;
    let pointerY = 0;
    const targetBg = new THREE.Color();

    const applyFrame = (p: number, timeSec: number) => {
      const m = getLandingMotion(p);

      // Update sky, fog & lighting intensity smoothly
      targetBg.set(m.backgroundColor);
      scene.background = targetBg;
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.copy(targetBg);
      }

      const duskMix = m.headlightOpacity;
      hemiLight.intensity = 1.15 - duskMix * 0.62;
      sunLight.intensity = 1.65 - duskMix * 0.9;
      rimLight.intensity = 0.55 + duskMix * 0.45;
      groundMat.color.set(m.backgroundColor).lerp(new THREE.Color("#D9D5CB"), 0.25);

      // Idle micro-breathing on stationary phases
      const idleBreath =
        m.speedKmh < 5 ? Math.sin(timeSec * 2.1) * 0.008 : 0;

      truckRoot.position.set(m.truckX, 0, 0);
      chassisGroup.position.y = m.suspensionY + idleBreath;
      chassisGroup.rotation.z = m.truckPitch;
      chassisGroup.rotation.x = m.truckRoll;

      for (const w of wheels) {
        w.rotation.z = -m.wheelRotation;
      }

      // Hub gantry laser pulse
      scanPlaneMat.opacity =
        m.hubScanProgress * (0.28 + 0.1 * Math.sin(timeSec * 14));

      // Headlights & doorstep glow
      beamMat.opacity = duskMix * 0.85;
      lampMat.opacity = 0.35 + duskMix * 0.65;
      headSpot.intensity = duskMix * 16;
      doorstepGlow.intensity = duskMix * 6.5;
      cargoBayLight.intensity = m.doorProgress * 5.2;

      // Rear door swing outward (-115 deg on left pivot, +115 deg on right pivot)
      const doorAngle = m.doorProgress * (Math.PI * 0.64);
      leftDoorPivot.rotation.y = -doorAngle;
      rightDoorPivot.rotation.y = doorAngle;

      // Delivered parcel trajectory from trailer floor out to doorstep plinth
      const px = THREE.MathUtils.lerp(
        DOORSTEP_CURB_X - 3.8,
        DOORSTEP_CURB_X - 6.3,
        m.parcelProgress,
      );
      const py =
        m.parcelProgress < 0.35
          ? 1.18
          : THREE.MathUtils.lerp(
              1.18,
              0.49,
              (m.parcelProgress - 0.35) / 0.65,
            ) +
            Math.sin(m.parcelProgress * Math.PI) * 0.35;
      const pz = THREE.MathUtils.lerp(0, -3.1, m.parcelProgress);
      parcelGroup.position.set(px, py, pz);
      parcelGroup.rotation.y = m.parcelProgress * 0.42;
      parcelGroup.visible = m.doorProgress > 0.05;

      dropRingMat.opacity =
        m.parcelProgress > 0.7
          ? ((m.parcelProgress - 0.7) / 0.3) *
            (0.65 + 0.25 * Math.sin(timeSec * 4))
          : 0;

      // Keep shadow-casting directional light locked around the truck
      sunLight.position.set(m.truckX + 16, 24, 18);
      sunLight.target.position.set(m.truckX, 1.5, 0);
      sunLight.target.updateMatrixWorld();

      // Responsive aspect adjustment so narrow/tall viewports frame cleanly
      const aspect = camera.aspect || 1.6;
      const aspectZoomBack = aspect < 1.35 ? (1.35 - aspect) * 6 : 0;

      camera.fov = m.cameraFov;
      camera.updateProjectionMatrix();
      camera.position.set(
        m.cameraPosition[0] + pointerX * 0.45,
        m.cameraPosition[1] + pointerY * 0.28,
        m.cameraPosition[2] + aspectZoomBack,
      );
      camera.lookAt(
        m.cameraTarget[0],
        m.cameraTarget[1],
        m.cameraTarget[2],
      );
    };

    const handleResize = () => {
      if (disposed) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    const handlePointerMove = (event: PointerEvent) => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      pointerX = (event.clientX / w - 0.5) * 2;
      pointerY = -(event.clientY / h - 0.5) * 2;
    };

    window.addEventListener("resize", handleResize);
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    handleResize();

    const startTime = performance.now();
    const tick = (now: number) => {
      if (disposed) return;
      rafId = window.requestAnimationFrame(tick);
      if (document.hidden) return;

      const targetProgress = progressRef.current ?? 0;
      smoothedProgress += (targetProgress - smoothedProgress) * 0.14;
      if (Math.abs(targetProgress - smoothedProgress) < 0.0002) {
        smoothedProgress = targetProgress;
      }

      applyFrame(smoothedProgress, (now - startTime) * 0.001);
      renderer.render(scene, camera);
    };

    applyFrame(smoothedProgress, 0);
    renderer.render(scene, camera);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("pointermove", handlePointerMove);

      for (const item of disposables) {
        item.dispose();
      }
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [brandName, progressRef, onInitError]);

  return <div className="truck-scene-3d" ref={containerRef} />;
}
