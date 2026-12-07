import { LitElement, html, css, unsafeCSS, PropertyValues } from 'lit';
import { customElement, property, query } from 'lit/decorators.js';
import maplibregl from 'maplibre-gl';
import maplibreCss from 'maplibre-gl/dist/maplibre-gl.css?inline';
import { MapboxOverlay } from '@deck.gl/mapbox';
import { LineLayer, ScatterplotLayer } from '@deck.gl/layers';
import { SimpleMeshLayer } from '@deck.gl/mesh-layers';
import { LightingEffect, DirectionalLight, AmbientLight } from '@deck.gl/core';
import { SphereGeometry } from '@luma.gl/engine';
import {
  azimuthAltitudeToEnu,
  calculateMoonAndSunState,
  computeCameraAdjustedMoonAppearance,
  computeCameraGeometryEnu,
  computeClearMoonRadiusMeters,
  computeEffectiveMoonDistanceMeters,
  computeMoonFramingCamera,
  computeScaleForZoom,
  MoonAndSunState,
  Vec3,
} from './lunar';
import {
  analyzeMoonVisibility,
  BuildingPrismLngLat,
  computeLocalObstaclesSignature,
  createCameraOcclusionChecker,
  findClosestBuilding,
  getMetersPerDegLng,
  getStreetHalfWidthMeters,
  localMetersToLngLat,
  StreetCorridorLngLat,
} from './visibility';
import type {
  VisibilityWorkerRequest,
  VisibilityWorkerResponse,
} from './visibility.worker';
import {
  computeNextLiveRefreshDelayMs,
  DEFAULT_LIVE_REFRESH_INTERVAL_MS,
  hasTimeOverride,
  shouldAutoReframeOnLiveTick,
  shouldRecomputeVisibility,
  shouldRefreshOnResume,
} from './live-scheduler';

export const DEFAULT_LATITUDE = 37.42182;
export const DEFAULT_LONGITUDE = -122.08444;

const MOON_TEXTURE_URL =
  'https://raw.githubusercontent.com/mrdoob/three.js/master/examples/textures/planets/moon_1024.jpg';
const METERS_PER_DEGREE_LAT = 111320;

export interface LunarMapStatus {
  latitude: number;
  longitude: number;
  altitudeDeg: number;
  azimuthDeg: number;
  illuminationPct: number;
  isBelowHorizon: boolean;
  isObstructed: boolean;
  firstHitDistanceMeters: number | null;
  unobstructedCellCount: number;
  statusText: string;
  effectiveDate: Date;
  lastComputedLabel: string;
  ready: boolean;
}

export function formatLunarStatusText(params: {
  isBelowHorizon: boolean;
  isObstructed: boolean;
  unobstructedCellCount: number;
}): string {
  if (params.isBelowHorizon) {
    return 'Moon is below horizon';
  }
  if (params.isObstructed) {
    return params.unobstructedCellCount > 0
      ? 'Blocked by building — clear area highlighted'
      : 'Blocked by building (no nearby clear area)';
  }
  return 'Moon is above horizon (clear view)';
}

export function resolveDateInput(value: Date | string | number | null | undefined): Date {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return new Date();
}

export function computeIlluminationPct(state: MoonAndSunState): number {
  const vObs = azimuthAltitudeToEnu(state.azimuthDeg, state.altitudeDeg, 1);
  const sunDir: Vec3 = [
    -state.sunLightDirection[0],
    -state.sunLightDirection[1],
    -state.sunLightDirection[2],
  ];
  const dotObsSun = vObs[0] * sunDir[0] + vObs[1] * sunDir[1] + vObs[2] * sunDir[2];
  return Math.round(Math.max(0, Math.min(1, (1 - dotObsSun) * 0.5)) * 100);
}

// Stable module-level accessors so deck.gl never invalidates attribute buffers unnecessarily
const getLineSource = (d: { sourcePosition: [number, number, number] }) => d.sourcePosition;
const getLineTarget = (d: { targetPosition: [number, number, number] }) => d.targetPosition;
const getPointPosition = (d: { position: [number, number, number] }) => d.position;
const getMoonTransformMatrix = (d: { transformMatrix: number[] }) => d.transformMatrix;

// Stable module-level color tuples so deck.gl shallow prop checks never trigger redundant buffer uploads
const LINE_COLOR_OBSTRUCTED: [number, number, number, number] = [249, 115, 22, 220];
const LINE_COLOR_CLEAR: [number, number, number, number] = [253, 224, 71, 200];
const HALO_FILL_COLOR: [number, number, number, number] = [210, 228, 255, 28];
const HALO_LINE_COLOR: [number, number, number, number] = [226, 238, 255, 90];
const MOON_TINT_COLOR: [number, number, number] = [255, 255, 255];
const ORIGIN_FILL_COLOR: [number, number, number, number] = [56, 189, 248, 255];
const ORIGIN_LINE_COLOR: [number, number, number, number] = [255, 255, 255, 235];
const HIT_FILL_COLOR: [number, number, number, number] = [239, 68, 68, 255];
const HIT_LINE_COLOR: [number, number, number, number] = [255, 255, 255, 220];

// Subtle earthshine ambient + crisp diffuse lighting for clear lunar phase & surface legibility
const MOON_MATERIAL = {
  ambient: 0.24,
  diffuse: 0.96,
  shininess: 0,
  specularColor: [0, 0, 0] as [number, number, number],
};

const MARKER_PARAMETERS = {
  depthCompare: 'always' as const,
  depthWriteEnabled: false,
};

// Above-horizon moon draws only its outward front hemisphere above any foreground building occlusion
const MOON_ABOVE_HORIZON_PARAMETERS = {
  depthCompare: 'always' as const,
  depthWriteEnabled: false,
  cullMode: 'back' as const,
  frontFace: 'ccw' as const,
};

const MOON_BELOW_HORIZON_PARAMETERS = {
  depthCompare: 'less-equal' as const,
  depthWriteEnabled: true,
  cullMode: 'back' as const,
  frontFace: 'ccw' as const,
};

/**
 * Generates a lightweight procedural lunar surface texture centered on the near side (u = 0.5)
 * so the moon displays crisp maria and craters immediately on frame 1 even before remote image load.
 */
