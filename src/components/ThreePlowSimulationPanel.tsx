import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Truck,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Gauge,
  Snowflake,
  CheckCircle2,
} from 'lucide-react';
import { PlowCorridor } from '../utils/frostguardLogic';

interface ThreePlowSimulationPanelProps {
  corridors: PlowCorridor[];
  onTriggerRealSweep?: (corridorId: string) => void;
}

function createProceduralAsphaltTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#5a5f6b';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2400; i++) {
      const x = (i * 73) % 256;
      const y = (i * 139) % 256;
      const shade = 68 + ((i * 29) % 52);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 36);
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
    grad.addColorStop(0.65, 'rgba(0, 0, 0, 0.28)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(canvas);
}

export const ThreePlowSimulationPanel: React.FC<ThreePlowSimulationPanelProps> = ({
  corridors,
  onTriggerRealSweep,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [selectedCorridorId, setSelectedCorridorId] = useState<string>(
    corridors[0]?.id || 'PLOW-511-N1'
  );
  const [autopilot, setAutopilot] = useState<boolean>(true);
  const [clearedDriftsCount, setClearedDriftsCount] = useState<number>(0);
  const [totalDriftsCount] = useState<number>(36);
  const [truckSpeedMph, setTruckSpeedMph] = useState<number>(22);
  const [brineRateGpm, setBrineRateGpm] = useState<number>(38);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);

  const autopilotRef = useRef<boolean>(autopilot);
  autopilotRef.current = autopilot;

  const keysRef = useRef<{ w: boolean; s: boolean; a: boolean; d: boolean }>({
    w: false,
    s: false,
    a: false,
    d: false,
  });
  const resetSignalRef = useRef<boolean>(false);

  const activeCorridor =
    corridors.find((c) => c.id === selectedCorridorId) || corridors[0];

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 760;
    const height = container.clientHeight || 380;

    // 1. Scene & Cohesive Atmospheric Horizon Fog
    const SKY_HEX = 0x0b0e14;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(SKY_HEX);
    scene.fog = new THREE.FogExp2(SKY_HEX, 0.0135);

    // 2. Camera
    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 220);
    camera.position.set(0, 7.2, 16);

    // 3. Renderer & Software WebGL Detection
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    const gl = renderer.getContext();
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : '';
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Microsoft Basic Render/i.test(
      String(rendererStr)
    );

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 4. Studio IBL Environment + 3-Point Directional/Hemisphere Lighting
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const hemiLight = new THREE.HemisphereLight(0xc7d8f0, 0x1a1e26, 0.68);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1e0, 2.2);
    keyLight.position.set(16, 28, 18);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x8ea4c8, 0.75);
    rimLight.position.set(-14, 12, -24);
    scene.add(rimLight);

    // 5. Arterial Roadway Deck with Procedural Asphalt Micro-Relief, Snow Banks & Curb Reflector Posts
    const roadGroup = new THREE.Group();
    const asphaltTex = createProceduralAsphaltTexture();
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x1c2028,
      roughness: 0.74,
      metalness: 0.14,
      bumpMap: asphaltTex,
      bumpScale: 0.025,
      roughnessMap: asphaltTex,
    });
    const roadMesh = new THREE.Mesh(new THREE.BoxGeometry(10, 0.25, 110), roadMat);
    roadMesh.position.set(0, -0.125, -25);
    roadMesh.receiveShadow = true;
    roadGroup.add(roadMesh);

    // Brine treated wet track centerline
    const laneStripeMat = new THREE.MeshStandardMaterial({
      color: 0xd4a15e,
      roughness: 0.4,
      emissive: 0x3a2610,
      emissiveIntensity: 0.35,
    });
    for (let z = 12; z >= -72; z -= 6) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 2.4), laneStripeMat);
      dash.position.set(0, 0.02, z);
      roadGroup.add(dash);
    }

    // Curbside snow shoulders
    const shoulderMat = new THREE.MeshStandardMaterial({
      color: 0xdbe4f0,
      roughness: 0.85,
      metalness: 0.05,
    });
    const leftShoulder = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.55, 110), shoulderMat);
    leftShoulder.position.set(-7.25, 0.15, -25);
    const rightShoulder = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.55, 110), shoulderMat);
    rightShoulder.position.set(7.25, 0.15, -25);
    roadGroup.add(leftShoulder, rightShoulder);

    // Roadside reflector snow poles along both shoulders (figure-ground framing)
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x2c3240,
      roughness: 0.5,
      metalness: 0.6,
    });
    const reflectorBandMat = new THREE.MeshStandardMaterial({
      color: 0xd4a15e,
      emissive: 0x8a5a1e,
      emissiveIntensity: 0.65,
      roughness: 0.25,
    });
    for (let z = 8; z >= -72; z -= 10) {
      [-5.15, 5.15].forEach((xSide) => {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.35, 8), poleMat);
        pole.position.set(xSide, 0.68, z);
        const band = new THREE.Mesh(
          new THREE.CylinderGeometry(0.075, 0.075, 0.22, 8),
          reflectorBandMat
        );
        band.position.set(xSide, 1.15, z);
        roadGroup.add(pole, band);
      });
    }

    // Distant Municipal 511 Highway Gantry & Sector Substation Silhouette Landmark in Spawn Vista
    const gantryGroup = new THREE.Group();
    const gantrySteelMat = new THREE.MeshStandardMaterial({
      color: 0x252b37,
      roughness: 0.45,
      metalness: 0.75,
    });
    const leftPylon = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 6.2, 0.45),
      gantrySteelMat
    );
    leftPylon.position.set(-5.6, 3.1, -54);
    const rightPylon = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 6.2, 0.45),
      gantrySteelMat
    );
    rightPylon.position.set(5.6, 3.1, -54);
    const crossTruss = new THREE.Mesh(
      new THREE.BoxGeometry(12.2, 0.65, 0.55),
      gantrySteelMat
    );
    crossTruss.position.set(0, 5.85, -54);
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 1.35, 0.18),
      new THREE.MeshStandardMaterial({
        color: 0x122620,
        roughness: 0.4,
        metalness: 0.3,
      })
    );
    signBoard.position.set(0, 5.85, -53.68);
    gantryGroup.add(leftPylon, rightPylon, crossTruss, signBoard);
    roadGroup.add(gantryGroup);

    scene.add(roadGroup);

    // 6. Composite 9-Part Procedural 511 Municipal Snowplow Rig (THREE.Group) + Contact Shadow
    const plowRig = new THREE.Group();

    // Soft radial contact shadow anchored beneath chassis (y = 0.015)
    const contactShadowTex = createContactShadowTexture();
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const contactShadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 7.2),
      contactShadowMat
    );
    contactShadowMesh.rotation.x = -Math.PI / 2;
    contactShadowMesh.position.set(0, 0.015, -0.3);
    plowRig.add(contactShadowMesh);

    const chassisMat = new THREE.MeshStandardMaterial({
      color: 0x222731,
      roughness: 0.5,
      metalness: 0.7,
    });
    const bodyAmberMat = new THREE.MeshStandardMaterial({
      color: 0xd4a15e,
      roughness: 0.32,
      metalness: 0.35,
    });
    const bladeSteelMat = new THREE.MeshStandardMaterial({
      color: 0x7ab397,
      roughness: 0.28,
      metalness: 0.75,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.12,
      metalness: 0.9,
    });
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 1.6,
      roughness: 0.2,
    });

    // Part 1: Heavy Frame Chassis
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.45, 5.2), chassisMat);
    chassis.position.set(0, 0.55, 0);
    plowRig.add(chassis);

    // Part 2: Operator Cab
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.95, 1.45, 1.85), bodyAmberMat);
    cab.position.set(0, 1.45, -1.1);
    plowRig.add(cab);

    // Part 3: Armored Windshield Visor
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.62, 0.12), glassMat);
    windshield.position.set(0, 1.65, -2.01);
    plowRig.add(windshield);

    // Part 4: V-Hopper Road Salt & Pre-Wet MgCl2 Brine Tank
    const hopper = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.25, 2.75), bodyAmberMat);
    hopper.position.set(0, 1.38, 1.3);
    plowRig.add(hopper);

    // Part 5: Hydraulic Front A-Frame Boom
    const hydraulicBoom = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.28, 1.15), chassisMat);
    hydraulicBoom.position.set(0, 0.48, -2.85);
    plowRig.add(hydraulicBoom);

    // Part 6: Angled 24-Degree Curved Moldboard Plow Blade
    const plowBlade = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.95, 0.28), bladeSteelMat);
    plowBlade.position.set(0, 0.52, -3.45);
    plowBlade.rotation.y = 0.36; // 21 deg cast angle to right shoulder
    plowRig.add(plowBlade);

    // Part 7: Roof Amber Strobe Lightbar
    const beaconBar = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.18, 0.32), beaconMat);
    beaconBar.position.set(0, 2.26, -1.1);
    plowRig.add(beaconBar);

    // Part 8: Rear MgCl2 Spinner Disk
    const spinnerDisk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 0.1, 16),
      bladeSteelMat
    );
    spinnerDisk.position.set(0, 0.38, 2.85);
    plowRig.add(spinnerDisk);

    // Part 9: 4 Heavy Articulated Snow Tires
    const wheelGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.38, 18);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelPositions: Array<[number, number, number]> = [
      [-1.08, 0.48, -1.45],
      [1.08, 0.48, -1.45],
      [-1.08, 0.48, 1.55],
      [1.08, 0.48, 1.55],
    ];
    wheelPositions.forEach(([wx, wy, wz]) => {
      const wheel = new THREE.Mesh(wheelGeo, chassisMat);
      wheel.position.set(wx, wy, wz);
      plowRig.add(wheel);
    });

    plowRig.position.set(0, 0, 8);
    scene.add(plowRig);

    // 7. InstancedMesh Snowdrift Obstacles Along the Corridor (36 Drifts)
    const DRIFT_COUNT = 36;
    const driftGeo = new THREE.DodecahedronGeometry(0.68, 1);
    const driftMat = new THREE.MeshStandardMaterial({
      color: 0xeef4fc,
      roughness: 0.78,
      metalness: 0.04,
    });
    const driftInstanced = new THREE.InstancedMesh(driftGeo, driftMat, DRIFT_COUNT);

    interface DriftState {
      x: number;
      z: number;
      scale: number;
      cleared: boolean;
    }
    const drifts: DriftState[] = [];
    const dummy = new THREE.Object3D();

    const populateDrifts = () => {
      drifts.length = 0;
      for (let i = 0; i < DRIFT_COUNT; i++) {
        const laneX = ((i % 3) - 1) * 2.2 + Math.sin(i * 1.7) * 0.6;
        const zPos = 2 - i * 1.9;
        const scale = 0.75 + (i % 4) * 0.16;
        drifts.push({ x: laneX, z: zPos, scale, cleared: false });
        dummy.position.set(laneX, 0.32 * scale, zPos);
        dummy.scale.set(scale * 1.35, scale * 0.65, scale);
        dummy.updateMatrix();
        driftInstanced.setMatrixAt(i, dummy.matrix);
      }
      driftInstanced.instanceMatrix.needsUpdate = true;
    };
    populateDrifts();
    scene.add(driftInstanced);

    // 8. Falling Snowflakes Particle Field
    const snowCount = isSoftwareGl ? 120 : 260;
    const snowPositions = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      snowPositions[i * 3] = (Math.random() - 0.5) * 28;
      snowPositions[i * 3 + 1] = Math.random() * 14;
      snowPositions[i * 3 + 2] = 15 - Math.random() * 90;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
    const snowMat = new THREE.PointsMaterial({
      color: 0xe2e8f0,
      size: 0.14,
      transparent: true,
      opacity: 0.75,
    });
    const snowPoints = new THREE.Points(snowGeo, snowMat);
    scene.add(snowPoints);

    // Keyboard controls
    const handleKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'w' || e.key === 'ArrowUp') {
        keysRef.current.w = true;
        setAutopilot(false);
      }
      if (k === 's' || e.key === 'ArrowDown') {
        keysRef.current.s = true;
        setAutopilot(false);
      }
      if (k === 'a' || e.key === 'ArrowLeft') {
        keysRef.current.a = true;
        setAutopilot(false);
      }
      if (k === 'd' || e.key === 'ArrowRight') {
        keysRef.current.d = true;
        setAutopilot(false);
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'w' || e.key === 'ArrowUp') keysRef.current.w = false;
      if (k === 's' || e.key === 'ArrowDown') keysRef.current.s = false;
      if (k === 'a' || e.key === 'ArrowLeft') keysRef.current.a = false;
      if (k === 'd' || e.key === 'ArrowRight') keysRef.current.d = false;
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    // Resize listener
    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 760;
      const h = container.clientHeight || 380;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    // 9. Frame Loop with performance.now() delta timing (zero THREE.Clock deprecation warnings)
    let disposed = false;
    let rafId = 0;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const startTimeMs = performance.now();
    let prevTimeMs = startTimeMs;

    const step = () => {
      if (disposed) return;
      const nowMs = performance.now();
      const dt = Math.min((nowMs - prevTimeMs) / 1000, 0.1);
      prevTimeMs = nowMs;
      const elapsed = (nowMs - startTimeMs) / 1000;

      if (resetSignalRef.current) {
        resetSignalRef.current = false;
        plowRig.position.set(0, 0, 8);
        populateDrifts();
        setClearedDriftsCount(0);
      }

      // Beacon pulse & rear brine spinner rotation
      beaconMat.emissiveIntensity = 1.1 + Math.sin(elapsed * 9) * 0.65;
      spinnerDisk.rotation.y += dt * 8.5;

      // Snowplow movement (Autopilot vs WASD manual steering)
      if (autopilotRef.current) {
        plowRig.position.z -= dt * 7.2;
        plowRig.position.x = Math.sin(elapsed * 1.35) * 2.25;
        if (plowRig.position.z < -68) {
          plowRig.position.z = 8;
          populateDrifts();
          setClearedDriftsCount(0);
        }
      } else {
        const fwd = (keysRef.current.w ? 1 : 0) - (keysRef.current.s ? 1 : 0);
        const lat = (keysRef.current.d ? 1 : 0) - (keysRef.current.a ? 1 : 0);
        plowRig.position.z = THREE.MathUtils.clamp(
          plowRig.position.z - fwd * dt * 10.5,
          -68,
          10
        );
        plowRig.position.x = THREE.MathUtils.clamp(
          plowRig.position.x + lat * dt * 6.5,
          -3.4,
          3.4
        );
        setTruckSpeedMph(fwd !== 0 ? 24 : 0);
      }

      // Check blade collision against snowdrifts
      const bladeZ = plowRig.position.z - 3.45;
      const bladeX = plowRig.position.x;
      let newlyCleared = false;
      let totalCleared = 0;

      for (let i = 0; i < drifts.length; i++) {
        const d = drifts[i];
        if (d.cleared) {
          totalCleared++;
          continue;
        }
        if (Math.abs(d.z - bladeZ) < 1.25 && Math.abs(d.x - bladeX) < 2.25) {
          d.cleared = true;
          newlyCleared = true;
          totalCleared++;
          // Cast cleared snow bank to right shoulder curb
          dummy.position.set(5.4 + (i % 2) * 0.4, 0.25, d.z);
          dummy.scale.set(0.45, 0.35, 0.45);
          dummy.updateMatrix();
          driftInstanced.setMatrixAt(i, dummy.matrix);
        }
      }

      if (newlyCleared) {
        driftInstanced.instanceMatrix.needsUpdate = true;
        setClearedDriftsCount(totalCleared);
      }

      // Animate falling snow particles
      const posAttr = snowGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < snowCount; i++) {
        let y = posAttr.getY(i) - dt * 2.8;
        if (y < 0) y = 13.5;
        posAttr.setY(i, y);
      }
      posAttr.needsUpdate = true;

      // Follow camera behind snowplow rig
      camera.position.x = THREE.MathUtils.lerp(camera.position.x, plowRig.position.x * 0.55, 0.12);
      camera.position.z = THREE.MathUtils.lerp(camera.position.z, plowRig.position.z + 11.5, 0.15);
      camera.lookAt(plowRig.position.x * 0.35, 1.1, plowRig.position.z - 8);

      renderer.render(scene, camera);

      if (disposed) return;
      if (isSoftwareGl) {
        timerId = setTimeout(step, 50); // afterDraw 20fps cap on SwiftShader
      } else {
        rafId = requestAnimationFrame(step);
      }
    };

    step();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      if (timerId) clearTimeout(timerId);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('resize', handleResize);
      asphaltTex.dispose();
      contactShadowTex.dispose();
      renderer.dispose();
    };
  }, []);

  const passabilityPreview = Math.min(
    100,
    Math.round((activeCorridor?.passabilityIndex || 52) + (clearedDriftsCount / totalDriftsCount) * 42)
  );

  return (
    <div className="bg-[#111318] border border-[#232630] rounded overflow-hidden">
      {/* Header Bar */}
      <div className="px-4 py-2.5 border-b border-[#232630] bg-[#0d0f13] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Truck className="w-4 h-4 text-[#d4a15e]" />
          <span className="text-xs font-semibold text-[#f3f4f6]">
            3D Tactical 511 Snowplow &amp; Corridor Digital Twin
          </span>
          <span className="text-[11px] font-mono text-[#8e95a5]">
            WASD / Arrow Steerable · Pre-Wet MgCl₂ Brine Physics
          </span>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={selectedCorridorId}
            onChange={(e) => {
              setSelectedCorridorId(e.target.value);
              resetSignalRef.current = true;
            }}
            className="bg-[#161920] border border-[#232630] rounded px-2.5 py-1 text-xs text-[#f3f4f6]"
          >
            {corridors.map((c) => (
              <option key={c.id} value={c.id}>
                {c.routeName} ({c.assignedTruckCallsign})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setAutopilot((prev) => !prev)}
            className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
              autopilot
                ? 'bg-[#7ab397]/15 text-[#7ab397] border-[#7ab397]/40'
                : 'bg-[#161920] text-[#f3f4f6] border-[#232630]'
            }`}
          >
            {autopilot ? '511 Autopilot: ON' : 'Manual WASD Mode'}
          </button>

          <button
            type="button"
            onClick={() => {
              resetSignalRef.current = true;
            }}
            className="px-2 py-1 rounded text-xs bg-[#161920] hover:bg-[#1c2029] text-[#9ca3af] border border-[#232630] inline-flex items-center gap-1"
            title="Reset Corridor Drifts"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
      </div>

      {/* 3D Canvas Viewport */}
      <div className="relative h-[360px] w-full bg-[#0b0e14]">
        <div ref={mountRef} className="w-full h-full" />

        {/* Top-Left Minimal Solid Readout (No backdrop-filter over WebGL) */}
        <div className="absolute top-3 left-3 bg-[#0d0f14] border border-[#232630] rounded px-3 py-1.5 text-xs pointer-events-none">
          <div className="flex items-center gap-2 font-mono text-[11px] text-[#9ca3af]">
            <Snowflake className="w-3.5 h-3.5 text-[#7ab397]" />
            <span>
              {activeCorridor?.assignedTruckCallsign || 'MPLS-511-RIG-04'} · Drifts Cleared:{' '}
              <strong className="text-[#f3f4f6]">
                {clearedDriftsCount}/{totalDriftsCount}
              </strong>
            </span>
            <span className="text-[#7ab397]">Passability: {passabilityPreview}/100</span>
          </div>
        </div>

        {/* Collapsible Bottom Control Dock (<= 15% viewport footprint, solid surface) */}
        <div className="absolute bottom-3 left-3 right-3 flex justify-between items-end pointer-events-none">
          <div className="bg-[#0d0f14] border border-[#232630] rounded px-3 py-2 pointer-events-auto max-w-xl">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 text-xs">
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#d4a15e]">
                  <Gauge className="w-3.5 h-3.5" />
                  {truckSpeedMph} mph
                </span>
                <span className="font-mono text-[11px] text-[#9ca3af]">
                  Brine Flow: {brineRateGpm} gal/lane-mi
                </span>
                <span className="text-[11px] text-[#8e95a5] hidden sm:inline">
                  Press <kbd className="px-1 py-0.5 bg-[#161920] border border-[#232630] rounded">W</kbd>
                  <kbd className="px-1 py-0.5 bg-[#161920] border border-[#232630] rounded ml-0.5">A</kbd>
                  <kbd className="px-1 py-0.5 bg-[#161920] border border-[#232630] rounded ml-0.5">S</kbd>
                  <kbd className="px-1 py-0.5 bg-[#161920] border border-[#232630] rounded ml-0.5">D</kbd> to steer blade
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDockCollapsed((c) => !c)}
                className="text-[#8e95a5] hover:text-[#f3f4f6] p-0.5"
                title="Toggle Telemetry Controls"
              >
                {dockCollapsed ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {!dockCollapsed && (
              <div className="mt-2 pt-2 border-t border-[#232630] flex flex-wrap items-center gap-3 text-xs">
                <label className="flex items-center gap-2 text-[11px] text-[#9ca3af]">
                  <span>Brine Rate:</span>
                  <input
                    type="range"
                    min={15}
                    max={65}
                    value={brineRateGpm}
                    onChange={(e) => setBrineRateGpm(Number(e.target.value))}
                    className="w-24 accent-[#7ab397]"
                  />
                </label>

                {onTriggerRealSweep && activeCorridor && (
                  <button
                    type="button"
                    onClick={() => onTriggerRealSweep(activeCorridor.id)}
                    className="px-2.5 py-1 rounded bg-[#7ab397] hover:bg-[#6ca387] text-[#0a0b0e] font-semibold text-[11px] inline-flex items-center gap-1 transition-colors"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Commit 511 Sweep to EOC Telemetry
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
