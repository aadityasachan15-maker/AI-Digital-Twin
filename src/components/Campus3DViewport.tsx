import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CampusBlock, CampusBlockId } from '../types/campus';
import { LNCT_CAMPUS_CENTER, getInterBuildingDistance } from '../data/lnctCampusData';
import { RotateCcw, Compass, Navigation, Eye } from 'lucide-react';

export type MapLayerMode = 'density' | 'energy' | 'assets' | 'mesh';

interface Campus3DViewportProps {
  blocks: CampusBlock[];
  selectedBlockId: CampusBlockId;
  onSelectBlock: (id: CampusBlockId) => void;
  activeLayer: MapLayerMode;
  densityMultiplier: number;
  solarMultiplier: number;
  showWireframe: boolean;
  routeFromId: CampusBlockId;
  routeToId: CampusBlockId;
}

// Convert GPS Lat/Lng to local meters relative to LNCT campus center
function gpsToSceneXZ(lat: number, lng: number): { x: number; z: number } {
  const metersPerDegLat = 111132;
  const metersPerDegLng = 111320 * Math.cos((LNCT_CAMPUS_CENTER.lat * Math.PI) / 180);
  const dx = (lng - LNCT_CAMPUS_CENTER.lng) * metersPerDegLng;
  const dz = -(lat - LNCT_CAMPUS_CENTER.lat) * metersPerDegLat;
  // 1 scene unit = 4 real meters
  return { x: dx / 4, z: dz / 4 };
}

function getLayerColorHex(
  block: CampusBlock,
  layer: MapLayerMode,
  densityMultiplier: number
): number {
  if (layer === 'density') {
    const occ = Math.min(block.maxCapacity, Math.round(block.currentOccupancy * densityMultiplier));
    const ratio = occ / block.maxCapacity;
    if (ratio > 0.85) return 0xe11d48;
    if (ratio > 0.65) return 0xf59e0b;
    if (ratio > 0.35) return 0x06b6d4;
    return 0x10b981;
  }
  if (layer === 'energy') {
    if (!block.relays.acOn && !block.relays.lightsOn) return 0x334155;
    if (block.id === 'substation-solar') return 0xeab308;
    if (block.powerDrawKw > 120) return 0xf97316;
    if (block.powerDrawKw > 60) return 0x3b82f6;
    return 0x6366f1;
  }
  if (layer === 'assets') {
    if (block.healthStatus === 'warning') return 0xf59e0b;
    if (block.healthStatus === 'critical') return 0xef4444;
    return 0x10b981;
  }
  return 0x8b5cf6;
}

function createBuildingLabelSprite(code: string, subtitle: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 72;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(9, 13, 22, 0.88)';
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(6, 6, 244, 60, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#22d3ee';
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(code, 128, 34);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(subtitle.slice(0, 22), 128, 56);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(14.5, 4.1, 1);
  return sprite;
}

function createParkedBusMesh(): THREE.Group {
  const busGroup = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15, // Classic yellow LNCT college bus
    roughness: 0.32,
    metalness: 0.25
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.15,
    metalness: 0.8
  });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 });
  const roofPodMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });

  // Main bus body
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.55, 5.2), bodyMat);
  body.position.y = 1.05;
  busGroup.add(body);

  // Side & front tinted window band
  const windowBand = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.58, 4.85), glassMat);
  windowBand.position.y = 1.32;
  busGroup.add(windowBand);

  // Roof vent / AC pod
  const roofPod = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 1.8), roofPodMat);
  roofPod.position.set(0, 1.92, -0.3);
  busGroup.add(roofPod);

  // 4 wheels
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelCoords: [number, number][] = [
    [-1.02, 1.5],
    [1.02, 1.5],
    [-1.02, -1.5],
    [1.02, -1.5]
  ];
  wheelCoords.forEach(([wx, wz]) => {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, 0.36, wz);
    busGroup.add(w);
  });

  return busGroup;
}