function createFallbackMoonTexture(): HTMLCanvasElement | undefined {
  if (typeof document === 'undefined') return undefined;
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;

  ctx.fillStyle = '#c8cbd0';
  ctx.fillRect(0, 0, width, height);

  const grad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.48,
    12,
    width * 0.5,
    height * 0.5,
    width * 0.48
  );
  grad.addColorStop(0, 'rgba(242, 244, 248, 0.35)');
  grad.addColorStop(0.7, 'rgba(180, 184, 190, 0.15)');
  grad.addColorStop(1, 'rgba(140, 145, 152, 0.3)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const maria: Array<[number, number, number, number, number, number]> = [
    [0.44, 0.4, 0.065, 0.095, -0.2, 0.45],
    [0.37, 0.5, 0.06, 0.13, 0.15, 0.38],
    [0.54, 0.42, 0.048, 0.072, 0.1, 0.42],
    [0.58, 0.53, 0.052, 0.075, -0.25, 0.46],
    [0.64, 0.45, 0.025, 0.045, 0, 0.48],
    [0.46, 0.62, 0.048, 0.065, 0.2, 0.34],
    [0.59, 0.64, 0.035, 0.055, -0.1, 0.36],
  ];

  for (const [u, v, rx, ry, rot, alpha] of maria) {
    ctx.save();
    ctx.translate(u * width, v * height);
    ctx.rotate(rot);
    const mGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, Math.max(rx * width, ry * height));
    mGrad.addColorStop(0, `rgba(74, 80, 90, ${alpha})`);
    mGrad.addColorStop(0.75, `rgba(92, 98, 108, ${alpha * 0.7})`);
    mGrad.addColorStop(1, 'rgba(120, 126, 136, 0)');
    ctx.fillStyle = mGrad;
    ctx.scale(1, (ry * height) / Math.max(1, rx * width));
    ctx.beginPath();
    ctx.arc(0, 0, rx * width, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 160; i++) {
    const cx = rand() * width;
    const cy = (0.12 + rand() * 0.76) * height;
    const r = 1.2 + Math.pow(rand(), 2.2) * 9;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(95, 100, 108, ${0.14 + rand() * 0.18})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(240, 243, 248, ${0.16 + rand() * 0.2})`;
    ctx.lineWidth = Math.max(0.6, r * 0.16);
    ctx.stroke();
  }

  const tychoX = width * 0.49;
  const tychoY = height * 0.74;
  const tychoGrad = ctx.createRadialGradient(tychoX, tychoY, 1, tychoX, tychoY, 26);
  tychoGrad.addColorStop(0, 'rgba(252, 253, 255, 0.75)');
  tychoGrad.addColorStop(0.25, 'rgba(236, 240, 246, 0.3)');
  tychoGrad.addColorStop(1, 'rgba(220, 224, 232, 0)');
  ctx.fillStyle = tychoGrad;
  ctx.beginPath();
  ctx.arc(tychoX, tychoY, 26, 0, Math.PI * 2);
  ctx.fill();

  return canvas;
}

@customElement('lunar-map')
export class LunarMap extends LitElement {
  static styles = [
    unsafeCSS(maplibreCss),
    css`
      :host {
        display: block;
        position: relative;
        width: 100%;
        height: 100%;
        min-height: 160px;
        overflow: hidden;
        background: #07090e;
      }
      #map {
        width: 100%;
        height: 100%;
      }
      .maplibregl-ctrl-attrib {
        background: rgba(7, 9, 14, 0.72) !important;
        color: #94a3b8 !important;
        font-size: 10px !important;
      }
      .maplibregl-ctrl-attrib a {
        color: #cbd5e1 !important;
      }
    `,
  ];

  // Public reactive parameters
  @property({ type: Number }) latitude = DEFAULT_LATITUDE;
  @property({ type: Number }) longitude = DEFAULT_LONGITUDE;
  @property({ attribute: false }) date: Date | string | number | null = null;
  @property({ type: Number, attribute: 'auto-refresh-interval-ms' })
  autoRefreshIntervalMs = DEFAULT_LIVE_REFRESH_INTERVAL_MS;
  @property({ type: Number, attribute: 'base-zoom' }) baseZoom = 17.5;
  @property({ type: Number, attribute: 'controls-safe-left-px' }) controlsSafeLeftPx = 0;
  @property({ type: Number, attribute: 'controls-safe-top-px' }) controlsSafeTopPx = 0;
  /**
   * When false (e.g. during smooth sky timelapse playback), camera adjustments jump cleanly
   * per frame instead of launching overlapping 650ms easeTo transitions, and visibility checks
   * throttle cleanly without stalling.
   */
  @property({ type: Boolean, attribute: 'smooth-playback' }) smoothPlayback = false;
  /** Optional callback invoked whenever astronomical or building-obstruction status updates. */
  @property({ attribute: false }) onStatusChange?: (status: LunarMapStatus) => void;

  @query('#map') private mapContainer!: HTMLDivElement;

  private map?: maplibregl.Map;
  private deckOverlay?: MapboxOverlay;
  private liveRefreshTimer?: number;
  private lastLiveUpdateMs = 0;
  private intersectionObserver?: IntersectionObserver;
  private isElementVisible = true;
  private lastAutoFramedMoon?: { altitudeDeg: number; azimuthDeg: number };
  private lastVisibilityAngle?: { altitudeDeg: number; azimuthDeg: number };
  private lastVisibilityObstaclesSig = '';
  private moonMesh = new SphereGeometry({ nlat: 40, nlong: 40, radius: 1 });
  private fallbackMoonTexture?: HTMLCanvasElement;
  private moonTextureImage?: HTMLImageElement;

  private visibilityWorker?: Worker;
  private latestJobId = 0;

  // Cached astronomical, lighting, layout & layer data for low-end device efficiency
  private cachedAstroState?: MoonAndSunState;
  private cachedLightingEffect?: LightingEffect;
  private cachedLightingKey = '';
  private cachedGroundElevation = 0;
  private cachedElevationLocationKey = '';
  private lastCameraRenderKey = '';
  private cameraRafId?: number;
  private resizeObserver?: ResizeObserver;
  private cachedViewportWidth = 0;
  private cachedViewportHeight = 0;
  private cachedObstacles: {
    buildings: BuildingPrismLngLat[];
    streets: StreetCorridorLngLat[];
  } = { buildings: [], streets: [] };

  private cachedOriginKey = '';
  private cachedOriginData: Array<{ position: [number, number, number] }> = [];
  private cachedLineKey = '';
  private cachedLineData: Array<{
    sourcePosition: [number, number, number];
    targetPosition: [number, number, number];
  }> = [];
  private cachedHaloKey = '';
  private cachedHaloData: Array<{ position: [number, number, number] }> = [];
  private cachedSphereKey = '';
  private cachedSphereData: Array<{
    position: [number, number, number];
    transformMatrix: number[];
  }> = [];
  private cachedHitKey = '';
  private cachedHitData: Array<{ position: [number, number, number] }> = [];
  private lastClosestBuildingKey = '';

  private lastVisibilityKey = '';
  private lastVisibilityDispatchMs = 0;
  private firstHitDistanceMeters: number | null = null;
  private isObstructed = false;
  private unobstructedCellCount = 0;
  private visibilityTimer?: number;
  private userHasMovedCamera = false;
  private lastAutoFramedBuildingsKey = '';
  private mapReady = false;
  private lastEmittedStatusKey = '';
  private latestStatus?: LunarMapStatus;

  /** Returns the most recently computed lunar & obstruction status snapshot. */
  public getStatus(): LunarMapStatus | undefined {
    return this.latestStatus;
  }

  /** Re-centers and re-frames the oblique 3D camera so both spot and moon are clearly visible. */
  public reframe(animate = true): void {
    if (!this.cachedAstroState) return;
    this.userHasMovedCamera = false;
    this.lastAutoFramedBuildingsKey = '';
    this.frameCameraForMoon(this.cachedAstroState, animate);
  }

  /** Forces MapLibre to measure its container immediately (useful after programmatic resize). */
  public resize(): void {
    this.refreshLayoutMetrics();
    this.map?.resize();
    if (!this.userHasMovedCamera && this.cachedAstroState) {
      this.frameCameraForMoon(this.cachedAstroState, false);
    }
    this.scheduleCameraVisualUpdate();
  }

  firstUpdated(): void {
    this.refreshLayoutMetrics();
    this.initResizeObserver();
    this.initVisibilityObservers();
    this.fallbackMoonTexture = createFallbackMoonTexture();
    this.preloadMoonTexture();
    this.initVisibilityWorker();
    this.initMap();
    this.updateMoonPosition(true, false);
    this.configureAutoRefresh();
  }

  updated(changedProperties: PropertyValues<this>): void {
    if (!this.map) return;

    const locationChanged =
      changedProperties.has('latitude') || changedProperties.has('longitude');
    const dateChanged = changedProperties.has('date');
    const layoutChanged =
      changedProperties.has('baseZoom') ||
      changedProperties.has('controlsSafeLeftPx') ||
      changedProperties.has('controlsSafeTopPx');

    if (changedProperties.has('autoRefreshIntervalMs') || dateChanged) {
      this.configureAutoRefresh();
    }

    if (locationChanged) {
      this.cachedElevationLocationKey = '';
      this.cachedObstacles = { buildings: [], streets: [] };
      this.lastVisibilityKey = '';
      this.lastVisibilityAngle = undefined;
      this.lastVisibilityObstaclesSig = '';
      this.lastClosestBuildingKey = '';
      this.lastAutoFramedBuildingsKey = '';
      this.updateMoonPosition(true, true);
      return;
    }

    if (dateChanged) {
      if (this.smoothPlayback) {
        // Smooth timelapse playback: keep camera gliding frame-by-frame without easeTo jitter
        this.updateMoonPosition(false, false, true);
        this.scheduleThrottledPlaybackVisibility();
      } else {
        this.updateMoonPosition(true, true);
      }
      return;
    }

    if (layoutChanged) {
      if (!this.userHasMovedCamera && this.cachedAstroState) {
        this.frameCameraForMoon(this.cachedAstroState, !this.smoothPlayback);
      }
      this.renderDeckLayers();
    }

    if (changedProperties.has('onStatusChange') && this.latestStatus) {
      this.onStatusChange?.(this.latestStatus);
    }
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.clearLiveRefreshTimer();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleDocumentVisibilityChange);
    }
    if (this.intersectionObserver) {
      this.intersectionObserver.disconnect();
      this.intersectionObserver = undefined;
    }
    if (this.visibilityTimer !== undefined) {
      clearTimeout(this.visibilityTimer);
      this.visibilityTimer = undefined;
    }
    if (this.cameraRafId !== undefined) {
      cancelAnimationFrame(this.cameraRafId);
      this.cameraRafId = undefined;
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = undefined;
    }
    if (this.visibilityWorker) {
      this.visibilityWorker.terminate();
      this.visibilityWorker = undefined;
    }
    if (this.deckOverlay) {
      this.deckOverlay.finalize();
      this.deckOverlay = undefined;
    }
    if (this.map) {
      this.map.remove();
      this.map = undefined;
    }
  }

  private isLiveTrackingActive(): boolean {
    return !hasTimeOverride(this.date) && this.autoRefreshIntervalMs > 0;
  }

  private isDocumentAndViewportVisible(): boolean {
    const docVisible = typeof document === 'undefined' || document.visibilityState !== 'hidden';
    return docVisible && this.isElementVisible;
  }

  private clearLiveRefreshTimer(): void {
    if (this.liveRefreshTimer !== undefined) {
      clearTimeout(this.liveRefreshTimer);
      this.liveRefreshTimer = undefined;
    }
  }

  private initVisibilityObservers(): void {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleDocumentVisibilityChange);
    }
    if (typeof IntersectionObserver !== 'undefined') {
      this.intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          const visible = entry ? entry.isIntersecting : true;
          if (visible !== this.isElementVisible) {
            this.isElementVisible = visible;
            this.handleVisibilityResumeOrPause();
          }
        },
        { threshold: 0 }
      );
      this.intersectionObserver.observe(this);
    }
  }

  private handleDocumentVisibilityChange = (): void => {
    this.handleVisibilityResumeOrPause();
  };

  private handleVisibilityResumeOrPause(): void {
    if (!this.isLiveTrackingActive()) {
      this.clearLiveRefreshTimer();
      return;
    }

    if (!this.isDocumentAndViewportVisible()) {
      this.clearLiveRefreshTimer();
      return;
    }

    const nowMs = Date.now();
    if (
      shouldRefreshOnResume({
        lastUpdateMs: this.lastLiveUpdateMs,
        nowMs,
        baseIntervalMs: this.autoRefreshIntervalMs,
        altitudeDeg: this.cachedAstroState?.altitudeDeg,
      })
    ) {
      this.runLiveTick();
    } else {
      this.configureAutoRefresh();
    }
  }

  private configureAutoRefresh(): void {
    this.clearLiveRefreshTimer();
    if (!this.isLiveTrackingActive() || !this.isDocumentAndViewportVisible()) {
      return;
    }

    const delayMs = computeNextLiveRefreshDelayMs({
      baseIntervalMs: this.autoRefreshIntervalMs,
      altitudeDeg: this.cachedAstroState?.altitudeDeg,
      nowMs: Date.now(),
    });
    if (delayMs === null) return;

    this.liveRefreshTimer = window.setTimeout(() => {
      this.liveRefreshTimer = undefined;
      this.runLiveTick();
    }, delayMs);
  }

  /**
   * Efficient real-time tick executed only when no time override is active and the card
   * is visible on screen. Reuses cached elevation & map obstacles, skips redundant worker
   * raycasts below the angular deadband / below horizon, and only gently re-frames an
   * untouched camera when the Moon crosses the horizon or drifts >= 3°.
   */
  private runLiveTick(): void {
    if (!this.isLiveTrackingActive() || !this.isDocumentAndViewportVisible()) {
      return;
    }
    if (!this.deckOverlay) {
      this.configureAutoRefresh();
      return;
    }

    const effectiveDate = this.getEffectiveDate();
    const zoom = this.map ? this.map.getZoom() : this.baseZoom;
    const prevState = this.cachedAstroState;

    const state = calculateMoonAndSunState({
      date: effectiveDate,
      lat: this.latitude,
      lng: this.longitude,
      zoom,
      groundElevation: this.cachedGroundElevation,
    });

    this.cachedAstroState = state;
    this.lastLiveUpdateMs = effectiveDate.getTime();

    if (
      !this.userHasMovedCamera &&
      this.lastAutoFramedMoon &&
      shouldAutoReframeOnLiveTick({
        lastFramedAltDeg: this.lastAutoFramedMoon.altitudeDeg,
        lastFramedAziDeg: this.lastAutoFramedMoon.azimuthDeg,
        currentAltDeg: state.altitudeDeg,
        currentAziDeg: state.azimuthDeg,
      })
    ) {
      this.frameCameraForMoon(
        state,
        true,
        this.cachedObstacles.buildings.length > 0 ? this.cachedObstacles.buildings : undefined
      );
    }

    const stayedBelowHorizon =
      prevState !== undefined && prevState.altitudeDeg <= 0 && state.altitudeDeg <= 0;

    if (!stayedBelowHorizon) {
      this.updateVisibilityHighlight(state.altitudeDeg, state.azimuthDeg, false, true);
    }

    this.emitStatus(effectiveDate);
    this.renderDeckLayers();
    this.configureAutoRefresh();
  }

  private initResizeObserver(): void {
    if (typeof ResizeObserver === 'undefined' || !this.mapContainer) return;
    this.resizeObserver = new ResizeObserver(() => {
      const prevW = this.cachedViewportWidth;
      const prevH = this.cachedViewportHeight;
      this.refreshLayoutMetrics();
      if (
        this.map &&
        (this.cachedViewportWidth !== prevW || this.cachedViewportHeight !== prevH)
      ) {
        this.map.resize();
        if (!this.userHasMovedCamera && this.cachedAstroState) {
          this.frameCameraForMoon(this.cachedAstroState, false, this.cachedObstacles.buildings);
        }
        this.scheduleCameraVisualUpdate();
      }
    });
    this.resizeObserver.observe(this.mapContainer);
  }

  private refreshLayoutMetrics(): void {
    if (!this.mapContainer) return;
    const w = this.mapContainer.clientWidth;
    const h = this.mapContainer.clientHeight;
    if (w > 0 && h > 0) {
      this.cachedViewportWidth = w;
      this.cachedViewportHeight = h;
    }
  }

  private getEffectiveDate(): Date {
    return resolveDateInput(this.date);
  }

  private getViewportMetrics(): { width: number; height: number; fovDeg: number } {
    const width =
      this.cachedViewportWidth || this.mapContainer?.clientWidth || window.innerWidth || 1024;
    const height =
      this.cachedViewportHeight || this.mapContainer?.clientHeight || window.innerHeight || 768;
    const rawFov = (this.map as { transform?: { fov?: number } } | undefined)?.transform?.fov;
    const fovDeg = typeof rawFov === 'number' && rawFov > 10 && rawFov < 120 ? rawFov : 36.87;
    return { width, height, fovDeg };
  }

  private getControlsSafeBounds(): { leftPx: number; topPx: number } {
    return {
      leftPx: Math.max(0, this.controlsSafeLeftPx || 0),
      topPx: Math.max(0, this.controlsSafeTopPx || 0),
    };
  }

  private preloadMoonTexture(): void {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      this.moonTextureImage = img;
      this.fallbackMoonTexture = undefined;
      this.renderDeckLayers();
    };
    img.src = MOON_TEXTURE_URL;
  }

  private initVisibilityWorker(): void {
    try {
      this.visibilityWorker = new Worker(
        new URL('./visibility.worker.ts', import.meta.url),
        { type: 'module' }
      );
      this.visibilityWorker.onmessage = (event: MessageEvent<VisibilityWorkerResponse>) => {
        const { jobId, analysis, closestBuilding } = event.data;
        if (jobId !== this.latestJobId) return;
        this.applyVisibilityResult(analysis, closestBuilding);
      };
    } catch {
      this.visibilityWorker = undefined;
    }
  }

  private emitStatus(effectiveDate: Date): void {
    if (!this.cachedAstroState) return;
    const state = this.cachedAstroState;
    const isBelowHorizon = state.altitudeDeg < 0;
    const illuminationPct = computeIlluminationPct(state);
    const statusText = formatLunarStatusText({
      isBelowHorizon,
      isObstructed: this.isObstructed,
      unobstructedCellCount: this.unobstructedCellCount,
    });
    const lastComputedLabel = effectiveDate.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    const statusKey = `${this.latitude.toFixed(5)}:${this.longitude.toFixed(5)}:${state.altitudeDeg.toFixed(2)}:${state.azimuthDeg.toFixed(2)}:${illuminationPct}:${this.isObstructed}:${this.unobstructedCellCount}:${this.firstHitDistanceMeters?.toFixed(1) ?? 'null'}:${lastComputedLabel}:${this.mapReady}`;
    if (statusKey === this.lastEmittedStatusKey) return;
    this.lastEmittedStatusKey = statusKey;

    const status: LunarMapStatus = {
      latitude: this.latitude,
      longitude: this.longitude,
      altitudeDeg: state.altitudeDeg,
      azimuthDeg: state.azimuthDeg,
      illuminationPct,
      isBelowHorizon,
      isObstructed: this.isObstructed,
      firstHitDistanceMeters: this.firstHitDistanceMeters,
      unobstructedCellCount: this.unobstructedCellCount,
      statusText,
      effectiveDate,
      lastComputedLabel,
      ready: this.mapReady,
    };
    this.latestStatus = status;

    this.onStatusChange?.(status);
    this.dispatchEvent(
      new CustomEvent<LunarMapStatus>('lunar-status-change', {
        detail: status,
        bubbles: true,
        composed: true,
      })
    );
  }

  private applyVisibilityResult(
    analysis: VisibilityWorkerResponse['analysis'],
    closestBuilding: VisibilityWorkerResponse['closestBuilding']
  ): void {
    if (!this.map) return;

    const obstructedChanged =
      this.isObstructed !== analysis.isObserverObstructed ||
      this.firstHitDistanceMeters !== analysis.firstHitDistanceMeters;

    this.isObstructed = analysis.isObserverObstructed;
    this.unobstructedCellCount = analysis.unobstructedCellCount;
    this.firstHitDistanceMeters = analysis.firstHitDistanceMeters;

    const areaSource = this.map.getSource('unobstructed-area-source') as
      | maplibregl.GeoJSONSource
      | undefined;
    if (areaSource) {
      areaSource.setData({
        type: 'FeatureCollection',
        features: analysis.highlightFeatures as GeoJSON.Feature[],
      });
    }

    const closestSource = this.map.getSource('closest-building-source') as
      | maplibregl.GeoJSONSource
      | undefined;
    if (closestSource) {
      const firstPt = closestBuilding?.feature.geometry.coordinates[0]?.[0];
      const closestKey = closestBuilding
        ? `${closestBuilding.distanceMeters.toFixed(2)}:${closestBuilding.feature.properties.height}:${firstPt?.[0]?.toFixed(6) ?? ''}:${firstPt?.[1]?.toFixed(6) ?? ''}`
        : 'none';
      if (closestKey !== this.lastClosestBuildingKey) {
        this.lastClosestBuildingKey = closestKey;
        closestSource.setData({
          type: 'FeatureCollection',
          features: closestBuilding ? [closestBuilding.feature as GeoJSON.Feature] : [],
        });
      }
    }

    this.emitStatus(this.getEffectiveDate());

    if (obstructedChanged) {
      this.renderDeckLayers();
    }
  }

  private initMap(): void {
    const initialState = calculateMoonAndSunState({
      date: this.getEffectiveDate(),
      lat: this.latitude,
      lng: this.longitude,
      zoom: this.baseZoom,
      groundElevation: 0,
    });
    const { width, height, fovDeg } = this.getViewportMetrics();
    const { leftPx, topPx } = this.getControlsSafeBounds();
    const initialFraming = computeMoonFramingCamera({
      observerLat: this.latitude,
      observerLng: this.longitude,
      altitudeDeg: initialState.altitudeDeg,
      azimuthDeg: initialState.azimuthDeg,
      viewportWidth: width,
      viewportHeight: height,
      baseZoom: this.baseZoom,
      fovDeg,
      controlsSafeLeftPx: leftPx,
      controlsSafeTopPx: topPx,
    });

    this.lastAutoFramedMoon = {
      altitudeDeg: initialState.altitudeDeg,
      azimuthDeg: initialState.azimuthDeg,
    };

    this.map = new maplibregl.Map({
      container: this.mapContainer,
      style: 'https://tiles.openfreemap.org/styles/dark',
      center: [initialFraming.centerLng, initialFraming.centerLat],
      zoom: initialFraming.zoom,
      pitch: initialFraming.pitch,
      maxPitch: 85,
      bearing: initialFraming.bearing,
      fadeDuration: 0,
      canvasContextAttributes: {
        antialias: true,
        powerPreference: 'high-performance',
      },
    });

    this.map.on('style.load', () => {
      if (!this.map) return;
      this.mapReady = true;

      this.map.addSource('terrainSource', {
        type: 'raster-dem',
        tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
        encoding: 'terrarium',
        tileSize: 256,
        maxzoom: 15,
      });
      this.map.setTerrain({ source: 'terrainSource', exaggeration: 1 });

      this.map.setLight({
        anchor: 'viewport',
        color: '#e2e8f0',
        intensity: 0.6,
        position: [1.5, 180, 45],
      });

      this.map.addSource('unobstructed-area-source', {
        type: 'geojson',
        tolerance: 0.15,
        data: {
          type: 'FeatureCollection',
          features: [],
        },
      });

      const styleLayers = this.map.getStyle().layers;
      const beforeGroundContentId =
        styleLayers.find((l) => l.id === 'building')?.id ??
        styleLayers.find((l) => l.id === 'highway_path')?.id ??
        styleLayers.find((l) => l.id === 'highway_minor')?.id;

      this.map.addLayer(
        {
          id: 'unobstructed-area-fill',
          type: 'fill',
          source: 'unobstructed-area-source',
          paint: {
            'fill-color': '#10b981',
            'fill-opacity': 0.34,
            'fill-antialias': true,
          },
        },
        beforeGroundContentId
      );

      this.map.addLayer(
        {
          id: 'unobstructed-area-outline',
          type: 'line',
          source: 'unobstructed-area-source',
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': '#34d399',
            'line-opacity': 0.55,
            'line-width': 1.25,
          },
        },
        beforeGroundContentId
      );

      if (this.map.getLayer('building')) {
        this.map.setLayerZoomRange('building', 12, 14);
      }

      const beforeLayerId =
        styleLayers.find((l) => l.id === 'highway_name_other')?.id ??
        styleLayers.find((l) => l.type === 'symbol' && l.id !== 'water_name')?.id;

      this.map.addLayer(
        {
          id: '3d-buildings',
          source: 'openmaptiles',
          'source-layer': 'building',
          type: 'fill-extrusion',
          minzoom: 14,
          filter: ['!', ['has', 'hide_3d']],
          paint: {
            'fill-extrusion-color': [
              'interpolate',
              ['linear'],
              ['coalesce', ['get', 'render_height'], ['get', 'height'], 10],
              0,
              '#1e293b',
              40,
              '#334155',
              120,
              '#475569',
            ],
            'fill-extrusion-height': ['coalesce', ['get', 'render_height'], ['get', 'height'], 10],
            'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], ['get', 'min_height'], 0],
            'fill-extrusion-opacity': 1,
            'fill-extrusion-vertical-gradient': true,
          },
        },
        beforeLayerId
      );

      this.map.addSource('closest-building-source', {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: [],
        },
      });

      this.map.addLayer(
        {
          id: 'closest-building-outline',
          type: 'line',
          source: 'closest-building-source',
          paint: {
            'line-color': '#7dd3fc',
            'line-width': 2.5,
          },
        },
        '3d-buildings'
      );

      this.map.addLayer(
        {
          id: 'closest-building-3d',
          type: 'fill-extrusion',
          source: 'closest-building-source',
          paint: {
            'fill-extrusion-color': '#38bdf8',
            'fill-extrusion-height': ['+', ['get', 'height'], 0.25],
            'fill-extrusion-base': ['get', 'min_height'],
            'fill-extrusion-opacity': 1,
            'fill-extrusion-vertical-gradient': true,
          },
        },
        beforeLayerId
      );

      if (!this.userHasMovedCamera && this.cachedAstroState) {
        this.frameCameraForMoon(this.cachedAstroState, false);
      }
      this.updateMoonPosition(true, false);
    });

    this.map.on('dragstart', () => {
      this.userHasMovedCamera = true;
    });
    this.map.on('wheel', () => {
      this.userHasMovedCamera = true;
    });
    this.map.on('touchstart', () => {
      this.userHasMovedCamera = true;
    });

    this.map.on('move', () => {
      this.scheduleCameraVisualUpdate();
    });

    this.map.on('resize', () => {
      this.refreshLayoutMetrics();
      if (!this.userHasMovedCamera && this.cachedAstroState) {
        this.frameCameraForMoon(this.cachedAstroState, false, this.cachedObstacles.buildings);
      }
      this.scheduleCameraVisualUpdate();
    });

    this.map.on('moveend', () => {
      this.sampleGroundElevationIfChanged();
      if (!this.smoothPlayback) {
        this.scheduleVisibilityCheck(false);
      }
    });

    this.map.on('sourcedata', (e) => {
      if (e.sourceId === 'openmaptiles' && e.isSourceLoaded) {
        if (!this.map?.isMoving() && !this.smoothPlayback) {
          this.scheduleVisibilityCheck(false);
        }
      } else if (e.sourceId === 'terrainSource' && e.isSourceLoaded) {
        if (this.sampleGroundElevationIfChanged()) {
          this.renderDeckLayers();
        }
      }
    });

    this.map.once('idle', () => {
      this.sampleGroundElevationIfChanged();
      this.updateMoonPosition(true, false);
    });

    this.deckOverlay = new MapboxOverlay({
      interleaved: true,
      layers: [],
    });

    this.map.addControl(this.deckOverlay as any);
  }

  private frameCameraForMoon(
    state: MoonAndSunState,
    animate: boolean,
    buildingsOverride?: BuildingPrismLngLat[]
  ): void {
    if (!this.map) return;
    const { width, height, fovDeg } = this.getViewportMetrics();
    const { leftPx, topPx } = this.getControlsSafeBounds();
    const buildings = buildingsOverride ?? this.extractMapObstacles().buildings;
    const isCameraOccluded =
      buildings.length > 0
        ? createCameraOcclusionChecker({
            observerLat: this.latitude,
            observerLng: this.longitude,
            buildings,
          })
        : undefined;

    const framing = computeMoonFramingCamera({
      observerLat: this.latitude,
      observerLng: this.longitude,
      altitudeDeg: state.altitudeDeg,
      azimuthDeg: state.azimuthDeg,
      viewportWidth: width,
      viewportHeight: height,
      baseZoom: this.baseZoom,
      fovDeg,
      controlsSafeLeftPx: leftPx,
      controlsSafeTopPx: topPx,
      isCameraOccluded,
    });

    const cameraOptions = {
      center: [framing.centerLng, framing.centerLat] as [number, number],
      zoom: framing.zoom,
      pitch: framing.pitch,
      bearing: framing.bearing,
    };

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    this.lastAutoFramedMoon = {
      altitudeDeg: state.altitudeDeg,
      azimuthDeg: state.azimuthDeg,
    };

    if (animate && !prefersReducedMotion) {
      this.map.easeTo({ ...cameraOptions, duration: 650, essential: true });
    } else {
      this.map.jumpTo(cameraOptions);
    }
  }

  private scheduleCameraVisualUpdate(): void {
    if (this.cameraRafId !== undefined) return;
    this.cameraRafId = requestAnimationFrame(() => {
      this.cameraRafId = undefined;
      if (!this.map || !this.cachedAstroState) return;
      const center = this.map.getCenter();
      const { width, height } = this.getViewportMetrics();
      const camKey = `${center.lng.toFixed(5)}:${center.lat.toFixed(5)}:${this.map.getZoom().toFixed(2)}:${this.map.getPitch().toFixed(1)}:${this.map.getBearing().toFixed(1)}:${width}x${height}`;
      if (camKey === this.lastCameraRenderKey) return;
      this.lastCameraRenderKey = camKey;
      this.renderDeckLayers();
    });
  }

  private scheduleVisibilityCheck(force: boolean): void {
    if (this.visibilityTimer !== undefined) {
      clearTimeout(this.visibilityTimer);
    }
    this.visibilityTimer = window.setTimeout(() => {
      this.visibilityTimer = undefined;
      if (this.cachedAstroState) {
        this.updateVisibilityHighlight(
          this.cachedAstroState.altitudeDeg,
          this.cachedAstroState.azimuthDeg,
          force
        );
      }
    }, 140);
  }

  /**
   * Throttled visibility update during continuous sky timelapse playback so building shadow
   * highlights glide smoothly (~5–6 Hz) without saturating the visibility worker.
   */
  private scheduleThrottledPlaybackVisibility(): void {
    const now = performance.now();
    if (now - this.lastVisibilityDispatchMs >= 180) {
      this.lastVisibilityDispatchMs = now;
      if (this.cachedAstroState) {
        this.updateVisibilityHighlight(
          this.cachedAstroState.altitudeDeg,
          this.cachedAstroState.azimuthDeg,
          false,
          true
        );
      }
    }
  }

  private sampleGroundElevationIfChanged(): boolean {
    if (!this.map) return false;
    const locKey = `${this.latitude.toFixed(6)}:${this.longitude.toFixed(6)}`;
    const queried = this.map.queryTerrainElevation([this.longitude, this.latitude]);
    if (queried === null || queried === undefined || Number.isNaN(queried)) {
      return false;
    }

    if (
      locKey === this.cachedElevationLocationKey &&
      Math.abs(queried - this.cachedGroundElevation) < 0.5
    ) {
      return false;
    }

    this.cachedElevationLocationKey = locKey;
    this.cachedGroundElevation = queried;
    return true;
  }

  private extractMapObstacles(): {
    buildings: BuildingPrismLngLat[];
    streets: StreetCorridorLngLat[];
  } {
    if (!this.map || !this.map.getSource('openmaptiles')) {
      return { buildings: [], streets: [] };
    }

    const obsLat = this.latitude;
    const obsLng = this.longitude;
    const metersPerDegLng = getMetersPerDegLng(obsLat);

    const bLatMin = obsLat - 1020 / METERS_PER_DEGREE_LAT;
    const bLatMax = obsLat + 1020 / METERS_PER_DEGREE_LAT;
    const bLngMin = obsLng - 1020 / metersPerDegLng;
    const bLngMax = obsLng + 1020 / metersPerDegLng;

    const sLatMin = obsLat - 170 / METERS_PER_DEGREE_LAT;
    const sLatMax = obsLat + 170 / METERS_PER_DEGREE_LAT;
    const sLngMin = obsLng - 170 / metersPerDegLng;
    const sLngMax = obsLng + 170 / metersPerDegLng;

    const ringIntersectsBox = (
      ring: [number, number][],
      minLng: number,
      maxLng: number,
      minLat: number,
      maxLat: number
    ): boolean => {
      let rMinLng = Infinity;
      let rMaxLng = -Infinity;
      let rMinLat = Infinity;
      let rMaxLat = -Infinity;
      for (let i = 0; i < ring.length; i++) {
        const lng = ring[i][0];
        const lat = ring[i][1];
        if (lng < rMinLng) rMinLng = lng;
        if (lng > rMaxLng) rMaxLng = lng;
        if (lat < rMinLat) rMinLat = lat;
        if (lat > rMaxLat) rMaxLat = lat;
      }
      return rMaxLng >= minLng && rMinLng <= maxLng && rMaxLat >= minLat && rMinLat <= maxLat;
    };

    const buildingFeatures = this.map.querySourceFeatures('openmaptiles', {
      sourceLayer: 'building',
      filter: ['!', ['has', 'hide_3d']],
    });

    const buildings: BuildingPrismLngLat[] = [];
    for (let fi = 0; fi < buildingFeatures.length; fi++) {
      const f = buildingFeatures[fi];
      const geom = f.geometry;
      if (!geom) continue;
      const props = f.properties ?? {};
      const height = Number(props.render_height ?? props.height ?? 10);
      const minHeight = Number(props.render_min_height ?? props.min_height ?? 0);
      if (Number.isNaN(height) || Number.isNaN(minHeight) || height <= minHeight) continue;

      if (geom.type === 'Polygon') {
        const coords = geom.coordinates as [number, number][][];
        if (
          coords.length > 0 &&
          coords[0].length >= 3 &&
          ringIntersectsBox(coords[0], bLngMin, bLngMax, bLatMin, bLatMax)
        ) {
          buildings.push({
            outerRing: coords[0],
            holes: coords.length > 1 ? coords.slice(1) : undefined,
            minHeight,
            height,
          });
        }
      } else if (geom.type === 'MultiPolygon') {
        const polys = geom.coordinates as [number, number][][][];
        for (let pi = 0; pi < polys.length; pi++) {
          const poly = polys[pi];
          if (
            poly.length > 0 &&
            poly[0].length >= 3 &&
            ringIntersectsBox(poly[0], bLngMin, bLngMax, bLatMin, bLatMax)
          ) {
            buildings.push({
              outerRing: poly[0],
              holes: poly.length > 1 ? poly.slice(1) : undefined,
              minHeight,
              height,
            });
          }
        }
      }
    }

    const streetFeatures = this.map.querySourceFeatures('openmaptiles', {
      sourceLayer: 'transportation',
    });

    const streets: StreetCorridorLngLat[] = [];
    for (let fi = 0; fi < streetFeatures.length; fi++) {
      const f = streetFeatures[fi];
      const geom = f.geometry;
      if (!geom) continue;
      const props = f.properties ?? {};
      if (props.brunnel === 'tunnel') continue;
      const halfWidth = getStreetHalfWidthMeters(props.class);
      if (halfWidth === null) continue;

      if (geom.type === 'LineString') {
        const line = geom.coordinates as [number, number][];
        if (line.length >= 2 && ringIntersectsBox(line, sLngMin, sLngMax, sLatMin, sLatMax)) {
          streets.push({
            lines: [line],
            halfWidthMeters: halfWidth,
          });
        }
      } else if (geom.type === 'MultiLineString') {
        const rawLines = geom.coordinates as [number, number][][];
        const nearLines: [number, number][][] = [];
        for (let li = 0; li < rawLines.length; li++) {
          const line = rawLines[li];
          if (line.length >= 2 && ringIntersectsBox(line, sLngMin, sLngMax, sLatMin, sLatMax)) {
            nearLines.push(line);
          }
        }
        if (nearLines.length > 0) {
          streets.push({
            lines: nearLines,
            halfWidthMeters: halfWidth,
          });
        }
      } else if (geom.type === 'Polygon') {
        const poly = geom.coordinates as [number, number][][];
        if (
          poly.length > 0 &&
          poly[0].length >= 3 &&
          ringIntersectsBox(poly[0], sLngMin, sLngMax, sLatMin, sLatMax)
        ) {
          streets.push({
            lines: [],
            polygons: [poly],
            halfWidthMeters: halfWidth,
          });
        }
      } else if (geom.type === 'MultiPolygon') {
        const rawPolys = geom.coordinates as [number, number][][][];
        const nearPolys: [number, number][][][] = [];
        for (let pi = 0; pi < rawPolys.length; pi++) {
          const poly = rawPolys[pi];
          if (
            poly.length > 0 &&
            poly[0].length >= 3 &&
            ringIntersectsBox(poly[0], sLngMin, sLngMax, sLatMin, sLatMax)
          ) {
            nearPolys.push(poly);
          }
        }
        if (nearPolys.length > 0) {
          streets.push({
            lines: [],
            polygons: nearPolys,
            halfWidthMeters: halfWidth,
          });
        }
      }
    }

    this.cachedObstacles = { buildings, streets };
    return this.cachedObstacles;
  }

  private updateVisibilityHighlight(
    altitudeDeg: number,
    azimuthDeg: number,
    force = false,
    reuseCachedObstacles = false
  ): void {
    if (!this.map) return;
    if (!this.map.getSource('unobstructed-area-source')) return;

    const { buildings, streets } =
      reuseCachedObstacles && this.cachedObstacles.buildings.length > 0
        ? this.cachedObstacles
        : this.extractMapObstacles();

    const localSig = computeLocalObstaclesSignature({
      observerLat: this.latitude,
      observerLng: this.longitude,
      buildings,
      streets,
    });
    const key = `${this.latitude.toFixed(6)}:${this.longitude.toFixed(6)}:${altitudeDeg.toFixed(2)}:${azimuthDeg.toFixed(2)}:${localSig}`;

    if (
      !this.userHasMovedCamera &&
      !this.smoothPlayback &&
      this.cachedAstroState &&
      buildings.length > 0 &&
      key !== this.lastAutoFramedBuildingsKey
    ) {
      this.lastAutoFramedBuildingsKey = key;
      const isOccluded = createCameraOcclusionChecker({
        observerLat: this.latitude,
        observerLng: this.longitude,
        buildings,
      });
      const center = this.map.getCenter();
      const metersPerDegLng = getMetersPerDegLng(this.latitude);
      const { height, fovDeg } = this.getViewportMetrics();
      const { cameraPosEnu } = computeCameraGeometryEnu({
        centerEnu: [
          (center.lng - this.longitude) * metersPerDegLng,
          (center.lat - this.latitude) * METERS_PER_DEGREE_LAT,
          0,
        ],
        bearingDeg: this.map.getBearing(),
        pitchDeg: this.map.getPitch(),
        zoom: this.map.getZoom(),
        lat: this.latitude,
        viewportHeight: height,
        fovDeg,
      });
      if (isOccluded(cameraPosEnu)) {
        this.frameCameraForMoon(this.cachedAstroState, true, buildings);
      }
    }

    if (!force && key === this.lastVisibilityKey) {
      return;
    }
    if (
      !force &&
      this.lastVisibilityAngle &&
      localSig === this.lastVisibilityObstaclesSig &&
      !shouldRecomputeVisibility({
        lastAltDeg: this.lastVisibilityAngle.altitudeDeg,
        lastAziDeg: this.lastVisibilityAngle.azimuthDeg,
        currentAltDeg: altitudeDeg,
        currentAziDeg: azimuthDeg,
      })
    ) {
      return;
    }
    this.lastVisibilityKey = key;
    this.lastVisibilityAngle = { altitudeDeg, azimuthDeg };
    this.lastVisibilityObstaclesSig = localSig;
    this.lastVisibilityDispatchMs = performance.now();

    const jobId = ++this.latestJobId;
    if (this.visibilityWorker) {
      const request: VisibilityWorkerRequest = {
        jobId,
        observerLat: this.latitude,
        observerLng: this.longitude,
        moonAltitudeDeg: altitudeDeg,
        moonAzimuthDeg: azimuthDeg,
        buildings,
        streets,
        obstaclesSignature: localSig,
      };
      this.visibilityWorker.postMessage(request);
    } else {
      const analysis = analyzeMoonVisibility({
        observerLat: this.latitude,
        observerLng: this.longitude,
        moonAltitudeDeg: altitudeDeg,
        moonAzimuthDeg: azimuthDeg,
        buildings,
        streets,
      });
      const closestBuilding = findClosestBuilding({
        observerLat: this.latitude,
        observerLng: this.longitude,
        buildings,
        outsetMeters: 0.15,
      });
      this.applyVisibilityResult(analysis, closestBuilding);
    }
  }

  private updateMoonPosition(
    recomputeVisibility = true,
    frameCamera = false,
    playbackTrack = false
  ): void {
    if (!this.deckOverlay) return;

    const effectiveDate = this.getEffectiveDate();
    if (!playbackTrack) {
      this.sampleGroundElevationIfChanged();
    }
    const zoom = this.map ? this.map.getZoom() : this.baseZoom;

    const state = calculateMoonAndSunState({
      date: effectiveDate,
      lat: this.latitude,
      lng: this.longitude,
      zoom,
      groundElevation: this.cachedGroundElevation,
    });

    this.cachedAstroState = state;
    if (!hasTimeOverride(this.date)) {
      this.lastLiveUpdateMs = effectiveDate.getTime();
    }

    if (frameCamera) {
      this.userHasMovedCamera = false;
      this.lastAutoFramedBuildingsKey = '';
      this.frameCameraForMoon(state, true);
    } else if (playbackTrack && !this.userHasMovedCamera) {
      this.frameCameraForMoon(state, false, this.cachedObstacles.buildings);
    }

    if (recomputeVisibility) {
      this.updateVisibilityHighlight(state.altitudeDeg, state.azimuthDeg);
    }

    this.emitStatus(effectiveDate);
    this.renderDeckLayers();
    if (!playbackTrack && this.isLiveTrackingActive()) {
      this.configureAutoRefresh();
    }
  }

  private renderDeckLayers(): void {
    if (!this.deckOverlay || !this.cachedAstroState) return;

    const zoom = this.map ? this.map.getZoom() : this.baseZoom;
    const pitch = this.map ? this.map.getPitch() : 65;
    const bearing = this.map ? this.map.getBearing() : 0;
    const center = this.map
      ? this.map.getCenter()
      : { lng: this.longitude, lat: this.latitude };
    const { width, height, fovDeg } = this.getViewportMetrics();
    const { leftPx, topPx } = this.getControlsSafeBounds();

    const groundElevation = this.cachedGroundElevation;
    const { altitudeDeg, azimuthDeg, sunLightDirection } = this.cachedAstroState;
    const isAboveHorizon = altitudeDeg > 0;
    const metersPerDegLng = getMetersPerDegLng(this.latitude);

    const visualDistanceMeters = computeEffectiveMoonDistanceMeters({
      lat: this.latitude,
      zoom,
      altitudeDeg,
      azimuthDeg,
      bearingDeg: bearing,
      viewportWidth: width,
      viewportHeight: height,
      pitchDeg: pitch,
      fovDeg,
      controlsSafeLeftPx: leftPx,
      controlsSafeTopPx: topPx,
    });

    const moonPosEnu = azimuthAltitudeToEnu(azimuthDeg, altitudeDeg, visualDistanceMeters);
    const [targetLng, targetLat] = localMetersToLngLat(
      moonPosEnu[0],
      moonPosEnu[1],
      this.longitude,
      this.latitude,
      metersPerDegLng
    );
    const targetZ = groundElevation + moonPosEnu[2];

    const centerEnu: Vec3 = [
      (center.lng - this.longitude) * metersPerDegLng,
      (center.lat - this.latitude) * METERS_PER_DEGREE_LAT,
      0,
    ];
    const { cameraPosEnu, lookDir } = computeCameraGeometryEnu({
      centerEnu,
      bearingDeg: bearing,
      pitchDeg: pitch,
      zoom,
      lat: this.latitude,
      viewportHeight: height,
      fovDeg,
    });

    const moonDepthMeters =
      (moonPosEnu[0] - cameraPosEnu[0]) * lookDir[0] +
      (moonPosEnu[1] - cameraPosEnu[1]) * lookDir[1] +
      (moonPosEnu[2] - cameraPosEnu[2]) * lookDir[2];

    const baseMoonRadius = computeScaleForZoom(zoom).moonRadius;
    const renderMoonRadius = isAboveHorizon
      ? computeClearMoonRadiusMeters({
          depthMeters: Math.max(moonDepthMeters, 10),
          viewportWidth: width,
          viewportHeight: height,
          fovDeg,
          baseMoonRadiusMeters: baseMoonRadius,
          controlsSafeLeftPx: leftPx,
          controlsSafeTopPx: topPx,
        })
      : baseMoonRadius;

    const appearance = computeCameraAdjustedMoonAppearance({
      moonAzimuthDeg: azimuthDeg,
      moonAltitudeDeg: altitudeDeg,
      sunDirectionEnu: [
        -sunLightDirection[0],
        -sunLightDirection[1],
        -sunLightDirection[2],
      ],
      cameraPosEnu,
      moonPosEnu,
    });

    const lightingKey = `${appearance.sunLightDirection.map((v) => v.toFixed(3)).join(',')}:${appearance.sunLightIntensity.toFixed(2)}`;
    if (!this.cachedLightingEffect || lightingKey !== this.cachedLightingKey) {
      this.cachedLightingKey = lightingKey;
      const sunLight = new DirectionalLight({
        color: [255, 252, 242],
        intensity: appearance.sunLightIntensity,
        direction: appearance.sunLightDirection,
      });
      const ambientLight = new AmbientLight({
        color: [175, 198, 235],
        intensity: 0.65,
      });
      this.cachedLightingEffect = new LightingEffect({ sunLight, ambientLight });
    }

    const lineKey = `${this.longitude.toFixed(6)}:${this.latitude.toFixed(6)}:${groundElevation.toFixed(2)}:${targetLng.toFixed(6)}:${targetLat.toFixed(6)}:${targetZ.toFixed(2)}`;
    if (lineKey !== this.cachedLineKey) {
      this.cachedLineKey = lineKey;
      this.cachedLineData = [
        {
          sourcePosition: [this.longitude, this.latitude, groundElevation],
          targetPosition: [targetLng, targetLat, targetZ],
        },
      ];
    }

    const lineLayer = new LineLayer({
      id: 'moon-line',
      data: this.cachedLineData,
      getSourcePosition: getLineSource,
      getTargetPosition: getLineTarget,
      getColor: this.isObstructed ? LINE_COLOR_OBSTRUCTED : LINE_COLOR_CLEAR,
      getWidth: 4,
      widthUnits: 'pixels',
    });

    const layers: any[] = [lineLayer];

    if (isAboveHorizon) {
      const haloKey = `${targetLng.toFixed(6)}:${targetLat.toFixed(6)}:${targetZ.toFixed(2)}`;
      if (haloKey !== this.cachedHaloKey) {
        this.cachedHaloKey = haloKey;
        this.cachedHaloData = [{ position: [targetLng, targetLat, targetZ] }];
      }
      layers.push(
        new ScatterplotLayer({
          id: 'moon-halo',
          data: this.cachedHaloData,
          getPosition: getPointPosition,
          getFillColor: HALO_FILL_COLOR,
          getLineColor: HALO_LINE_COLOR,
          getLineWidth: 1.5,
          lineWidthUnits: 'pixels',
          stroked: true,
          billboard: true,
          getRadius: renderMoonRadius * 1.12,
          radiusUnits: 'meters',
          parameters: MARKER_PARAMETERS,
        })
      );
    }

    const m = appearance.moonTransformMatrix;
    const sphereKey = `${targetLng.toFixed(6)}:${targetLat.toFixed(6)}:${targetZ.toFixed(2)}:${m[0].toFixed(3)},${m[1].toFixed(3)},${m[2].toFixed(3)},${m[4].toFixed(3)},${m[5].toFixed(3)},${m[6].toFixed(3)}`;
    if (sphereKey !== this.cachedSphereKey) {
      this.cachedSphereKey = sphereKey;
      this.cachedSphereData = [
        {
          position: [targetLng, targetLat, targetZ],
          transformMatrix: m,
        },
      ];
    }

    const sphereLayer = new SimpleMeshLayer({
      id: 'moon-sphere',
      data: this.cachedSphereData,
      mesh: this.moonMesh,
      texture: this.moonTextureImage ?? this.fallbackMoonTexture ?? MOON_TEXTURE_URL,
      sizeScale: renderMoonRadius,
      getPosition: getPointPosition,
      getTransformMatrix: getMoonTransformMatrix,
      getColor: MOON_TINT_COLOR,
      material: MOON_MATERIAL,
      parameters: isAboveHorizon ? MOON_ABOVE_HORIZON_PARAMETERS : MOON_BELOW_HORIZON_PARAMETERS,
    });

    const originKey = `${this.longitude.toFixed(6)}:${this.latitude.toFixed(6)}:${groundElevation.toFixed(2)}`;
    if (originKey !== this.cachedOriginKey) {
      this.cachedOriginKey = originKey;
      this.cachedOriginData = [
        {
          position: [this.longitude, this.latitude, groundElevation + 1],
        },
      ];
    }

    const originLayer = new ScatterplotLayer({
      id: 'origin-point',
      data: this.cachedOriginData,
      getPosition: getPointPosition,
      getFillColor: ORIGIN_FILL_COLOR,
      getLineColor: ORIGIN_LINE_COLOR,
      getLineWidth: 2,
      lineWidthUnits: 'pixels',
      stroked: true,
      billboard: true,
      getRadius: 8,
      radiusUnits: 'pixels',
      parameters: MARKER_PARAMETERS,
    });

    layers.push(sphereLayer, originLayer);

    if (this.isObstructed && this.firstHitDistanceMeters !== null && altitudeDeg > 0) {
      const hitKey = `${originKey}:${altitudeDeg.toFixed(3)}:${azimuthDeg.toFixed(3)}:${this.firstHitDistanceMeters.toFixed(2)}`;
      if (hitKey !== this.cachedHitKey) {
        this.cachedHitKey = hitKey;
        const altRad = (altitudeDeg * Math.PI) / 180;
        const rayDist = this.firstHitDistanceMeters / Math.cos(altRad);
        const [hitDx, hitDy, hitDz] = azimuthAltitudeToEnu(azimuthDeg, altitudeDeg, rayDist);
        const [hitLng, hitLat] = localMetersToLngLat(
          hitDx,
          hitDy,
          this.longitude,
          this.latitude,
          metersPerDegLng
        );
        this.cachedHitData = [
          {
            position: [hitLng, hitLat, groundElevation + hitDz],
          },
        ];
      }
      layers.push(
        new ScatterplotLayer({
          id: 'building-hit-point',
          data: this.cachedHitData,
          getPosition: getPointPosition,
          getFillColor: HIT_FILL_COLOR,
          getLineColor: HIT_LINE_COLOR,
          getLineWidth: 2,
          lineWidthUnits: 'pixels',
          stroked: true,
          billboard: true,
          getRadius: 6,
          radiusUnits: 'pixels',
          parameters: MARKER_PARAMETERS,
        })
      );
    }

    this.deckOverlay.setProps({
      effects: this.cachedLightingEffect ? [this.cachedLightingEffect] : [],
      layers,
    });
  }

  render() {
    return html`<div id="map"></div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lunar-map': LunarMap;
  }
}
