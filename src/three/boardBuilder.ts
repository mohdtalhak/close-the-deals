import * as THREE from 'three';
import { BOARD_LAYOUT } from '../game/types';
import {
  createLaneFeltTexture,
  createShredderPlateTexture,
  createStagePlaqueTexture,
  createWalnutTexture,
} from './textures';

export interface GateVisual {
  group: THREE.Group;
  shutterMesh: THREE.Mesh;
  shutterMat: THREE.MeshPhysicalMaterial;
  ledMat: THREE.MeshStandardMaterial;
  x: number;
  openProgress: number; // 0 = closed, 1 = fully open
}

export interface BoardRefs {
  group: THREE.Group;
  gates: GateVisual[];
  shredderRollers: THREE.Mesh[];
  shredderGlowMat: THREE.MeshStandardMaterial;
  wonRimMat: THREE.MeshStandardMaterial;
  archLightMat: THREE.MeshStandardMaterial;
  disposables: { dispose: () => void }[];
}

export function buildPipelineBoard(anisotropy: number, isSoftwareGl: boolean): BoardRefs {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const group = new THREE.Group();
  const { width, depth, deckY, lanes, laneZMin, laneZMax, gates, shredder } = BOARD_LAYOUT;

  // 1. Floor stage plinth beneath console so it feels anchored in a physical studio booth
  const studioFloorGeo = track(new THREE.CylinderGeometry(34, 34, 0.2, 64));
  const studioFloorMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.72,
      metalness: 0.18,
    }),
  );
  const studioFloor = new THREE.Mesh(studioFloorGeo, studioFloorMat);
  studioFloor.position.y = -1.65;
  studioFloor.receiveShadow = true;
  group.add(studioFloor);

  // Subtle brass table ring on studio floor
  const floorRingGeo = track(new THREE.RingGeometry(12.2, 12.42, 72));
  const floorRingMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.35,
      metalness: 0.75,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const floorRing = new THREE.Mesh(floorRingGeo, floorRingMat);
  floorRing.rotation.x = -Math.PI / 2;
  floorRing.position.y = -1.53;
  group.add(floorRing);

  // 2. Walnut cabinet pedestal & main console body
  const walnut = createWalnutTexture(anisotropy);
  track(walnut.map);
  track(walnut.roughnessMap);

  const woodMat = track(
    new THREE.MeshStandardMaterial({
      map: walnut.map,
      roughnessMap: walnut.roughnessMap,
      roughness: 0.58,
      metalness: 0.08,
    }),
  );
  const brushedAluminumMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.28,
      metalness: 0.88,
    }),
  );
  const darkSteelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.42,
      metalness: 0.65,
    }),
  );
  const brassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd9a441,
      roughness: 0.24,
      metalness: 0.9,
    }),
  );

  // Pedestal base
  const pedestalGeo = track(new THREE.BoxGeometry(width - 2.4, 1.4, depth - 2.2));
  const pedestal = new THREE.Mesh(pedestalGeo, darkSteelMat);
  pedestal.position.y = -0.9;
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  group.add(pedestal);

  // Main walnut table deck slab
  const deckGeo = track(new THREE.BoxGeometry(width, 0.52, depth));
  const deck = new THREE.Mesh(deckGeo, woodMat);
  deck.position.y = -0.01;
  deck.castShadow = true;
  deck.receiveShadow = true;
  group.add(deck);

  // Outer brushed-aluminum perimeter bumpers
  const railFBGeo = track(new THREE.BoxGeometry(width + 0.55, 0.62, 0.34));
  const railLRGeo = track(new THREE.BoxGeometry(0.34, 0.62, depth + 0.55));
  const railBack = new THREE.Mesh(railFBGeo, brushedAluminumMat);
  railBack.position.set(0, 0.05, -depth / 2 - 0.14);
  const railFront = new THREE.Mesh(railFBGeo, brushedAluminumMat);
  railFront.position.set(0, 0.05, depth / 2 + 0.14);
  const railLeft = new THREE.Mesh(railLRGeo, brushedAluminumMat);
  railLeft.position.set(-width / 2 - 0.14, 0.05, 0);
  const railRight = new THREE.Mesh(railLRGeo, brushedAluminumMat);
  railRight.position.set(width / 2 + 0.14, 0.05, 0);
  [railBack, railFront, railLeft, railRight].forEach((m) => {
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  });

  // Corner brass bolts for tactile hardware detail
  const boltGeo = track(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12));
  const boltPositions: [number, number][] = [
    [-width / 2 - 0.14, -depth / 2 - 0.14],
    [width / 2 + 0.14, -depth / 2 - 0.14],
    [-width / 2 - 0.14, depth / 2 + 0.14],
    [width / 2 + 0.14, depth / 2 + 0.14],
  ];
  boltPositions.forEach(([bx, bz]) => {
    const bolt = new THREE.Mesh(boltGeo, brassMat);
    bolt.position.set(bx, 0.39, bz);
    group.add(bolt);
  });

  // 3. Four recessed CRM pipeline lane surfaces + header plaques
  const laneDepth = laneZMax - laneZMin;
  const laneCenterZ = (laneZMin + laneZMax) / 2;

  const wonRimMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x10b981,
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.5,
    }),
  );

  lanes.forEach((lane) => {
    const lw = lane.xMax - lane.xMin;
    const feltTex = track(createLaneFeltTexture(lane.accent, anisotropy));
    const feltMat = track(
      new THREE.MeshStandardMaterial({
        map: feltTex,
        roughness: 0.88,
        metalness: 0.04,
      }),
    );
    const feltGeo = track(new THREE.BoxGeometry(lw, 0.04, laneDepth));
    const feltMesh = new THREE.Mesh(feltGeo, feltMat);
    feltMesh.position.set(lane.centerX, deckY + 0.02, laneCenterZ);
    feltMesh.receiveShadow = true;
    group.add(feltMesh);

    // Engraved back header plaque angled slightly toward camera
    const plaqueTex = track(
      createStagePlaqueTexture(lane.label, lane.sub, lane.accent, anisotropy),
    );
    const plaqueGeo = track(new THREE.BoxGeometry(lw - 0.12, 0.92, 0.16));
    const plaqueFrontMat = track(
      new THREE.MeshStandardMaterial({
        map: plaqueTex,
        roughness: 0.38,
        metalness: 0.18,
      }),
    );
    const plaque = new THREE.Mesh(plaqueGeo, [
      darkSteelMat,
      darkSteelMat,
      darkSteelMat,
      darkSteelMat,
      plaqueFrontMat,
      darkSteelMat,
    ]);
    plaque.position.set(lane.centerX, deckY + 0.48, laneZMin - 0.65);
    plaque.rotation.x = -0.34;
    plaque.castShadow = true;
    plaque.receiveShadow = true;
    group.add(plaque);

    // Special glowing emerald vault rim around Stage 4 (Closed Won)
    if (lane.index === 3) {
      const topBar = new THREE.Mesh(track(new THREE.BoxGeometry(lw, 0.09, 0.1)), wonRimMat);
      topBar.position.set(lane.centerX, deckY + 0.07, laneZMin + 0.06);
      const botBar = new THREE.Mesh(track(new THREE.BoxGeometry(lw, 0.09, 0.1)), wonRimMat);
      botBar.position.set(lane.centerX, deckY + 0.07, laneZMax - 0.06);
      const rBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 0.09, laneDepth)), wonRimMat);
      rBar.position.set(lane.xMax - 0.06, deckY + 0.07, laneCenterZ);
      group.add(topBar, botBar, rBar);
    }
  });

  // 4. Mechanical divider ribs and active sliding barrier gates
  const gateVisuals: GateVisual[] = [];
  const pylonGeo = track(new THREE.BoxGeometry(0.28, 0.72, 0.38));
  const shutterGeo = track(new THREE.BoxGeometry(0.12, 0.46, laneDepth - 0.72));
  const ledStripGeo = track(new THREE.BoxGeometry(0.16, 0.06, laneDepth - 0.4));

  gates.forEach((gate) => {
    const gGroup = new THREE.Group();
    gGroup.position.set(gate.x, deckY, laneCenterZ);

    // North and south guide pylons
    const northPylon = new THREE.Mesh(pylonGeo, brassMat);
    northPylon.position.set(0, 0.36, -laneDepth / 2 + 0.05);
    northPylon.castShadow = true;
    const southPylon = new THREE.Mesh(pylonGeo, brassMat);
    southPylon.position.set(0, 0.36, laneDepth / 2 - 0.05);
    southPylon.castShadow = true;
    gGroup.add(northPylon, southPylon);

    // Recessed floor LED indicator strip beneath gate
    const ledMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x10b981,
        emissive: 0x10b981,
        emissiveIntensity: 0.9,
        roughness: 0.3,
        metalness: 0.2,
      }),
    );
    const ledStrip = new THREE.Mesh(ledStripGeo, ledMat);
    ledStrip.position.set(0, 0.035, 0);
    gGroup.add(ledStrip);

    // Frosted glass & steel moving shutter blade
    const shutterMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0xf59e0b,
        emissive: 0xd97706,
        emissiveIntensity: 0.45,
        roughness: 0.18,
        metalness: 0.25,
        transparent: true,
        opacity: isSoftwareGl ? 0.68 : 0.78,
        clearcoat: 1.0,
      }),
    );
    const shutterMesh = new THREE.Mesh(shutterGeo, shutterMat);
    shutterMesh.position.set(0, 0.3, 0);
    shutterMesh.castShadow = true;
    gGroup.add(shutterMesh);

    group.add(gGroup);
    gateVisuals.push({
      group: gGroup,
      shutterMesh,
      shutterMat,
      ledMat,
      x: gate.x,
      openProgress: 1,
    });
  });

  // 5. Front-center-right Shredder / Lost Bin with rotating twin serrated cylinders
  const shredGroup = new THREE.Group();
  shredGroup.position.set(shredder.centerX, deckY, shredder.centerZ);

  const housingMat = track(
    new THREE.MeshStandardMaterial({ color: 0x27191d, roughness: 0.44, metalness: 0.55 }),
  );
  const shredderGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 0.45,
      roughness: 0.3,
      metalness: 0.4,
    }),
  );

  // Outer bin frame
  const basePlate = new THREE.Mesh(
    track(new THREE.BoxGeometry(shredder.width, 0.08, shredder.depth)),
    darkSteelMat,
  );
  basePlate.position.y = 0.04;
  basePlate.receiveShadow = true;
  shredGroup.add(basePlate);

  // Side walls
  const sWallFB = track(new THREE.BoxGeometry(shredder.width, 0.32, 0.18));
  const sWallLR = track(new THREE.BoxGeometry(0.18, 0.32, shredder.depth));
  const swB = new THREE.Mesh(sWallFB, housingMat);
  swB.position.set(0, 0.2, -shredder.depth / 2 + 0.09);
  const swF = new THREE.Mesh(sWallFB, housingMat);
  swF.position.set(0, 0.2, shredder.depth / 2 - 0.09);
  const swL = new THREE.Mesh(sWallLR, housingMat);
  swL.position.set(-shredder.width / 2 + 0.09, 0.2, 0);
  const swR = new THREE.Mesh(sWallLR, housingMat);
  swR.position.set(shredder.width / 2 - 0.09, 0.2, 0);
  [swB, swF, swL, swR].forEach((m) => {
    m.castShadow = true;
    shredGroup.add(m);
  });

  // Glowing crimson lip trim
  const glowLip = new THREE.Mesh(
    track(new THREE.BoxGeometry(shredder.width - 0.12, 0.05, 0.06)),
    shredderGlowMat,
  );
  glowLip.position.set(0, 0.37, -shredder.depth / 2 + 0.09);
  shredGroup.add(glowLip);

  // Twin steel shredder rollers inside slot
  const rollerGeo = track(new THREE.CylinderGeometry(0.13, 0.13, shredder.width - 0.55, 10));
  rollerGeo.rotateZ(Math.PI / 2);
  const rollerMat = track(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.24, metalness: 0.92 }),
  );
  const roller1 = new THREE.Mesh(rollerGeo, rollerMat);
  roller1.position.set(0, 0.18, -0.2);
  const roller2 = new THREE.Mesh(rollerGeo, rollerMat);
  roller2.position.set(0, 0.18, 0.2);
  shredGroup.add(roller1, roller2);

  // Front instruction plate on shredder lip
  const shredPlateTex = track(createShredderPlateTexture(anisotropy));
  const shredPlateGeo = track(new THREE.PlaneGeometry(shredder.width - 0.4, 1.0));
  const shredPlate = new THREE.Mesh(
    shredPlateGeo,
    track(new THREE.MeshStandardMaterial({ map: shredPlateTex, roughness: 0.45, metalness: 0.15 })),
  );
  shredPlate.position.set(0, 0.24, shredder.depth / 2 + 0.14);
  shredPlate.rotation.x = -0.78;
  shredGroup.add(shredPlate);

  group.add(shredGroup);

  // 6. Quiet deck hint strip on front-left side (Balances shredder visually)
  const rulesPlateTex = track(
    createStagePlaqueTexture('Drag In Order', '01 → 02 → 03 → Won', '#38bdf8', anisotropy),
  );
  const rulesPlate = new THREE.Mesh(
    track(new THREE.BoxGeometry(5.8, 0.12, 1.32)),
    track(new THREE.MeshStandardMaterial({ map: rulesPlateTex, roughness: 0.48, metalness: 0.18 })),
  );
  rulesPlate.position.set(-5.35, deckY + 0.08, 3.68);
  rulesPlate.receiveShadow = true;
  group.add(rulesPlate);

  // 7. Overhead spectator timer truss arch with glowing light strip
  const archLightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.9,
      roughness: 0.2,
      metalness: 0.3,
    }),
  );

  const archPostGeo = track(new THREE.CylinderGeometry(0.18, 0.22, 3.6, 16));
  const archBeamGeo = track(new THREE.BoxGeometry(width - 1.2, 0.28, 0.36));
  const archLightGeo = track(new THREE.BoxGeometry(width - 2.6, 0.12, 0.24));

  const postL = new THREE.Mesh(archPostGeo, darkSteelMat);
  postL.position.set(-width / 2 + 0.7, deckY + 1.8, -depth / 2 + 0.28);
  postL.castShadow = true;
  const postR = new THREE.Mesh(archPostGeo, darkSteelMat);
  postR.position.set(width / 2 - 0.7, deckY + 1.8, -depth / 2 + 0.28);
  postR.castShadow = true;
  const archBeam = new THREE.Mesh(archBeamGeo, brushedAluminumMat);
  archBeam.position.set(0, deckY + 3.55, -depth / 2 + 0.28);
  const archLight = new THREE.Mesh(archLightGeo, archLightMat);
  archLight.position.set(0, deckY + 3.38, -depth / 2 + 0.36);

  group.add(postL, postR, archBeam, archLight);

  return {
    group,
    gates: gateVisuals,
    shredderRollers: [roller1, roller2],
    shredderGlowMat,
    wonRimMat,
    archLightMat,
    disposables,
  };
}