export const Campus3DViewport: React.FC<Campus3DViewportProps> = ({
  blocks,
  selectedBlockId,
  onSelectBlock,
  activeLayer,
  densityMultiplier,
  solarMultiplier,
  showWireframe,
  routeFromId,
  routeToId
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [hoveredBlock, setHoveredBlock] = useState<CampusBlock | null>(null);
  const [resetTick, setResetTick] = useState<number>(0);

  const propsRef = useRef({
    blocks,
    selectedBlockId,
    activeLayer,
    densityMultiplier,
    solarMultiplier,
    showWireframe,
    routeFromId,
    routeToId,
    onSelectBlock
  });
  propsRef.current = {
    blocks,
    selectedBlockId,
    activeLayer,
    densityMultiplier,
    solarMultiplier,
    showWireframe,
    routeFromId,
    routeToId,
    onSelectBlock
  };

  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraGoalRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const buildingMeshesRef = useRef<Map<CampusBlockId, THREE.Mesh>>(new Map());
  const roofTrimMeshesRef = useRef<Map<CampusBlockId, THREE.Mesh>>(new Map());
  const routeGroupRef = useRef<THREE.Group | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Detect software GL (SwiftShader/llvmpipe) to keep rendering smooth without artifacts
    let isSoftwareGl = false;
    try {
      const probeCanvas = document.createElement('canvas');
      const probeGl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
      if (probeGl) {
        const dbg = probeGl.getExtension('WEBGL_debug_renderer_info');
        const rendererStr = dbg ? String(probeGl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
        isSoftwareGl = /swiftshader|llvmpipe|software/i.test(rendererStr);
      }
    } catch {
      isSoftwareGl = false;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance'
      });
    } catch {
      setWebglError('WebGL hardware acceleration unavailable in this browser.');
      return;
    }

    const width = container.clientWidth || 900;
    const height = container.clientHeight || 540;
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('WebGL context lost. Waiting for GPU restoration...');
    };
    const handleContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    // Scene, PBR RoomEnvironment & Horizon-Matched Fog
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070b14);
    scene.fog = new THREE.FogExp2(0x070b14, 0.0038);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // Camera positioned to show full campus with Bus Stand & Aryabhatta Auditorium clearly visible
    const camera = new THREE.PerspectiveCamera(44, width / height, 0.5, 620);
    camera.position.set(78, 56, 86);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2 - 0.08;
    controls.minDistance = 26;
    controls.maxDistance = 185;
    controls.target.set(14, 2, 10);
    controlsRef.current = controls;

    // Cancel camera tween if user manually interacts
    const cancelGoal = () => {
      cameraGoalRef.current = null;
    };
    controls.addEventListener('start', cancelGoal);

    // Three-Point Architectural Lighting
    const hemiLight = new THREE.HemisphereLight(0xa5b4fc, 0x0f172a, 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e6, 1.9);
    keyLight.position.set(60, 92, 55);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.width = 2048;
      keyLight.shadow.mapSize.height = 2048;
      keyLight.shadow.camera.near = 10;
      keyLight.shadow.camera.far = 280;
      const d = 100;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.75);
    rimLight.position.set(-65, 38, -55);
    scene.add(rimLight);

    // Campus Ground Base Plane
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(280, 220),
      new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 0.92, metalness: 0.05 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const gridHelper = new THREE.GridHelper(240, 48, 0x1e293b, 0x0f172a);
    gridHelper.position.y = 0.04;
    scene.add(gridHelper);

    // Raisen Road Highway (South Edge)
    const highway = new THREE.Mesh(
      new THREE.BoxGeometry(240, 0.16, 8.5),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 })
    );
    highway.position.set(10, 0.08, 66);
    highway.receiveShadow = true;
    scene.add(highway);

    const dashMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.5 });
    for (let x = -96; x <= 116; x += 12) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(5, 0.2, 0.45), dashMat);
      dash.position.set(x, 0.09, 66);
      scene.add(dash);
    }

    // Central Campus Lawn
    const lawn = new THREE.Mesh(
      new THREE.BoxGeometry(34, 0.14, 18),
      new THREE.MeshStandardMaterial({ color: 0x064e3b, roughness: 0.9 })
    );
    lawn.position.set(2, 0.07, -1);
    lawn.receiveShadow = true;
    scene.add(lawn);

    // Internal Campus Walkway Ring & Bus Stand Approach Road
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x172033, roughness: 0.85 });
    const roads: [number, number, number, number, number][] = [
      [14, 0.06, -24, 146, 3.2],
      [14, 0.06, 12, 146, 3.2],
      [14, 0.06, 44, 146, 3.4],
      [-22, 0.06, 12, 3.2, 92],
      [22, 0.06, 12, 3.2, 92],
      [56, 0.06, 18, 3.4, 96],
      [69, 0.06, 52, 6.5, 28] // Bus Stand entry drive from Raisen Road
    ];
    roads.forEach(([rx, ry, rz, rw, rd]) => {
      const rMesh = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.12, rd), roadMat);
      rMesh.position.set(rx, ry, rz);
      scene.add(rMesh);
    });

    // Build 14 Physical Campus Buildings from GPS Coordinates
    buildingMeshesRef.current.clear();
    roofTrimMeshesRef.current.clear();

    const interactiveMeshes: THREE.Mesh[] = [];
    let hoveringDrone: THREE.Group | null = null;
    let droneBaseY = 8;

    propsRef.current.blocks.forEach(block => {
      const pos = gpsToSceneXZ(block.gps.lat, block.gps.lng);
      const bWidth =
        block.id === 'aryabhatta-auditorium'
          ? 16.5
          : block.id === 'raisen-main-gate'
          ? 19.0
          : Math.max(10, Math.min(25, Math.sqrt(block.areaSqm) * 0.18));
      const bDepth =
        block.id === 'aryabhatta-auditorium'
          ? 13.5
          : block.id === 'raisen-main-gate'
          ? 13.0
          : Math.max(8, Math.min(18, Math.sqrt(block.areaSqm) * 0.13));
      const bHeight =
        block.id === 'aryabhatta-auditorium'
          ? 7.2
          : block.id === 'raisen-main-gate'
          ? 2.2
          : Math.max(3.4, block.floors * 3.1);

      const buildingMat = new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        roughness: 0.4,
        metalness: 0.28,
        transparent: true,
        opacity: block.id === 'raisen-main-gate' ? 0.42 : 0.94
      });

      const mesh = new THREE.Mesh(new THREE.BoxGeometry(bWidth, bHeight, bDepth), buildingMat);
      mesh.position.set(pos.x, bHeight / 2, pos.z);
      mesh.castShadow = block.id !== 'raisen-main-gate';
      mesh.receiveShadow = true;
      mesh.userData = { blockId: block.id };

      scene.add(mesh);
      interactiveMeshes.push(mesh);
      buildingMeshesRef.current.set(block.id, mesh);

      // Rooftop Telemetry Rim Strip
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(bWidth + 0.5, 0.42, bDepth + 0.5),
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x0ea5e9,
          emissiveIntensity: 0.4,
          roughness: 0.3
        })
      );
      trim.position.set(pos.x, bHeight + 0.22, pos.z);
      scene.add(trim);
      roofTrimMeshesRef.current.set(block.id, trim);

      // Floating Building Code Label Sprite
      const shortName =
        block.id === 'aryabhatta-auditorium'
          ? 'Aryabhatta Audi'
          : block.id === 'raisen-main-gate'
          ? 'LNCT Bus Stand'
          : block.id === 'cv-raman-block'
          ? 'Sir CV Raman Block'
          : block.name.split(' (')[0];
      const sprite = createBuildingLabelSprite(block.code, shortName);
      const labelYOffset = block.id === 'aryabhatta-auditorium' ? 6.4 : block.id === 'raisen-main-gate' ? 5.6 : 4.2;
      sprite.position.set(pos.x, bHeight + labelYOffset, pos.z);
      scene.add(sprite);

      // Composite Architectural Landmark 1: Aryabhatta Auditorium (Behind LNCT Bus Stand)
      if (block.id === 'aryabhatta-auditorium') {
        const audiGroup = new THREE.Group();
        audiGroup.position.set(pos.x, 0, pos.z);

        // Acoustic curved barrel-vault dome roof
        const vaultGeo = new THREE.CylinderGeometry(bDepth * 0.48, bDepth * 0.48, bWidth * 0.94, 24, 1, false, 0, Math.PI);
        vaultGeo.rotateZ(Math.PI / 2);
        const vaultMat = new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          roughness: 0.25,
          metalness: 0.65
        });
        const vault = new THREE.Mesh(vaultGeo, vaultMat);
        vault.position.set(0, bHeight + 0.35, 0);
        vault.scale.set(1, 0.48, 1);
        audiGroup.add(vault);

        // Grand Front Entrance Portico facing South toward the LNCT Bus Stand
        const porticoCanopy = new THREE.Mesh(
          new THREE.BoxGeometry(bWidth * 0.62, 0.6, 3.2),
          new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.3 })
        );
        porticoCanopy.position.set(0, 4.4, bDepth / 2 + 1.5);
        audiGroup.add(porticoCanopy);

        const colMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.4 });
        [-4.2, -1.4, 1.4, 4.2].forEach(cx => {
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 4.2, 12), colMat);
          col.position.set(cx, 2.1, bDepth / 2 + 2.6);
          audiGroup.add(col);
        });

        // Glowing entrance glass facade
        const foyerGlass = new THREE.Mesh(
          new THREE.BoxGeometry(bWidth * 0.56, 3.6, 0.3),
          new THREE.MeshStandardMaterial({
            color: 0xfde68a,
            emissive: 0xf59e0b,
            emissiveIntensity: 0.5,
            roughness: 0.15
          })
        );
        foyerGlass.position.set(0, 2.0, bDepth / 2 + 0.15);
        audiGroup.add(foyerGlass);

        scene.add(audiGroup);
      }

      // Composite Architectural Landmark 2: LNCT Bus Stand & College Bus Parking Yard
      if (block.id === 'raisen-main-gate') {
        const yardGroup = new THREE.Group();
        yardGroup.position.set(pos.x, 0, pos.z);

        // Paved Bus Parking Apron
        const apron = new THREE.Mesh(
          new THREE.BoxGeometry(bWidth + 4, 0.22, bDepth + 4),
          new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.88 })
        );
        apron.position.y = 0.11;
        yardGroup.add(apron);

        // Raisen Road Main Entrance Gate Arch (South side of Bus Yard)
        const archMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.4 });
        const leftPillar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 5.2, 1.1), archMat);
        leftPillar.position.set(-5.8, 2.6, bDepth / 2 + 1.4);
        const rightPillar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 5.2, 1.1), archMat);
        rightPillar.position.set(5.8, 2.6, bDepth / 2 + 1.4);
        const topBeam = new THREE.Mesh(new THREE.BoxGeometry(13.2, 1.15, 1.4), archMat);
        topBeam.position.set(0, 5.1, bDepth / 2 + 1.4);
        yardGroup.add(leftPillar, rightPillar, topBeam);

        // 6 Parked Yellow LNCT College Buses neatly lined up in front of Aryabhatta Auditorium
        const busPositions: [number, number][] = [
          [-6.4, -2.5],
          [-2.2, -2.5],
          [2.0, -2.5],
          [6.2, -2.5],
          [-4.2, 3.2],
          [4.2, 3.2]
        ];
        busPositions.forEach(([bx, bz]) => {
          const bus = createParkedBusMesh();
          bus.position.set(bx, 0.22, bz);
          yardGroup.add(bus);
        });

        scene.add(yardGroup);
      }

      // Rooftop Chhatt Solar PV Arrays on LNCT Main, Sir CV Raman Block, LNCT&S New & Substation
      if (
        block.id === 'lnct-main' ||
        block.id === 'cv-raman-block' ||
        block.id === 'lncts-new' ||
        block.id === 'substation-solar'
      ) {
        for (let r = 0; r < 3; r++) {
          const panel = new THREE.Mesh(
            new THREE.BoxGeometry(bWidth * 0.72, 0.18, bDepth * 0.22),
            new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.16, metalness: 0.78 })
          );
          panel.position.set(
            pos.x,
            bHeight + 0.78,
            pos.z - bDepth * 0.28 + r * (bDepth * 0.28)
          );
          panel.rotation.x = 0.22;
          scene.add(panel);
        }
      }

      // Refftronix Drone Lab netted flight cage + hovering quadcopter beside Sir CV Raman Block
      if (block.id === 'refftronix-drone-lab') {
        const cage = new THREE.Mesh(
          new THREE.BoxGeometry(bWidth * 0.85, 3.2, bDepth * 0.85),
          new THREE.MeshStandardMaterial({
            color: 0x38bdf8,
            wireframe: true,
            transparent: true,
            opacity: 0.55
          })
        );
        cage.position.set(pos.x, bHeight + 1.7, pos.z);
        scene.add(cage);

        const drone = new THREE.Group();
        const frameMat = new THREE.MeshStandardMaterial({
          color: 0xf97316,
          emissive: 0xea580c,
          emissiveIntensity: 0.45
        });
        const arm1 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.18, 0.22), frameMat);
        const arm2 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 2.4), frameMat);
        drone.add(arm1, arm2);
        droneBaseY = bHeight + 1.8;
        drone.position.set(pos.x, droneBaseY, pos.z);
        scene.add(drone);
        hoveringDrone = drone;
      }

      // LNCTU B.Sc Agriculture Building polyhouse canopy + experimental crop strips
      if (block.id === 'lnctu-agriculture') {
        const greenhouse = new THREE.Mesh(
          new THREE.BoxGeometry(bWidth * 0.78, 2.2, bDepth * 0.68),
          new THREE.MeshStandardMaterial({
            color: 0x10b981,
            emissive: 0x059669,
            emissiveIntensity: 0.32,
            transparent: true,
            opacity: 0.58,
            roughness: 0.22
          })
        );
        greenhouse.position.set(pos.x, bHeight + 1.25, pos.z);
        scene.add(greenhouse);

        // Experimental crop plot adjacent to Agriculture Building
        const plotMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.9 });
        for (let row = 0; row < 3; row++) {
          const strip = new THREE.Mesh(new THREE.BoxGeometry(bWidth * 0.85, 0.28, 1.3), plotMat);
          strip.position.set(pos.x, 0.14, pos.z + bDepth / 2 + 2.4 + row * 2.0);
          scene.add(strip);
        }
      }

      // Multi-story floor slab accent lines
      if (block.floors >= 4) {
        const slabMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 });
        for (let f = 1; f < block.floors; f++) {
          const slab = new THREE.Mesh(
            new THREE.BoxGeometry(bWidth + 0.26, 0.22, bDepth + 0.26),
            slabMat
          );
          slab.position.set(pos.x, f * 3.1, pos.z);
          scene.add(slab);
        }
      }
    });

    // Shortest-Path 3D Route Container
    const routeGroup = new THREE.Group();
    scene.add(routeGroup);
    routeGroupRef.current = routeGroup;

    // Raycaster for click & hover inspection
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 6) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(interactiveMeshes, false);
      if (hits.length > 0) {
        const hitBlockId = hits[0].object.userData.blockId as CampusBlockId;
        if (hitBlockId) {
          propsRef.current.onSelectBlock(hitBlockId);
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(interactiveMeshes, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.blockId as CampusBlockId;
        const found = propsRef.current.blocks.find(b => b.id === hitId) || null;
        setHoveredBlock(found);
        renderer.domElement.style.cursor = 'pointer';
      } else {
        setHoveredBlock(null);
        renderer.domElement.style.cursor = 'grab';
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    const resizeObserver = new ResizeObserver(entries => {
      for (const entry of entries) {
        const w = entry.contentRect.width;
        const h = entry.contentRect.height;
        if (w > 0 && h > 0) {
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        }
      }
    });
    resizeObserver.observe(container);

    let animId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();
      const {
        blocks: curBlocks,
        selectedBlockId: curSelected,
        activeLayer: curLayer,
        densityMultiplier: curDens,
        showWireframe: curWire
      } = propsRef.current;

      curBlocks.forEach(block => {
        const mesh = buildingMeshesRef.current.get(block.id);
        const trim = roofTrimMeshesRef.current.get(block.id);
        if (!mesh || !trim) return;

        const mat = mesh.material as THREE.MeshStandardMaterial;
        const trimMat = trim.material as THREE.MeshStandardMaterial;
        const targetColor = getLayerColorHex(block, curLayer, curDens);

        mat.color.lerp(new THREE.Color(targetColor), 0.12);
        mat.wireframe = curWire;

        const isSelected = block.id === curSelected;
        if (isSelected) {
          const glow = 0.65 + Math.sin(elapsed * 3.5) * 0.25;
          trimMat.color.setHex(0xffffff);
          trimMat.emissive.setHex(0x38bdf8);
          trimMat.emissiveIntensity = glow + 0.35;
        } else {
          trimMat.color.setHex(targetColor);
          trimMat.emissive.setHex(targetColor);
          trimMat.emissiveIntensity = 0.24;
        }
      });

      if (hoveringDrone) {
        hoveringDrone.rotation.y = elapsed * 2.2;
        hoveringDrone.position.y = droneBaseY + Math.sin(elapsed * 3.0) * 0.42;
      }

      if (cameraGoalRef.current) {
        camera.position.lerp(cameraGoalRef.current.pos, 0.08);
        controls.target.lerp(cameraGoalRef.current.target, 0.08);
        if (camera.position.distanceTo(cameraGoalRef.current.pos) < 0.35) {
          cameraGoalRef.current = null;
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', cancelGoal);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      envTarget.dispose();
      controls.dispose();
      renderer.dispose();
    };
  }, [resetTick]);

  // Update 3D Shortest-Path Navigation Ribbon
  useEffect(() => {
    const group = routeGroupRef.current;
    if (!group) return;

    while (group.children.length > 0) {
      const child = group.children[0] as THREE.Mesh;
      child.geometry?.dispose();
      if (Array.isArray(child.material)) {
        child.material.forEach(m => m.dispose());
      } else {
        child.material?.dispose();
      }
      group.remove(child);
    }

    if (routeFromId === routeToId) return;

    const fromBlk = blocks.find(b => b.id === routeFromId);
    const toBlk = blocks.find(b => b.id === routeToId);
    if (!fromBlk || !toBlk) return;

    const p1 = gpsToSceneXZ(fromBlk.gps.lat, fromBlk.gps.lng);
    const p2 = gpsToSceneXZ(toBlk.gps.lat, toBlk.gps.lng);

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(p1.x, 1.3, p1.z),
      new THREE.Vector3(p1.x, 1.3, p2.z),
      new THREE.Vector3(p2.x, 1.3, p2.z)
    ]);

    const tubeMesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 32, 0.45, 8, false),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x06b6d4,
        emissiveIntensity: 0.9,
        roughness: 0.2
      })
    );
    group.add(tubeMesh);

    const pinGeo = new THREE.CylinderGeometry(0.9, 0.9, 14, 16);
    const fromPin = new THREE.Mesh(
      pinGeo,
      new THREE.MeshStandardMaterial({
        color: 0x10b981,
        emissive: 0x10b981,
        emissiveIntensity: 0.6,
        transparent: true,
        opacity: 0.68
      })
    );
    fromPin.position.set(p1.x, 7, p1.z);

    const toPin = new THREE.Mesh(
      pinGeo,
      new THREE.MeshStandardMaterial({
        color: 0xf43f5e,
        emissive: 0xf43f5e,
        emissiveIntensity: 0.6,
        transparent: true,
        opacity: 0.68
      })
    );
    toPin.position.set(p2.x, 7, p2.z);

    group.add(fromPin, toPin);
  }, [routeFromId, routeToId, blocks]);

  const flyToPreset = (preset: 'overview' | 'aryabhatta' | 'cvraman') => {
    if (preset === 'overview') {
      cameraGoalRef.current = {
        pos: new THREE.Vector3(78, 56, 86),
        target: new THREE.Vector3(14, 2, 10)
      };
    } else if (preset === 'aryabhatta') {
      const audi = blocks.find(b => b.id === 'aryabhatta-auditorium');
      if (audi) {
        const p = gpsToSceneXZ(audi.gps.lat, audi.gps.lng);
        cameraGoalRef.current = {
          pos: new THREE.Vector3(p.x + 28, 22, p.z + 40),
          target: new THREE.Vector3(p.x, 3, p.z + 8)
        };
        onSelectBlock('aryabhatta-auditorium');
      }
    } else if (preset === 'cvraman') {
      const cvr = blocks.find(b => b.id === 'cv-raman-block');
      if (cvr) {
        const p = gpsToSceneXZ(cvr.gps.lat, cvr.gps.lng);
        cameraGoalRef.current = {
          pos: new THREE.Vector3(p.x + 32, 30, p.z + 34),
          target: new THREE.Vector3(p.x, 6, p.z)
        };
        onSelectBlock('cv-raman-block');
      }
    }
  };

  const activeRoute = getInterBuildingDistance(routeFromId, routeToId);

  if (webglError) {
    return (
      <div className="w-full h-[520px] bg-[#070B14] rounded-lg border border-slate-800 flex flex-col items-center justify-center p-6 text-center">
        <Compass className="w-10 h-10 text-cyan-400 mb-3" />
        <h4 className="text-sm font-semibold text-white mb-1">3D WebGL Viewport Unavailable</h4>
        <p className="text-xs text-slate-400 max-w-md mb-4">{webglError}</p>
        <button
          onClick={() => {
            setWebglError(null);
            setResetTick(t => t + 1);
          }}
          className="px-4 py-2 text-xs font-semibold bg-cyan-400 text-slate-950 rounded-lg"
        >
          Retry 3D Context
        </button>
      </div>
    );
  }

  return (
    <div className="relative w-full h-[540px] bg-[#070B14] rounded-lg border border-slate-800 overflow-hidden">
      {/* WebGL Mount Container */}
      <div ref={containerRef} className="w-full h-full" />

      {/* Top-Left Semantic HUD: Hovered Block Quick Telemetry (No backdrop-blur over WebGL) */}
      {hoveredBlock && (
        <div className="absolute top-3 left-3 z-10 pointer-events-none bg-[#0B1120]/95 border border-slate-700 rounded-lg px-3.5 py-2.5 text-xs shadow-xl">
          <div className="flex items-center gap-2">
            <span className="font-mono font-semibold text-cyan-400">{hoveredBlock.code}</span>
            <span className="font-semibold text-white">{hoveredBlock.name}</span>
          </div>
          <div className="flex items-center gap-3 mt-1 text-[11px] font-mono text-slate-300 tabular-nums">
            <span>
              {Math.min(hoveredBlock.maxCapacity, Math.round(hoveredBlock.currentOccupancy * densityMultiplier))} / {hoveredBlock.maxCapacity} occ
            </span>
            <span aria-hidden="true">·</span>
            <span>{hoveredBlock.powerDrawKw} kW</span>
            <span aria-hidden="true">·</span>
            <span>{hoveredBlock.temperatureC}°C</span>
          </div>
        </div>
      )}

      {/* Top-Right Camera Preset Dock (Crisp opaque surface, no backdrop-blur) */}
      <div className="absolute top-3 right-3 z-10 flex flex-wrap items-center gap-1.5">
        <button
          onClick={() => flyToPreset('aryabhatta')}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-amber-200 bg-[#0B1120]/95 hover:bg-slate-800 border border-amber-500/40 rounded-md transition-colors whitespace-nowrap"
        >
          <Eye className="w-3 h-3 text-amber-400" />
          <span>Bus Stand & Aryabhatta</span>
        </button>
        <button
          onClick={() => flyToPreset('cvraman')}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-cyan-200 bg-[#0B1120]/95 hover:bg-slate-800 border border-cyan-500/40 rounded-md transition-colors whitespace-nowrap"
        >
          <Eye className="w-3 h-3 text-cyan-400" />
          <span>Sir CV Raman</span>
        </button>
        <button
          onClick={() => flyToPreset('overview')}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 bg-[#0B1120]/95 hover:bg-slate-800 border border-slate-700 rounded-md transition-colors whitespace-nowrap"
        >
          <RotateCcw className="w-3 h-3 text-cyan-400" />
          <span>Full Campus</span>
        </button>
      </div>

      {/* Bottom-Left Route Distance HUD */}
      {routeFromId !== routeToId && (
        <div className="absolute bottom-3 left-3 z-10 bg-[#0B1120]/95 border border-cyan-500/50 rounded-lg px-3.5 py-2 text-xs shadow-lg">
          <div className="flex items-center gap-2 text-cyan-400 font-semibold mb-0.5">
            <Navigation className="w-3.5 h-3.5" />
            <span>3D Campus Shortest Walkway Route</span>
          </div>
          <div className="text-slate-200 font-mono text-[11px] flex items-center gap-2 tabular-nums">
            <span>Walk Path: <strong className="text-white">{activeRoute.walkingPathMeters} m</strong></span>
            <span aria-hidden="true">·</span>
            <span>Straight: <strong className="text-slate-300">{activeRoute.straightLineMeters} m</strong></span>
            <span aria-hidden="true">·</span>
            <span>Est: <strong className="text-emerald-400">{activeRoute.walkingTimeMin} min</strong></span>
          </div>
        </div>
      )}

      {/* Bottom-Right Subtle Orbit Instructions */}
      <div className="absolute bottom-3 right-3 z-10 pointer-events-none bg-[#0B1120]/90 border border-slate-800 rounded-md px-2.5 py-1 text-[10px] text-slate-400 font-mono">
        Drag: Orbit · Scroll: Zoom · Click Building: Inspect
      </div>
    </div>
  );
};
