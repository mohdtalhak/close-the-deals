import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from '../game/audio';
import { generateDemoDeck, generateRoundDeck } from '../game/deck';
import {
  BOARD_LAYOUT,
  CARD_DIMENSIONS,
  GAME_DURATION,
  TARGET_SCORE,
  TOTAL_CARDS,
  getComboMultiplier,
  type CameraPreset,
  type FloatingCallout,
  type GamePhase,
  type HudSnapshot,
} from '../game/types';
import { buildPipelineBoard, type BoardRefs } from './boardBuilder';
import {
  buildCardEntity,
  CardSharedAssets,
  getSealColorForState,
  type CardEntity,
} from './cardBuilder';
import { ParticleSystem } from './particles';
import {
  createCardBackTexture,
  createCardFaceTexture,
  createContactShadowTexture,
} from './textures';

const _vec3 = new THREE.Vector3();
const _hitPoint = new THREE.Vector3();
const _dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.08);
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();
const _projVec = new THREE.Vector3();

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: THREE.Vector3; target: THREE.Vector3; fov: number }
> = {
  broadcast: {
    pos: new THREE.Vector3(0, 12.2, 13.8),
    target: new THREE.Vector3(0, 0.25, 0.1),
    fov: 38,
  },
  topdown: {
    pos: new THREE.Vector3(0, 18.8, 3.6),
    target: new THREE.Vector3(0, 0.25, 0.2),
    fov: 36,
  },
};

const BOARD_FIT_WIDTH = 20.4;
const BOARD_FIT_DEPTH = 11.4;

