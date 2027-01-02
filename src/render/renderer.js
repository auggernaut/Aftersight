import {
  Box3,
  CircleGeometry,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  Fog,
  Frustum,
  Matrix4,
  BasicShadowMap,
  PCFShadowMap,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Ray,
  Raycaster,
  RingGeometry,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { neighborProfile } from '../data/neighbors.js';
import { GRID_SIZE, isRoadTile } from '../sim/town.js';
import { nearestTraffic, tripVantage } from './tripView.js';
import { HUMAN_SCALE, HUMAN_HEIGHT, HUMAN_EYES } from './humanScale.js';
import { hash2 } from '../sim/rng.js';
import { computeVitality, getSeason } from '../sim/state.js';
import { activeEvent } from '../sim/outlook.js';
import { SLAB_BOTTOM_INSET, SLAB_BOTTOM_Z, Terrain3D } from './terrain3d.js';
import { art } from './art.js';
import { VALLEY_HORIZON_RATIO, drawPanorama, drawBirds, paintValley, paintValleyCorners } from './valley.js';
import { Buildings3D } from './buildings3d.js';
import { frameBuilding } from './architecture.js';
import { SurfaceIndex } from './surfaceIndex.js';
import { StreetLighting } from './streetLighting.js';
import { SceneryCache } from './sceneryCache.js';
import { Characters3D } from './characters3d.js';
import { Traffic3D, getVehicleStreetPos } from './traffic3d.js';
import { Z_SCALE, mixColorHex, sampleWalkSurfaceY } from './shared3d.js';

const TILE_W = 64;
const TILE_H = 32;
const TOWN_FOV = 19;
const STREET_FOV = 46;
const TOWN_PITCH = (30 * Math.PI) / 180;
const DEFAULT_TOWN_YAW = Math.PI / 4;
const BASE_BACKDROP_HEADING = -Math.PI * 0.75; // camera forward atan2(x,z) at DEFAULT_TOWN_YAW
const COS_PITCH = Math.cos(TOWN_PITCH);
const SIN_PITCH = Math.sin(TOWN_PITCH);
const INV_SQRT2 = Math.SQRT1_2;

const STREET_MIN_PITCH = (-48 * Math.PI) / 180;
const STREET_MAX_PITCH = (60 * Math.PI) / 180;
const TWIST_THRESHOLD_RAD = (5 * Math.PI) / 180;

const DRAG_THRESHOLD_PX = 8;
const WALKER_HIT_TOUCH_PX = 26;
const WALKER_HIT_MOUSE_PX = 18;

const PULSE_COLORS = {
  coop: { stroke: '#2ce0a2', fill: '#2ce0a2', badgeBg: '#16654c' },
  growth: { stroke: '#ffe26a', fill: '#ffe26a', badgeBg: '#7a5912' },
  corp: { stroke: '#be75ff', fill: '#be75ff', badgeBg: '#4f267d' },
  warn: { stroke: '#ff7d5e', fill: '#ff7d5e', badgeBg: '#8a2f1c' },
  expire: { stroke: '#f0b66c', fill: '#f0b66c', badgeBg: '#6e4c1e' },
};

const PIN_HIGHLIGHT_COLORS = {
  offer: { stroke: '#c5a6ff', fill: '#7b4ce2' },
  request: { stroke: '#5ce8b8', fill: '#1e8e68' },
  ethics: { stroke: '#ff9a85', fill: '#d6543d' },
  policy: { stroke: '#ffd37a', fill: '#cf851d' },
};

// Reusable scratch vectors (zero per-frame allocations)
const _v3 = new Vector3();
const _v3b = new Vector3();
const _v3c = new Vector3();
const _ndc = new Vector2();
const _streetFrustum = new Frustum();
const _viewProjection = new Matrix4();
const _raycaster = new Raycaster();
const _localRay = new Ray();
const _groundPlane = new Plane(new Vector3(0, 1, 0), 0);
const _hitPt = new Vector3();
const _hitPt2 = new Vector3();
const _padBox = new Box3();
const _losDir = new Vector3();
const _downDir = new Vector3(0, -1, 0);
const _rayOrigin = new Vector3();
const _camFwd = new Vector3();
const _fitCam = new PerspectiveCamera(TOWN_FOV, 1, 0.05, 1024);
const _fitV3 = new Vector3();

// Full floating diorama envelope (all 4 corners, Cedar Ridge pines, cutaway slab bottom, waterfall bottom)
const DIORAMA_FIT_POINTS = [
  [0, 0, 0],
  [1.5, 1.35 * Z_SCALE + 0.9, 1.5],
  [0, 0.25, GRID_SIZE],
  [GRID_SIZE, 0.25, 0],
  [0, 0, GRID_SIZE],
  [GRID_SIZE, 0, 0],
  [GRID_SIZE, 0, GRID_SIZE],
  [SLAB_BOTTOM_INSET, SLAB_BOTTOM_Z * Z_SCALE, SLAB_BOTTOM_INSET],
  [SLAB_BOTTOM_INSET, SLAB_BOTTOM_Z * Z_SCALE, GRID_SIZE - SLAB_BOTTOM_INSET],
  [GRID_SIZE - SLAB_BOTTOM_INSET, SLAB_BOTTOM_Z * Z_SCALE, SLAB_BOTTOM_INSET],
  [GRID_SIZE - SLAB_BOTTOM_INSET, SLAB_BOTTOM_Z * Z_SCALE, GRID_SIZE - SLAB_BOTTOM_INSET],
  [15.5, -4.65 * Z_SCALE, GRID_SIZE + 0.24],
];

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function normalizeAngle(rad) {
  let a = (rad + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

function clampPitch(rad) {
  return Math.max(STREET_MIN_PITCH, Math.min(STREET_MAX_PITCH, rad));
}

/**
 * Swallow a mobile browser's delayed synthesized click after a touch pointerup
 * so a single tap on a pin, headline, walker, building, or "← Town" button
 * cannot fall through to a newly opened sheet, choice button, or canvas beneath it.
 */
export function swallowGhostClick(tapX, tapY) {
  const tapAt = performance.now();
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    clearTimeout(timer);
    window.removeEventListener('click', onGhostClick, true);
  };
  const onGhostClick = (ev) => {
    cleanup();
    if (
      performance.now() - tapAt < 240 &&
      Math.hypot(ev.clientX - tapX, ev.clientY - tapY) <= 10
    ) {
      ev.preventDefault();
      ev.stopPropagation();
    }
  };
  const timer = setTimeout(cleanup, 260);
  window.addEventListener('click', onGhostClick, true);
}

export class TownRenderer {
  constructor(
    canvas,
    { backdropCanvas, stageEl, onTapTile, onTapPin, onTapResidentPin, onTapWalker, hasResidentNews, getPinObstacles, onFrameProject, cardHost } = {},
  ) {
    this.canvas = canvas;
    this.backdropCanvas = backdropCanvas || document.getElementById('backdropCanvas');
    this.backdropCtx = this.backdropCanvas?.getContext('2d', { alpha: false, willReadFrequently: true });
    this.skyCtx = document.getElementById('skyCanvas')?.getContext('2d');
    this.valleyCache = document.createElement('canvas');
    this.valleyCornersCache = document.createElement('canvas');
    this.valleyPanoWidth = 1;
    this.backdropTopPad = 0;
    this._backdropCacheKey = '';
    this._lastBackdropDrawKey = '';
    this.swoopT = 0;
    this.stageEl = stageEl || canvas;
    this.cardHost = cardHost;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.onTapTile = onTapTile || (() => {});
    this.onTapPin = onTapPin || (() => {});
    this.onTapResidentPin = onTapResidentPin || (() => {});
    this.onTapWalker = onTapWalker || (() => {});
    this.hasResidentNews = hasResidentNews || (() => false);
    this.getPinObstacles = getPinObstacles || (() => []);
    this.onFrameProject = onFrameProject || (() => {});

    this.width = 1;
    this.height = 1;
    this.dpr = 1;
    // Start with native CSS pixels and MSAA. Increase detail as soon as
    // the frame rate shows enough headroom for a denser WebGL buffer.
    this.pixelLimit = 1;
    this.slowWindows = 0;
    this.fastWindows = 0;

    // Town camera state (scalar zoom + dynamic yaw + target in world grid coords; panX/panY kept synced for API compat)
    this.zoom = 1;
    this.cameraYaw = DEFAULT_TOWN_YAW;
    this.yawAnim = null; // { startYaw, endYaw, elapsed, duration, preserveTarget }
    this.targetX = GRID_SIZE * 0.5;
    this.targetZ = GRID_SIZE * 0.5;
    this.panX = 0;
    this.panY = 0;
    this.centerX = 0;
    this.centerY = 0;
    this.nudgeX = 0;
    this.nudgeY = 0;
    this.targetNudgeX = 0;
    this.targetNudgeY = 0;
    this.nudgeHold = 0;
    this.hasManualCamera = false;
    this.cardOpen = false;
    this.title = true;

    this.autoDayCycle = true;
    this.clock = 0;
    this.selectedTile = null;
    this.focusedPin = null;
    this.refitTimer = 0;
    this.pulses = [];
    this.residentScreenPos = new Map();
    this.activeResidentIds = new Set();
    this.lastAgents = null;
    this.lastTown = null;
    this.landKey = '';
    this.hoveringWalker = false;
    this.inputBlocked = false;
    this.cameraTarget = null;

    // 3D camera rig mode: 'town' | 'flying' | 'street'
    this.cameraMode = 'town';
    this.flight = null;
    this.streetRig = null; // { kind, residentId, u, v, basePos, baseTarget, fov, zoomFactor, targetZoomFactor, savedTown }

    // Honest wall-clock FPS counter (500ms sliding window) & render stats
    this.measuredFps = 0;
    this._fpsWindowStart = 0;
    this._fpsWindowFrames = 0;
    this.lastDrawCalls = 0;
    this.lastTriangles = 0;

    // Input gesture state
    this.pointers = new Map();
    this.dragStart = null;
    this.orbitStart = null;
    this.pinchStartDist = 0;
    this.pinchStartZoom = 1;
    this.pinchStartAngle = 0;
    this.pinchStartYaw = DEFAULT_TOWN_YAW;
    this.pinchTwistEngaged = false;
    this.pinchTwistOffset = 0;
    this.pinchPrevCenter = null;
    this.movedDuringTap = false;
    this.multiTouchGesture = false;

    // Street View interactive hover/tap target ring & held keyboard navigation
    this.streetHoverPt = null;
    this.streetTapRing = null;
    this.streetKeys = {
      forward: false,
      back: false,
      strafeLeft: false,
      strafeRight: false,
      turnLeft: false,
      turnRight: false,
    };

    // Three.js WebGL initialization with graceful fallback
    this.webglFailed = false;
    this.glRenderer = null;
    this.scene = null;
    this.camera = null;

    this._initThree();
    this._initOverlayLayer();
    this.bindEvents();
    this.resize();
  }

  _initThree() {
    try {
      this.glRenderer = new WebGLRenderer({
        canvas: this.canvas,
        // The static color/depth pass already uses four samples. Avoid a
        // second multisample resolve on high-density phone displays.
        antialias: window.devicePixelRatio <= 1 || this.stageEl?.clientWidth >= 640,
        alpha: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
      this.glRenderer.outputColorSpace = SRGBColorSpace;
      this.glRenderer.setClearColor(0x000000, 0);
    } catch {
      this.webglFailed = true;
      this._showWebGLFallback();
      return;
    }

    this.scene = new Scene();

    this.camera = new PerspectiveCamera(TOWN_FOV, 1, 0.05, 1024);

    // Warm sunlit lighting: single warm directional sun + bright hemisphere sky/ground light (fast & warm!)
    this.hemiLight = new HemisphereLight('#fffaf0', '#7ca07a', 1.48);
    this.scene.add(this.hemiLight);

    this.sunLight = new DirectionalLight('#fff4d8', 1.25);
    // Static sun map. Repaint only when the landscape changes. Moving figures
    // have separate contact shadows so the scene stays inexpensive to animate.
    const sun = this.sunLight;
    sun.position.set(-5, 17, 35);
    this.fillLight = new DirectionalLight('#ffe4c9', 0.6);
    this.fillLight.position.set(23, 8, 2);
    this.fillLight.target.position.set(9, 0, 9);
    this.scene.add(this.fillLight, this.fillLight.target);
    sun.target.position.set(9, 0, 9);
    this.scene.add(sun.target);
    this.glRenderer.shadowMap.enabled = true;
    const compact = this.stageEl?.clientWidth < 640;
    this.glRenderer.shadowMap.type = compact ? BasicShadowMap : PCFShadowMap;
    sun.castShadow = true;
    const shadowSize = compact ? 1024 : 1536;
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 12, bottom: -12, near: 15, far: 52 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.autoUpdate = false;
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.008;
    sun.shadow.radius = 2.25;
    this.scene.fog = new Fog('#ffeed4', 75, 90);
    this.scene.add(this.sunLight);

    // World sub-systems
    this.terrain3d = new Terrain3D();
    this.streetLighting = new StreetLighting(this.terrain3d);
    this.buildings3d = new Buildings3D(this.terrain3d);
    this.characters3d = new Characters3D();
    this.traffic3d = new Traffic3D();

    this.scene.add(this.terrain3d.group);
    this.scene.add(this.buildings3d.group);
    this.scene.add(this.characters3d.group);
    this.scene.add(this.traffic3d.group);

    // 3D ground highlight rings (selected tile, focused pin, choice pulses)
    this.effectsGroup = new Group();
    this.scene.add(this.effectsGroup);
    this.scenery = new SceneryCache(this);

    const tileFillGeo = new PlaneGeometry(1, 1);
    tileFillGeo.rotateX(-Math.PI / 2);
    const tileEdgeGeo = new EdgesGeometry(tileFillGeo);

    this.selectedTileGroup = new Group();
    this.selectedTileFill = new Mesh(
      tileFillGeo,
      new MeshBasicMaterial({ color: '#ffe88c', transparent: true, opacity: 0.32, depthWrite: false, side: DoubleSide }),
    );
    this.selectedTileEdge = new LineSegments(tileEdgeGeo, new LineBasicMaterial({ color: '#fff5af' }));
    this.selectedTileGroup.add(this.selectedTileFill, this.selectedTileEdge);
    this.selectedTileGroup.visible = false;
    this.effectsGroup.add(this.selectedTileGroup);

    this.focusedPinGroup = new Group();
    this.focusedPinFill = new Mesh(
      tileFillGeo,
      new MeshBasicMaterial({ color: '#5ce8b8', transparent: true, opacity: 0.28, depthWrite: false, side: DoubleSide }),
    );
    this.focusedPinEdge = new LineSegments(tileEdgeGeo, new LineBasicMaterial({ color: '#5ce8b8' }));
    this.focusedPinGroup.add(this.focusedPinFill, this.focusedPinEdge);
    this.focusedPinGroup.visible = false;
    this.effectsGroup.add(this.focusedPinGroup);

    // Reusable pool of 3D ground pulse frames
    this.pulsePool = [];
    for (let i = 0; i < 14; i++) {
      const g = new Group();
      const fill = new Mesh(
        tileFillGeo,
        new MeshBasicMaterial({ color: '#ffe26a', transparent: true, opacity: 0.25, depthWrite: false, side: DoubleSide }),
      );
      const edge = new LineSegments(
        tileEdgeGeo,
        new LineBasicMaterial({ color: '#ffe26a', transparent: true, opacity: 0.9 }),
      );
      g.add(fill, edge);
      g.visible = false;
      this.effectsGroup.add(g);
      this.pulsePool.push({ group: g, fill, edge });
    }

    // Google Street View-style 3D walkable ground target ring (hover & tap flash)
    const haloGeo = new RingGeometry(0.235, 0.278, 32);
    haloGeo.rotateX(-Math.PI / 2);
    const ringGeo = new RingGeometry(0.175, 0.235, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const discGeo = new CircleGeometry(0.175, 32);
    discGeo.rotateX(-Math.PI / 2);

    this.streetTargetGroup = new Group();
    this.streetTargetHaloMat = new MeshBasicMaterial({
      color: '#0e3c44',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: DoubleSide,
    });
    this.streetTargetRingMat = new MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      side: DoubleSide,
    });
    this.streetTargetDiscMat = new MeshBasicMaterial({
      color: '#fff8de',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: DoubleSide,
    });
    const haloMesh = new Mesh(haloGeo, this.streetTargetHaloMat);
    const ringMesh = new Mesh(ringGeo, this.streetTargetRingMat);
    const discMesh = new Mesh(discGeo, this.streetTargetDiscMat);
    haloMesh.renderOrder = 5;
    ringMesh.renderOrder = 6;
    discMesh.renderOrder = 5;
    this.streetTargetGroup.add(haloMesh, discMesh, ringMesh);
    this.streetTargetGroup.visible = false;
    this.effectsGroup.add(this.streetTargetGroup);
  }

  _showWebGLFallback() {
    if (!this.stageEl) return;
    const msg = document.createElement('div');
    msg.className = 'webgl-fallback';
    msg.setAttribute('role', 'alert');
    msg.innerHTML = `
      <div class="webgl-fallback-card">
        <h2>3D view unavailable</h2>
        <p>AfterSight uses WebGL to render Cedar Valley in 3D. Enable graphics acceleration or try a WebGL-capable browser.</p>
      </div>
    `;
    this.stageEl.appendChild(msg);
  }

  _initOverlayLayer() {
    this.overlayLayer = document.createElement('div');
    this.overlayLayer.id = 'walkerOverlayLayer';
    this.overlayLayer.className = 'walker-overlay-layer';
    this.overlayLayer.setAttribute('aria-hidden', 'true');
    if (this.stageEl) {
      this.stageEl.appendChild(this.overlayLayer);
    }
    this.walkerTagEls = new Map(); // id -> { wrap, tag, dot }
    this.pulseBadgeEls = [];
  }

  // --- Camera distance & yaw-aware pan conversion ---

  _distanceForZoom(zoom) {
    const fovRad = (TOWN_FOV * Math.PI) / 180;
    const h = Math.max(1, this.height);
    return (Math.SQRT2 * h) / (2 * Math.tan(fovRad * 0.5) * TILE_W * Math.max(0.15, zoom));
  }

  _syncTargetFromPan(yaw = this.cameraYaw) {
    const scaleX = TILE_W * INV_SQRT2 * this.zoom;
    const scaleY = TILE_H * INV_SQRT2 * this.zoom;
    const px = this.panX + this.nudgeX;
    const py = this.panY + this.nudgeY;
    const r = -px / Math.max(1, scaleX);
    const d = -py / Math.max(1, scaleY);
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    this.targetX = GRID_SIZE * 0.5 + (r * c + d * s);
    this.targetZ = GRID_SIZE * 0.5 + (-r * s + d * c);
  }

  _syncPanFromTarget(yaw = this.cameraYaw) {
    const du = this.targetX - GRID_SIZE * 0.5;
    const dv = this.targetZ - GRID_SIZE * 0.5;
    const scaleX = TILE_W * INV_SQRT2 * this.zoom;
    const scaleY = TILE_H * INV_SQRT2 * this.zoom;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    this.panX = -(du * c - dv * s) * scaleX - this.nudgeX;
    this.panY = -(du * s + dv * c) * scaleY - this.nudgeY;
  }

  _clampTarget() {
    const pad = 2.5;
    const cx = Math.max(-pad, Math.min(GRID_SIZE + pad, this.targetX));
    const cz = Math.max(-pad, Math.min(GRID_SIZE + pad, this.targetZ));
    if (cx !== this.targetX || cz !== this.targetZ) {
      this.targetX = cx;
      this.targetZ = cz;
      this._syncPanFromTarget();
    }
  }

  _applyTownCamera() {
    if (!this.camera) return;
    this._syncTargetFromPan();
    this._clampTarget();
    const dist = this._distanceForZoom(this.zoom);
    if (Math.abs(this.camera.fov - TOWN_FOV) > 0.01) {
      this.camera.fov = TOWN_FOV;
      this.camera.updateProjectionMatrix();
    }
    const dirX = COS_PITCH * Math.sin(this.cameraYaw);
    const dirZ = COS_PITCH * Math.cos(this.cameraYaw);
    this.camera.position.set(
      this.targetX + dirX * dist,
      SIN_PITCH * dist,
      this.targetZ + dirZ * dist,
    );
    this.camera.lookAt(this.targetX, 0, this.targetZ);
    this.camera.updateMatrixWorld();
  }

  /** Set overview yaw immediately (in radians), orbiting around the current focus point if panned. */
  setYaw(rad, { preserveTarget = true } = {}) {
    if (!Number.isFinite(rad)) return;
    this.yawAnim = null;
    if (preserveTarget && this.hasManualCamera) {
      this._syncTargetFromPan(this.cameraYaw);
      this.cameraYaw = rad;
      this._syncPanFromTarget(this.cameraYaw);
    } else {
      this.cameraYaw = rad;
    }
    if (this.cameraMode === 'town') {
      this._applyTownCamera();
    }
  }

  /** Rotate overview yaw by deltaRad (smoothly eased by default). */
  rotateBy(deltaRad, { animate = true, duration = 0.34 } = {}) {
    if (this.cameraMode !== 'town' || !Number.isFinite(deltaRad)) return;
    this.nudgeX = 0;
    this.nudgeY = 0;
    this.targetNudgeX = 0;
    this.targetNudgeY = 0;
    this.nudgeHold = 0;
    if (!animate || this.reducedMotion.matches || duration <= 0) {
      const baseYaw = this.yawAnim ? this.yawAnim.endYaw : this.cameraYaw;
      this.setYaw(baseYaw + deltaRad, { preserveTarget: this.hasManualCamera });
      return;
    }
    const startYaw = this.cameraYaw;
    const endYaw = (this.yawAnim ? this.yawAnim.endYaw : this.cameraYaw) + deltaRad;
    this.yawAnim = {
      startYaw,
      endYaw,
      elapsed: 0,
      duration,
      preserveTarget: this.hasManualCamera,
    };
  }

  // --- Public API (matches main.js, overlays, streetView UI, and e2e tests) ---

  setInputBlocked(blocked) {
    this.inputBlocked = Boolean(blocked);
    if (this.inputBlocked) {
      this.pointers.clear();
      this.dragStart = null;
      this.orbitStart = null;
      this.pinchStartDist = 0;
      this.pinchTwistEngaged = false;
      this.pinchPrevCenter = null;
      this.movedDuringTap = false;
      this.multiTouchGesture = false;
      this.hoveringWalker = false;
      this.canvas.style.cursor = '';
    }
  }

  getCameraState() {
    const base = this.cameraTarget || this;
    return {
      zoom: base.zoom,
      panX: base.panX,
      panY: base.panY,
      yaw: this.cameraYaw,
      hasManualCamera: this.hasManualCamera,
      nudgeX: this.nudgeX,
      nudgeY: this.nudgeY,
    };
  }

  cameraState() {
    const pos = this.camera ? this.camera.position : { x: 0, y: 0, z: 0 };
    const fov = this.camera ? this.camera.fov : TOWN_FOV;
    let tx = this.targetX;
    let ty = 0;
    let tz = this.targetZ;
    if (this.flight) {
      tx = this.flight.curTarget.x;
      ty = this.flight.curTarget.y;
      tz = this.flight.curTarget.z;
    } else if (this.streetRig) {
      tx = this.streetRig.curTarget.x;
      ty = this.streetRig.curTarget.y;
      tz = this.streetRig.curTarget.z;
    }
    const rig = this.streetRig;
    return {
      mode: this.cameraMode,
      fov: +fov.toFixed(2),
      yaw: +this.cameraYaw.toFixed(4),
      streetYaw: rig ? +rig.yaw.toFixed(4) : 0,
      streetPitch: rig ? +rig.pitch.toFixed(4) : 0,
      streetFreeRoam: Boolean(rig?.freeRoam),
      moving: Boolean(this.flight || this.yawAnim || rig?.glide),
      position: { x: +pos.x.toFixed(3), y: +pos.y.toFixed(3), z: +pos.z.toFixed(3) },
      target: { x: +tx.toFixed(3), y: +ty.toFixed(3), z: +tz.toFixed(3) },
      zoom: +this.zoom.toFixed(4),
    };
  }

  renderStats() {
    const attrs = this.glRenderer?.getContextAttributes ? this.glRenderer.getContextAttributes() : null;
    return {
      drawCalls: this.lastDrawCalls,
      triangles: this.lastTriangles,
      fps: Math.round(this.measuredFps),
      webglAlpha: Boolean(attrs?.alpha),
      clearAlpha: this.glRenderer ? this.glRenderer.getClearAlpha() : null,
      swoopT: +this.swoopT.toFixed(3),
      backdropWidth: this.backdropCanvas?.width || 0,
      backdropHeight: this.backdropCanvas?.height || 0,
    };
  }

  cancelCameraTween() {
    this.flight = null;
    this.yawAnim = null;
    this.streetHoverPt = null;
    this.streetTapRing = null;
    this.clearStreetKeys();
    if (this.streetRig?.savedTown) {
      const s = this.streetRig.savedTown;
      this.zoom = s.zoom;
      this.panX = s.panX;
      this.panY = s.panY;
      if (Number.isFinite(s.yaw)) this.cameraYaw = s.yaw;
      this.nudgeX = s.nudgeX || 0;
      this.nudgeY = s.nudgeY || 0;
      this.hasManualCamera = Boolean(s.hasManualCamera);
    }
    this.streetRig = null;
    this.cameraMode = 'town';
    this.swoopT = 0;
    this._applyTownCamera();
  }

  // Street-view scroll-in / pinch-out slight zoom nudge
  getStreetZoom() {
    return this.streetRig ? this.streetRig.targetZoomFactor : 1;
  }

  setStreetZoom(factor) {
    if (!this.streetRig) return;
    this.streetRig.targetZoomFactor = Math.max(1, Math.min(1.28, factor));
  }

  // --- Street View exploration (free look, ground walk/glide, building/resident focus, WASD/arrows) ---

  _dirToYawPitch(fromPos, toPos) {
    const dx = toPos.x - fromPos.x;
    const dy = toPos.y - fromPos.y;
    const dz = toPos.z - fromPos.z;
    const len = Math.max(1e-5, Math.hypot(dx, dy, dz));
    const yaw = Math.atan2(dx, dz);
    const pitch = Math.asin(Math.max(-0.98, Math.min(0.98, dy / len)));
    return { yaw, pitch };
  }

  _isInsideSolidBuilding(x, z, pad = 0.16) {
    const meshes = this.buildings3d?.buildingMeshes;
    if (!meshes || !meshes.length) return null;
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      const box = m.userData?.bounds;
      if (!box) continue;
      if (x >= box.min.x - pad && x <= box.max.x + pad && z >= box.min.z - pad && z <= box.max.z + pad) {
        return m.userData;
      }
    }
    return null;
  }

  _isWalkablePoint(x, z, town = this.lastTown) {
    if (x < 0.4 || z < 0.4 || x > GRID_SIZE - 0.4 || z > GRID_SIZE - 0.4) return false;
    const u = Math.floor(x);
    const v = Math.floor(z);
    const tile = town?.get(u, v);
    if (!tile || tile.kind === 'water') return false;
    if (this._isInsideSolidBuilding(x, z, 0.065)) return false;
    if (tile.kind === 'bridge' && Math.abs(z - v - 0.5) > 0.39) return false;
    if (tile.kind === 'trees' || tile.kind === 'grass') {
      if (this.terrain3d.trees.some(t => (x - t.x) ** 2 + (z - t.z) ** 2 < 0.012)) return false;
    }
    return true;
  }

  releaseStreetFocus() {
    const rig = this.streetRig;
    if (!rig) return;
    rig.residentId = null;
    rig.vehicle = null;
    rig.kind = null;
    rig.freeRoam = true;
    if (rig.glide?.kind === 'focus') rig.glide = null;
  }

  streetLook(dyaw, dpitch, { immediate = false } = {}) {
    if (this.cameraMode !== 'street' || !this.streetRig) return;
    this.onStreetNavigate?.();
    const rig = this.streetRig;
    rig.freeRoam = true;
    rig.targetYaw += dyaw;
    rig.targetPitch = clampPitch(rig.targetPitch + dpitch);
    if (immediate || this.reducedMotion.matches) {
      rig.yaw = rig.targetYaw;
      rig.pitch = rig.targetPitch;
      this._applyStreetCameraNow();
    }
  }

  _nudgeOutOfVehicle(x, z, town = this.lastTown) {
    const vehicles = this.lastAgents?.vehicles;
    if (!vehicles || !vehicles.length) return { x, z };
    let nx = x;
    let nz = z;
    for (let i = 0; i < vehicles.length; i++) {
      const veh = vehicles[i];
      const { u: vu, v: vv } = getVehicleStreetPos(veh, town);
      const dx = nx - vu;
      const dz = nz - vv;
      const d = Math.hypot(dx, dz);
      if (d >= 0.45) continue;

      // Try nudging laterally onto the sidewalk / road shoulder perpendicular to vehicle motion
      const vx = veh.du || 0;
      const vz = veh.dv || 0;
      const vLen = Math.hypot(vx, vz);
      const cands = [];
      if (vLen > 0.01) {
        const px = -vz / vLen;
        const pz = vx / vLen;
        cands.push([vu + px * 0.52, vv + pz * 0.52], [vu - px * 0.52, vv - pz * 0.52]);
      }
      if (d > 0.01) {
        cands.push([vu + (dx / d) * 0.52, vv + (dz / d) * 0.52]);
      } else {
        cands.push([vu + 0.52, vv], [vu - 0.52, vv], [vu, vv + 0.52], [vu, vv - 0.52]);
      }
      for (let c = 0; c < cands.length; c++) {
        const cx = Math.max(0.4, Math.min(GRID_SIZE - 0.4, cands[c][0]));
        const cz = Math.max(0.4, Math.min(GRID_SIZE - 0.4, cands[c][1]));
        if (this._isWalkablePoint(cx, cz, town)) {
          nx = cx;
          nz = cz;
          break;
        }
      }
    }
    return { x: nx, z: nz };
  }

  streetMoveTo(x, z) {
    if (this.cameraMode !== 'street' || !this.streetRig) return false;
    this.onStreetNavigate?.();
    const clampedX = Math.max(0.4, Math.min(GRID_SIZE - 0.4, x));
    const clampedZ = Math.max(0.4, Math.min(GRID_SIZE - 0.4, z));
    if (!this._isWalkablePoint(clampedX, clampedZ, this.lastTown)) return false;
    const nudged = this._nudgeOutOfVehicle(clampedX, clampedZ, this.lastTown);
    const rig = this.streetRig;
    const dx = nudged.x - rig.pos.x;
    const dz = nudged.z - rig.pos.z;
    // Stop at the near bank / wall even if a distant bit of ground is visible over it.
    let tx = rig.pos.x;
    let tz = rig.pos.z;
    const steps = Math.ceil(Math.hypot(dx, dz) / 0.08);
    for (let i = 1; i <= steps; i++) {
      const x = rig.pos.x + dx * i / steps;
      const z = rig.pos.z + dz * i / steps;
      if (!this._isWalkablePoint(x, z)) break;
      tx = x;
      tz = z;
    }
    const surfaceY = this._sampleActualSurfaceY(tx, tz, this.lastTown);
    const targetPos = new Vector3(tx, surfaceY + HUMAN_EYES, tz);

    rig.freeRoam = true;
    rig.basePos.copy(targetPos);
    const dist = Math.hypot(tx - rig.pos.x, tz - rig.pos.z);
    this.streetTapRing = { x: tx, y: surfaceY + 0.016, z: tz, age: 0, maxAge: 0.55 };

    if (this.reducedMotion.matches || dist < 0.02) {
      rig.glide = null;
      rig.pos.copy(targetPos);
      this._applyStreetCameraNow();
      return true;
    }

    const duration = Math.max(0.18, Math.min(1.2, 0.16 + dist * 0.18));
    rig.glide = {
      kind: 'walk',
      startPos: rig.pos.clone(),
      endPos: targetPos,
      elapsed: 0,
      duration,
      lockLook: false,
    };
    return true;
  }

  _clearStreetPath(from, to, town) {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const steps = Math.ceil(Math.hypot(dx, dz) / 0.08);
    for (let i = 1; i <= steps; i++) {
      if (!this._isWalkablePoint(from.x + dx * i / steps, from.z + dz * i / steps, town)) return false;
    }
    return true;
  }

  streetFocusBuilding(u, v, town = this.lastTown) {
    if (this.cameraMode !== 'street' || !this.streetRig) return false;
    const vantage = this._pickBuildingVantage(u, v, town, {
      fromStreet: true,
      currentPos: this.streetRig.pos,
    });
    return this._focusStreet(vantage, null, u, v, town);
  }

  streetFocusResident(residentId, worldU, worldV, u, v, town = this.lastTown) {
    if (this.cameraMode !== 'street' || !this.streetRig) return false;
    const vantage = this._pickResidentVantage(worldU, worldV, town, this.streetRig.pos);
    return this._focusStreet(vantage, residentId, u, v, town);
  }

  _focusStreet(vantage, residentId, u, v, town) {
    const rig = this.streetRig;
    const { yaw, pitch } = this._dirToYawPitch(vantage.pos, vantage.target);
    const endYaw = rig.yaw + normalizeAngle(yaw - rig.yaw);

    rig.vehicle = null;
    rig.kind = residentId ? 'resident' : 'building';
    rig.residentId = residentId;
    rig.u = u;
    rig.v = v;
    rig.basePos.copy(vantage.pos);
    rig.baseTarget.copy(vantage.target);
    rig.targetZoomFactor = 1;
    rig.freeRoam = !residentId;
    this.streetHoverPt = null;

    // Let the player interrupt a glide anywhere along it. When two views
    // are separated by a house or the river, switch directly to the new one.
    if (this.reducedMotion.matches || !this._clearStreetPath(rig.pos, vantage.pos, town)) {
      rig.glide = null;
      rig.pos.copy(vantage.pos);
      rig.curTarget.copy(vantage.target);
      rig.yaw = endYaw;
      rig.targetYaw = endYaw;
      rig.pitch = pitch;
      rig.targetPitch = pitch;
      rig.fov = vantage.fov;
      this._applyStreetCameraNow();
      return true;
    }

    rig.glide = {
      kind: 'focus',
      startPos: rig.pos.clone(),
      endPos: vantage.pos.clone(),
      startYaw: rig.yaw,
      endYaw,
      startPitch: rig.pitch,
      endPitch: pitch,
      startFov: rig.fov,
      endFov: vantage.fov,
      elapsed: 0,
      duration: residentId ? 0.38 : 0.58,
      lockLook: true,
    };
    return true;
  }

  setStreetKeys(partial) {
    if (Object.values(partial).some(Boolean)) this.onStreetNavigate?.();
    Object.assign(this.streetKeys, partial);
  }

  clearStreetKeys() {
    this.streetKeys.forward = false;
    this.streetKeys.back = false;
    this.streetKeys.strafeLeft = false;
    this.streetKeys.strafeRight = false;
    this.streetKeys.turnLeft = false;
    this.streetKeys.turnRight = false;
  }

  _applyStreetCameraNow() {
    if (!this.camera || !this.streetRig) return;
    const rig = this.streetRig;
    const cosP = Math.cos(rig.pitch);
    const fwdX = cosP * Math.sin(rig.yaw);
    const fwdY = Math.sin(rig.pitch);
    const fwdZ = cosP * Math.cos(rig.yaw);
    // Preserve the focus distance. A fixed look vector made the camera spring
    // backwards on the frame after switching from one person to another.
    const d = rig.freeRoam ? 2 : rig.basePos.distanceTo(rig.baseTarget);
    rig.curTarget.set(rig.pos.x + fwdX * d, rig.pos.y + fwdY * d, rig.pos.z + fwdZ * d);
    this.camera.position.copy(rig.pos);
    const effFov = rig.fov / Math.max(1, 1 + (rig.zoomFactor - 1) * 0.75);
    if (Math.abs(this.camera.fov - effFov) > 0.01) {
      this.camera.fov = effFov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.lookAt(rig.curTarget);
    this.camera.updateMatrixWorld();
  }

  pickStreetTarget(clientX, clientY, { pointerType = 'mouse' } = {}) {
    if (this.cameraMode !== 'street' || !this.camera) return null;
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    if (sx < 0 || sy < 0 || sx > this.width || sy > this.height) return null;

    _ndc.set((sx / this.width) * 2 - 1, -(sy / this.height) * 2 + 1);
    _raycaster.setFromCamera(_ndc, this.camera);
    _raycaster.near = 0.05;
    _raycaster.far = 40;

    // 1. Raycast 3D buildings first to know occlusion distance
    let bldgHit = null;
    if (this.buildings3d?.buildingMeshes?.length) {
      const bHits = _raycaster.intersectObjects(this.buildings3d.buildingMeshes, false);
      if (bHits.length > 0) {
        bldgHit = bHits[0];
      }
    }
    const bldgDist = bldgHit ? bldgHit.distance : Infinity;

    // Test the same figures and vehicles the renderer presented. A ray against
    // short vertical capsules gives fingers some slop without selecting through walls.
    const hit = this._pickAgent(_raycaster.ray, bldgDist, pointerType);
    if (hit) return hit;

    // 3. Raycast walkable ground surfaces so a road/sidewalk in front of a distant building wins
    const groundMeshes = [];
    if (this.terrain3d?.groundMesh) groundMeshes.push(this.terrain3d.groundMesh);
    if (this.buildings3d?.lotPadMesh) groundMeshes.push(this.buildings3d.lotPadMesh);

    let gPoint = null;
    let gDist = Infinity;
    if (groundMeshes.length) {
      const gHits = _raycaster.intersectObjects(groundMeshes, false);
      for (let i = 0; i < gHits.length; i++) {
        const h = gHits[i];
        // Accept roughly upward-facing walkable surfaces (ignore vertical cliff/slab walls)
        if (h.face && h.face.normal && h.face.normal.y < 0.45) continue;
        if (h.distance >= 0.35 && h.distance <= 22) {
          gPoint = h.point;
          gDist = h.distance;
          break;
        }
      }
    }
    if (!gPoint && _raycaster.ray.intersectPlane(_groundPlane, _hitPt)) {
      const d = this.camera.position.distanceTo(_hitPt);
      if (d >= 0.35 && d <= 22) {
        gPoint = _hitPt;
        gDist = d;
      }
    }

    // 4. Direct building hit (when closer than ground)
    if (bldgHit && bldgDist <= gDist + 0.05) {
      const ud = bldgHit.object.userData;
      if (ud && Number.isInteger(ud.u) && Number.isInteger(ud.v)) {
        return { kind: 'building', u: ud.u, v: ud.v };
      }
    }

    if (gPoint && gDist <= 22) {
      const hx = gPoint.x;
      const hz = gPoint.z;
      if (hx >= 0.4 && hz >= 0.4 && hx <= GRID_SIZE - 0.4 && hz <= GRID_SIZE - 0.4) {
        const u = Math.floor(hx);
        const v = Math.floor(hz);
        const tile = this.lastTown?.get(u, v);
        if (!tile || tile.kind === 'water') return null;

        // A walkable curb belongs to the street. The padded camera collision
        // box can extend past an awning into that curb, so use the actual lot
        // and direct mesh hits above for selection.
        const meta = this.buildings3d?.getLotMeta(u, v);
        if (tile.kind === 'lot' && meta?.isSolid) {
          return { kind: 'building', u, v };
        }

        // Snap a lane tap to a passing vehicle only when it is in sight.
        // Sidewalks and open ground still work as walking destinations.
        if (isRoadTile(u, v, this.lastTown) &&
            sampleWalkSurfaceY(hx, hz, this.lastTown) < ((tile.elev || 0) * (1 - hx + u) + 0.03) * Z_SCALE) {
          const vehicle = nearestTraffic(this.lastTown, this.lastAgents?.vehicles, hx, hz, 0.7, car => {
            const y = sampleWalkSurfaceY(car.u, car.v, this.lastTown) + car.height / 2;
            const p = this._projectRaw(car.u, y, car.v);
            return !p.behind && p.x > 0 && p.x < this.width && p.y > 0 && p.y < this.height &&
              this.checkLineOfSight(this.camera.position, _v3b.set(car.u, y, car.v));
          });
          if (vehicle) return { kind: 'vehicle', vehicle };
        }
        const surfaceY = this._sampleActualSurfaceY(hx, hz, this.lastTown);
        return { kind: 'ground', x: hx, y: surfaceY, z: hz };
      }
    }

    // Fallback to building hit if ground was non-walkable (e.g. beyond water/edge)
    if (bldgHit) {
      const ud = bldgHit.object.userData;
      if (ud && Number.isInteger(ud.u) && Number.isInteger(ud.v)) {
        return { kind: 'building', u: ud.u, v: ud.v };
      }
    }

    return null;
  }

  _pickAgent(ray, limit, pointerType, overhead = false) {
    const world = this.lastAgents;
    if (!world) return null;
    const px = pointerType === 'mouse' ? 5 : 15;
    const pxScale = px * 2 * Math.tan(this.camera.fov * Math.PI / 360) / this.height;
    let nearest = Math.min(limit, overhead ? this.camera.far : 14);
    let best = null;
    const test = (a, isVehicle) => {
      if (a.kind === 'crewBot' || !a.id || a.visible === false) return;
      if (overhead && !isVehicle && this.zoom < 1.1 && !this.activeResidentIds.has(a.id)) return;
      const dx = a.u - ray.origin.x;
      const dz = a.v - ray.origin.z;
      const dist = Math.hypot(dx, dz);
      const reach = isVehicle ? a.halfLength : 0.056 * HUMAN_SCALE;
      if (dist > nearest + reach + 0.15 || dx * ray.direction.x + dz * ray.direction.z <= 0) return;
      const foot = a.surfaceY ?? sampleWalkSurfaceY(a.u, a.v, this.lastTown);
      const height = isVehicle ? a.height : HUMAN_HEIGHT;
      if (!height) return;
      const pad = Math.min(overhead ? 0.055 : 0.09, pxScale * dist);
      if (isVehicle) {
        const latX = a.dv || 0, latZ = -(a.du || 0);
        // Clip the ray to the footprint in the vehicle's own axes.
        _v3.set(-dx * latX - dz * latZ, ray.origin.y - foot, dx * latZ - dz * latX);
        _v3b.set(ray.direction.x * latX + ray.direction.z * latZ, ray.direction.y,
          ray.direction.z * latX - ray.direction.x * latZ);
        const hw = Math.min(reach, a.kind === 'shuttle' ? 0.126 : 0.105) + pad;
        _padBox.min.set(-hw, -pad, -reach - pad);
        _padBox.max.set(hw, height + pad, reach + pad);
        _localRay.set(_v3, _v3b);
        if (!_localRay.intersectBox(_padBox, _hitPt)) return;
        const d = _hitPt.distanceTo(_v3);
        if (d >= nearest) return;
        nearest = d;
        best = { kind: 'vehicle', vehicle: a };
      } else {
        _v3.set(a.u, foot + 0.036 * HUMAN_SCALE, a.v);
        _v3b.set(a.u, foot + height - 0.046 * HUMAN_SCALE, a.v);
        if (ray.distanceSqToSegment(_v3, _v3b, _hitPt) > (reach + pad) ** 2) return;
        const d = _hitPt.distanceTo(ray.origin) - reach;
        if (d >= nearest) return;
        nearest = d;
        best = { kind: 'resident', id: a.id, name: a.name || neighborProfile(a).name };
      }
    };
    for (const people of [world.residentWalkers, world.walkers, world.siteAgents]) {
      for (const person of people || []) test(person, false);
    }
    for (const vehicles of overhead ? [world.vehicles] : [world.vehicles, world.deliveryBots]) {
      for (const vehicle of vehicles || []) test(vehicle, true);
    }
    return best;
  }

  updateStreetHover(clientX, clientY) {
    if (this.cameraMode !== 'street') {
      this.streetHoverPt = null;
      return null;
    }
    const target = this.pickStreetTarget(clientX, clientY, { pointerType: 'mouse' });
    if (target && target.kind === 'ground') {
      this.streetHoverPt = { x: target.x, y: target.y + 0.015, z: target.z };
      return target;
    }
    this.streetHoverPt = null;
    return target;
  }

  clearStreetHover() {
    this.streetHoverPt = null;
  }

  /**
   * Check whether a ray from camera position to a look-at target is unobstructed by other buildings.
   * For a building target (targetU, targetV), returns true iff the first building hit is (targetU, targetV) itself
   * (or if target has no solid building mesh, zero hits before reaching target).
   * For a resident target (targetU == null), returns true iff zero buildings block the ray before reaching target.
   */
  checkLineOfSight(fromPos, toPos, targetU = null, targetV = null) {
    if (!this.buildings3d) return true;
    const meshes = this.buildings3d.buildingMeshes;

    // 1. Ensure camera is not inside any building's padded bounding box
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      const box = m.userData?.bounds;
      if (!box) continue;
      _padBox.copy(box).expandByScalar(0.14);
      if (_padBox.containsPoint(fromPos)) {
        return false;
      }
    }

    // 2. Raycast from camera to target
    _losDir.subVectors(toPos, fromPos);
    const dist = _losDir.length();
    if (dist < 0.05) return false;
    _losDir.divideScalar(dist);

    _raycaster.set(fromPos, _losDir);
    _raycaster.near = 0.02;
    _raycaster.far = dist + 0.4;
    const hits = _raycaster.intersectObjects(meshes, false);

    if (targetU != null && targetV != null) {
      const targetMeta = this.buildings3d.getLotMeta(targetU, targetV);
      if (targetMeta && targetMeta.isSolid) {
        if (hits.length === 0) return false;
        const first = hits[0].object;
        return first.userData?.u === targetU && first.userData?.v === targetV;
      }
      // Non-solid lot (park / open field): ensure no building blocks the view before target
      return hits.length === 0 || hits[0].distance >= dist - 0.15;
    }

    // Resident target: ensure no building sits between camera and resident
    return hits.length === 0 || hits[0].distance >= dist - 0.12;
  }

  _getSurfaceColliderMeshes(x, z) {
    this.surfaceIndex ??= new SurfaceIndex([
      this.terrain3d.groundMesh, this.buildings3d.lotPadMesh, ...this.buildings3d.quadMeshes,
    ]);
    return this.surfaceIndex.near(x, z);
  }

  /**
   * Measure the actual rendered ground/sidewalk/plaza/slab height at (x, z) by combining
   * analytic walkable surface height with a downward raycast against rendered terrain & pad meshes.
   */
  _sampleActualSurfaceY(x, z, town) {
    let y = sampleWalkSurfaceY(x, z, town);
    if (town?.get(Math.floor(x), Math.floor(z))?.kind !== 'lot') return y;
    const meshes = this._getSurfaceColliderMeshes(x, z);
    if (meshes.length === 0) return y;

    _rayOrigin.set(x, y + 0.52, z);
    _raycaster.set(_rayOrigin, _downDir);
    _raycaster.near = 0.01;
    _raycaster.far = 0.72;
    const hits = _raycaster.intersectObjects(meshes, false);
    for (let i = 0; i < hits.length; i++) {
      const hy = hits[i].point.y;
      // Ignore tall overhangs/roofs above eye level; capture curbs, plazas, steps, plinths, benches
      if (hy >= y - 0.05 && hy <= y + 0.34) {
        if (hy > y) y = hy;
      }
    }
    return y;
  }

  /**
   * Check that no near-geometry (slab edges, curbs, benches, plinths, fountain walls, low structures)
   * sits within ~2 m (~0.42 world units) in front of the camera blocking the lower frame.
   */
  _hasNearLowerObstruction(fromPos, toPos, surfaceY) {
    const meshes = this._getSurfaceColliderMeshes(fromPos.x, fromPos.z);
    if (meshes.length === 0) return false;

    const dx = toPos.x - fromPos.x;
    const dz = toPos.z - fromPos.z;
    const horizLen = Math.hypot(dx, dz);
    if (horizLen < 0.1) return false;
    const fwdX = dx / horizLen;
    const fwdZ = dz / horizLen;
    const rightX = -fwdZ;
    const rightZ = fwdX;

    // Fan across left/center/right and lower-frame pitches (-3 deg to -21 deg) within ~2.3 m
    const yawOffsets = [-0.26, 0, 0.26];
    const pitchAngles = [-0.06, -0.2, -0.35];
    for (let yi = 0; yi < yawOffsets.length; yi++) {
      const yOff = yawOffsets[yi];
      const cosY = Math.cos(yOff);
      const sinY = Math.sin(yOff);
      const dirHX = fwdX * cosY + rightX * sinY;
      const dirHZ = fwdZ * cosY + rightZ * sinY;
      for (let pi = 0; pi < pitchAngles.length; pi++) {
        const pitch = pitchAngles[pi];
        const cosP = Math.cos(pitch);
        const sinP = Math.sin(pitch);
        _losDir.set(dirHX * cosP, sinP, dirHZ * cosP).normalize();
        _raycaster.set(fromPos, _losDir);
        _raycaster.near = 0.02;
        _raycaster.far = 0.48;
        const hits = _raycaster.intersectObjects(meshes, false);
        if (hits.length > 0) {
          const hit = hits[0];
          // Reject any elevated near obstacle (slab edge, bench, plinth, wall) within ~2.3 m
          // or any geometry at all within ~1.8 m right under the lens
          if (hit.distance < 0.34 || (hit.distance < 0.44 && hit.point.y > surfaceY + 0.025)) {
            return true;
          }
        }
      }
    }
    return false;
  }

  _fallbackVantage(x, y, z, town) {
    // An unusually dense block may have no clear sightline. Keep the
    // elevated fallback over a navigable spot so walking away still works.
    const pos = new Vector3(x, y, z);
    if (this._isWalkablePoint(x, z, town)) return pos;
    let closest = Infinity;
    for (const tile of town.tiles) {
      if (tile.kind !== 'road') continue;
      const cx = tile.u + 0.5, cz = tile.v + 0.5;
      const distance = Math.hypot(cx - x, cz - z);
      if (distance >= closest || !this._isWalkablePoint(cx, cz, town)) continue;
      closest = distance;
      pos.set(cx, Math.max(y, sampleWalkSurfaceY(cx, cz, town) + 0.25), cz);
    }
    return pos;
  }

  _pickResidentVantage(u, v, town, from = this.camera.position) {
    const baseY = this.speaker?.surfaceY ?? sampleWalkSurfaceY(u, v, town);
    const isPhone = this.width < 640;
    const camY = baseY + HUMAN_EYES;
    // Frame a conversation at eye level. Leave headroom for hats and room
    // below the gesture for the phone's dialogue sheet.
    const lookTarget = new Vector3(u, baseY + (isPhone ? 0.177 : 0.211) * HUMAN_SCALE, v);
    const losTarget = new Vector3(u, baseY + HUMAN_EYES, v);

    // Approach along the player's existing sightline. Try nearby angles only
    // if a building, tree, bridge rail or street lamp obstructs the conversation.
    const distances = isPhone ? [0.27, 0.31, 0.36] : [0.217, 0.255, 0.31];
    const bearing = Math.atan2(from.x - u, from.z - v);
    const angles = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8]
      .map(step => bearing + step * Math.PI / 8);

    let bestPos = null;
    let bestScore = -Infinity;

    for (let di = 0; di < distances.length; di++) {
      const dist = distances[di];
      for (let ai = 0; ai < angles.length; ai++) {
        const ang = angles[ai];
        const cx = u + Math.sin(ang) * dist;
        const cz = v + Math.cos(ang) * dist;
        if (cx < 0.25 || cz < 0.25 || cx > GRID_SIZE - 0.25 || cz > GRID_SIZE - 0.25) continue;

        const cTile = town?.get(Math.floor(cx), Math.floor(cz));
        if (!this._isWalkablePoint(cx, cz, town)) continue;
        const cSurfaceY = this._sampleActualSurfaceY(cx, cz, town);
        const candPos = new Vector3(cx, Math.max(camY, cSurfaceY + HUMAN_EYES - 0.016), cz);

        if (!this.checkLineOfSight(candPos, losTarget, null, null)) continue;

        let score = 0;
        score += 38 * Math.cos(ang - bearing) - di * 5;
        if (this.cameraMode === 'street' && !this._clearStreetPath(from, candPos, town)) score -= 32;
        // Avoid a pole or a tree apparently growing out of the speaker's
        // head, as well as actual occluders in front of the speaker.
        for (const post of this.terrain3d.posts ?? []) {
          const dx = post.x - cx, dz = post.z - cz;
          const depth = -dx * Math.sin(ang) - dz * Math.cos(ang);
          if (depth < -0.04 || depth > dist + 1.4) continue;
          const side = Math.abs(dx * Math.cos(ang) - dz * Math.sin(ang));
          if (side < 0.042 + 0.115 * depth) score -= depth < dist ? 98 : 22;
        }
        if (cSurfaceY - baseY > 0.08) score -= 32;
        // Leave an open strip of sidewalk beside a portrait on a phone.
        // A direct view into the shop behind them can fill the whole screen
        // with the speaker, a clickable building and the bottom sheet.
        if (isPhone) {
          const sideSlope = 0.35 * this.width / this.height;
          const forwardX = -Math.sin(ang), forwardZ = -Math.cos(ang);
          let exits = 0;
          for (const s of [-sideSlope, sideSlope]) {
            const dx = forwardX - s * forwardZ, dz = forwardZ + s * forwardX;
            let usable = false;
            for (const distance of [0.55, 0.78, 1.02, 1.2]) {
              const x = cx + dx * distance, z = cz + dz * distance;
              if (!this._isWalkablePoint(x, z, town)) break;
              const t = town.get(Math.floor(x), Math.floor(z));
              if (distance < 0.78 || (t.kind !== 'road' && t.kind !== 'bridge')) continue;
              // Prefer a curb where tapping beside the speaker won't
              // snap to a passing vehicle in the road.
              if (sampleWalkSurfaceY(x, z, town) > (t.elev * (1 - x + t.u) + .03) * Z_SCALE) {
                score += 16;
                usable = true;
                break;
              }
              usable = true;
            }
            if (usable) exits++;
          }
          score += exits === 0 ? -64 : exits * 8;
        }
        if (this.terrain3d.trees.some(t =>
          Math.hypot(t.x - u, t.z - v) + Math.hypot(t.x - cx, t.z - cz) < dist + 0.13)) score -= 75;
        if (cTile?.kind === 'road' || cTile?.kind === 'bridge') score += 16;
        else if (cTile?.kind === 'grass' || cTile?.lot?.role === 'civic_square') score += 12;
        else if (cTile?.kind === 'water') score -= 30;
        else if (cTile?.kind === 'lot') score -= 12;

        // Prefer looking toward the center of town so buildings appear in the background
        const towardCenter = (GRID_SIZE * 0.5 - cx) * (u - cx) + (GRID_SIZE * 0.5 - cz) * (v - cz);
        if (towardCenter > 0) score += 8;
        // Prefer sunlit angle matching isometric yaw
        score += Math.cos(ang - Math.PI * 0.25) * 4;

        if (score > bestScore) {
          bestScore = score;
          bestPos = candPos;
        }
      }
      if (bestPos && bestScore >= 32) break;
    }

    if (!bestPos) {
      bestPos = this._fallbackVantage(u + 0.72, camY + 0.14, v + 0.72, town);
    }

    if (this.width >= 840 && this.width > this.height) {
      // On landscape screens put the speaker opposite the conversation card.
      const k = Math.min(0.36, this.width / this.height * 0.183);
      lookTarget.x -= (bestPos.z - v) * k;
      lookTarget.z += (bestPos.x - u) * k;
    }
    return { pos: bestPos, target: lookTarget, fov: STREET_FOV };
  }

  /**
   * Penalize terrain and lot tree instances sitting between the camera and the target building,
   * especially large pines/broadleaves near the lens or intruding into the side thirds of the frame.
   */
  _computeTreeOcclusionPenalty(candPos, dist, fwdX, fwdZ, rightX, rightZ, halfHFovTan) {
    let penalty = 0;
    const scanTrees = (trees) => {
      if (!trees || !trees.length) return;
      for (let i = 0; i < trees.length; i++) {
        const t = trees[i];
        const relX = t.x - candPos.x;
        const relZ = t.z - candPos.z;
        const dNear = Math.hypot(relX, relZ);
        if (dNear > dist + 0.6) continue;

        // Camera inside or pressed right up against a tree trunk/canopy
        const minClear = t.radius + 0.48;
        if (dNear < minClear) {
          penalty += (minClear - dNear) * 280;
        }

        const zFwd = relX * fwdX + relZ * fwdZ;
        if (zFwd <= 0.02 || zFwd >= dist - 0.12) continue;
        if (t.y + t.height < candPos.y - 0.12) continue;

        const xLat = Math.abs(relX * rightX + relZ * rightZ);
        const halfW = Math.max(0.18, zFwd * halfHFovTan);
        const intrusion = halfW * 1.02 + t.radius - xLat;
        if (intrusion > 0) {
          const closeness = 1 + 2.0 * Math.max(0, 1 - zFwd / Math.max(0.7, dist));
          const screenShare = Math.min(1.6, (t.radius * 2) / Math.max(0.22, 2 * halfW));
          const centerWeight = xLat < t.radius + 0.18 ? 2.6 : xLat < halfW * 0.55 ? 1.55 : 1.05;
          penalty += (intrusion * 55 + screenShare * 110) * closeness * centerWeight * Math.max(0.75, t.scale);
        }
      }
    };
    scanTrees(this.terrain3d?.trees);
    scanTrees(this.buildings3d?.trees);
    return penalty;
  }

  /**
   * Compute an unobstructed eye-level vantage point across the street facing a building's facade.
   * Performs center + left/right-edge raycasts and near-foreground frustum checks against all
   * neighboring lot colliders and tree/foliage instances so nearby shops, walls, and pines
   * never intrude into the frame, and frames the full building height with sky headroom above.
   */
  _pickBuildingVantage(u, v, town, { fromStreet = false, currentPos = null } = {}) {
    const tile = town?.get(u, v);
    const baseY = (tile ? tile.elev : 0) * Z_SCALE;
    const meta = this.buildings3d?.getLotMeta(u, v);
    const heightY = meta ? meta.heightY : 0.7;
    const entranceView = meta?.front && meta.name !== 'diner';
    const bounds = meta?.bounds || null;
    const footprintRad = bounds
      ? 0.5 * Math.hypot(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z)
      : 0.45;
    const aspect = this.width / Math.max(1, this.height);
    const isPortrait = aspect < 0.85;

    const cx = u + 0.5;
    const cz = v + 0.5;

    // Slight FOV widening for tall landmarks (like Town Hall spire) so full tower + sky fit comfortably from the road
    const bldgFov = heightY > 1.7 ? (isPortrait ? 54 : 50) : isPortrait ? 48 : STREET_FOV;
    const halfFovRad = ((bldgFov * Math.PI) / 180) * 0.5;
    const halfFovTan = Math.tan(halfFovRad);
    const halfHFovTan = halfFovTan * aspect;

    // Frame whole building cleanly above bottom pill with generous sky headroom.
    // From inside Street View, ensure a comfortable street-level distance that never jams against a wall.
    const neededByHeight = (heightY * (fromStreet ? (isPortrait ? 1.04 : 1.06) : isPortrait ? 0.94 : 0.88)) / halfFovTan;
    const neededByWidth = ((fromStreet ? Math.max(0.92, footprintRad * 2.2) : 0.78) / Math.max(0.5, aspect)) / halfFovTan;
    const minDist = fromStreet ? Math.max(2.15, footprintRad + 1.55) : 1.68;
    const minAllowedDist = entranceView ? 1.13 : fromStreet ? Math.max(1.75, footprintRad + 1.25) : 1.1;
    const maxIdealDist = fromStreet ? (isPortrait ? 4.2 : 3.9) : isPortrait ? 3.8 : 3.65;
    const idealDist = Math.max(
      minDist,
      Math.min(maxIdealDist, Math.max(neededByHeight, neededByWidth) * (isPortrait ? 1.16 : fromStreet ? 1.12 : 1.08)),
    );

    // On portrait aspect, pitch slightly lower so the building base + street foreground sit above the bottom pill while the spire/flag still fits
    const lookY = baseY + Math.max(0.22, heightY * (isPortrait ? 0.365 : 0.43));
    const lookTarget = new Vector3(cx, lookY, cz);
    const losTarget = new Vector3(cx, baseY + Math.min(0.42, heightY * 0.4), cz);
    const eyeClearance = isPortrait ? 0.33 : 0.28;
    const camY = baseY + eyeClearance;

    const bordersWater =
      town?.get(u - 1, v)?.kind === 'water' ||
      town?.get(u + 1, v)?.kind === 'water' ||
      town?.get(u, v - 1)?.kind === 'water' ||
      town?.get(u, v + 1)?.kind === 'water';

    // 16 directions around the building so we can always find an unobstructed open road or riverside angle
    const dirs = [
      { dx: 0, dz: 1, pref: 13 }, // South (main street-facing facade)
      { dx: -0.383, dz: 0.924, pref: 13 }, // South-southwest (frames Town Hall south + west porticos cleanly!)
      { dx: 0.383, dz: 0.924, pref: 11 }, // South-southeast
      { dx: -0.707, dz: 0.707, pref: 11.5 }, // Southwest corner
      { dx: -0.924, dz: 0.383, pref: 10.5 }, // West-southwest
      { dx: -1, dz: 0, pref: 10 }, // West
      { dx: 0.707, dz: 0.707, pref: 9 }, // Southeast corner
      { dx: 0.924, dz: 0.383, pref: 7.5 }, // East-southeast
      { dx: 1, dz: 0, pref: 7 }, // East
      { dx: -0.924, dz: -0.383, pref: 7 }, // West-northwest
      { dx: -0.707, dz: -0.707, pref: 6.5 }, // Northwest
      { dx: -0.383, dz: -0.924, pref: 6 }, // North-northwest
      { dx: 0, dz: -1, pref: 5.5 }, // North
      { dx: 0.383, dz: -0.924, pref: 5 }, // North-northeast
      { dx: 0.707, dz: -0.707, pref: 4.5 }, // Northeast
      { dx: 0.924, dz: -0.383, pref: 4.5 }, // East-northeast
    ];

    const edgePt = new Vector3();
    const distScales = fromStreet
      ? isPortrait
        ? [1.0, 1.16, 0.9, 1.32, 1.5]
        : [1.0, 1.18, 0.9, 1.38, 1.55]
      : isPortrait
        ? [0.92, 1.0, 0.84, 1.12, 1.24]
        : [1.0, 0.88, 1.15, 0.76, 1.3];
    const meshes = this.buildings3d?.buildingMeshes || [];
    let bestPos = null;
    let bestScore = -Infinity;

    const isOpenNonSolidLot = (t) => {
      if (!t || t.kind !== 'lot') return false;
      const lm = this.buildings3d?.getLotMeta(t.u, t.v);
      return !lm?.isSolid;
    };

    const evaluateCandidate = (px, pz, { dirPref = null, ringPenalty = 0, isCurrentPos = false } = {}) => {
      if (px < 0.35 || pz < 0.35 || px > GRID_SIZE - 0.35 || pz > GRID_SIZE - 0.35) return;
      const relCamX = px - cx;
      const relCamZ = pz - cz;
      const dist = Math.hypot(relCamX, relCamZ);
      if (dist < minAllowedDist) return;

      const dx = relCamX / dist;
      const dz = relCamZ / dist;

      const standTile = town?.get(Math.floor(px), Math.floor(pz));
      const adjTile = town?.get(u + Math.round(dx), v + Math.round(dz));
      if (!this._isWalkablePoint(px, pz, town)) return;
      if (fromStreet && this._isInsideSolidBuilding(px, pz, 0.24)) return;

      // Sample actual ground/sidewalk/plaza/slab height at camera position so lens always clears raised surfaces
      const standSurfaceY = this._sampleActualSurfaceY(px, pz, town);
      const standElevY = Math.max(baseY, standSurfaceY);
      const candPos = new Vector3(px, Math.max(camY, standElevY + eyeClearance), pz);

      if (!this.checkLineOfSight(candPos, losTarget, u, v)) return;

      // Forward (unit horizontal from camera to building) & Right horizontal unit vectors
      const fwdX = -dx;
      const fwdZ = -dz;
      const rightX = -fwdZ;
      const rightZ = fwdX;

      // 1. Check left & right building edge rays (low & mid height) so neighbors don't clip the target facade
      let edgePenalty = 0;
      const edgeSamples = [
        [-0.4, baseY + 0.16],
        [0.4, baseY + 0.16],
        [-0.4, baseY + Math.min(0.46, heightY * 0.5)],
        [0.4, baseY + Math.min(0.46, heightY * 0.5)],
      ];
      for (let es = 0; es < edgeSamples.length; es++) {
        const [lat, ey] = edgeSamples[es];
        edgePt.set(cx + rightX * lat, ey, cz + rightZ * lat);
        _losDir.subVectors(edgePt, candPos);
        const eDist = _losDir.length();
        if (eDist < 0.1) continue;
        _losDir.divideScalar(eDist);
        _raycaster.set(candPos, _losDir);
        _raycaster.near = 0.02;
        _raycaster.far = eDist;
        const hits = _raycaster.intersectObjects(meshes, false);
        if (hits.length > 0) {
          const hud = hits[0].object.userData;
          if (hud && (hud.u !== u || hud.v !== v) && hits[0].distance < eDist - 0.08) {
            edgePenalty += 58;
          }
        }
      }

      // 2. Frustum foreground check: reject/heavily penalize any other solid building intruding into the
      // near foreground left/right thirds between camera and the target building!
      let fgPenalty = 0;
      for (let m = 0; m < meshes.length; m++) {
        const bm = meshes[m];
        const ud = bm.userData;
        if (!ud || (ud.u === u && ud.v === v)) continue;
        const bx = ud.u + 0.5;
        const bz = ud.v + 0.5;
        const relX = bx - px;
        const relZ = bz - pz;
        const zFwd = relX * fwdX + relZ * fwdZ;
        const dNear = Math.hypot(relX, relZ);
        const nearThresh = zFwd < -0.15 ? 0.85 : 1.25;
        if (dNear < nearThresh) {
          fgPenalty += (nearThresh - dNear) * 42;
        }
        if (zFwd > -0.3 && zFwd < dist - 0.18) {
          const xLat = Math.abs(relX * rightX + relZ * rightZ);
          const halfW = Math.max(0.25, zFwd) * halfHFovTan;
          const intrusion = halfW + 0.56 - xLat;
          if (intrusion > 0) {
            const closeness = 1 + (dist - zFwd) / Math.max(0.5, dist);
            fgPenalty += intrusion * 95 * closeness;
          }
        }
      }

      // 3. Tree / foliage occlusion check when focusing from Street View (terrain pines/leaves + lot pines/leaves)
      const treePenalty = this._computeTreeOcclusionPenalty(candPos, dist, fwdX, fwdZ, rightX, rightZ, halfHFovTan);
      for (const post of this.terrain3d.posts) {
        const ahead = (post.x - px) * fwdX + (post.z - pz) * fwdZ;
        const side = Math.abs((post.x - px) * rightX + (post.z - pz) * rightZ);
        if (ahead > -0.1 && ahead < dist && side < 0.22) fgPenalty += 145;
      }

      // 4. Avoid foreground plaza statues/fountains or dense woods sitting right on the sightline to the door
      let midPenalty = 0;
      for (const frac of [0.3, 0.55, 0.76]) {
        const mx = px + (cx - px) * frac;
        const mz = pz + (cz - pz) * frac;
        const mu = Math.floor(mx);
        const mv = Math.floor(mz);
        if (mu === u && mv === v) continue;
        const midTile = town?.get(mu, mv);
        if (!midTile) continue;
        if (midTile.lot?.role === 'civic_square' && midTile.lot.slotIndex === 3) {
          midPenalty += 55;
        } else if (midTile.kind === 'trees') {
          midPenalty += 24;
        }
      }

      // Primary facades face South (+Z), secondary details face West (-X); North (-Z) is often a blank rear wall
      const facadePref = fromStreet
        ? 10 + dz * 11 - dx * 3.5 + (dz > 0.35 ? 4 : 0)
        : dirPref != null
          ? dirPref
          : 8 + dz * 5 - dx * 1.5;

      const distPenalty = fromStreet
        ? Math.abs(dist - idealDist) * 14 + (dist < idealDist * 0.85 ? (idealDist * 0.85 - dist) * 45 : 0)
        : ringPenalty;

      // Favor an oblique view of the actual door, including storefronts
      // along the north curb and houses on the cross streets.
      const front = meta?.front;
      const alignment = front && dx * front[0] + dz * front[1];
      const entrance = entranceView
        ? 35 - 370 * Math.abs(alignment - .94)
        : facadePref;
      let score = entrance - distPenalty - edgePenalty - fgPenalty - treePenalty - midPenalty;
      let stayBonus = 0;

      if (adjTile && (adjTile.kind === 'road' || adjTile.kind === 'bridge')) score += 32;
      else if (adjTile && (adjTile.kind === 'grass' || adjTile.lot?.role === 'civic_square')) score += 18;
      else if (bordersWater && adjTile?.kind === 'water') score += 26; // Show river-facing waterwheel/penstock cleanly!
      else if (fromStreet && isOpenNonSolidLot(adjTile)) score += 10;

      if (standTile && (standTile.kind === 'road' || standTile.kind === 'bridge')) score += 28;
      else if (standTile && (standTile.kind === 'grass' || standTile.lot?.role === 'civic_square')) score += 14;
      else if (standTile?.kind === 'water') score += fromStreet ? (bordersWater ? -15 : -45) : bordersWater ? 8 : -20;
      else if (fromStreet && isOpenNonSolidLot(standTile)) score += 10;

      // Prefer not moving far when already in Street View, especially if the current spot already gives a clean view
      if (fromStreet && currentPos) {
        const moveDist = Math.hypot(px - currentPos.x, pz - currentPos.z);
        score -= Math.min(10, moveDist * 1.2);
        if (!this._clearStreetPath(currentPos, candPos, town)) score -= 45;
        if (
          isCurrentPos &&
          edgePenalty === 0 &&
          fgPenalty < 15 &&
          treePenalty < 15 &&
          dist >= minAllowedDist &&
          dist <= idealDist * 1.55
        ) {
          stayBonus = 20;
        }
      }

      // Only cast the nine short clearance rays if this view could still win.
      if (score + stayBonus <= bestScore) return;
      score += this._hasNearLowerObstruction(candPos, lookTarget, standSurfaceY) ? -110 : stayBonus;
      if (score > bestScore) {
        bestScore = score;
        bestPos = candPos;
      }
    };

    // A narrow street often has no walkable spot on the ideal camera ring.
    // Include its opposite sidewalk and the edges of the plaza explicitly.
    if (entranceView) {
      const [x, z] = meta.front;
      for (const d of [1.3, 1.92, 2.22]) {
        for (const offset of [-.32, .32, 0, -.61, .61, -.94, .94]) {
          evaluateCandidate(cx + d*x + offset*z, cz + d*z - offset*x, {
            ringPenalty: 14 * Math.abs(Math.hypot(d, offset) - idealDist),
          });
        }
      }
    }
    for (let ds = 0; ds < distScales.length; ds++) {
      const dist = idealDist * distScales[ds];
      for (let i = 0; i < dirs.length; i++) {
        const d = dirs[i];
        evaluateCandidate(cx + d.dx * dist, cz + d.dz * dist, {
          dirPref: d.pref,
          ringPenalty: ds * 3.5,
        });
      }
      if (!fromStreet && bestPos && bestScore >= 52) break;
    }

    // When focusing from inside Street View, also sample nearby roads, sidewalks, and civic plazas
    // as well as the player's current position so we stand on a street/plaza facing the front facade
    // whenever possible and avoid moving far if the current position already frames the building cleanly.
    if (fromStreet && town) {
      const maxSearchDist = Math.max(4.0, idealDist * 1.6);
      const rTiles = Math.ceil(maxSearchDist);
      for (let tv = Math.max(0, v - rTiles); tv <= Math.min(GRID_SIZE - 1, v + rTiles); tv++) {
        for (let tu = Math.max(0, u - rTiles); tu <= Math.min(GRID_SIZE - 1, u + rTiles); tu++) {
          const candTile = town.get(tu, tv);
          if (!candTile) continue;
          const isStreetOrPlaza =
            candTile.kind === 'road' ||
            candTile.kind === 'bridge' ||
            (candTile.lot?.role === 'civic_square' && candTile.lot.slotIndex !== 0);
          if (!isStreetOrPlaza) continue;

          const tx = tu + 0.5;
          const tz = tv + 0.5;
          const dCenter = Math.hypot(tx - cx, tz - cz);
          if (dCenter >= minAllowedDist && dCenter <= maxSearchDist) {
            evaluateCandidate(tx, tz);
          }

          // Also try the curb/sidewalk edge closest to the target building
          if (candTile.kind === 'road') {
            const curbX = tu + (cx < tu ? 0.14 : cx > tu + 1 ? 0.86 : 0.5);
            const curbZ = tv + (cz < tv ? 0.14 : cz > tv + 1 ? 0.86 : 0.5);
            const dCurb = Math.hypot(curbX - cx, curbZ - cz);
            if (dCurb >= minAllowedDist && dCurb <= maxSearchDist) {
              evaluateCandidate(curbX, curbZ);
            }
          }
        }
      }

      if (currentPos) {
        const curDist = Math.hypot(currentPos.x - cx, currentPos.z - cz);
        if (curDist >= minAllowedDist && curDist <= Math.max(4.4, idealDist * 1.75)) {
          evaluateCandidate(currentPos.x, currentPos.z, { isCurrentPos: true });
        }
      }
    }

    // Elevated fallback if tightly surrounded
    if (!bestPos) {
      bestPos = this._fallbackVantage(cx - 1.5, baseY + 0.95, cz + 1.5, town);
    }

    // Fill the frame with small shopfronts while leaving their curb and
    // roof visible. Tall civic buildings still need the full vertical field.
    const storefront = !isPortrait && tile?.lot?.role === 'commercial' && heightY <= 1.2;
    const fov = entranceView ? frameBuilding(meta, bestPos, lookTarget, aspect)
      : storefront ? (fromStreet ? 40 : 37) : bldgFov;
    return { pos: bestPos, target: lookTarget, fov };
  }

  /**
   * Launch ONE continuous 3D camera swoop down to street level for a resident or building.
   */
  flyToStreet(cfg, { duration = 0.7, onMid = null, onDone = null } = {}) {
    if (this.webglFailed || !this.camera) {
      if (onDone) onDone();
      return;
    }

    // Ensure camera matrix reflects current town position before starting flight
    if (this.cameraMode === 'town') {
      if (this.yawAnim) {
        this.setYaw(this.yawAnim.endYaw, { preserveTarget: this.yawAnim.preserveTarget });
      } else {
        this._applyTownCamera();
      }
    }

    const savedTown = this.streetRig?.savedTown || {
      zoom: (this.cameraTarget || this).zoom,
      panX: (this.cameraTarget || this).panX,
      panY: (this.cameraTarget || this).panY,
      yaw: this.cameraYaw,
      nudgeX: this.nudgeX,
      nudgeY: this.nudgeY,
      hasManualCamera: this.hasManualCamera,
      pos: this.camera.position.clone(),
      target: new Vector3(this.targetX, 0, this.targetZ),
      fov: TOWN_FOV,
    };

    this.cameraTarget = null;
    this.yawAnim = null;
    this.refitTimer = 0;
    this.streetHoverPt = null;
    this.streetTapRing = null;
    this.clearStreetKeys();

    const town = cfg.town || this.lastTown;
    let vantage;
    if (cfg.vehicle) vantage = tripVantage(cfg.vehicle, town, this.width / this.height);
    else if (cfg.kind === 'resident' && cfg.resident?.status !== 'left') {
      vantage = this._pickResidentVantage(cfg.worldU, cfg.worldV, town);
    } else vantage = this._pickBuildingVantage(cfg.u, cfg.v, town);

    const startPos = this.camera.position.clone();
    const startTarget = this.flight
      ? this.flight.curTarget.clone()
      : this.streetRig
        ? this.streetRig.curTarget.clone()
        : new Vector3(this.targetX, 0, this.targetZ);
    const startFov = this.camera.fov;

    const { yaw: initYaw, pitch: initPitch } = this._dirToYawPitch(vantage.pos, vantage.target);
    this.streetRig = {
      kind: cfg.kind,
      residentId: cfg.kind === 'resident' ? cfg.id : null,
      vehicle: cfg.vehicle || null,
      u: cfg.u,
      v: cfg.v,
      pos: vantage.pos.clone(),
      basePos: vantage.pos.clone(),
      baseTarget: vantage.target.clone(),
      curTarget: vantage.target.clone(),
      yaw: initYaw,
      targetYaw: initYaw,
      pitch: initPitch,
      targetPitch: initPitch,
      freeRoam: false,
      glide: null,
      fov: vantage.fov,
      zoomFactor: 1,
      targetZoomFactor: 1,
      savedTown,
    };

    if (this.reducedMotion.matches || duration <= 0) {
      this.flight = null;
      this.cameraMode = 'street';
      this.swoopT = 1;
      this.camera.position.copy(vantage.pos);
      this.camera.fov = vantage.fov;
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(vantage.target);
      this.camera.updateMatrixWorld();
      if (onMid) onMid();
      if (onDone) onDone();
      return;
    }

    // Gentle upward arc height so the swoop glides cleanly over neighboring roofs
    const arcLift = Math.min(2.6, Math.max(0.8, startPos.distanceTo(vantage.pos) * 0.08));

    this.cameraMode = 'flying';
    this.flight = {
      dir: 'in',
      elapsed: 0,
      duration,
      startPos,
      endPos: vantage.pos.clone(),
      startTarget,
      endTarget: vantage.target.clone(),
      curTarget: startTarget.clone(),
      startFov,
      endFov: vantage.fov,
      arcLift,
      midFired: false,
      onMid,
      onDone,
    };
  }

  /**
   * Fly the SAME continuous 3D camera path back up to the exact pre-entry town camera.
   */
  flyBackToTown({ duration = 0.7, onDone = null } = {}) {
    if (this.webglFailed || !this.camera || !this.streetRig?.savedTown) {
      this.flight = null;
      this.streetRig = null;
      this.cameraMode = 'town';
      if (onDone) onDone();
      return;
    }

    const saved = this.streetRig.savedTown;
    this.streetHoverPt = null;
    this.streetTapRing = null;
    this.clearStreetKeys();
    // Restore town parameters immediately for exact target reconstruction
    const endTarget = saved.target.clone();
    const endPos = saved.pos.clone();
    const endFov = saved.fov || TOWN_FOV;

    const startPos = this.camera.position.clone();
    const startTarget = this.flight
      ? this.flight.curTarget.clone()
      : this.streetRig.curTarget.clone();
    const startFov = this.camera.fov;

    const finishRestore = () => {
      this.zoom = saved.zoom;
      this.panX = saved.panX;
      this.panY = saved.panY;
      if (Number.isFinite(saved.yaw)) this.cameraYaw = saved.yaw;
      this.nudgeX = saved.nudgeX || 0;
      this.nudgeY = saved.nudgeY || 0;
      this.hasManualCamera = Boolean(saved.hasManualCamera);
      this.flight = null;
      this.streetRig = null;
      this.cameraMode = 'town';
      this.swoopT = 0;
      this._applyTownCamera();
      if (onDone) onDone();
    };

    if (this.reducedMotion.matches || duration <= 0) {
      finishRestore();
      return;
    }

    const arcLift = Math.min(2.4, Math.max(0.7, startPos.distanceTo(endPos) * 0.07));
    this.cameraMode = 'flying';
    this.flight = {
      dir: 'out',
      elapsed: 0,
      duration,
      startPos,
      endPos,
      startTarget,
      endTarget,
      curTarget: startTarget.clone(),
      startFov,
      endFov,
      arcLift,
      midFired: true,
      onMid: null,
      onDone: finishRestore,
    };
  }

  // Legacy method stubs kept for full API compatibility
  zoomToWorldPoint(u, v, z = 0, opts = {}) {
    this.flyToStreet({ kind: 'building', u: Math.floor(u), v: Math.floor(v), worldU: u, worldV: v, worldZ: z }, opts);
  }

  restoreCameraState(saved, opts = {}) {
    if (this.streetRig) {
      this.flyBackToTown(opts);
    } else if (saved) {
      this.zoom = saved.zoom;
      this.panX = saved.panX;
      this.panY = saved.panY;
      this.hasManualCamera = Boolean(saved.hasManualCamera);
      this._applyTownCamera();
      if (opts.onDone) opts.onDone();
    }
  }

  setCardOpen(open) {
    this.cardOpen = open;
    if (!open) {
      this.focusedPin = null;
    }
    this.fitCamera(true);
  }

  _measureDioramaBounds(zoom, panX, panY, yaw = this.cameraYaw) {
    const w = Math.max(1, this.width);
    const h = Math.max(1, this.height);
    const scaleX = TILE_W * INV_SQRT2 * zoom;
    const scaleY = TILE_H * INV_SQRT2 * zoom;
    const r = -panX / Math.max(1, scaleX);
    const d = -panY / Math.max(1, scaleY);
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const du = r * c + d * s;
    const dv = -r * s + d * c;
    const pad = 2.5;
    const targetX = Math.max(-pad, Math.min(GRID_SIZE + pad, GRID_SIZE * 0.5 + du));
    const targetZ = Math.max(-pad, Math.min(GRID_SIZE + pad, GRID_SIZE * 0.5 + dv));
    const dist = this._distanceForZoom(zoom);

    _fitCam.fov = TOWN_FOV;
    _fitCam.aspect = w / h;
    _fitCam.updateProjectionMatrix();
    _fitCam.position.set(
      targetX + COS_PITCH * Math.sin(yaw) * dist,
      SIN_PITCH * dist,
      targetZ + COS_PITCH * Math.cos(yaw) * dist,
    );
    _fitCam.lookAt(targetX, 0, targetZ);
    _fitCam.updateMatrixWorld();

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < DIORAMA_FIT_POINTS.length; i++) {
      const p = DIORAMA_FIT_POINTS[i];
      _fitV3.set(p[0], p[1], p[2]).project(_fitCam);
      const sx = (_fitV3.x * 0.5 + 0.5) * w;
      const sy = (-_fitV3.y * 0.5 + 0.5) * h;
      if (sx < minX) minX = sx;
      if (sx > maxX) maxX = sx;
      if (sy < minY) minY = sy;
      if (sy > maxY) maxY = sy;
    }
    return { minX, maxX, minY, maxY, w: maxX - minX, h: maxY - minY };
  }

  _computeOverviewFit({ includeCard = true, yaw = this.cameraYaw } = {}) {
    const { width, height, title } = this;
    const cardOpen = includeCard && this.cardOpen;
    const sheet = cardOpen && width < 840;
    const side = cardOpen && !sheet ? (this.cardHost?.offsetWidth || 410) + 20 : 0;
    const bottom = sheet ? this.cardHost?.offsetHeight || height * 0.5 : 0;
    const top = width < 840 ? 80 : 112;
    const centerX = side / 2;

    // On portrait or narrow viewports, fit the entire floating diorama (all 4 corners,
    // cutaway slab edge, and waterfall) with margin between top HUD bars and bottom zoom controls.
    if (!title && !sheet && (width < height || width < 840)) {
      const topHud = width < 840 ? 80 : 108;
      const bottomCtrl = width < 840 ? 60 : 28;
      const marginX = Math.max(12, width * 0.036);
      const marginTop = 14;
      const marginBottom = 14;
      const safeW = Math.max(80, width - side - marginX * 2);
      const safeTop = topHud + marginTop;
      const safeBottom = Math.max(safeTop + 80, height - bottomCtrl - marginBottom);
      const safeH = safeBottom - safeTop;

      let zoom = Math.max(0.18, Math.min(safeW / (GRID_SIZE * TILE_W), safeH / (GRID_SIZE * TILE_H), 2.2));
      let panY = 0;
      for (let i = 0; i < 4; i++) {
        const b = this._measureDioramaBounds(zoom, centerX, panY, yaw);
        const scale = Math.min(safeW / Math.max(1, b.w), safeH / Math.max(1, b.h));
        zoom = Math.max(0.18, Math.min(2.2, zoom * scale));
        const b2 = this._measureDioramaBounds(zoom, centerX, panY, yaw);
        const slackH = Math.max(0, safeH - b2.h);
        const desiredTop = safeTop + slackH * 0.54;
        panY += desiredTop - b2.minY;
      }
      return { zoom, centerX, centerY: panY };
    }

    // A long lens keeps the houses at the back of the diamond close to
    // the size of those in front. Frame the river mouth just above the edge.
    if (!title && !cardOpen && width >= 840 && width >= height) {
      const zoom = Math.min(width * 0.925 / (GRID_SIZE * TILE_W), height * 0.704 / (GRID_SIZE * TILE_H));
      const b = this._measureDioramaBounds(zoom, 0, 0, yaw);
      return { zoom, centerX, centerY: Math.min(15, (height - 24 - b.maxY) * 0.68) };
    }

    const centerY = title
      ? height * 0.03
      : sheet
        ? (top - bottom) / 2 - 4
        : Math.min(16, 10 + Math.max(0, 760 - height) * 0.03);
    const availH = title
      ? height * 0.50
      : width < 640
        ? Math.min(height * 0.65, (height - top - bottom) * 0.78)
        : Math.min(height * 0.56, (height - top - bottom) * 0.69);
    const availW = width * 0.92 - side;
    const zoom = Math.max(0.18, Math.min(availW / (GRID_SIZE * TILE_W), availH / (GRID_SIZE * TILE_H), 2.2));
    return { zoom, centerX, centerY };
  }

  getFitZoom() {
    return this._computeOverviewFit({ includeCard: false }).zoom;
  }

  focusPin(pin, town) {
    if (!pin) return null;
    this.refitTimer = 0;
    this.focusedPin = { id: pin.id, u: pin.u, v: pin.v, kind: pin.kind };
    this.selectedTile = null;
    this.cardOpen = true;

    const { width, height } = this;
    const isMobile = width < 840;
    const tile = town?.get(pin.u, pin.v);
    const z = tile ? tile.elev + 0.3 : 0.3;
    const fitZoom = this.getFitZoom();
    const targetZoom = isMobile
      ? Math.max(this.zoom, Math.min(1.25, fitZoom * 1.18))
      : Math.max(this.zoom, Math.min(1.38, fitZoom * 1.06));

    const su = pin.u + 0.5;
    const sv = pin.v + 0.5;
    const du = su - GRID_SIZE * 0.5;
    const dv = sv - GRID_SIZE * 0.5;
    const yaw = this.yawAnim ? this.yawAnim.endYaw : this.cameraYaw;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);

    let targetSX;
    let targetSY;
    if (isMobile) {
      const sheetH = Math.min(height * 0.54, this.cardHost?.offsetHeight || height * 0.48);
      const topSafe = 82;
      targetSX = width * 0.5;
      targetSY = topSafe + Math.max(54, (height - sheetH - topSafe) * 0.55);
    } else {
      const onRightHalf = du * c - dv * s > 1.4;
      targetSX = onRightHalf ? width * 0.6 : width * 0.36;
      targetSY = height * 0.5;
    }

    const scaleX = TILE_W * INV_SQRT2 * targetZoom;
    const scaleY = TILE_H * INV_SQRT2 * targetZoom;
    const panX = targetSX - width / 2 - (du * c - dv * s) * scaleX;
    const panY = targetSY - height / 2 - (du * s + dv * c) * scaleY + z * 10 * targetZoom;

    this.nudgeX = 0;
    this.nudgeY = 0;
    this.targetNudgeX = 0;
    this.targetNudgeY = 0;
    this.nudgeHold = 0;

    const target = { zoom: targetZoom, panX, panY };
    if (!this.reducedMotion.matches) {
      this.cameraTarget = target;
    } else {
      this.cameraTarget = null;
      Object.assign(this, target);
      this._applyTownCamera();
    }
    return { x: targetSX, y: targetSY };
  }

  clearPinFocus(mode = 'dismiss') {
    this.focusedPin = null;
    this.cardOpen = false;
    this.refitTimer = 0;
    if (mode === 'reset') {
      if (!this.hasManualCamera) this.fitCamera(true);
    } else if (mode === 'choice') {
      if (!this.hasManualCamera) this.refitTimer = 1.25;
    } else if (mode === 'dismiss') {
      if (!this.hasManualCamera) this.fitCamera(true);
    }
  }

  spawnExpiryPuff(u, v, agents, town) {
    this.pulses.push({ u, v, tone: 'expire', label: '', age: 0, maxAge: 1.8 });
    if (agents && agents.puffs) {
      const tile = town?.get(u, v);
      const elev = tile ? tile.elev : 0;
      for (let i = 0; i < 5; i++) {
        agents.puffs.push({
          u: u + 0.25 + Math.random() * 0.5,
          v: v + 0.25 + Math.random() * 0.5,
          z: elev + 0.45 + i * 0.14,
          age: 0,
          maxAge: 1.45 + Math.random() * 0.4,
          kind: 'dust',
        });
      }
    }
  }

  toggleDayCycle() {
    this.autoDayCycle = !this.autoDayCycle;
    return this.autoDayCycle;
  }

  resetCamera({ instant = false } = {}) {
    this.hasManualCamera = false;
    this.nudgeX = 0;
    this.nudgeY = 0;
    this.targetNudgeX = 0;
    this.targetNudgeY = 0;
    this.nudgeHold = 0;

    const diff = normalizeAngle(DEFAULT_TOWN_YAW - this.cameraYaw);
    if (instant || this.reducedMotion.matches || Math.abs(diff) < 0.001) {
      this.yawAnim = null;
      this.cameraYaw = DEFAULT_TOWN_YAW;
    } else {
      this.yawAnim = {
        startYaw: this.cameraYaw,
        endYaw: this.cameraYaw + diff,
        elapsed: 0,
        duration: 0.36,
        preserveTarget: false,
      };
    }

    this.fitCamera(false, { yaw: DEFAULT_TOWN_YAW });
  }

  focusAndPulse(spots) {
    if (!spots || !spots.length) return;
    const top = spots.slice(0, 6);
    for (let i = 0; i < top.length; i++) {
      const s = top[i];
      this.pulses.push({
        u: s.u,
        v: s.v,
        tone: s.tone || 'growth',
        label: i === 0 ? s.label : '',
        age: 0,
        maxAge: 3.6,
      });
    }
    if (this.pulses.length > 14) {
      this.pulses.splice(0, this.pulses.length - 14);
    }

    if (!this.hasManualCamera && !this.reducedMotion.matches && this.cameraMode === 'town') {
      const lead = top[0];
      const pt = this._projectWorld(lead.u + 0.5, lead.v + 0.5, 0.2);
      const offCenter = Math.hypot(pt.x - this.width / 2, pt.y - this.height / 2);
      if (offCenter > Math.min(this.width, this.height) * 0.34) {
        const scaleX = TILE_W * INV_SQRT2 * this.zoom;
        const scaleY = TILE_H * INV_SQRT2 * this.zoom;
        const du = lead.u + 0.5 - GRID_SIZE / 2;
        const dv = lead.v + 0.5 - GRID_SIZE / 2;
        const c = Math.cos(this.cameraYaw);
        const s = Math.sin(this.cameraYaw);
        const dx = (du * c - dv * s) * scaleX;
        const dy = (du * s + dv * c) * scaleY;
        this.targetNudgeX = Math.max(-95, Math.min(95, -dx * 0.32));
        this.targetNudgeY = Math.max(-65, Math.min(65, -dy * 0.32));
        this.nudgeHold = 3.0;
      }
    }
  }

  _syncLayoutSize() {
    const w =
      this.stageEl?.clientWidth ||
      this.canvas.clientWidth ||
      this.canvas.getBoundingClientRect().width;
    const h =
      this.stageEl?.clientHeight ||
      this.canvas.clientHeight ||
      this.canvas.getBoundingClientRect().height;
    if (w <= 0 || h <= 0) return;
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
    const dx = Math.abs(w - this.width), dy = Math.abs(h - this.height);
    if (dx < 1 && dy < 1 && nextDpr === this.dpr) {
      this.pendingResize = null;
      return;
    }
    // A collapsing phone toolbar or a dragged window reports many intermediate
    // sizes. Let CSS scale the last frame briefly instead of reallocating the
    // entire color and depth buffers on every event. Rotate immediately.
    if (nextDpr === this.dpr && dx < this.width * 0.12 && dy < this.height * 0.12) {
      if (this.pendingResize?.w !== w || this.pendingResize?.h !== h) {
        this.pendingResize = { w, h, since: performance.now() };
      }
      if (performance.now() - this.pendingResize.since < 140) return;
    }
    this.resize();
  }

  // Fractional desktop scaling makes 1x lettering look soft against the
  // native sky. Reserve a modest pixel budget for the stationary scene.
  _restingRatio() {
    const native = this.width >= 640 ? Math.min(1.5, Math.sqrt(1350000 / (this.width * this.height))) : 1;
    return Math.min(this.dpr, Math.max(this.pixelLimit, native));
  }

  resize() {
    this.pendingResize = null;
    const w =
      this.stageEl?.clientWidth ||
      this.canvas.clientWidth ||
      this.canvas.getBoundingClientRect().width;
    const h =
      this.stageEl?.clientHeight ||
      this.canvas.clientHeight ||
      this.canvas.getBoundingClientRect().height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(1, w);
    this.height = Math.max(1, h);
    if (this.glRenderer && this.camera) {
      // ResizeObserver, viewport and user actions can report the same size.
      // Resetting WebGL's drawing buffer for each one stalls the render queue.
      const ratio = this._restingRatio();
      if (this.glRenderer.getPixelRatio() !== ratio ||
          this.canvas.width !== Math.floor(this.width * ratio) ||
          this.canvas.height !== Math.floor(this.height * ratio)) {
        this.glRenderer.setDrawingBufferSize(this.width, this.height, ratio);
      }
      this.camera.aspect = this.width / this.height;
      this.camera.updateProjectionMatrix();
    }
    this._rebuildBackdropCache();
    if (this.cameraMode === 'town') {
      this.fitCamera();
    }
  }

  _rebuildBackdropCache() {
    if (!this.backdropCanvas || !this.backdropCtx) return;
    const cw = Math.max(1, Math.round(this.width * this.dpr));
    const ch = Math.max(1, Math.round(this.height * this.dpr));
    const cacheKey = `${cw}x${ch}x${this.dpr}`;
    if (this._backdropCacheKey === cacheKey) return;
    this._backdropCacheKey = cacheKey;
    this._lastBackdropDrawKey = '';

    this.backdropCanvas.width = cw;
    this.backdropCanvas.height = ch;
    if (this.skyCtx) {
      this.skyCtx.canvas.width = cw;
      // The highest street horizon is 88%, with stars reaching 62% of that.
      this.skyCtx.canvas.height = Math.ceil(ch * 0.56);
    }

    // Seamless horizontally periodic panorama wide enough for natural 360° parallax on both desktop & portrait phone
    this.valleyPanoWidth = Math.max(Math.round(this.width * 1.5), Math.round(this.height * 1.6));
    this.backdropTopPad = Math.round(this.height * 0.52);
    const panoKey = [this.valleyPanoWidth, this.height, this.dpr].join('/');
    if (!art.valley && this.panoKey !== panoKey) {
      this.panoKey = panoKey;
      this.valleyCache.width = Math.max(1, Math.round(this.valleyPanoWidth * this.dpr));
      this.valleyCache.height = Math.max(1, Math.round((this.height + this.backdropTopPad) * this.dpr));
      // Rasterize the many small fir branches once into a CPU bitmap.
      // Replaying their paths on the WebGL queue stalls a phone rotation.
      const cacheCtx = this.valleyCache.getContext('2d', { willReadFrequently: true });
      cacheCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      paintValley(cacheCtx, this.valleyPanoWidth, this.height, {
        topPad: this.backdropTopPad,
        includeCorners: false,
      });
    }

    // Anchored lakeshore foreground fir framing for overview (fades out on Street View swoop)
    this.valleyCornersCache.width = cw;
    this.valleyCornersCache.height = ch;
    const cornerCtx = this.valleyCornersCache.getContext('2d', { willReadFrequently: true });
    cornerCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    cornerCtx.clearRect(0, 0, this.width, this.height);
    paintValleyCorners(cornerCtx, this.width, this.height);
  }

  _drawSky(time, t, curHorizonY, shiftX, tileW, dusk, darkSky) {
    const { skyCtx: ctx, width: w, height: h } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    drawBirds(ctx, w, h, time, {
      yOffset: (curHorizonY - h * VALLEY_HORIZON_RATIO) * 0.45,
      xShift: shiftX,
      wrapW: tileW,
      alpha: (1 - t * 0.35) * (1 - dusk * 0.8),
    });
    if (dusk > 0.01) {
      const starCount = darkSky ? 140 : 80;
      const starSkyH = Math.max(24, curHorizonY * (darkSky ? 0.62 : 0.46));
      for (let i = 0; i < starCount; i++) {
        const a = Math.min(1, dusk * (darkSky ? 0.85 : 0.62) + 0.25 * Math.cos(time + i));
        if (a <= 0.05) continue;
        ctx.fillStyle = `rgba(255,249,200,${a.toFixed(2)})`;
        ctx.fillRect(hash2(i, 1) * w, hash2(i, 2) * starSkyH, 1.5, 1.5);
      }
    }
  }

  _drawBackdrop(dusk, hazeFactor, darkSky) {
    const ctx = this.backdropCtx;
    if (!ctx || !this.valleyCache.width || !this.valleyCache.height) return;

    const w = this.width;
    const h = this.height;
    const t = this.swoopT;
    const baseHorizonY = h * VALLEY_HORIZON_RATIO;

    // Derive eye-level horizon Y and true horizontal heading continuously from the 3D camera
    let streetHorizonY = h * 0.56;
    let camHeading = BASE_BACKDROP_HEADING;
    if (this.camera) {
      this.camera.getWorldDirection(_camFwd);
      const horizLen = Math.hypot(_camFwd.x, _camFwd.z);
      if (horizLen > 1e-4) {
        camHeading = Math.atan2(_camFwd.x, _camFwd.z);
        if (t > 0.001) {
          const hx = (_camFwd.x / horizLen) * 180;
          const hz = (_camFwd.z / horizLen) * 180;
          const hPt = this._projectRaw(
            this.camera.position.x + hx,
            this.camera.position.y,
            this.camera.position.z + hz,
          );
          if (!hPt.behind && Number.isFinite(hPt.y)) {
            streetHorizonY = Math.max(h * 0.32, Math.min(h * 0.88, hPt.y));
          }
        }
      }
    }

    const yawFrac = ((((camHeading - BASE_BACKDROP_HEADING) / (Math.PI * 2)) % 1) + 1) % 1;
    const curHorizonY = baseHorizonY + (streetHorizonY - baseHorizonY) * t;
    const drawKey = [
      this._backdropCacheKey,
      Math.round(t * 200),
      Math.round(curHorizonY * 2),
      Math.round(yawFrac * 1500),
      Math.round(this.zoom * 100),
      Math.round(this.targetX * 40),
      Math.round(this.targetZ * 40),
      Math.round(dusk * 40),
      Math.round(hazeFactor * 20),
      darkSky ? 1 : 0,
    ].join('|');

    const bgScale = 1 + 0.18 * t;
    const tileW = this.valleyPanoWidth * bgScale;
    const drawH = (h + this.backdropTopPad) * bgScale;
    const drawY = curHorizonY - (this.backdropTopPad + baseHorizonY) * bgScale;

    // Seamless horizontally wrapped panorama offset driven by true camera heading
    const shiftX = (((yawFrac * tileW) % tileW) + tileW) % tileW;

    // Animate just the transparent sky layer. Repainting a scaled panoramic
    // valley and the island shadow at every wingbeat is expensive on phones.
    const time = this.reducedMotion.matches ? 0 : this.clock;
    const tick = Math.floor(time * 12);
    const moved = drawKey !== this._lastBackdropDrawKey;
    if (this.skyCtx && (moved || tick !== this._lastSkyTick)) {
      this._lastSkyTick = tick;
      this._drawSky(time, t, curHorizonY, shiftX, tileW, dusk, darkSky);
    }
    if (!moved) return;
    this._lastBackdropDrawKey = drawKey;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const painted = drawPanorama(ctx,w,h,curHorizonY,yawFrac,t,dusk);
    if (!painted) for (let x = shiftX - tileW; x < w; x += tileW) {
      if (x + tileW <= 0) continue;
      const left = Math.round(x * this.dpr) / this.dpr;
      const right = Math.round((x + tileW) * this.dpr) / this.dpr;
      ctx.drawImage(this.valleyCache, left, drawY, right - left, drawH);
    }

    // Anchored lakeshore foreground fir framing in overview, smoothly fading out on Street View swoop
    const cornerAlpha = Math.max(0, 1 - t * 1.45);
    if (cornerAlpha > 0.01 && this.valleyCornersCache.width) {
      ctx.save();
      ctx.globalAlpha = cornerAlpha;
      ctx.drawImage(this.valleyCornersCache, 0, h * 0.067, w, h);
      ctx.restore();
    }

    // Dusk wash & stars on the painted sky backdrop
    if (!painted && dusk > 0.01) {
      const evening = ctx.createLinearGradient(0,0,0,Math.max(1,curHorizonY));
      evening.addColorStop(0, `rgba(35,43,123,${dusk*0.9})`);
      evening.addColorStop(0.54, `rgba(158,51,119,${dusk*0.32})`);
      evening.addColorStop(1, `rgba(27,24,69,${dusk*0.8})`);
      ctx.fillStyle = evening;
      ctx.fillRect(0, 0, w, h);
    }
    if (hazeFactor > 0.25) {
      ctx.fillStyle = `rgba(148, 134, 108, ${Math.min(0.2, (hazeFactor - 0.22) * 0.24).toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }

    // Soft grounding shadow & water reflection beneath the floating 18x18 diorama island
    const shadowFade = (1 - t) * (1 - t);
    if (shadowFade > 0.01 && this.camera) {
      const bi = SLAB_BOTTOM_INSET;
      const n = GRID_SIZE;
      const botY = SLAB_BOTTOM_Z * Z_SCALE;
      const c0 = this._projectRaw(bi, botY, bi);
      const c1 = this._projectRaw(n - bi, botY, bi);
      const c2 = this._projectRaw(n - bi, botY, n - bi);
      const c3 = this._projectRaw(bi, botY, n - bi);
      if (!c0.behind && !c1.behind && !c2.behind && !c3.behind) {
        const cx = (c0.x + c1.x + c2.x + c3.x) * 0.25;
        const cy = (c0.y + c1.y + c2.y + c3.y) * 0.25;
        const pts = [c0, c1, c2, c3];
        const dropPx = Math.max(8, Math.min(34, 22 * this.zoom));
        for (let ring=7; ring>=0; ring--) {
          const scale = 0.998 + ring * 0.013;
          const offset = dropPx * (0.32 + ring * 0.115);
          const opacity = 0.19 * (1-ring/8);
          ctx.fillStyle = `rgba(8, 40, 50, ${(opacity * shadowFade).toFixed(3)})`;
          ctx.beginPath();
          for (let i = 0; i < 4; i++) {
            const px = cx + (pts[i].x - cx) * scale;
            const py = cy + (pts[i].y - cy) * scale + offset;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
        }

        // Gentle aqua foam splash glow directly under the south-edge waterfall
        const wfPt = this._projectRaw(15.5, botY - 0.12, n + 0.14);
        if (!wfPt.behind) {
          const rx = Math.max(10, 22 * this.zoom);
          const ry = Math.max(4, 8 * this.zoom);
          const grad = ctx.createRadialGradient(wfPt.x, wfPt.y + 4, 1, wfPt.x, wfPt.y + 4, rx);
          grad.addColorStop(0, `rgba(218, 255, 255, ${(0.55 * shadowFade).toFixed(3)})`);
          grad.addColorStop(0.55, `rgba(116, 224, 232, ${(0.22 * shadowFade).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(116, 224, 232, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.ellipse(wfPt.x, wfPt.y + 4, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    ctx.restore();
  }

  fitCamera(animate = false, { yaw = this.cameraYaw } = {}) {
    const { zoom, centerX, centerY } = this._computeOverviewFit({ includeCard: true, yaw });

    const prev = this.cameraTarget || this;
    const target = this.hasManualCamera
      ? {
          zoom: prev.zoom,
          panX: prev.panX + centerX - this.centerX,
          panY: prev.panY + centerY - this.centerY,
        }
      : { zoom, panX: centerX, panY: centerY };
    this.centerX = centerX;
    this.centerY = centerY;
    this.cameraTarget = null;
    if (animate && !this.reducedMotion.matches) {
      this.cameraTarget = target;
    } else {
      Object.assign(this, target);
      if (this.cameraMode === 'town') this._applyTownCamera();
    }
  }

  /** Raycast CSS screen coordinates (sx, sy) onto the y=0 ground plane */
  _screenToGround(sx, sy, out) {
    if (!this.camera) {
      out.set(GRID_SIZE * 0.5, 0, GRID_SIZE * 0.5);
      return false;
    }
    _ndc.set((sx / this.width) * 2 - 1, -(sy / this.height) * 2 + 1);
    _raycaster.setFromCamera(_ndc, this.camera);
    return Boolean(_raycaster.ray.intersectPlane(_groundPlane, out));
  }

  screenToGroundXZ(sx, sy) {
    if (this.cameraMode === 'town') this._applyTownCamera();
    if (this._screenToGround(sx, sy, _hitPt)) {
      return { u: _hitPt.x, v: _hitPt.z };
    }
    return { u: GRID_SIZE * 0.5, v: GRID_SIZE * 0.5 };
  }

  zoomBy(factor, x = this.width / 2 + this.centerX, y = this.height / 2 + this.centerY) {
    if (this.cameraMode !== 'town') return;
    this.cameraTarget = null;
    this.hasManualCamera = true;

    // Anchor exact 3D ground point under (x, y) so perspective zoom & double pinch have zero drift!
    this._applyTownCamera();
    const hadHit = this._screenToGround(x, y, _hitPt);

    const old = this.zoom;
    this.zoom = Math.max(0.18, Math.min(3.2, old * factor));
    // First approximate pan scaling
    this.panX += (x - this.width / 2 - this.panX - this.nudgeX) * (1 - this.zoom / old);
    this.panY += (y - this.height / 2 - this.panY - this.nudgeY) * (1 - this.zoom / old);
    this._applyTownCamera();

    // Refine with exact perspective ground-plane anchor correction
    if (hadHit && this._screenToGround(x, y, _hitPt2)) {
      this.targetX += _hitPt.x - _hitPt2.x;
      this.targetZ += _hitPt.z - _hitPt2.z;
      this._clampTarget();
      this._syncPanFromTarget();
      this._applyTownCamera();
    }
  }

  // Kept for compatibility with tests/tools
  getOrigin() {
    const mapH = GRID_SIZE * TILE_H * this.zoom;
    const ox = this.width / 2 + this.panX + this.nudgeX;
    const oy = this.height / 2 - mapH / 2 + this.panY + this.nudgeY;
    return { ox, oy };
  }

  _projectWorld(u, v, z = 0) {
    if (!this.camera) return { x: -9999, y: -9999, behind: true };
    _v3.set(u, z * Z_SCALE, v);
    _v3.project(this.camera);
    const behind = _v3.z > 1 || _v3.z < -1;
    return {
      x: (_v3.x * 0.5 + 0.5) * this.width,
      y: (-_v3.y * 0.5 + 0.5) * this.height,
      behind,
    };
  }

  _projectRaw(x, y, z) {
    if (!this.camera) return { x: -9999, y: -9999, behind: true };
    _v3.set(x, y, z);
    _v3.project(this.camera);
    const behind = _v3.z > 1 || _v3.z < -1;
    return {
      x: (_v3.x * 0.5 + 0.5) * this.width,
      y: (-_v3.y * 0.5 + 0.5) * this.height,
      behind,
    };
  }

  projectTile(u, v, town) {
    if (this.cameraMode === 'town') this._applyTownCamera();
    const tile = town?.get(u, v);
    const elev = tile ? tile.elev : 0;
    const heightOffset =
      tile?.lot && tile.lot.level > 0 ? Math.min(2.4, 0.75 + tile.lot.level * 0.45) : 0.4;
    const top = this._projectWorld(u + 0.5, v + 0.5, elev + heightOffset);
    const ground = this._projectWorld(u + 0.5, v + 0.5, elev);
    return { x: top.x, y: top.y, gx: ground.x, gy: ground.y, behind: top.behind };
  }

  hitTestResidentWalker(sx, sy, radius = WALKER_HIT_MOUSE_PX) {
    const result = this.hitTestTownAgent(sx, sy, radius);
    return result?.vehicle ? null : result;
  }

  hitTestTownAgent(sx, sy, radius = WALKER_HIT_MOUSE_PX) {
    if (this.title || (this.cameraMode !== 'town' && this.cameraMode !== 'street')) {
      return null;
    }
    let best = null;
    let bestScore = Infinity;
    for (const id of this.activeResidentIds) {
      const p = this.residentScreenPos.get(id);
      if (!p || p.behind) continue;
      const d = Math.min(Math.hypot(sx - p.x, sy - p.y), Math.hypot(sx - p.gx, sy - p.gy));
      if (d <= radius && d < bestScore) {
        bestScore = d;
        best = p;
      }
    }
    // Test actual bodies before the forgiving radius around a name tag.
    // Otherwise the tag can steal a click on a car in the next lane.
    if (this.cameraMode !== 'town' || !this.camera) return best;
    _ndc.set(sx * 2 / this.width - 1, 1 - sy * 2 / this.height);
    _raycaster.setFromCamera(_ndc, this.camera);
    const hit = this._pickAgent(_raycaster.ray, Infinity, 'mouse', true);
    if (!hit) return best;
    _raycaster.near = this.camera.near;
    _raycaster.far = this.camera.far;
    const obstacle = _raycaster.intersectObjects(this.buildings3d.buildingMeshes, false)[0];
    return obstacle ? (this._pickAgent(_raycaster.ray, obstacle.distance, 'mouse', true) || best) : hit;
  }

  getResidentScreenPos(id) {
    if (!id || !this.activeResidentIds.has(id)) return null;
    const rec = this.residentScreenPos.get(id);
    if (!rec || rec.behind) return null;
    return rec;
  }

  _updateResidentProjections(agents, town) {
    const walkers = agents?.residentWalkers || [];
    this.activeResidentIds.clear();
    for (let i = 0; i < walkers.length; i++) {
      const w = walkers[i];
      const baseY = sampleWalkSurfaceY(w.u, w.v, town);
      const gPt = this._projectRaw(w.u, baseY + 0.01, w.v);
      const cPt = this._projectRaw(w.u, baseY + HUMAN_HEIGHT / 2, w.v);
      const tPt = this._projectRaw(w.u, baseY + HUMAN_HEIGHT + 0.012, w.v);
      const hasNews = Boolean(this.hasResidentNews(w.id));
      let rec = this.residentScreenPos.get(w.id);
      if (!rec) {
        rec = {
          id: w.id,
          name: w.name,
          x: cPt.x,
          y: cPt.y,
          gx: gPt.x,
          gy: gPt.y,
          topY: tPt.y,
          hatTopY: tPt.y,
          px: cPt.x,
          u: w.u,
          v: w.v,
          status: w.status,
          hasNews,
          behind: cPt.behind,
        };
        this.residentScreenPos.set(w.id, rec);
      } else {
        rec.name = w.name;
        rec.x = cPt.x;
        rec.y = cPt.y;
        rec.gx = gPt.x;
        rec.gy = gPt.y;
        rec.topY = tPt.y;
        rec.hatTopY = tPt.y;
        rec.px = cPt.x;
        rec.u = w.u;
        rec.v = w.v;
        rec.status = w.status;
        rec.hasNews = hasNews;
        rec.behind = cPt.behind;
      }
      this.activeResidentIds.add(w.id);
    }
  }

  getResidentWalkers(agents, town) {
    if (this.cameraMode === 'town') this._applyTownCamera();
    this._updateResidentProjections(agents, town);
    const out = [];
    const walkers = agents?.residentWalkers || [];
    for (let i = 0; i < walkers.length; i++) {
      const rec = this.residentScreenPos.get(walkers[i].id);
      if (!rec) continue;
      out.push({
        id: rec.id,
        name: rec.name,
        x: rec.x,
        y: rec.y,
        gx: rec.gx,
        gy: rec.gy,
        u: rec.u,
        v: rec.v,
        status: rec.status,
        hasNews: rec.hasNews,
      });
    }
    return out;
  }

  _pickTileAtScreen(sx, sy) {
    if (!this.camera) return null;
    _raycaster.near = this.camera.near;
    _raycaster.far = this.camera.far;
    _ndc.set((sx / this.width) * 2 - 1, -(sy / this.height) * 2 + 1);
    _raycaster.setFromCamera(_ndc, this.camera);

    // 1. Check direct raycast against 3D building meshes first so tapping upper floors/spires works naturally!
    if (this.buildings3d?.buildingMeshes?.length) {
      const hits = _raycaster.intersectObjects(this.buildings3d.buildingMeshes, false);
      if (hits.length > 0) {
        const ud = hits[0].object.userData;
        if (ud && Number.isInteger(ud.u) && Number.isInteger(ud.v)) {
          return { u: ud.u, v: ud.v };
        }
      }
    }

    // 2. Fallback: intersect ground plane y = 0
    if (_raycaster.ray.intersectPlane(_groundPlane, _hitPt)) {
      const u = Math.floor(_hitPt.x);
      const v = Math.floor(_hitPt.z);
      if (u >= 0 && v >= 0 && u < GRID_SIZE && v < GRID_SIZE) {
        if (isRoadTile(u, v, this.lastTown)) {
          return { u, v, road: true, vehicle: nearestTraffic(this.lastTown, this.lastAgents?.vehicles, _hitPt.x, _hitPt.z) };
        }
        return { u, v };
      }
    }
    return null;
  }

  // --- Input handling (drag pan, orbit rotate, Q/E keys, wheel zoom, zero-jump 2-finger pinch + twist, tap priority) ---

  bindEvents() {
    const el = this.stageEl;
    const resetGestureState = () => {
      this.dragStart = null;
      this.orbitStart = null;
      this.pinchStartDist = 0;
      this.pinchTwistEngaged = false;
      this.pinchTwistOffset = 0;
      this.pinchPrevCenter = null;
      this.movedDuringTap = false;
      this.multiTouchGesture = false;
    };
    const anchorPinch = () => {
      const pts = [...this.pointers.values()];
      this.pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      this.pinchStartZoom = this.zoom;
      this.pinchStartAngle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
      this.pinchStartYaw = this.cameraYaw;
      this.pinchTwistEngaged = false;
      this.pinchTwistOffset = 0;
      this.pinchPrevCenter = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    };

    window.addEventListener('resize', () => this._syncLayoutSize());
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => this._syncLayoutSize());
    }
    if (typeof ResizeObserver !== 'undefined' && el) {
      this._resizeObserver = new ResizeObserver(() => this._syncLayoutSize());
      this._resizeObserver.observe(el);
    }
    window.addEventListener('blur', () => {
      this.pointers.clear();
      resetGestureState();
    });

    // Suppress browser context menu on stage/canvas so right-drag cleanly orbits the map
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    // Desktop keyboard: Q / E rotate overview 90° left / right with smooth easing
    document.addEventListener('keydown', (e) => {
      if (this.inputBlocked || this.cameraMode !== 'town' || this.title) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
      if (e.key === 'q' || e.key === 'Q') {
        e.preventDefault();
        this.rotateBy(-Math.PI / 2);
      } else if (e.key === 'e' || e.key === 'E') {
        e.preventDefault();
        this.rotateBy(Math.PI / 2);
      }
    });

    el.addEventListener('pointerdown', (e) => {
      if (this.inputBlocked || this.cameraMode !== 'town') return;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failures on synthetic events
      }
      if (this.pointers.size === 0) {
        resetGestureState();
      }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pointers.size === 1) {
        const isOrbitGesture =
          e.button === 2 || e.button === 1 || (e.button === 0 && e.shiftKey);
        if (isOrbitGesture) {
          this.cameraTarget = null;
          this.yawAnim = null;
          this.movedDuringTap = true;
          this.dragStart = null;
          this.orbitStart = {
            x: e.clientX,
            y: e.clientY,
            yaw: this.cameraYaw,
          };
          return;
        }
        const pinEl = e.target && typeof e.target.closest === 'function' ? e.target.closest('.map-pin') : null;
        const pinId = pinEl ? pinEl.dataset.pinId : null;
        const resPinEl = !pinEl && e.target && typeof e.target.closest === 'function' ? e.target.closest('.resident-pin') : null;
        const residentPinId = resPinEl ? resPinEl.dataset.residentId : null;
        if (!pinId && !residentPinId) {
          this.cameraTarget = null;
        }
        const rect = this.canvas.getBoundingClientRect();
        const radius = e.pointerType === 'mouse' ? WALKER_HIT_MOUSE_PX : WALKER_HIT_TOUCH_PX;
        const hitRadius = Math.min(radius, Math.max(10, Math.round(TILE_W * 0.44 * this.zoom)));
        const agent = pinId || residentPinId ? null
          : this.hitTestTownAgent(e.clientX - rect.left, e.clientY - rect.top, hitRadius);
        this.dragStart = {
          x: e.clientX,
          y: e.clientY,
          panX: this.panX,
          panY: this.panY,
          pinId,
          residentPinId,
          walkerId: agent?.id,
          vehicle: agent?.vehicle,
        };
      } else {
        this.cameraTarget = null;
        this.yawAnim = null;
        this.movedDuringTap = true;
        this.multiTouchGesture = true;
        this.dragStart = null;
        this.orbitStart = null;
        if (this.pointers.size === 2) {
          anchorPinch();
        } else {
          this.pinchStartDist = 0;
          this.pinchPrevCenter = null;
        }
      }
    });

    el.addEventListener('pointermove', (e) => {
      if (this.inputBlocked || this.cameraMode !== 'town') return;
      if (!this.pointers.has(e.pointerId)) {
        if (e.pointerType === 'mouse' && !this.title) {
          const rect = this.canvas.getBoundingClientRect();
          const hit = Boolean(this.hitTestTownAgent(e.clientX - rect.left, e.clientY - rect.top, WALKER_HIT_MOUSE_PX));
          if (hit !== this.hoveringWalker) {
            this.hoveringWalker = hit;
            this.canvas.style.cursor = hit ? 'pointer' : '';
          }
        }
        return;
      }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pointers.size === 1 && this.orbitStart) {
        const dx = e.clientX - this.orbitStart.x;
        this.movedDuringTap = true;
        this.cameraTarget = null;
        this.yawAnim = null;
        this.targetNudgeX = 0;
        this.targetNudgeY = 0;
        this.setYaw(this.orbitStart.yaw - dx * 0.0065, { preserveTarget: this.hasManualCamera });
      } else if (this.pointers.size === 1 && this.dragStart) {
        const dx = e.clientX - this.dragStart.x;
        const dy = e.clientY - this.dragStart.y;
        if (this.movedDuringTap || Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
          this.movedDuringTap = true;
          this.cameraTarget = null;
          this.hasManualCamera = true;
          this.targetNudgeX = 0;
          this.targetNudgeY = 0;
          this.panX = this.dragStart.panX + dx;
          this.panY = this.dragStart.panY + dy;
          this._applyTownCamera();
        }
      } else if (this.pointers.size === 2) {
        this.movedDuringTap = true;
        this.cameraTarget = null;
        this.yawAnim = null;
        const pts = [...this.pointers.values()];
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const angle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
        const cx = (pts[0].x + pts[1].x) / 2;
        const cy = (pts[0].y + pts[1].y) / 2;

        if (this.pinchStartDist <= 0) {
          if (dist > 0) {
            anchorPinch();
          }
          return;
        }

        // Simultaneous two-finger pan (cancels out cleanly on symmetric radial pinch)
        if (this.pinchPrevCenter) {
          const mdx = cx - this.pinchPrevCenter.x;
          const mdy = cy - this.pinchPrevCenter.y;
          if (Math.abs(mdx) > 0.01 || Math.abs(mdy) > 0.01) {
            this.hasManualCamera = true;
            this.panX += mdx;
            this.panY += mdy;
            this._applyTownCamera();
          }
        }
        this.pinchPrevCenter = { x: cx, y: cy };

        // Two-finger twist rotation (engages past ~5° threshold so accidental slight twists never rotate)
        const rawDelta = normalizeAngle(angle - this.pinchStartAngle);
        if (!this.pinchTwistEngaged && Math.abs(rawDelta) >= TWIST_THRESHOLD_RAD) {
          this.pinchTwistEngaged = true;
          this.pinchTwistOffset = Math.sign(rawDelta) * TWIST_THRESHOLD_RAD;
        }
        if (this.pinchTwistEngaged) {
          const nextYaw = this.pinchStartYaw + (rawDelta - this.pinchTwistOffset);
          this.setYaw(nextYaw, { preserveTarget: this.hasManualCamera });
        }

        // Pinch zoom anchored at midpoint
        if (dist > 0) {
          const ratio = (this.pinchStartZoom * dist) / (this.pinchStartDist * this.zoom);
          if (Math.abs(ratio - 1) > 0.001) {
            this.hasManualCamera = true;
            this.zoomBy(ratio, cx, cy);
          }
        }
      }
    });

    const endPointer = (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      const wasOrbit = Boolean(this.orbitStart);
      const wasSingleTap =
        e.type === 'pointerup' &&
        this.pointers.size === 1 &&
        !this.movedDuringTap &&
        !this.multiTouchGesture &&
        !wasOrbit;
      const tappedPinId = this.dragStart?.pinId || null;
      const tappedResidentPinId = this.dragStart?.residentPinId || null;
      const walkerId = this.dragStart?.walkerId;
      const vehicle = this.dragStart?.vehicle;
      this.pointers.delete(e.pointerId);

      if (this.pointers.size === 0) {
        resetGestureState();
      } else if (this.pointers.size === 1) {
        this.pinchStartDist = 0;
        this.pinchTwistEngaged = false;
        this.pinchPrevCenter = null;
        this.orbitStart = null;
        const [rem] = this.pointers.values();
        this.dragStart = { x: rem.x, y: rem.y, panX: this.panX, panY: this.panY, pinId: null, residentPinId: null };
        if (this.multiTouchGesture) {
          this.movedDuringTap = true;
        }
      } else if (this.pointers.size === 2) {
        this.dragStart = null;
        this.orbitStart = null;
        anchorPinch();
      } else {
        this.dragStart = null;
        this.orbitStart = null;
        this.pinchStartDist = 0;
        this.pinchPrevCenter = null;
      }

      if (wasSingleTap && this.cameraMode === 'town') {
        const tapX = e.clientX;
        const tapY = e.clientY;
        if (tappedPinId) {
          swallowGhostClick(tapX, tapY);
          this.onTapPin(tappedPinId);
          return;
        }
        if (tappedResidentPinId) {
          swallowGhostClick(tapX, tapY);
          this.onTapResidentPin(tappedResidentPinId);
          return;
        }
        const rect = this.canvas.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        if (walkerId) {
          swallowGhostClick(tapX, tapY);
          this.selectedTile = null;
          this.onTapWalker(walkerId, e.clientX, e.clientY);
          return;
        }
        // Retain the exact vehicle from pointer-down, even if it has moved
        // by the time a thumb lifts. Empty road space uses the nearest trip.
        const hitTile = vehicle ? { u: Math.floor(vehicle.u), v: Math.floor(vehicle.v), vehicle }
          : this._pickTileAtScreen(sx, sy);
        if (hitTile?.vehicle || hitTile?.road) {
          swallowGhostClick(tapX, tapY);
          this.selectedTile = null;
          this.onTapTile(hitTile.u, hitTile.v, tapX, tapY, hitTile.vehicle);
        } else if (hitTile) {
          swallowGhostClick(tapX, tapY);
          this.selectedTile = { u: hitTile.u, v: hitTile.v };
          this.onTapTile(hitTile.u, hitTile.v, e.clientX, e.clientY);
        } else {
          this.selectedTile = null;
          this.onTapTile(-1, -1, e.clientX, e.clientY);
        }
      }
    };

    el.addEventListener('pointerup', endPointer);
    el.addEventListener('pointercancel', endPointer);

    el.addEventListener(
      'wheel',
      (e) => {
        if (this.inputBlocked || this.cameraMode !== 'town') return;
        e.preventDefault();
        this.cameraTarget = null;
        this.hasManualCamera = true;
        const factor = e.deltaY > 0 ? 0.9 : 1.11;
        this.zoomBy(factor, e.clientX, e.clientY);
      },
      { passive: false },
    );
  }

  // --- Main render loop ---

  render(town, agents, state, dt) {
    const stepDt = Math.min(dt, 0.08);
    const cameraDt = Math.min(dt, 0.24);
    this.clock += stepDt;
    const nowPerf = performance.now();
    if (this._fpsWindowStart === 0) {
      this._fpsWindowStart = nowPerf;
      this._fpsWindowFrames = 0;
    }
    this._fpsWindowFrames++;
    const fpsElapsed = nowPerf - this._fpsWindowStart;
    if (fpsElapsed >= 500) {
      this.measuredFps = (this._fpsWindowFrames * 1000) / fpsElapsed;
      this._fpsWindowStart = nowPerf;
      this._fpsWindowFrames = 0;
      // Keep text, the painted sky and input coordinates at native resolution.
      // Reduce only WebGL supersampling if it consistently misses frame deadlines.
      if (!document.hidden && !this.wasMoving && !this.flight && this.glRenderer && this.dpr > 1) {
        this.slowWindows = this.measuredFps < 23 ? this.slowWindows + 1 : 0;
        this.fastWindows = this.measuredFps > 44 ? this.fastWindows + 1 : 0;
        if (this.slowWindows >= 2 || this.fastWindows >= 3) {
          this.pixelLimit = Math.min(2, Math.max(1, this.pixelLimit + (this.slowWindows ? -0.5 : 0.5)));
          this.slowWindows = this.fastWindows = 0;
          const ratio = this._restingRatio();
          if (ratio !== this.glRenderer.getPixelRatio()) this.glRenderer.setPixelRatio(ratio);
        }
      }
    }

    this.lastAgents = agents;
    this.lastTown = town;

    // Track the live trip during the descent as well as at street level.
    const following = this.streetRig?.vehicle;
    let tracking = false;
    if (following && this.flight?.dir !== 'out') {
      const rig = this.streetRig;
      const trips = following.kind === 'deliveryBot' ? agents.deliveryBots : agents.vehicles;
      if (!trips?.includes(following) || (following.visible === false && !this.flight)) {
        this.onStreetNavigate?.();
      } else {
        const { pos, target, fov } = tripVantage(following, town, this.width / this.height, rig.pos, cameraDt);
        rig.fov = fov;
        tracking = pos.distanceToSquared(rig.pos) > 1e-8;
        rig.pos.copy(pos);
        rig.basePos.copy(pos);
        rig.baseTarget.copy(target);
        const { yaw, pitch } = this._dirToYawPitch(pos, target);
        rig.yaw = rig.targetYaw = yaw;
        rig.pitch = rig.targetPitch = pitch;
        if (this.flight) {
          this.flight.endPos.copy(pos);
          this.flight.endTarget.copy(target);
          this.flight.endFov = fov;
        }
      }
    }

    // 1. Update camera rig (flight / street / town) & continuous swoopT (0 = bird's-eye, 1 = street)
    if (this.flight) {
      const fl = this.flight;
      // A slow frame before a tap must not consume the entire flight.
      // Keep the takeoff and approach visible even after a long stall.
      fl.elapsed += Math.max(0, Math.min(dt, fl.duration * 0.45));
      const rawT = Math.min(1, fl.elapsed / Math.max(0.001, fl.duration));
      const e = easeInOutCubic(rawT);
      this.swoopT = fl.dir === 'in' ? e : 1 - e;

      // Continuous position arc + look-at + FOV interpolation
      _v3.lerpVectors(fl.startPos, fl.endPos, e);
      _v3.y += Math.sin(Math.PI * e) * fl.arcLift;
      fl.curTarget.lerpVectors(fl.startTarget, fl.endTarget, e);

      const fov = fl.startFov + (fl.endFov - fl.startFov) * e;
      if (this.camera) {
        this.camera.position.copy(_v3);
        this.camera.fov = fov;
        this.camera.updateProjectionMatrix();
        this.camera.lookAt(fl.curTarget);
        this.camera.updateMatrixWorld();
      }

      if (!fl.midFired && rawT >= 0.72) {
        fl.midFired = true;
        if (fl.onMid) fl.onMid();
      }

      if (rawT >= 1) {
        const doneCb = fl.onDone;
        if (fl.dir === 'in') {
          this.flight = null;
          this.cameraMode = 'street';
          this.swoopT = 1;
          if (this.streetRig) {
            this.streetRig.curTarget.copy(fl.endTarget);
          }
          if (doneCb) doneCb();
        } else {
          this.swoopT = 0;
          if (doneCb) doneCb();
        }
      }
    } else if (this.cameraMode === 'street' && this.streetRig && this.camera) {
      this.swoopT = 1;
      const rig = this.streetRig;
      const k = 1 - Math.exp(-stepDt * 10);
      const lookK = 1 - Math.exp(-stepDt * 22);
      rig.zoomFactor += (rig.targetZoomFactor - rig.zoomFactor) * k;

      // Desktop WASD / Arrow keyboard walk & turn while held
      const sk = this.streetKeys;
      const moveFwd = (sk.forward ? 1 : 0) - (sk.back ? 1 : 0);
      const moveStrafe = (sk.strafeRight ? 1 : 0) - (sk.strafeLeft ? 1 : 0);
      const turnDir = (sk.turnLeft ? 1 : 0) - (sk.turnRight ? 1 : 0);
      if (turnDir !== 0) {
        rig.freeRoam = true;
        if (rig.glide && rig.glide.lockLook) rig.glide.lockLook = false;
        rig.targetYaw += turnDir * 1.65 * stepDt;
      }
      if (moveFwd !== 0 || moveStrafe !== 0) {
        rig.freeRoam = true;
        rig.glide = null;
        const sinY = Math.sin(rig.yaw);
        const cosY = Math.cos(rig.yaw);
        // Horizontal forward = (sinY, cosY), right = (-cosY, sinY)
        let mx = sinY * moveFwd + -cosY * moveStrafe;
        let mz = cosY * moveFwd + sinY * moveStrafe;
        const mLen = Math.hypot(mx, mz);
        if (mLen > 1e-4) {
          const speed = moveFwd < 0 ? 2.0 : 2.5;
          mx = (mx / mLen) * speed * stepDt;
          mz = (mz / mLen) * speed * stepDt;
          const nextX = Math.max(0.4, Math.min(GRID_SIZE - 0.4, rig.pos.x + mx));
          const nextZ = Math.max(0.4, Math.min(GRID_SIZE - 0.4, rig.pos.z + mz));
          if (this._isWalkablePoint(nextX, rig.pos.z, town)) {
            rig.pos.x = nextX;
          }
          if (this._isWalkablePoint(rig.pos.x, nextZ, town)) {
            rig.pos.z = nextZ;
          }
          const eyeY = this._sampleActualSurfaceY(rig.pos.x, rig.pos.z, town) + HUMAN_EYES;
          rig.pos.y += (eyeY - rig.pos.y) * Math.min(1, stepDt * 12);
          rig.basePos.copy(rig.pos);
        }
      }

      // Smooth walk glide or building/resident focus glide
      if (rig.glide) {
        const gl = rig.glide;
        gl.elapsed += cameraDt;
        const rawT = Math.min(1, gl.elapsed / Math.max(0.001, gl.duration));
        const e = gl.kind === 'walk' ? easeOutCubic(rawT) : easeInOutCubic(rawT);
        rig.pos.lerpVectors(gl.startPos, gl.endPos, e);
        if (gl.kind === 'walk') {
          const surface = this._sampleActualSurfaceY(rig.pos.x, rig.pos.z, town);
          rig.pos.y = Math.max(rig.pos.y, surface + HUMAN_EYES);
        }
        if (gl.lockLook) {
          rig.yaw = gl.startYaw + (gl.endYaw - gl.startYaw) * e;
          rig.pitch = gl.startPitch + (gl.endPitch - gl.startPitch) * e;
          rig.targetYaw = rig.yaw;
          rig.targetPitch = rig.pitch;
          if (Number.isFinite(gl.endFov)) {
            rig.fov = gl.startFov + (gl.endFov - gl.startFov) * e;
          }
        } else {
          rig.yaw += (rig.targetYaw - rig.yaw) * lookK;
          rig.pitch += (rig.targetPitch - rig.pitch) * lookK;
        }
        if (rawT >= 1) {
          rig.pos.copy(gl.endPos);
          if (gl.lockLook) {
            rig.yaw = gl.endYaw;
            rig.pitch = gl.endPitch;
            rig.targetYaw = gl.endYaw;
            rig.targetPitch = gl.endPitch;
            if (Number.isFinite(gl.endFov)) rig.fov = gl.endFov;
          }
          rig.glide = null;
        }
        this._applyStreetCameraNow();
      } else {
        // Free-roam look & zoom
        rig.yaw += (rig.targetYaw - rig.yaw) * lookK;
        rig.pitch += (rig.targetPitch - rig.pitch) * lookK;
        this._applyStreetCameraNow();
      }

      // Age brief tap ring flash
      if (this.streetTapRing) {
        this.streetTapRing.age += stepDt;
        if (this.streetTapRing.age >= this.streetTapRing.maxAge) {
          this.streetTapRing = null;
        }
      }
    } else {
      this.swoopT = 0;
      // Smooth yaw rotation animation (#rotateView, Q/E, #fitView)
      if (this.yawAnim) {
        const ya = this.yawAnim;
        ya.elapsed += cameraDt;
        const rawT = Math.min(1, ya.elapsed / Math.max(0.001, ya.duration));
        const e = easeOutCubic(rawT);
        const nextYaw = ya.startYaw + (ya.endYaw - ya.startYaw) * e;
        if (ya.preserveTarget) {
          this._syncTargetFromPan(this.cameraYaw);
          this.cameraYaw = nextYaw;
          this._syncPanFromTarget(this.cameraYaw);
        } else {
          this.cameraYaw = nextYaw;
        }
        if (rawT >= 1) {
          if (ya.preserveTarget) {
            this._syncTargetFromPan(this.cameraYaw);
            this.cameraYaw = ya.endYaw;
            this._syncPanFromTarget(this.cameraYaw);
          } else {
            this.cameraYaw = ya.endYaw;
          }
          this.yawAnim = null;
        }
      }
      // Town bird's-eye camera smoothing
      if (this.cameraTarget) {
        const k = 1 - Math.exp(-cameraDt * 18);
        for (const key of ['zoom', 'panX', 'panY']) {
          this[key] += (this.cameraTarget[key] - this[key]) * k;
        }
        if (
          Math.abs(this.zoom - this.cameraTarget.zoom) < 0.001 &&
          Math.abs(this.panX - this.cameraTarget.panX) + Math.abs(this.panY - this.cameraTarget.panY) < 0.5
        ) {
          Object.assign(this, this.cameraTarget);
          this.cameraTarget = null;
        }
      }

      if (this.refitTimer > 0) {
        this.refitTimer -= stepDt;
        if (this.refitTimer <= 0) {
          this.refitTimer = 0;
          if (!this.hasManualCamera && !this.focusedPin) {
            this.fitCamera(true);
          }
        }
      }

      if (this.nudgeHold > 0) {
        this.nudgeHold -= stepDt;
        if (this.nudgeHold <= 0) {
          this.targetNudgeX = 0;
          this.targetNudgeY = 0;
        }
      }
      const ease = 1 - Math.exp(-stepDt * 3.8);
      this.nudgeX += (this.targetNudgeX - this.nudgeX) * ease;
      this.nudgeY += (this.targetNudgeY - this.nudgeY) * ease;

      this._applyTownCamera();
    }

    // 2. Age pulses
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      this.pulses[i].age += stepDt;
      if (this.pulses[i].age >= this.pulses[i].maxAge) {
        this.pulses.splice(i, 1);
      }
    }

    if (this.webglFailed || !this.glRenderer) {
      return;
    }

    const cameraMoving = Boolean(tracking || this.flight || this.yawAnim || this.streetRig?.glide ||
      (this.pointers.size && this.movedDuringTap));
    if (this.scenery.motionBusy(cameraMoving)) return;

    // 3. Environment & day/dusk lighting
    const season = getSeason(state.month);
    const vitality = computeVitality(state);
    const waterHealth = state.forces.energyWater;
    const event = activeEvent(state);
    const drought = event?.kind === 'drought' ? event.severity : 0;
    const hazeFactor =
      Math.max(0, (52 - waterHealth) / 52) +
      (state.flags.dcGasTurbines ? 0.2 : 0) +
      (state.flags.dieselEmergency ? 0.18 : 0);

    const cycleWave = this.autoDayCycle && !this.title ? (Math.sin(this.clock * 0.16 - 0.6) + 1) / 2 : 0;
    const dusk = this.autoDayCycle ? Math.max(0, (cycleWave - 0.52) / 0.48) * 0.68 : 0;
    if (this.buildings3d.facades) this.buildings3d.facades.evening.value = Math.min(1, dusk * 1.6);
    const lightBucket = dusk > 0.35 ? 0.6 : dusk > 0.2 ? 0.23 : 0;

    // Warm sunlit lighting smoothly transitioning to cozy golden-lavender dusk (never murky)
    const fog = this.scene.fog;
    fog.near = (this._distanceForZoom(this.zoom) + 20) * (1 - this.swoopT) + 2.8;
    fog.far = fog.near + 12 - hazeFactor * 4;
    fog.color.set(mixColorHex('#ffdeac', '#776998', dusk * 1.28));
    this.sunLight.intensity = 3.52 - dusk * 2.47;
    this.sunLight.color.set(mixColorHex('#ffe8c0', '#ff9f51', dusk * 1.4));
    this.fillLight.intensity = 0.76 - dusk * 0.35;
    this.fillLight.color.set(mixColorHex('#ffdaad', '#ffab88', dusk));
    this.hemiLight.intensity = 1.35 - dusk * 0.36;
    this.hemiLight.color.set(mixColorHex('#d5ecff', '#839de4', dusk * 1.22));
    this.hemiLight.groundColor.set(mixColorHex('#e7ba98', '#876486', dusk));
    this.streetLighting.update(dusk);

    // 4. Rebuild static terrain & buildings when town state, season, flags, or dusk lighting bucket changes
    const canopy = Boolean(state.flags.streetCanopy);
    const corpStreets = Boolean(state.flags.corpStreets);
    const muniFiber = Boolean(state.flags.muniFiber);
    const darkSky = Boolean(state.flags.darkSky);
    const carFreeMainSt = Boolean(state.flags.carFreeMainSt);
    const envBits =
      (canopy ? 1 : 0) |
      (corpStreets ? 2 : 0) |
      (muniFiber ? 4 : 0) |
      (state.flags.noiseCapped ? 8 : 0) |
      (state.flags.commonsCharter || state.flags.postLaborCharter ? 16 : 0) |
      (darkSky ? 32 : 0) |
      (state.flags.microHydroCompute ? 64 : 0) |
      (carFreeMainSt ? 128 : 0) |
      (state.flags.farmWaterProtected ? 256 : 0) |
      (state.flags.centuryTrust ? 512 : 0) |
      (state.flags.gridExportProfit ? 1024 : 0) |
      (state.flags.regionalSolidarity ? 2048 : 0);
    const key = [state.month, state.decisionsMade, lightBucket, envBits, season, drought].join('/');
    if (town !== this.lastTownRebuilt || this.landKey !== key) {
      this.landKey = key;
      this.lastTownRebuilt = town;
      const env = {
        season,
        dusk: lightBucket,
        vitality,
        waterHealth,
        drought,
        canopy,
        corpStreets,
        muniFiber,
        darkSky,
        carFreeMainSt,
      };
      this.terrain3d.rebuild(town, env);
      this.buildings3d.rebuild(town, env);
      this.streetLighting.rebuild(town, this.terrain3d, this.buildings3d, env);
      for (const root of [this.terrain3d.group, this.buildings3d.group]) {
        root.traverse(mesh => {
          if (!mesh.material?.isMeshLambertMaterial) return;
          mesh.castShadow = !mesh.material.transparent;
          mesh.receiveShadow = true;
        });
      }
      this.sunLight.shadow.needsUpdate = true;
      this.scenery.invalidate();
      this.surfaceIndex = null;
    }

    // 5. Update per-frame animations (river & waterfall shimmer, characters, traffic, bots, boats, drones)
    const inStreet = this.cameraMode === 'street';
    const inTown = this.cameraMode === 'town';
    const overview = inTown && this.zoom < 1.1;
    const nearStreetCam =
      inStreet ||
      (this.flight?.dir === 'in' && this.flight.elapsed / Math.max(0.001, this.flight.duration) > 0.45) ||
      (this.flight?.dir === 'out' && this.flight.elapsed / Math.max(0.001, this.flight.duration) < 0.45);
    // One frustum for all the moving batches. The simulation still runs
    // across the whole map while the player is down on a single street.
    const frustum = nearStreetCam ? _streetFrustum.setFromProjectionMatrix(
      _viewProjection.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse),
    ) : null;
    this.terrain3d.updateAnimation(this.clock, this.reducedMotion.matches, overview, frustum);
    this.characters3d.update(agents, town, this.clock, {
      frustum,
      dt: stepDt,
      hideResidents: this.title,
      focalPoint: following,
      speaker: this.speaker,
      reducedMotion: this.reducedMotion.matches,
      speechTime: this.reducedMotion.matches ? Infinity : this.clock - this.speechStart,
      cameraPos: this.camera.position,
      showRings: inTown,
      inStreet: nearStreetCam,
      overview,
    });
    this.traffic3d.update(agents, town, this.clock, {
      dt: stepDt,
      frustum,
      camera: this.camera,
      streetViewActive: nearStreetCam,
      overview,
      speaker: this.speaker,
      following,
      dusk,
      cullNearCamera: nearStreetCam,
      cameraPos: this.camera.position,
    });

    // 6. Update 3D ground highlights (town highlights + Street View walkable target ring)
    this._updateGroundEffects(town, inTown, inStreet);

    // The scene moves during flights, walks and map rotation. On slower displays spend
    // those frames on motion, then restore full detail at the destination.
    // Only the WebGL buffer changes. HUD, horizon and input remain native.
    if (cameraMoving && !this.wasMoving) {
      const ratio = this.glRenderer.getPixelRatio();
      const pixels = this.canvas.width * this.canvas.height;
      if (this.measuredFps < 27 && pixels > 400000) {
        this.glRenderer.setPixelRatio(Math.max(0.58, ratio * Math.sqrt(380000 / pixels)));
        this.motionReduced = true;
      }
    } else if (!cameraMoving && this.wasMoving) {
      if (this.motionReduced) this.glRenderer.setPixelRatio(this._restingRatio());
      this.motionReduced = false;
    }

    this.wasMoving = cameraMoving;

    // 7. Paint 2D valley backdrop behind transparent WebGL canvas, then render 3D diorama island
    this._drawBackdrop(dusk, hazeFactor, darkSky);
    this.scenery.render(dusk, cameraMoving);
    this.lastDrawCalls = this.glRenderer.info.render.calls;
    this.lastTriangles = this.glRenderer.info.render.triangles;

    // 8. Keep projection size synced with stage layout, then project pins before placing pulse badges
    this._syncLayoutSize();
    this._updateResidentProjections(agents, town);
    this.projectPins(town);
    this._updateOverlayDOM(agents, town, inTown);
  }

  projectPins(town) {
    if (!this.camera) return;
    const projectFn = (u, v, z = 0) => {
      const p = this._projectWorld(u, v, z);
      if (p.behind) return [-9999, -9999];
      return [p.x, p.y];
    };
    this.onFrameProject(projectFn, town);
  }

  _updateGroundEffects(town, visible, inStreet = false) {
    // Street View walkable ground target ring (hover disc or brief tap pulse)
    if (this.streetTargetGroup) {
      if (inStreet && this.streetTapRing) {
        const tr = this.streetTapRing;
        const p = Math.min(1, tr.age / Math.max(0.001, tr.maxAge));
        const fade = 1 - p * p;
        const scale = 0.85 + easeOutCubic(p) * 0.45;
        this.streetTargetGroup.position.set(tr.x, tr.y, tr.z);
        this.streetTargetGroup.scale.set(scale, 1, scale);
        this.streetTargetRingMat.opacity = 0.95 * fade;
        this.streetTargetDiscMat.opacity = 0.35 * fade;
        this.streetTargetHaloMat.opacity = 0.42 * fade;
        this.streetTargetGroup.visible = true;
      } else if (inStreet && this.streetHoverPt) {
        const hp = this.streetHoverPt;
        const pulse = 1 + Math.sin(this.clock * 4.5) * 0.04;
        this.streetTargetGroup.position.set(hp.x, hp.y, hp.z);
        this.streetTargetGroup.scale.set(pulse, 1, pulse);
        this.streetTargetRingMat.opacity = 0.92;
        this.streetTargetDiscMat.opacity = 0.28;
        this.streetTargetHaloMat.opacity = 0.42;
        this.streetTargetGroup.visible = true;
      } else {
        this.streetTargetGroup.visible = false;
      }
    }

    // Selected tile highlight
    if (visible && this.selectedTile && town) {
      const { u, v } = this.selectedTile;
      const tile = town.get(u, v);
      const y = ((tile ? tile.elev : 0) + 0.04) * Z_SCALE;
      this.selectedTileGroup.position.set(u + 0.5, y, v + 0.5);
      this.selectedTileGroup.visible = true;
    } else {
      this.selectedTileGroup.visible = false;
    }

    // Focused pin highlight
    if (visible && this.focusedPin && town) {
      const fp = this.focusedPin;
      const tile = town.get(fp.u, fp.v);
      const y = ((tile ? tile.elev : 0) + 0.06) * Z_SCALE;
      const pal = PIN_HIGHLIGHT_COLORS[fp.kind] || PIN_HIGHLIGHT_COLORS.request;
      const wave = (Math.sin(this.clock * 4.5) + 1) * 0.5;
      const s = 1.08 + wave * 0.16;
      this.focusedPinFill.material.color.set(pal.fill);
      this.focusedPinEdge.material.color.set(pal.stroke);
      this.focusedPinGroup.position.set(fp.u + 0.5, y, fp.v + 0.5);
      this.focusedPinGroup.scale.set(s, 1, s);
      this.focusedPinGroup.visible = true;
    } else {
      this.focusedPinGroup.visible = false;
    }

    // Choice / expiry pulses
    for (let i = 0; i < this.pulsePool.length; i++) {
      const slot = this.pulsePool[i];
      if (!visible || i >= this.pulses.length || !town) {
        slot.group.visible = false;
        continue;
      }
      const pulse = this.pulses[i];
      const tile = town.get(pulse.u, pulse.v);
      const y = ((tile ? tile.elev : 0) + 0.05) * Z_SCALE;
      const t = pulse.age / pulse.maxAge;
      const fade = Math.max(0, 1 - Math.pow(t, 1.8));
      const pal = PULSE_COLORS[pulse.tone] || PULSE_COLORS.growth;
      const wave = (Math.sin(pulse.age * 6) + 1) * 0.5;
      const s = 1.12 + wave * 0.22;

      slot.fill.material.color.set(pal.fill);
      slot.fill.material.opacity = fade * 0.28;
      slot.edge.material.color.set(pal.stroke);
      slot.edge.material.opacity = fade * 0.92;
      slot.group.position.set(pulse.u + 0.5, y, pulse.v + 0.5);
      slot.group.scale.set(s, 1, s);
      slot.group.visible = true;
    }
  }

  _updateOverlayDOM(agents, town, showOverlays) {
    if (!this.overlayLayer) return;

    const walkers = !this.title && showOverlays && agents?.residentWalkers ? agents.residentWalkers : [];
    const showNameTag = this.zoom >= 1.1 && (this.width >= 840 || this.zoom >= this.getFitZoom() * 1.4);
    const seen = new Set();

    for (let i = 0; i < walkers.length; i++) {
      const w = walkers[i];
      const rec = this.residentScreenPos.get(w.id);
      if (!rec || rec.behind) continue;
      if (!showNameTag) continue;

      seen.add(w.id);
      let entry = this.walkerTagEls.get(w.id);
      if (!entry) {
        const wrap = document.createElement('div');
        wrap.className = 'walker-tag-wrap';
        wrap.dataset.residentId = w.id;
        const tag = document.createElement('span');
        tag.className = 'walker-name-tag';
        wrap.appendChild(tag);
        this.overlayLayer.appendChild(wrap);
        entry = { wrap, tag };
        this.walkerTagEls.set(w.id, entry);
      }

      if (entry.tag.textContent !== w.name) entry.tag.textContent = w.name;
      entry.wrap.style.display = 'flex';
      entry.wrap.style.transform = `translate3d(${rec.px.toFixed(1)}px, ${(rec.hatTopY - 4).toFixed(1)}px, 0) translate(-50%, -100%)`;

      rec.topY = rec.hatTopY - 22;
    }

    for (const [id, entry] of this.walkerTagEls.entries()) {
      if (!seen.has(id)) {
        entry.wrap.style.display = 'none';
      }
    }

    // Floating pulse landmark badges (only for pulses with a label; deduplicated, separated & viewport-clamped)
    let badgeIdx = 0;
    if (showOverlays && town) {
      const vw = this.width || window.innerWidth || 1280;
      const vh = this.height || window.innerHeight || 800;
      const isPhone = vw < 840;
      const maxBadges = isPhone ? 2 : 3;
      const safeTop = isPhone ? 106 : 122;
      const safeBottom = vh - (isPhone ? 156 : 118);

      // Deduplicate by label (keeping newest pulse) and prioritize freshest pulses
      const byLabel = new Map();
      for (let i = this.pulses.length - 1; i >= 0; i--) {
        const pulse = this.pulses[i];
        if (!pulse.label) continue;
        const prev = byLabel.get(pulse.label);
        if (!prev || pulse.age < prev.age) byLabel.set(pulse.label, pulse);
      }
      const candidates = [...byLabel.values()]
        .sort((a, b) => a.age - b.age)
        .slice(0, maxBadges);

      const pinObstacles = typeof this.getPinObstacles === 'function' ? this.getPinObstacles() : [];
      const placed = [];
      for (const pulse of candidates) {
        const tile = town.get(pulse.u, pulse.v);
        const z = (tile ? tile.elev : 0) + 2.6;
        const t = pulse.age / pulse.maxAge;
        const pt = this._projectWorld(pulse.u + 0.5, pulse.v + 0.5, z + t * 0.35);
        if (pt.behind) continue;
        const fade = Math.max(0, 1 - Math.pow(t, 1.8));
        const pal = PULSE_COLORS[pulse.tone] || PULSE_COLORS.growth;

        const halfW = Math.min(isPhone ? 96 : 120, Math.max(46, pulse.label.length * 3.8 + 16));
        const halfH = 14;
        const minX = halfW + 10;
        const maxX = Math.max(minX, vw - halfW - 10);
        const minY = safeTop + halfH;
        const maxY = Math.max(minY, safeBottom - halfH);
        const baseX = Math.max(minX, Math.min(maxX, pt.x));
        const baseY = Math.max(minY, Math.min(maxY, pt.y));

        const overlapScore = (cx, cy) => {
          let score = 0;
          for (const other of placed) {
            const ox = Math.max(0, halfW + other.halfW + 8 - Math.abs(cx - other.x));
            const oy = Math.max(0, halfH + other.halfH + 6 - Math.abs(cy - other.y));
            if (ox > 0 && oy > 0) score += ox * oy + 200;
          }
          for (const pin of pinObstacles) {
            const ox = Math.max(0, halfW + pin.halfW + 4 - Math.abs(cx - pin.x));
            const oy = Math.max(0, halfH + pin.halfH + 4 - Math.abs(cy - pin.y));
            if (ox > 0 && oy > 0) score += ox * oy + 120;
          }
          return score;
        };

        let x = baseX;
        let y = baseY;
        if (overlapScore(x, y) > 0) {
          const yOffsets = [0, -34, 34, -68, 68, -102, 102, -136, 136, -170, 170];
          const xOffsets = isPhone ? [0, -48, 48, -96, 96] : [0, -64, 64, -128, 128];
          let bestX = baseX;
          let bestY = baseY;
          let bestPenalty = Infinity;
          let foundClear = false;
          for (const dx of xOffsets) {
            for (const dy of yOffsets) {
              const cx = Math.max(minX, Math.min(maxX, baseX + dx));
              const cy = Math.max(minY, Math.min(maxY, baseY + dy));
              const ov = overlapScore(cx, cy);
              const dist = Math.hypot(cx - baseX, cy - baseY);
              const penalty = ov * 100 + dist;
              if (penalty < bestPenalty) {
                bestPenalty = penalty;
                bestX = cx;
                bestY = cy;
              }
              if (ov === 0 && dist <= 72) {
                foundClear = true;
                break;
              }
            }
            if (foundClear) break;
          }
          x = bestX;
          y = bestY;
        }
        placed.push({ x, y, halfW, halfH });

        let el = this.pulseBadgeEls[badgeIdx];
        if (!el) {
          el = document.createElement('div');
          el.className = 'pulse-landmark-badge';
          this.overlayLayer.appendChild(el);
          this.pulseBadgeEls.push(el);
        }
        el.textContent = pulse.label;
        el.style.display = 'block';
        el.style.opacity = fade.toFixed(3);
        el.style.background = pal.badgeBg;
        el.style.borderColor = pal.stroke;
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
        badgeIdx++;
      }
    }
    for (let i = badgeIdx; i < this.pulseBadgeEls.length; i++) {
      this.pulseBadgeEls[i].style.display = 'none';
    }
  }
}
