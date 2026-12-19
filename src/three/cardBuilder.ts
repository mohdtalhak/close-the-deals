import * as THREE from 'three';
import { CARD_DIMENSIONS, type DealCardData } from '../game/types';
import { createCardFaceTexture } from './textures';

export interface CardEntity {
  data: DealCardData;
  group: THREE.Group;
  slabMesh: THREE.Mesh;
  hitMesh: THREE.Mesh;
  faceMat: THREE.MeshStandardMaterial;
  sealMesh: THREE.Mesh;
  sealMat: THREE.MeshStandardMaterial;
  shadowMesh: THREE.Mesh;
  pos: THREE.Vector3;
  targetPos: THREE.Vector3;
  vel: THREE.Vector3;
  rotX: number;
  rotY: number;
  rotZ: number;
  targetRotX: number;
  targetRotY: number;
  targetRotZ: number;
  scale: number;
  flipProgress: number;
  isFlipping: boolean;
  isExiting: boolean;
  exitType: 'none' | 'won' | 'shred';
  exitTimer: number;
  dragCheckpointStage: number;
  shakeTimer: number;
}

function createRoundedCardSlabGeometry(w: number, h: number, t: number, r: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: t,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.018,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -t / 2, 0);
  geo.computeVertexNormals();
  return geo;
}

export class CardSharedAssets {
  public slabGeo: THREE.ExtrudeGeometry;
  public faceGeo: THREE.PlaneGeometry;
  public sealGeo: THREE.CylinderGeometry;
  public shadowGeo: THREE.PlaneGeometry;
  public backMat: THREE.MeshStandardMaterial;
  public shadowMat: THREE.MeshBasicMaterial;
  public rimMaterials: Record<string, THREE.MeshStandardMaterial>;
  public hitGeo: THREE.BoxGeometry;
  public hitMat: THREE.MeshBasicMaterial;

  constructor(backTexture: THREE.CanvasTexture, shadowTexture: THREE.CanvasTexture) {
    const { width, height, thickness } = CARD_DIMENSIONS;
    this.slabGeo = createRoundedCardSlabGeometry(width, height, thickness, 0.12);
    this.faceGeo = new THREE.PlaneGeometry(width - 0.08, height - 0.08);
    this.sealGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.045, 20);
    this.shadowGeo = new THREE.PlaneGeometry(width * 1.18, height * 1.24);
    this.hitGeo = new THREE.BoxGeometry(width + 0.12, 0.3, height + 0.12);
    this.hitMat = new THREE.MeshBasicMaterial({ visible: false });

    this.backMat = new THREE.MeshStandardMaterial({
      map: backTexture,
      roughness: 0.55,
      metalness: 0.15,
    });

    this.shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.5,
    });

    this.rimMaterials = {
      mystery: new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.52, metalness: 0.18 }),
      standard: new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.38, metalness: 0.45 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.22, metalness: 0.88 }),
      hot: new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.28, metalness: 0.62 }),
      spam: new THREE.MeshStandardMaterial({ color: 0x52525b, roughness: 0.78, metalness: 0.12 }),
      toxic: new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.32, metalness: 0.65 }),
      trojan: new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.26, metalness: 0.72 }),
    };
  }

  public dispose(): void {
    this.slabGeo.dispose();
    this.faceGeo.dispose();
    this.sealGeo.dispose();
    this.shadowGeo.dispose();
    this.hitGeo.dispose();
    this.hitMat.dispose();
    this.backMat.dispose();
    this.shadowMat.dispose();
    Object.values(this.rimMaterials).forEach((m) => m.dispose());
  }
}

export function getSealColorForState(data: DealCardData): number {
  if (!data.revealed) {
    return data.startsVisible ? 0xfbbf24 : 0xcbd5e1;
  }
  switch (data.kind) {
    case 'gold':
      return 0xfbbf24;
    case 'hot':
      return 0x10b981;
    case 'spam':
      return 0xeab308;
    case 'toxic':
      return 0xef4444;
    case 'trojan':
      return 0xfb7185;
    default:
      return 0x38bdf8;
  }
}

export function buildCardEntity(
  data: DealCardData,
  shared: CardSharedAssets,
  anisotropy: number,
  initialPos: THREE.Vector3,
): CardEntity {
  const group = new THREE.Group();
  group.position.copy(initialPos);

  // Start plain white for unscreened leads, shiny gold ONLY for the 2 rare visible gold cards
  const initialVisualKey = data.startsVisible ? 'gold' : 'mystery';
  const rimMat = shared.rimMaterials[initialVisualKey] ?? shared.rimMaterials.mystery;
  const slabMesh = new THREE.Mesh(shared.slabGeo, rimMat);
  slabMesh.castShadow = true;
  slabMesh.receiveShadow = true;
  group.add(slabMesh);

  const faceTex = createCardFaceTexture(data, anisotropy, data.revealed);
  const faceMat = new THREE.MeshStandardMaterial({
    map: faceTex,
    roughness: data.startsVisible ? 0.28 : 0.62,
    metalness: data.startsVisible ? 0.38 : 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const faceMesh = new THREE.Mesh(shared.faceGeo, faceMat);
  faceMesh.rotation.x = -Math.PI / 2;
  faceMesh.position.y = CARD_DIMENSIONS.thickness / 2 + 0.021;
  faceMesh.receiveShadow = true;
  group.add(faceMesh);

  const backMesh = new THREE.Mesh(shared.faceGeo, shared.backMat);
  backMesh.rotation.x = Math.PI / 2;
  backMesh.position.y = -CARD_DIMENSIONS.thickness / 2 - 0.021;
  group.add(backMesh);

  const sealColor = getSealColorForState(data);
  const sealMat = new THREE.MeshStandardMaterial({
    color: sealColor,
    emissive: data.startsVisible ? 0xf59e0b : 0x000000,
    emissiveIntensity: data.startsVisible ? 0.28 : 0,
    roughness: 0.28,
    metalness: data.startsVisible ? 0.8 : 0.25,
  });
  const sealMesh = new THREE.Mesh(shared.sealGeo, sealMat);
  sealMesh.position.set(
    CARD_DIMENSIONS.width * 0.42,
    CARD_DIMENSIONS.thickness / 2 + 0.032,
    -CARD_DIMENSIONS.height * 0.38,
  );
  sealMesh.castShadow = true;
  group.add(sealMesh);

  const hitMesh = new THREE.Mesh(shared.hitGeo, shared.hitMat);
  hitMesh.layers.set(1);
  hitMesh.userData.cardId = data.id;
  group.add(hitMesh);

  const shadowMesh = new THREE.Mesh(shared.shadowGeo, shared.shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(initialPos.x, 0.28, initialPos.z);

  return {
    data,
    group,
    slabMesh,
    hitMesh,
    faceMat,
    sealMesh,
    sealMat,
    shadowMesh,
    pos: initialPos.clone(),
    targetPos: initialPos.clone(),
    vel: new THREE.Vector3(),
    rotX: 0,
    rotY: 0,
    rotZ: 0,
    targetRotX: 0,
    targetRotY: 0,
    targetRotZ: 0,
    scale: 1,
    flipProgress: 0,
    isFlipping: false,
    isExiting: false,
    exitType: 'none',
    exitTimer: 0,
    dragCheckpointStage: data.stage,
    shakeTimer: 0,
  };
}