function computeResponsiveCamera(
  preset: CameraPreset,
  aspect: number,
): { pos: THREE.Vector3; target: THREE.Vector3; fov: number } {
  const safeAspect = Math.max(0.38, Math.min(2.8, aspect || 1.77));
  const base = CAMERA_PRESETS[preset];
  const vFovRad = THREE.MathUtils.degToRad(base.fov);
  const tanHalfVFov = Math.tan(vFovRad / 2);
  const tanHalfHFov = tanHalfVFov * safeAspect;

  const distForWidth = (BOARD_FIT_WIDTH / 2) / tanHalfHFov;
  const distForDepth = (BOARD_FIT_DEPTH / 2) / tanHalfVFov;

  const baseDist = Math.hypot(base.pos.y - base.target.y, base.pos.z - base.target.z);
  const neededDist = Math.max(
    baseDist,
    distForWidth * (safeAspect < 1 ? 1.06 : 0.96),
    distForDepth * 0.92,
  );
  const scale = neededDist / baseDist;
  const portraitLift = safeAspect < 0.85 ? 1.12 : 1.0;

  return {
    pos: new THREE.Vector3(
      base.target.x + (base.pos.x - base.target.x) * scale,
      base.target.y + (base.pos.y - base.target.y) * scale * portraitLift,
      base.target.z + (base.pos.z - base.target.z) * scale,
    ),
    target: base.target.clone(),
    fov: safeAspect < 0.7 ? 42 : base.fov,
  };
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onCallout: (callout: FloatingCallout) => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class DealEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private board: BoardRefs;
  private sharedCards: CardSharedAssets;
  private particles: ParticleSystem;
  private sound = new SoundEngine();
  private isSoftwareGl: boolean;
  private anisotropy: number;

  private cards: CardEntity[] = [];
  private hitMeshes: THREE.Object3D[] = [];
  private draggedCard: CardEntity | null = null;
  private dragOffsetX = 0;
  private dragOffsetZ = 0;
  private prevDragX = 0;
  private prevDragZ = 0;
  private lastGateBounceTime = 0;

  // Demo visual guide puck
  private demoPointerGroup: THREE.Group;
  private demoTime = 0;
  private demoStep = 0;
  private demoCaption: string | null = null;
  private demoResolvedFlags = new Set<string>();

  // Game state
  private phase: GamePhase = 'idle';
  private timeRemaining = GAME_DURATION;
  private elapsedInRound = 0;
  private score = 0;
  private combo = 0;
  private bestCombo = 0;
  private wonCount = 0;
  private goodWonCount = 0;
  private badWonCount = 0;
  private shreddedBadCount = 0;
  private shreddedGoodCount = 0;
  private gateHits = 0;
  private lastSecondTick = GAME_DURATION;
  private lastEventText: string | null = null;
  private lastEventTone: FloatingCallout['tone'] = 'info';
  private calloutId = 1;

  // Camera & Juice
  private cameraPreset: CameraPreset = 'broadcast';
  private camPos = CAMERA_PRESETS.broadcast.pos.clone();
  private camTarget = CAMERA_PRESETS.broadcast.target.clone();
  private shakeIntensity = 0;

  // Loop & lifecycle
  private frameId = 0;
  private disposed = false;
  private lastTimestamp = 0;
  private lastHudPush = 0;
  private gateWarnColor = new THREE.Color(0xf59e0b);
  private gateOpenColor = new THREE.Color(0x10b981);
  private gateClosedColor = new THREE.Color(0xef4444);

  // Event bindings
  private onResizeBound: () => void;
  private onPointerDownBound: (e: PointerEvent) => void;
  private onPointerMoveBound: (e: PointerEvent) => void;
  private onPointerUpBound: (e: PointerEvent) => void;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.style.display = 'block';
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1120);
    this.scene.fog = new THREE.FogExp2(0x0b1120, 0.017);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const initialCam = computeResponsiveCamera(this.cameraPreset, width / Math.max(1, height));
    this.camPos.copy(initialCam.pos);
    this.camTarget.copy(initialCam.target);

    this.camera = new THREE.PerspectiveCamera(
      initialCam.fov,
      width / Math.max(1, height),
      0.5,
      140,
    );
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);

    // 3-point warm/cool studio lighting rig
    const hemi = new THREE.HemisphereLight(0xa5c8ff, 0x262b36, 0.95);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 1.85);
    keyLight.position.set(7.5, 16, 10.5);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 42;
    keyLight.shadow.camera.left = -13;
    keyLight.shadow.camera.right = 13;
    keyLight.shadow.camera.top = 11;
    keyLight.shadow.camera.bottom = -11;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.72);
    rimLight.position.set(-10, 9, -11);
    this.scene.add(rimLight);

    this.board = buildPipelineBoard(this.anisotropy, this.isSoftwareGl);
    this.scene.add(this.board.group);

    const backTex = createCardBackTexture(this.anisotropy);
    const shadowTex = createContactShadowTexture();
    this.sharedCards = new CardSharedAssets(backTex, shadowTex);

    this.particles = new ParticleSystem(this.scene);

    // Visual guide pointer puck for Demo Mode
    this.demoPointerGroup = new THREE.Group();
    const ringGeo = new THREE.TorusGeometry(0.42, 0.05, 12, 28);
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.95,
      roughness: 0.25,
      metalness: 0.6,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    const dotGeo = new THREE.SphereGeometry(0.16, 16, 12);
    const dotMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfde047,
      emissiveIntensity: 1.0,
      roughness: 0.2,
    });
    const dot = new THREE.Mesh(dotGeo, dotMat);
    dot.position.y = 0.14;
    this.demoPointerGroup.add(ring, dot);
    this.demoPointerGroup.visible = false;
    this.scene.add(this.demoPointerGroup);

    _raycaster.layers.set(1);

    this.rebuildDeck(false);
    this.pushHud(true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.onResizeBound = this.handleResize.bind(this);
    this.onPointerDownBound = this.handlePointerDown.bind(this);
    this.onPointerMoveBound = this.handlePointerMove.bind(this);
    this.onPointerUpBound = this.handlePointerUp.bind(this);

    window.addEventListener('resize', this.onResizeBound);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerUpBound);

    this.lastTimestamp = performance.now();
    this.startLoop();
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));

      this.update(dt, now);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };
    this.frameId = requestAnimationFrame(tick);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private clearCards(): void {
    this.cards.forEach((c) => {
      this.scene.remove(c.group);
      this.scene.remove(c.shadowMesh);
      if (c.faceMat.map) c.faceMat.map.dispose();
      c.faceMat.dispose();
      c.sealMat.dispose();
    });
    this.cards = [];
    this.hitMeshes = [];
    this.draggedCard = null;
  }

  private rebuildDeck(isDemo: boolean): void {
    this.clearCards();
    const deck = isDemo ? generateDemoDeck() : generateRoundDeck();
    const isCoarsePointer =
      typeof window !== 'undefined' &&
      window.matchMedia('(pointer: coarse)').matches;

    deck.forEach((data, idx) => {
      const target = isDemo
        ? new THREE.Vector3(
            BOARD_LAYOUT.lanes[0].centerX,
            BOARD_LAYOUT.deckY + 0.14 + idx * 0.08,
            -1.9 + idx * 1.45,
          )
        : this.getStageSlotPosition(0, idx);
      const spawn = new THREE.Vector3(target.x, target.y + 1.5 + idx * 0.06, target.z);
      const entity = buildCardEntity(data, this.sharedCards, this.anisotropy, spawn);
      if (isCoarsePointer) {
        entity.hitMesh.scale.set(1.22, 1.35, 1.28);
      }
      entity.targetPos.copy(target);
      entity.targetRotY = isDemo ? 0 : ((idx % 5) - 2) * 0.018;
      this.scene.add(entity.group);
      this.scene.add(entity.shadowMesh);
      this.cards.push(entity);
      this.hitMeshes.push(entity.hitMesh);
    });
  }

  private getStageSlotPosition(stage: number, slotIndex: number): THREE.Vector3 {
    const lane = BOARD_LAYOUT.lanes[Math.max(0, Math.min(3, stage))];
    const baseY = BOARD_LAYOUT.deckY + 0.1;
    if (stage === 0) {
      const col = slotIndex % 2;
      const stackIdx = Math.floor(slotIndex / 2);
      const xOffset = col === 0 ? -0.98 : 0.98;
      const zSpread = Math.min(stackIdx, 9) * 0.17 - 1.15;
      return new THREE.Vector3(
        lane.centerX + xOffset,
        baseY + stackIdx * 0.068,
        zSpread,
      );
    }

    const row = slotIndex % 4;
    const depthLayer = Math.floor(slotIndex / 4);
    const zPos = BOARD_LAYOUT.laneZMin + 0.85 + row * 1.18 + (depthLayer % 2) * 0.12;
    const xJitter = ((slotIndex % 3) - 1) * 0.14;
    return new THREE.Vector3(
      lane.centerX + xJitter,
      baseY + depthLayer * 0.075 + row * 0.008,
      Math.min(BOARD_LAYOUT.laneZMax - 0.72, zPos),
    );
  }

  private restackLane(stage: number): void {
    if (this.phase === 'demo') return;
    const laneCards = this.cards.filter((c) => !c.isExiting && c.data.stage === stage);
    laneCards.forEach((c, idx) => {
      if (c === this.draggedCard) return;
      const p = this.getStageSlotPosition(stage, idx);
      c.targetPos.copy(p);
      c.targetRotX = 0;
      c.targetRotZ = 0;
      c.targetRotY = stage === 0 ? ((idx % 5) - 2) * 0.016 : ((idx % 3) - 1) * 0.025;
    });
  }

  public startRound(): void {
    this.sound.unlock();
    this.sound.playStart();
    this.phase = 'playing';
    this.demoPointerGroup.visible = false;
    this.demoStep = 0;
    this.demoCaption = null;
    this.timeRemaining = GAME_DURATION;
    this.elapsedInRound = 0;
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.wonCount = 0;
    this.goodWonCount = 0;
    this.badWonCount = 0;
    this.shreddedBadCount = 0;
    this.shreddedGoodCount = 0;
    this.gateHits = 0;
    this.lastSecondTick = GAME_DURATION;
    this.lastEventText = null;
    this.rebuildDeck(false);
    this.pushHud(true);
  }

  public startDemo(): void {
    this.sound.unlock();
    this.phase = 'demo';
    this.demoTime = 0;
    this.demoStep = 1;
    this.demoCaption = '1. Plain cards hide their value — drag into Stage 2 to reveal.';
    this.demoResolvedFlags.clear();
    this.score = 0;
    this.combo = 0;
    this.wonCount = 0;
    this.goodWonCount = 0;
    this.badWonCount = 0;
    this.shreddedBadCount = 0;
    this.timeRemaining = GAME_DURATION;
    this.demoPointerGroup.visible = true;
    this.rebuildDeck(true);
    this.pushHud(true);
  }

  public stopDemo(): void {
    this.phase = 'idle';
    this.demoPointerGroup.visible = false;
    this.demoStep = 0;
    this.demoCaption = null;
    this.score = 0;
    this.combo = 0;
    this.wonCount = 0;
    this.rebuildDeck(false);
    this.pushHud(true);
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.cameraPreset = preset;
  }

  public setMuted(muted: boolean): void {
    this.sound.muted = muted;
  }

  private projectWorldCallout(
    worldPos: THREE.Vector3,
    text: string,
    tone: FloatingCallout['tone'],
    subtext?: string,
  ): void {
    _projVec.copy(worldPos);
    _projVec.y += 0.9;
    _projVec.project(this.camera);
    const xPct = ((_projVec.x + 1) / 2) * 100;
    const yPct = ((-_projVec.y + 1) / 2) * 100;
    this.callbacks.onCallout({
      id: this.calloutId++,
      text,
      subtext,
      tone,
      xPct: Math.max(12, Math.min(88, xPct)),
      yPct: Math.max(16, Math.min(80, yPct)),
    });
  }

  private isGateOpen(gateIndex: number): boolean {
    if (this.phase !== 'playing') return true;
    const t = this.elapsedInRound;
    let cycle: number;
    let openRatio: number;
    if (t < 10) {
      cycle = 3.1 - gateIndex * 0.22;
      openRatio = 0.68;
    } else if (t < 20) {
      cycle = 2.45 - gateIndex * 0.16;
      openRatio = 0.56;
    } else {
      cycle = 1.95 - gateIndex * 0.14;
      openRatio = 0.48;
    }
    const phaseOffset = gateIndex * 0.77;
    const u = ((t + phaseOffset) % cycle) / cycle;
    return u < openRatio;
  }

  private getGateWarningState(gateIndex: number): 'open' | 'warn' | 'closed' {
    if (this.phase === 'demo') {
      const t = this.demoTime;
      // Show live gate cycling & a dramatic red-gate pause on Gate 1 (between Stage 2 & 3) during Step 1!
      if (gateIndex === 1) {
        if (t >= 1.7 && t < 2.25) return 'warn';
        if (t >= 2.25 && t < 3.65) return 'closed';
        if (t >= 8.0 && t < 8.55) return 'warn';
        if (t >= 8.55 && t < 9.7) return 'closed';
        return 'open';
      }
      if (gateIndex === 0) {
        if (t >= 2.6 && t < 3.0) return 'warn';
        if (t >= 3.0 && t < 4.1) return 'closed';
        if (t >= 7.1 && t < 7.55) return 'warn';
        if (t >= 7.55 && t < 8.65) return 'closed';
        return 'open';
      }
      // Gate 2 (Stage 3 -> Closed Won) cycles smoothly so spectators see every gate move
      if (gateIndex === 2) {
        if (t >= 0.9 && t < 1.35) return 'warn';
        if (t >= 1.35 && t < 2.8) return 'closed';
        if (t >= 6.0 && t < 6.45) return 'warn';
        if (t >= 6.45 && t < 7.9) return 'closed';
        if (t >= 11.1 && t < 11.6) return 'warn';
        if (t >= 11.6 && t < 13.4) return 'closed';
        return 'open';
      }
      return 'open';
    }
    if (this.phase !== 'playing') return 'open';
    const t = this.elapsedInRound;
    let cycle: number;
    let openRatio: number;
    if (t < 10) {
      cycle = 3.1 - gateIndex * 0.22;
      openRatio = 0.68;
    } else if (t < 20) {
      cycle = 2.45 - gateIndex * 0.16;
      openRatio = 0.56;
    } else {
      cycle = 1.95 - gateIndex * 0.14;
      openRatio = 0.48;
    }
    const phaseOffset = gateIndex * 0.77;
    const u = ((t + phaseOffset) % cycle) / cycle;
    if (u >= openRatio) return 'closed';
    if (u >= openRatio - 0.15) return 'warn';
    return 'open';
  }

  /** Flips an unscreened plain card in Stage 2 or exposes a Betrayal Gold card in Stage 3! */
  private revealCard(card: CardEntity, isBetrayal: boolean): void {
    if (card.data.revealed) return;
    card.data.revealed = true;
    card.isFlipping = true;
    card.flipProgress = 0;

    if (card.faceMat.map) card.faceMat.map.dispose();
    card.faceMat.map = createCardFaceTexture(card.data, this.anisotropy, true);
    card.faceMat.roughness = card.data.kind === 'gold' ? 0.28 : 0.55;
    card.faceMat.metalness = card.data.kind === 'gold' ? 0.35 : 0.08;
    card.faceMat.needsUpdate = true;

    const rimMat = this.sharedCards.rimMaterials[card.data.kind] ?? this.sharedCards.rimMaterials.standard;
    card.slabMesh.material = rimMat;

    const sealHex = getSealColorForState(card.data);
    card.sealMat.color.setHex(sealHex);
    card.sealMat.emissive.setHex(
      card.data.kind === 'toxic' || card.data.kind === 'trojan' || card.data.kind === 'hot'
        ? sealHex
        : 0x000000,
    );
    card.sealMat.emissiveIntensity =
      card.data.kind === 'toxic' || card.data.kind === 'trojan' ? 0.75 : card.data.kind === 'hot' ? 0.35 : 0;

    if (isBetrayal) {
      this.sound.playTrojanReveal();
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.26);
      this.particles.spawnRing(card.pos, 0xef4444, 3.2, 0.45);
      this.projectWorldCallout(card.pos, 'BETRAYED!', 'bad', 'SHRED IT ↓ +$130');
    } else if (card.data.kind === 'toxic') {
      this.sound.playTrojanReveal();
      this.particles.spawnRing(card.pos, 0xef4444, 2.4, 0.36);
      this.projectWorldCallout(card.pos, 'TOXIC TRAP!', 'bad', 'DROP IN SHREDDER ↓');
    } else if (card.data.kind === 'spam') {
      this.sound.playGateBounce();
      this.particles.spawnRing(card.pos, 0xeab308, 2.1, 0.32);
      this.projectWorldCallout(card.pos, 'SPAM', 'info', 'SHRED FOR +$30');
    } else if (card.data.kind === 'hot') {
      this.sound.playStageAdvance(2);
      this.particles.spawnRing(card.pos, 0x10b981, 2.2, 0.34);
      this.projectWorldCallout(card.pos, 'HOT LEAD!', 'good', '+$165 · +1.5s');
    } else {
      this.sound.playStageAdvance(1);
      this.particles.spawnRing(card.pos, 0x38bdf8, 1.8, 0.28);
      this.projectWorldCallout(card.pos, `+$${card.data.wonValue}`, 'info', 'TAKE TO WON →');
    }
  }

  private resolveWon(card: CardEntity): void {
    card.isExiting = true;
    card.exitType = 'won';
    card.exitTimer = 0;
    card.data.stage = 3;
    this.draggedCard = null;

    const isBad = card.data.kind === 'spam' || card.data.kind === 'toxic' || card.data.kind === 'trojan';
    if (isBad) {
      this.wonCount++;
      this.badWonCount++;
      this.combo = 0;
      this.score = Math.max(0, this.score + card.data.wonValue);
      this.timeRemaining = Math.max(0.2, this.timeRemaining + card.data.wonTimeBonus);
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.48);
      this.sound.playTrapAlert();
      this.particles.burstError(card.pos);
      const timeNote = card.data.wonTimeBonus < 0 ? `${card.data.wonTimeBonus.toFixed(1)}s` : '';
      this.projectWorldCallout(
        card.pos,
        `-$${Math.abs(card.data.wonValue)}`,
        'bad',
        timeNote ? `TRAP · ${timeNote}` : 'SPAM PENALTY',
      );
    } else {
      this.wonCount++;
      this.goodWonCount++;
      this.combo++;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      const mult = getComboMultiplier(this.combo);
      const gained = Math.round(card.data.wonValue * mult);
      this.score += gained;
      if (card.data.wonTimeBonus > 0) {
        this.timeRemaining = Math.min(GAME_DURATION + 6, this.timeRemaining + card.data.wonTimeBonus);
      }
      const isGold = card.data.kind === 'gold';
      const isHot = card.data.kind === 'hot';
      this.shakeIntensity = Math.max(this.shakeIntensity, isGold ? 0.28 : 0.12);
      this.sound.playDealWon(this.combo, isGold, isHot);
      this.particles.burstWon(card.pos, isGold);

      const subParts: string[] = [];
      if (mult > 1) subParts.push(`×${mult.toFixed(2).replace(/\.00$/, '')}`);
      if (isHot) subParts.push('+1.5s');
      this.projectWorldCallout(
        card.pos,
        `+$${gained}`,
        isGold ? 'gold' : 'good',
        subParts.length ? subParts.join(' · ') : 'CLOSED WON',
      );
    }

    if (this.phase === 'playing') {
      this.restackLane(0);
      this.restackLane(1);
      this.restackLane(2);
      this.checkAllCleared();
    }
    this.pushHud(true);
  }

  private resolveShred(card: CardEntity): void {
    card.isExiting = true;
    card.exitType = 'shred';
    card.exitTimer = 0;
    card.data.stage = -1;
    this.draggedCard = null;

    const isBad = card.data.kind === 'spam' || card.data.kind === 'toxic' || card.data.kind === 'trojan';
    if (isBad) {
      this.shreddedBadCount++;
      this.combo += card.data.kind === 'trojan' ? 2 : 1;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      const mult = getComboMultiplier(this.combo);
      const bonus = Math.round(card.data.shredValue * mult);
      this.score += bonus;
      this.sound.playShred(false);
      this.particles.burstShred(card.pos, false);
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.16);
      this.projectWorldCallout(
        card.pos,
        `+$${bonus}`,
        'shred',
        card.data.kind === 'trojan' ? 'BETRAYAL SHREDDED!' : 'TRAP DESTROYED',
      );
    } else {
      this.shreddedGoodCount++;
      this.combo = 0;
      this.score = Math.max(0, this.score + card.data.shredValue);
      this.sound.playShred(true);
      this.particles.burstShred(card.pos, true);
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.2);
      this.projectWorldCallout(
        card.pos,
        `-$${Math.abs(card.data.shredValue)}`,
        'bad',
        'SHREDDED GOOD DEAL',
      );
    }

    if (this.phase === 'playing') {
      this.restackLane(0);
      this.restackLane(1);
      this.restackLane(2);
      this.checkAllCleared();
    }
    this.pushHud(true);
  }

  private checkAllCleared(): void {
    const remaining = this.cards.filter((c) => !c.isExiting).length;
    if (remaining === 0 && this.phase === 'playing') {
      this.endRound();
    }
  }

  private endRound(): void {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    this.draggedCard = null;
    const won = this.score >= TARGET_SCORE;
    this.sound.playGameOver(won);
    if (won) {
      this.particles.burstWon(new THREE.Vector3(-4, 1.5, 0), true);
      this.particles.burstWon(new THREE.Vector3(0, 1.8, -0.5), true);
      this.particles.burstWon(new THREE.Vector3(4.5, 1.5, 0), true);
    }
    this.pushHud(true);
  }

  private updatePointerNdc(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private handlePointerDown(e: PointerEvent): void {
    if (this.phase !== 'playing') return;
    this.sound.unlock();
    this.updatePointerNdc(e);
    _raycaster.setFromCamera(_pointerNdc, this.camera);
    const hits = _raycaster.intersectObjects(this.hitMeshes, false);
    if (hits.length === 0) return;

    let picked: CardEntity | null = null;
    for (const hit of hits) {
      const id = hit.object.userData.cardId as string | undefined;
      if (!id) continue;
      const entity = this.cards.find((c) => c.data.id === id && !c.isExiting);
      if (!entity) continue;
      if (!picked || entity.pos.y > picked.pos.y) {
        picked = entity;
      }
    }
    if (!picked) return;

    e.preventDefault();
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointerId
    }

    this.draggedCard = picked;
    picked.dragCheckpointStage = picked.data.stage;
    this.sound.playPickup();

    if (_raycaster.ray.intersectPlane(_dragPlane, _hitPoint)) {
      this.dragOffsetX = picked.pos.x - _hitPoint.x;
      this.dragOffsetZ = picked.pos.z - _hitPoint.z;
      this.prevDragX = _hitPoint.x;
      this.prevDragZ = _hitPoint.z;
    }
    this.renderer.domElement.style.cursor = 'grabbing';
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.draggedCard || this.phase !== 'playing') return;
    this.updatePointerNdc(e);
    _raycaster.setFromCamera(_pointerNdc, this.camera);
    if (!_raycaster.ray.intersectPlane(_dragPlane, _hitPoint)) return;

    const card = this.draggedCard;
    let desiredX = THREE.MathUtils.clamp(_hitPoint.x + this.dragOffsetX, -8.35, 8.2);
    const desiredZ = THREE.MathUtils.clamp(_hitPoint.z + this.dragOffsetZ, -2.95, 4.15);

    const dx = _hitPoint.x - this.prevDragX;
    const dz = _hitPoint.z - this.prevDragZ;
    this.prevDragX = _hitPoint.x;
    this.prevDragZ = _hitPoint.z;

    const overShredderApron = desiredZ > 2.45;

    if (!overShredderApron) {
      const halfCardW = CARD_DIMENSIONS.width * 0.42;
      for (let gIdx = 0; gIdx < BOARD_LAYOUT.gates.length; gIdx++) {
        const gateX = BOARD_LAYOUT.gates[gIdx].x;
        const requiredPrevStage = gIdx;
        if (card.dragCheckpointStage <= requiredPrevStage && desiredX + halfCardW > gateX) {
          const gateOpen = this.isGateOpen(gIdx);
          if (!gateOpen) {
            desiredX = gateX - halfCardW - 0.14;
            const now = performance.now();
            if (now - this.lastGateBounceTime > 360) {
              this.lastGateBounceTime = now;
              this.gateHits++;
              if (this.combo > 0) this.combo = 0;
              card.shakeTimer = 0.25;
              this.shakeIntensity = Math.max(this.shakeIntensity, 0.16);
              this.sound.playGateBounce();
              _vec3.set(gateX, 0.9, desiredZ);
              this.particles.burstSparks(_vec3);
              this.projectWorldCallout(_vec3, 'GATE CLOSED', 'info', 'WAIT FOR GREEN');
              this.pushHud(true);
            }
            break;
          } else if (desiredX > gateX + 0.18) {
            card.dragCheckpointStage = requiredPrevStage + 1;
            card.data.stage = Math.max(card.data.stage, card.dragCheckpointStage);

            // Plain unscreened leads reveal in Stage 2!
            if (card.dragCheckpointStage === 1 && !card.data.startsVisible && !card.data.revealed) {
              this.revealCard(card, false);
            } else if (
              // Shiny Gold Betrayal card betrays the greedy player right in Stage 3!
              card.dragCheckpointStage === 2 &&
              card.data.kind === 'trojan' &&
              !card.data.revealed
            ) {
              this.revealCard(card, true);
            } else if (card.dragCheckpointStage === 1 || card.dragCheckpointStage === 2) {
              this.sound.playStageAdvance(card.dragCheckpointStage);
              _vec3.set(gateX + 0.4, 0.85, desiredZ);
              this.particles.spawnRing(
                _vec3,
                card.dragCheckpointStage === 1 ? 0xf59e0b : 0x818cf8,
                1.8,
                0.3,
              );
            }
          }
        }
      }
    }

    card.targetPos.set(desiredX, 1.18, desiredZ);
    card.targetRotZ = THREE.MathUtils.clamp(-dx * 0.45, -0.34, 0.34);
    card.targetRotX = THREE.MathUtils.clamp(dz * 0.35, -0.25, 0.25);
  }

  private handlePointerUp(): void {
    if (!this.draggedCard) return;
    const card = this.draggedCard;
    this.draggedCard = null;
    this.renderer.domElement.style.cursor = 'default';

    const { shredder, lanes } = BOARD_LAYOUT;
    const inShredder =
      card.pos.z > 2.55 &&
      Math.abs(card.pos.x - shredder.centerX) <= shredder.width * 0.56;

    if (inShredder) {
      this.resolveShred(card);
      return;
    }

    const wonLane = lanes[3];
    const inWon =
      card.dragCheckpointStage >= 3 &&
      card.pos.x >= wonLane.xMin - 0.3 &&
      card.pos.z <= 2.45;

    if (inWon) {
      this.resolveWon(card);
      return;
    }

    if (card.pos.x >= wonLane.xMin && card.dragCheckpointStage < 3) {
      this.projectWorldCallout(card.pos, 'NO SKIPPING', 'info', 'PASS ALL GATES');
      this.sound.playGateBounce();
    }

    card.data.stage = Math.min(2, Math.max(0, card.dragCheckpointStage));
    this.restackLane(0);
    this.restackLane(1);
    this.restackLane(2);
    this.pushHud(true);
  }

  private updateDemo(dt: number): void {
    this.demoTime += dt;
    const t = this.demoTime;
    const goodCard = this.cards[0];
    const toxicCard = this.cards[1];
    const goldCard = this.cards[2];
    if (!goodCard || !toxicCard || !goldCard) return;

    const lerp = THREE.MathUtils.lerp;

    // Loop smoothly after ~15.4s so viewers can study every step
    if (t > 15.4) {
      this.startDemo();
      return;
    }

    if (t < 6.0) {
      // Step 1: Plain white card -> reveal in Stage 2 -> WAIT for closed red gate -> sweep to Closed Won!
      this.demoStep = 1;
      let x: number;
      let z = -1.9;
      let y = 1.18;

      if (t < 0.4) {
        this.demoCaption = '1. Plain cards hide their value — drag into Stage 2 to reveal.';
        x = BOARD_LAYOUT.lanes[0].centerX;
        y = 0.55;
      } else if (t < 2.2) {
        this.demoCaption = '1. Plain cards hide their value — drag into Stage 2 to reveal.';
        const u = THREE.MathUtils.clamp((t - 0.4) / 1.65, 0, 1);
        x = lerp(BOARD_LAYOUT.lanes[0].centerX, -1.35, u);
        z = -1.9 + Math.sin(u * Math.PI) * 0.28;
      } else if (t < 3.7) {
        // Visually pause right in front of the closed red Gate 2!
        this.demoCaption = '1. Gates flash amber & lock red — pause here until the gate slides green!';
        x = -1.35;
        if (!this.demoResolvedFlags.has('gate-wait-callout')) {
          this.demoResolvedFlags.add('gate-wait-callout');
          this.projectWorldCallout(
            new THREE.Vector3(-0.15, 0.9, -1.9),
            'WAIT FOR GREEN',
            'info',
            'GATE CLOSED',
          );
          this.sound.playGateBounce();
        }
      } else {
        this.demoCaption = '1. Gate is open! Sweep verified deals all the way into Closed Won.';
        const u = THREE.MathUtils.clamp((t - 3.7) / 1.75, 0, 1);
        x = lerp(-1.35, BOARD_LAYOUT.lanes[3].centerX, u);
        z = -1.9 + Math.sin(u * Math.PI) * 0.3;
      }

      goodCard.targetPos.set(x, y, z);
      this.demoPointerGroup.position.set(x, y + 0.25, z);

      if (x > -3.5 && !this.demoResolvedFlags.has('good-reveal')) {
        this.demoResolvedFlags.add('good-reveal');
        this.revealCard(goodCard, false);
      }
      if (t >= 5.45 && !this.demoResolvedFlags.has('good-won')) {
        this.demoResolvedFlags.add('good-won');
        this.resolveWon(goodCard);
      }
    } else if (t < 10.4) {
      // Step 2: Plain card flips into TOXIC TRAP -> Swerve down into Shredder for bonus!
      this.demoStep = 2;
      this.demoCaption = '2. Revealed a bad trap? Drop it into the Shredder bin for bonus points instead of Won.';
      const localT = t - 6.0;
      if (localT < 1.55) {
        const u = THREE.MathUtils.clamp(localT / 1.55, 0, 1);
        const x = lerp(BOARD_LAYOUT.lanes[0].centerX, BOARD_LAYOUT.lanes[1].centerX, u);
        toxicCard.targetPos.set(x, 1.18, -0.45);
        this.demoPointerGroup.position.set(x, 1.43, -0.45);
        if (x > -3.5 && !this.demoResolvedFlags.has('toxic-reveal')) {
          this.demoResolvedFlags.add('toxic-reveal');
          this.revealCard(toxicCard, false);
        }
      } else {
        const u = THREE.MathUtils.clamp((localT - 1.95) / 1.45, 0, 1);
        const x = lerp(BOARD_LAYOUT.lanes[1].centerX, BOARD_LAYOUT.shredder.centerX, u);
        const z = lerp(-0.45, BOARD_LAYOUT.shredder.centerZ - 0.1, u);
        toxicCard.targetPos.set(x, 1.18, z);
        this.demoPointerGroup.position.set(x, 1.43, z);
        if (u >= 0.99 && !this.demoResolvedFlags.has('toxic-shred')) {
          this.demoResolvedFlags.add('toxic-shred');
          this.resolveShred(toxicCard);
        }
      }
    } else {
      // Step 3: Shiny Gold card -> BETRAYS you in Stage 3 -> Save yourself in the Shredder!
      this.demoStep = 3;
      this.demoCaption = '3. Beware greed! One hidden Gold VIP card betrays you in Stage 3 — shred it fast.';
      const localT = t - 10.4;
      if (localT < 2.15) {
        const u = THREE.MathUtils.clamp(localT / 2.15, 0, 1);
        const x = lerp(BOARD_LAYOUT.lanes[0].centerX, BOARD_LAYOUT.lanes[2].centerX, u);
        goldCard.targetPos.set(x, 1.18, 0.85);
        this.demoPointerGroup.position.set(x, 1.43, 0.85);
        if (x > 0.7 && !this.demoResolvedFlags.has('gold-betray')) {
          this.demoResolvedFlags.add('gold-betray');
          this.revealCard(goldCard, true);
        }
      } else {
        const u = THREE.MathUtils.clamp((localT - 2.65) / 1.35, 0, 1);
        const x = lerp(BOARD_LAYOUT.lanes[2].centerX, BOARD_LAYOUT.shredder.centerX, u);
        const z = lerp(0.85, BOARD_LAYOUT.shredder.centerZ - 0.1, u);
        goldCard.targetPos.set(x, 1.18, z);
        this.demoPointerGroup.position.set(x, 1.43, z);
        if (u >= 0.99 && !this.demoResolvedFlags.has('gold-shred')) {
          this.demoResolvedFlags.add('gold-shred');
          this.resolveShred(goldCard);
        }
      }
    }

    if (Math.floor(t * 20) % 4 === 0) {
      this.pushHud(false);
    }
  }

  private update(dt: number, nowMs: number): void {
    if (this.phase === 'playing') {
      this.elapsedInRound += dt;
      this.timeRemaining = Math.max(0, this.timeRemaining - dt);
      const sec = Math.ceil(this.timeRemaining);
      if (sec <= 7 && sec >= 1 && sec < this.lastSecondTick) {
        this.lastSecondTick = sec;
        this.sound.playTick(sec <= 3);
      }
      if (this.timeRemaining <= 0) {
        this.endRound();
      }
    } else if (this.phase === 'demo') {
      this.updateDemo(dt);
    } else if (this.phase === 'idle') {
      this.elapsedInRound += dt * 0.55;
    }

    const preset = computeResponsiveCamera(this.cameraPreset, this.camera.aspect);
    const camLambda = 5.5;
    this.camPos.x = THREE.MathUtils.damp(this.camPos.x, preset.pos.x, camLambda, dt);
    this.camPos.y = THREE.MathUtils.damp(this.camPos.y, preset.pos.y, camLambda, dt);
    this.camPos.z = THREE.MathUtils.damp(this.camPos.z, preset.pos.z, camLambda, dt);
    this.camTarget.x = THREE.MathUtils.damp(this.camTarget.x, preset.target.x, camLambda, dt);
    this.camTarget.y = THREE.MathUtils.damp(this.camTarget.y, preset.target.y, camLambda, dt);
    this.camTarget.z = THREE.MathUtils.damp(this.camTarget.z, preset.target.z, camLambda, dt);

    let idleDriftX = 0;
    if (this.phase === 'idle' && this.cameraPreset === 'broadcast') {
      idleDriftX = Math.sin(this.elapsedInRound * 0.35) * 1.15;
    }

    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.8);
    const shakeX = (Math.random() - 0.5) * this.shakeIntensity;
    const shakeY = (Math.random() - 0.5) * this.shakeIntensity * 0.7;

    this.camera.position.set(this.camPos.x + idleDriftX + shakeX, this.camPos.y + shakeY, this.camPos.z);
    this.camera.lookAt(this.camTarget);
    if (Math.abs(this.camera.fov - preset.fov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, preset.fov, 6, dt);
      this.camera.updateProjectionMatrix();
    }

    this.board.gates.forEach((gate, i) => {
      const state = this.getGateWarningState(i);
      const targetOpen = state === 'closed' ? 0 : 1;
      gate.openProgress = THREE.MathUtils.damp(gate.openProgress, targetOpen, 14, dt);

      gate.shutterMesh.position.y = THREE.MathUtils.lerp(0.32, -0.22, gate.openProgress);
      gate.shutterMesh.scale.y = THREE.MathUtils.lerp(1.0, 0.12, gate.openProgress);

      const targetCol =
        state === 'open'
          ? this.gateOpenColor
          : state === 'warn'
            ? this.gateWarnColor
            : this.gateClosedColor;
      gate.ledMat.color.lerp(targetCol, 0.25);
      gate.ledMat.emissive.lerp(targetCol, 0.25);
      gate.shutterMat.color.lerp(targetCol, 0.2);
      gate.shutterMat.emissive.lerp(targetCol, 0.2);
    });

    const rollerSpeed =
      (this.draggedCard && this.draggedCard.pos.z > 2.2) || (this.phase === 'demo' && this.demoStep >= 2)
        ? 8.5
        : 2.1;
    this.board.shredderRollers[0].rotation.x += dt * rollerSpeed;
    this.board.shredderRollers[1].rotation.x -= dt * rollerSpeed;

    const pulse = 0.55 + Math.sin(nowMs * 0.006) * 0.28;
    this.board.wonRimMat.emissiveIntensity = 0.45 + pulse * 0.4;
    this.board.shredderGlowMat.emissiveIntensity =
      (this.draggedCard && this.draggedCard.pos.z > 2.1) || (this.phase === 'demo' && this.demoStep >= 2)
        ? 1.15
        : 0.42;

    if (this.phase === 'playing' && this.timeRemaining <= 8) {
      const urgent = this.timeRemaining <= 4 ? 1 : 0;
      const archCol = urgent ? 0xef4444 : 0xf59e0b;
      this.board.archLightMat.color.setHex(archCol);
      this.board.archLightMat.emissive.setHex(archCol);
      this.board.archLightMat.emissiveIntensity =
        0.75 + Math.abs(Math.sin(nowMs * (urgent ? 0.018 : 0.009))) * 0.9;
    } else if (this.phase === 'ended' && this.score >= TARGET_SCORE) {
      this.board.archLightMat.color.setHex(0x10b981);
      this.board.archLightMat.emissive.setHex(0x10b981);
      this.board.archLightMat.emissiveIntensity = 1.2;
    } else {
      this.board.archLightMat.color.setHex(0x38bdf8);
      this.board.archLightMat.emissive.setHex(0x38bdf8);
      this.board.archLightMat.emissiveIntensity = 0.8;
    }

    for (const c of this.cards) {
      if (c.isExiting) {
        c.exitTimer += dt;
        if (c.exitType === 'won') {
          c.pos.y += dt * 4.8;
          c.pos.x += dt * 1.4;
          c.rotY += dt * 5.2;
          c.scale = Math.max(0, 1 - c.exitTimer * 1.85);
        } else {
          c.pos.x = THREE.MathUtils.damp(c.pos.x, BOARD_LAYOUT.shredder.centerX, 9, dt);
          c.pos.z = THREE.MathUtils.damp(c.pos.z, BOARD_LAYOUT.shredder.centerZ, 9, dt);
          c.pos.y -= dt * 4.2;
          c.rotX += dt * 9.5;
          c.scale = Math.max(0, 1 - c.exitTimer * 2.1);
        }
        c.group.position.copy(c.pos);
        c.group.rotation.set(c.rotX, c.rotY, c.rotZ);
        c.group.scale.setScalar(c.scale);
        c.shadowMesh.visible = false;
        if (c.scale <= 0.01) c.group.visible = false;
        continue;
      }

      const lambda = c === this.draggedCard ? 22 : 12;
      c.pos.x = THREE.MathUtils.damp(c.pos.x, c.targetPos.x, lambda, dt);
      c.pos.y = THREE.MathUtils.damp(c.pos.y, c.targetPos.y, lambda, dt);
      c.pos.z = THREE.MathUtils.damp(c.pos.z, c.targetPos.z, lambda, dt);

      c.rotX = THREE.MathUtils.damp(c.rotX, c.targetRotX, 14, dt);
      c.rotY = THREE.MathUtils.damp(c.rotY, c.targetRotY, 14, dt);
      c.rotZ = THREE.MathUtils.damp(c.rotZ, c.targetRotZ, 14, dt);

      let extraFlipZ = 0;
      if (c.isFlipping) {
        c.flipProgress += dt * 4.6;
        if (c.flipProgress >= 1) {
          c.flipProgress = 1;
          c.isFlipping = false;
        } else {
          extraFlipZ = Math.sin(c.flipProgress * Math.PI) * 0.72;
        }
      }

      let bounceX = 0;
      if (c.shakeTimer > 0) {
        c.shakeTimer -= dt;
        bounceX = Math.sin(nowMs * 0.08) * 0.14;
      }

      c.group.position.set(c.pos.x + bounceX, c.pos.y, c.pos.z);
      c.group.rotation.set(c.rotX, c.rotY, c.rotZ + extraFlipZ);

      c.shadowMesh.visible = true;
      const hAboveDeck = Math.max(0, c.pos.y - BOARD_LAYOUT.deckY);
      const sScale = 1 + hAboveDeck * 0.18;
      c.shadowMesh.position.set(c.pos.x + bounceX, BOARD_LAYOUT.deckY + 0.045, c.pos.z);
      c.shadowMesh.scale.set(sScale, sScale, 1);
    }

    this.particles.update(dt);

    if (this.phase === 'playing' && nowMs - this.lastHudPush > 50) {
      this.pushHud(false);
    }
  }

  private pushHud(force: boolean): void {
    this.lastHudPush = performance.now();
    void force;
    const stageCounts: [number, number, number, number] = [0, 0, 0, this.wonCount];
    let remaining = 0;
    for (const c of this.cards) {
      if (c.isExiting) continue;
      remaining++;
      if (c.data.stage >= 0 && c.data.stage <= 2) {
        stageCounts[c.data.stage]++;
      }
    }

    this.callbacks.onHudUpdate({
      phase: this.phase,
      timeRemaining: this.timeRemaining,
      duration: GAME_DURATION,
      score: this.score,
      targetScore: TARGET_SCORE,
      combo: this.combo,
      bestCombo: this.bestCombo,
      wonCount: this.wonCount,
      goodWonCount: this.goodWonCount,
      badWonCount: this.badWonCount,
      shreddedBadCount: this.shreddedBadCount,
      shreddedGoodCount: this.shreddedGoodCount,
      gateHits: this.gateHits,
      remainingInPipeline: remaining,
      totalCards: TOTAL_CARDS,
      wonRound: this.score >= TARGET_SCORE,
      activeStageCounts: stageCounts,
      lastEventText: this.lastEventText,
      lastEventTone: this.lastEventTone,
      demoStep: this.demoStep,
      demoCaption: this.demoCaption,
    });
  }

  private handleResize(): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.onResizeBound);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    window.removeEventListener('pointercancel', this.onPointerUpBound);

    this.clearCards();
    this.sharedCards.dispose();
    this.particles.dispose();
    this.board.disposables.forEach((d) => d.dispose());
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
