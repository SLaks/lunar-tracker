import { LitElement, html, css } from 'lit';
import { customElement, property, query } from 'lit/decorators.js';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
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
  formatLocalDate,
  formatLocalTime,
  MoonAndSunState,
  parseLocalDateTime,
  shiftLocalDateTime,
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

const MOON_TEXTURE_URL =
  'https://raw.githubusercontent.com/mrdoob/three.js/master/examples/textures/planets/moon_1024.jpg';
const METERS_PER_DEGREE_LAT = 111320;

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

  // Base regolith highlands
  ctx.fillStyle = '#c8cbd0';
  ctx.fillRect(0, 0, width, height);

  // Subtle large-scale highland shading variation
  const grad = ctx.createRadialGradient(width * 0.5, height * 0.48, 12, width * 0.5, height * 0.5, width * 0.48);
  grad.addColorStop(0, 'rgba(242, 244, 248, 0.35)');
  grad.addColorStop(0.7, 'rgba(180, 184, 190, 0.15)');
  grad.addColorStop(1, 'rgba(140, 145, 152, 0.3)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Recognizable near-side lunar maria (positioned around u = 0.5, v = 0.5)
  const maria: Array<[number, number, number, number, number, number]> = [
    [0.44, 0.40, 0.065, 0.095, -0.2, 0.45], // Mare Imbrium
    [0.37, 0.50, 0.06, 0.13, 0.15, 0.38],   // Oceanus Procellarum
    [0.54, 0.42, 0.048, 0.072, 0.1, 0.42],  // Mare Serenitatis
    [0.58, 0.53, 0.052, 0.075, -0.25, 0.46],// Mare Tranquillitatis
    [0.64, 0.45, 0.025, 0.045, 0, 0.48],    // Mare Crisium
    [0.46, 0.62, 0.048, 0.065, 0.2, 0.34],  // Mare Nubium
    [0.59, 0.64, 0.035, 0.055, -0.1, 0.36], // Mare Fecunditatis / Nectaris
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

  // Deterministic scattered impact craters for tactile surface relief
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

  // Bright Tycho crater & ray highlight in southern near-side highlands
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

@customElement('moon-map')
export class MoonMap extends LitElement {
  static styles = css`
    :host {
      display: block;
      width: 100vw;
      height: 100vh;
      margin: 0;
      padding: 0;
      overflow: hidden;
      font-family: system-ui, -apple-system, sans-serif;
    }
    #map {
      width: 100%;
      height: 100%;
    }
    .controls {
      position: absolute;
      top: 20px;
      left: 20px;
      background: rgba(15, 23, 42, 0.9);
      color: white;
      padding: 16px 20px;
      border-radius: 8px;
      z-index: 10;
      box-shadow: 0 4px 6px rgba(0, 0, 0, 0.3);
      border: 1px solid rgba(255, 255, 255, 0.1);
      backdrop-filter: blur(10px);
    }
    .controls h1 {
      margin: 0 0 8px 0;
      font-size: 1.25rem;
      font-weight: 600;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .controls p {
      margin: 4px 0;
      font-size: 0.875rem;
      color: #94a3b8;
    }
    .data-point {
      margin-top: 12px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 0.75rem;
      color: #38bdf8;
    }
    .input-group {
      display: flex;
      gap: 8px;
      margin-bottom: 8px;
      margin-top: 12px;
    }
    .input-group label {
      display: flex;
      flex-direction: column;
      font-size: 0.75rem;
      color: #94a3b8;
    }
    .input-group input {
      background: rgba(0, 0, 0, 0.5);
      border: 1px solid rgba(255, 255, 255, 0.2);
      color: white;
      padding: 4px;
      border-radius: 4px;
      width: 80px;
      margin-top: 4px;
    }
    .frame-btn {
      margin-top: 10px;
      width: 100%;
      background: rgba(56, 189, 248, 0.16);
      border: 1px solid rgba(56, 189, 248, 0.45);
      color: #e0f2fe;
      padding: 6px 10px;
      border-radius: 6px;
      font-size: 0.78rem;
      font-weight: 500;
      cursor: pointer;
      transition: background 150ms ease, border-color 150ms ease;
    }
    .frame-btn:hover {
      background: rgba(56, 189, 248, 0.28);
      border-color: rgba(125, 211, 252, 0.8);
    }
    .step-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
      margin-top: 6px;
      margin-bottom: 8px;
    }
    .step-btn {
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid rgba(255, 255, 255, 0.18);
      color: #e2e8f0;
      padding: 4px 8px;
      border-radius: 4px;
      font-size: 0.72rem;
      font-weight: 500;
      cursor: pointer;
      transition: background 140ms ease, border-color 140ms ease;
    }
    .step-btn:hover {
      background: rgba(56, 189, 248, 0.22);
      border-color: rgba(125, 211, 252, 0.6);
      color: white;
    }
    @media (max-width: 600px) {
      .controls {
        top: 10px;
        left: 10px;
        padding: 10px 12px;
        max-width: calc(100vw - 20px);
        box-sizing: border-box;
      }
      .controls h1 {
        font-size: 1rem;
        margin-bottom: 4px;
      }
      .controls p {
        font-size: 0.78rem;
        margin: 2px 0;
      }
      .input-group {
        margin-top: 6px;
        margin-bottom: 4px;
        gap: 6px;
      }
      .input-group input {
        padding: 3px;
        width: 76px;
        margin-top: 2px;
        font-size: 0.75rem;
      }
      .data-point {
        margin-top: 6px;
        font-size: 0.7rem;
      }
      .frame-btn {
        margin-top: 6px;
        padding: 5px 8px;
        font-size: 0.74rem;
      }
      .step-grid {
        margin-top: 4px;
        margin-bottom: 4px;
        gap: 4px;
      }
      .step-btn {
        padding: 3px 6px;
        font-size: 0.68rem;
      }
    }
  `;

  @query('#map') mapContainer!: HTMLDivElement;

  private map?: maplibregl.Map;
  private deckOverlay?: MapboxOverlay;
  private intervalId?: number;
  private moonMesh = new SphereGeometry({ nlat: 40, nlong: 40, radius: 1 });
  private fallbackMoonTexture?: HTMLCanvasElement;
  private moonTextureImage?: HTMLImageElement;

  private visibilityWorker?: Worker;
  private latestJobId = 0;

  // Cached astronomical, lighting, layout & layer data so 60fps camera frames do zero DOM reads or redundant GPU uploads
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
  private cachedControlsBounds?: { leftPx: number; topPx: number };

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
  private firstHitDistanceMeters: number | null = null;
  private visibilityTimer?: number;
  private userHasMovedCamera = false;
  private lastAutoFramedBuildingsKey = '';

  // Default: directly in front of the main entrance of Google Building 43 at the Googleplex
  @property({ type: Number }) locationLat = 37.42182;
  @property({ type: Number }) locationLng = -122.08444;
  @property({ type: String }) lastUpdated = '';
  @property({ type: Object }) moonData = { altitude: 0, azimuth: 0, illuminationPct: 0 };
  @property({ type: Boolean }) overrideTime = false;
  @property({ type: String }) customDate = '';
  @property({ type: String }) customTime = '';
  @property({ type: Boolean }) isObstructed = false;
  @property({ type: Number }) unobstructedCellCount = 0;

  firstUpdated() {
    const now = new Date();
    this.customDate = formatLocalDate(now);
    this.customTime = formatLocalTime(now);

    this.refreshLayoutMetrics();
    this.initResizeObserver();
    this.fallbackMoonTexture = createFallbackMoonTexture();
    this.preloadMoonTexture();
    this.initVisibilityWorker();
    this.initMap();
    this.updateMoonPosition(true, false);
    // Update every half hour (30 * 60 * 1000 ms)
    this.intervalId = window.setInterval(() => this.updateMoonPosition(true, false), 30 * 60 * 1000);
  }

  updated(changedProperties: Map<PropertyKey, unknown>) {
    if (changedProperties.has('overrideTime')) {
      this.refreshLayoutMetrics();
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    if (this.intervalId) {
      clearInterval(this.intervalId);
    }
    if (this.visibilityTimer) {
      clearTimeout(this.visibilityTimer);
    }
    if (this.cameraRafId !== undefined) {
      cancelAnimationFrame(this.cameraRafId);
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
    }
  }

  private initResizeObserver() {
    if (typeof ResizeObserver === 'undefined') return;
    this.resizeObserver = new ResizeObserver(() => {
      this.refreshLayoutMetrics();
    });
    if (this.mapContainer) {
      this.resizeObserver.observe(this.mapContainer);
    }
    const controlsEl = this.shadowRoot?.querySelector('.controls');
    if (controlsEl) {
      this.resizeObserver.observe(controlsEl);
    }
  }

  private refreshLayoutMetrics() {
    if (this.mapContainer) {
      const w = this.mapContainer.clientWidth;
      const h = this.mapContainer.clientHeight;
      if (w > 0 && h > 0) {
        this.cachedViewportWidth = w;
        this.cachedViewportHeight = h;
      }
    }
    const el = this.shadowRoot?.querySelector('.controls');
    if (el) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        this.cachedControlsBounds = {
          leftPx: Math.ceil(rect.right),
          topPx: Math.ceil(rect.bottom),
        };
      }
    }
  }

  private getEffectiveDate(): Date {
    if (this.overrideTime) {
      const parsedDate = parseLocalDateTime(this.customDate, this.customTime);
      if (parsedDate) {
        return parsedDate;
      }
    }
    return new Date();
  }

  private getViewportMetrics(): { width: number; height: number; fovDeg: number } {
    const width = this.cachedViewportWidth || this.mapContainer?.clientWidth || window.innerWidth || 1024;
    const height = this.cachedViewportHeight || this.mapContainer?.clientHeight || window.innerHeight || 768;
    const rawFov = (this.map as { transform?: { fov?: number } } | undefined)?.transform?.fov;
    const fovDeg = typeof rawFov === 'number' && rawFov > 10 && rawFov < 120 ? rawFov : 36.87;
    return { width, height, fovDeg };
  }

  private preloadMoonTexture() {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      this.moonTextureImage = img;
      // Release the procedural fallback canvas once the full lunar texture is ready
      this.fallbackMoonTexture = undefined;
      this.renderDeckLayers();
    };
    img.src = MOON_TEXTURE_URL;
  }

  private initVisibilityWorker() {
    try {
      this.visibilityWorker = new Worker(
        new URL('./visibility.worker.ts', import.meta.url),
        { type: 'module' }
      );
      this.visibilityWorker.onmessage = (event: MessageEvent<VisibilityWorkerResponse>) => {
        const { jobId, analysis, closestBuilding } = event.data;
        if (jobId !== this.latestJobId) return; // Discard stale worker results
        this.applyVisibilityResult(analysis, closestBuilding);
      };
    } catch {
      this.visibilityWorker = undefined;
    }
  }

  private applyVisibilityResult(
    analysis: VisibilityWorkerResponse['analysis'],
    closestBuilding: VisibilityWorkerResponse['closestBuilding']
  ) {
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

    if (obstructedChanged) {
      this.renderDeckLayers();
    }
  }

  initMap() {
    // Compute initial astronomical state so the first rendered frame already frames both the spot and moon
    const initialState = calculateMoonAndSunState({
      date: this.getEffectiveDate(),
      lat: this.locationLat,
      lng: this.locationLng,
      zoom: 17.5,
      groundElevation: 0,
    });
    const { width, height, fovDeg } = this.getViewportMetrics();
    const { leftPx, topPx } = this.getControlsSafeBounds();
    const initialFraming = computeMoonFramingCamera({
      observerLat: this.locationLat,
      observerLng: this.locationLng,
      altitudeDeg: initialState.altitudeDeg,
      azimuthDeg: initialState.azimuthDeg,
      viewportWidth: width,
      viewportHeight: height,
      baseZoom: 17.5,
      fovDeg,
      controlsSafeLeftPx: leftPx,
      controlsSafeTopPx: topPx,
    });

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
      // Add global terrain source
      this.map!.addSource('terrainSource', {
        type: 'raster-dem',
        tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
        encoding: 'terrarium',
        tileSize: 256,
        maxzoom: 15,
      });
      this.map!.setTerrain({ source: 'terrainSource', exaggeration: 1 });

      // Add directional light so 3D building faces have clear shading
      this.map!.setLight({
        anchor: 'viewport',
        color: '#e2e8f0',
        intensity: 0.6,
        position: [1.5, 180, 45],
      });

      // Add unobstructed viewing area GeoJSON source & smooth anti-aliased fill/outline beneath streets and buildings
      this.map!.addSource('unobstructed-area-source', {
        type: 'geojson',
        tolerance: 0.15,
        data: {
          type: 'FeatureCollection',
          features: [],
        },
      });

      const styleLayers = this.map!.getStyle().layers;
      const beforeGroundContentId =
        styleLayers.find((l) => l.id === 'building')?.id ??
        styleLayers.find((l) => l.id === 'highway_path')?.id ??
        styleLayers.find((l) => l.id === 'highway_minor')?.id;

      this.map!.addLayer(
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

      this.map!.addLayer(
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

      // Restrict flat 2D building layer to lower zooms so it doesn't z-fight with 3D extrusions
      if (this.map!.getLayer('building')) {
        this.map!.setLayerZoomRange('building', 12, 14);
      }

      // Insert 3D buildings beneath road/place labels
      const beforeLayerId =
        styleLayers.find((l) => l.id === 'highway_name_other')?.id ??
        styleLayers.find((l) => l.type === 'symbol' && l.id !== 'water_name')?.id;

      // Opaque 3D buildings avoid extra transparency FBO passes and blending flicker
      this.map!.addLayer(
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

      // Highlighted closest building: outset by 0.15m & raised 0.25m with opacity 1 to prevent all coplanar z-fighting
      this.map!.addSource('closest-building-source', {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: [],
        },
      });

      this.map!.addLayer(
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

      this.map!.addLayer(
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

    // Track manual user camera gestures so building-load auto-framing never fights user exploration
    this.map.on('dragstart', () => {
      this.userHasMovedCamera = true;
    });
    this.map.on('wheel', () => {
      this.userHasMovedCamera = true;
    });
    this.map.on('touchstart', () => {
      this.userHasMovedCamera = true;
    });

    // Keep moon orientation, parallax-compensated phase lighting, and screen scale crisp as camera moves
    this.map.on('move', () => {
      this.scheduleCameraVisualUpdate();
    });

    this.map.on('resize', () => {
      this.refreshLayoutMetrics();
      if (!this.userHasMovedCamera && this.cachedAstroState) {
        this.frameCameraForMoon(this.cachedAstroState, false);
      }
      this.scheduleCameraVisualUpdate();
    });

    this.map.on('moveend', () => {
      this.sampleGroundElevationIfChanged();
      this.scheduleVisibilityCheck(false);
    });

    this.map.on('sourcedata', (e) => {
      if (e.sourceId === 'openmaptiles' && e.isSourceLoaded) {
        // Defer obstacle extraction while actively panning/zooming; moveend runs it immediately after
        if (!this.map?.isMoving()) {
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

  private getControlsSafeBounds(): { leftPx: number; topPx: number } {
    if (this.cachedControlsBounds) {
      return this.cachedControlsBounds;
    }
    this.refreshLayoutMetrics();
    return this.cachedControlsBounds ?? { leftPx: 280, topPx: this.overrideTime ? 410 : 330 };
  }

  private frameCameraForMoon(
    state: MoonAndSunState,
    animate: boolean,
    buildingsOverride?: BuildingPrismLngLat[]
  ) {
    if (!this.map) return;
    const { width, height, fovDeg } = this.getViewportMetrics();
    const { leftPx, topPx } = this.getControlsSafeBounds();
    const buildings = buildingsOverride ?? this.extractMapObstacles().buildings;
    const isCameraOccluded =
      buildings.length > 0
        ? createCameraOcclusionChecker({
            observerLat: this.locationLat,
            observerLng: this.locationLng,
            buildings,
          })
        : undefined;

    const framing = computeMoonFramingCamera({
      observerLat: this.locationLat,
      observerLng: this.locationLng,
      altitudeDeg: state.altitudeDeg,
      azimuthDeg: state.azimuthDeg,
      viewportWidth: width,
      viewportHeight: height,
      baseZoom: 17.5,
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

    if (animate) {
      this.map.easeTo({ ...cameraOptions, duration: 650, essential: true });
    } else {
      this.map.jumpTo(cameraOptions);
    }
  }

  private scheduleCameraVisualUpdate() {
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

  private scheduleVisibilityCheck(force: boolean) {
    if (this.visibilityTimer) {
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

  private sampleGroundElevationIfChanged(): boolean {
    if (!this.map) return false;
    const locKey = `${this.locationLat.toFixed(6)}:${this.locationLng.toFixed(6)}`;
    const queried = this.map.queryTerrainElevation([this.locationLng, this.locationLat]);
    if (queried === null || queried === undefined || Number.isNaN(queried)) {
      return false;
    }

    // Ignore sub-0.5m DEM LOD jitter at the same location to avoid vertical flickering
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

  extractMapObstacles(): {
    buildings: BuildingPrismLngLat[];
    streets: StreetCorridorLngLat[];
  } {
    if (!this.map || !this.map.getSource('openmaptiles')) {
      return { buildings: [], streets: [] };
    }

    const obsLat = this.locationLat;
    const obsLng = this.locationLng;
    const metersPerDegLng = getMetersPerDegLng(obsLat);

    // Pre-filter tiles spatially before copying/structured-cloning to the visibility worker:
    // keeps 100% of buildings within 1020m (findClosestBuilding max=1000m, visibility max=800m)
    // and 100% of streets within 170m (searchRadius=150m + 10m pad), discarding distant tiles immediately.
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
        if (poly.length > 0 && poly[0].length >= 3 && ringIntersectsBox(poly[0], sLngMin, sLngMax, sLatMin, sLatMax)) {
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
          if (poly.length > 0 && poly[0].length >= 3 && ringIntersectsBox(poly[0], sLngMin, sLngMax, sLatMin, sLatMax)) {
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

    return { buildings, streets };
  }

  updateVisibilityHighlight(altitudeDeg: number, azimuthDeg: number, force = false) {
    if (!this.map) return;
    if (!this.map.getSource('unobstructed-area-source')) return;

    const { buildings, streets } = this.extractMapObstacles();
    const localSig = computeLocalObstaclesSignature({
      observerLat: this.locationLat,
      observerLng: this.locationLng,
      buildings,
      streets,
    });
    const key = `${this.locationLat.toFixed(6)}:${this.locationLng.toFixed(6)}:${altitudeDeg.toFixed(2)}:${azimuthDeg.toFixed(2)}:${localSig}`;

    // Once buildings load for the current target, ensure no building occludes the initial spot
    // (only while the user has not manually panned/orbited the camera).
    if (
      !this.userHasMovedCamera &&
      this.cachedAstroState &&
      buildings.length > 0 &&
      key !== this.lastAutoFramedBuildingsKey
    ) {
      this.lastAutoFramedBuildingsKey = key;
      const isOccluded = createCameraOcclusionChecker({
        observerLat: this.locationLat,
        observerLng: this.locationLng,
        buildings,
      });
      const center = this.map.getCenter();
      const metersPerDegLng = getMetersPerDegLng(this.locationLat);
      const { height, fovDeg } = this.getViewportMetrics();
      const { cameraPosEnu } = computeCameraGeometryEnu({
        centerEnu: [
          (center.lng - this.locationLng) * metersPerDegLng,
          (center.lat - this.locationLat) * METERS_PER_DEGREE_LAT,
          0,
        ],
        bearingDeg: this.map.getBearing(),
        pitchDeg: this.map.getPitch(),
        zoom: this.map.getZoom(),
        lat: this.locationLat,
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
    this.lastVisibilityKey = key;

    const jobId = ++this.latestJobId;
    if (this.visibilityWorker) {
      const request: VisibilityWorkerRequest = {
        jobId,
        observerLat: this.locationLat,
        observerLng: this.locationLng,
        moonAltitudeDeg: altitudeDeg,
        moonAzimuthDeg: azimuthDeg,
        buildings,
        streets,
        obstaclesSignature: localSig,
      };
      this.visibilityWorker.postMessage(request);
    } else {
      const analysis = analyzeMoonVisibility({
        observerLat: this.locationLat,
        observerLng: this.locationLng,
        moonAltitudeDeg: altitudeDeg,
        moonAzimuthDeg: azimuthDeg,
        buildings,
        streets,
      });
      const closestBuilding = findClosestBuilding({
        observerLat: this.locationLat,
        observerLng: this.locationLng,
        buildings,
        outsetMeters: 0.15,
      });
      this.applyVisibilityResult(analysis, closestBuilding);
    }
  }

  updateMoonPosition(recomputeVisibility = true, frameCamera = false) {
    if (!this.deckOverlay) return;

    const now = this.getEffectiveDate();
    const formattedTime = now.toLocaleTimeString();
    if (this.lastUpdated !== formattedTime) {
      this.lastUpdated = formattedTime;
    }

    this.sampleGroundElevationIfChanged();
    const zoom = this.map ? this.map.getZoom() : 17.5;

    const state = calculateMoonAndSunState({
      date: now,
      lat: this.locationLat,
      lng: this.locationLng,
      zoom,
      groundElevation: this.cachedGroundElevation,
    });

    this.cachedAstroState = state;

    const vObs = azimuthAltitudeToEnu(state.azimuthDeg, state.altitudeDeg, 1);
    const sunDir: Vec3 = [
      -state.sunLightDirection[0],
      -state.sunLightDirection[1],
      -state.sunLightDirection[2],
    ];
    const dotObsSun = vObs[0] * sunDir[0] + vObs[1] * sunDir[1] + vObs[2] * sunDir[2];
    const illuminationPct = Math.round(Math.max(0, Math.min(1, (1 - dotObsSun) * 0.5)) * 100);

    if (
      Math.abs(this.moonData.altitude - state.altitudeDeg) > 1e-4 ||
      Math.abs(this.moonData.azimuth - state.azimuthDeg) > 1e-4 ||
      this.moonData.illuminationPct !== illuminationPct
    ) {
      this.moonData = {
        altitude: state.altitudeDeg,
        azimuth: state.azimuthDeg,
        illuminationPct,
      };
    }

    if (frameCamera) {
      this.userHasMovedCamera = false;
      this.lastAutoFramedBuildingsKey = '';
      this.frameCameraForMoon(state, true);
    }

    if (recomputeVisibility) {
      this.updateVisibilityHighlight(state.altitudeDeg, state.azimuthDeg);
    }

    this.renderDeckLayers();
  }

  private renderDeckLayers() {
    if (!this.deckOverlay || !this.cachedAstroState) return;

    const zoom = this.map ? this.map.getZoom() : 17.5;
    const pitch = this.map ? this.map.getPitch() : 65;
    const bearing = this.map ? this.map.getBearing() : 0;
    const center = this.map
      ? this.map.getCenter()
      : { lng: this.locationLng, lat: this.locationLat };
    const { width, height, fovDeg } = this.getViewportMetrics();
    const { leftPx, topPx } = this.getControlsSafeBounds();

    const groundElevation = this.cachedGroundElevation;
    const { altitudeDeg, azimuthDeg, sunLightDirection } = this.cachedAstroState;
    const isAboveHorizon = altitudeDeg > 0;
    const metersPerDegLng = getMetersPerDegLng(this.locationLat);

    const visualDistanceMeters = computeEffectiveMoonDistanceMeters({
      lat: this.locationLat,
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
      this.locationLng,
      this.locationLat,
      metersPerDegLng
    );
    const targetZ = groundElevation + moonPosEnu[2];

    const centerEnu: Vec3 = [
      (center.lng - this.locationLng) * metersPerDegLng,
      (center.lat - this.locationLat) * METERS_PER_DEGREE_LAT,
      0,
    ];
    const { cameraPosEnu, lookDir } = computeCameraGeometryEnu({
      centerEnu,
      bearingDeg: bearing,
      pitchDeg: pitch,
      zoom,
      lat: this.locationLat,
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

    // Align the moon's near-side texture & phase illumination to the viewer so the visible lunar face
    // always accurately shows the true Earth-observed phase without close-range camera parallax distortion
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

    const lineKey = `${this.locationLng.toFixed(6)}:${this.locationLat.toFixed(6)}:${groundElevation.toFixed(2)}:${targetLng.toFixed(6)}:${targetLat.toFixed(6)}:${targetZ.toFixed(2)}`;
    if (lineKey !== this.cachedLineKey) {
      this.cachedLineKey = lineKey;
      this.cachedLineData = [
        {
          sourcePosition: [this.locationLng, this.locationLat, groundElevation],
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

    // Subtle soft atmospheric halo behind above-horizon moon so even thin crescents stand out clearly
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

    const originKey = `${this.locationLng.toFixed(6)}:${this.locationLat.toFixed(6)}:${groundElevation.toFixed(2)}`;
    if (originKey !== this.cachedOriginKey) {
      this.cachedOriginKey = originKey;
      this.cachedOriginData = [
        {
          position: [this.locationLng, this.locationLat, groundElevation + 1],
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
          this.locationLng,
          this.locationLat,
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

  updateLocation(lat: number, lng: number) {
    if (!isNaN(lat) && !isNaN(lng)) {
      this.locationLat = lat;
      this.locationLng = lng;
      this.cachedElevationLocationKey = '';
      this.updateMoonPosition(true, true);
    }
  }

  private handleReframeClick() {
    if (this.cachedAstroState) {
      this.userHasMovedCamera = false;
      this.lastAutoFramedBuildingsKey = '';
      this.frameCameraForMoon(this.cachedAstroState, true);
    }
  }

  private stepCustomTime(delta: { days?: number; hours?: number }) {
    const shifted = shiftLocalDateTime(this.customDate, this.customTime, delta);
    this.customDate = shifted.date;
    this.customTime = shifted.time;
    this.updateMoonPosition(true, true);
  }

  render() {
    const isBelowHorizon = this.moonData.altitude < 0;
    const altitudeDeg = this.moonData.altitude.toFixed(1);
    const azimuthDeg = this.moonData.azimuth.toFixed(1);

    return html`
      <div class="controls">
        <h1>
          <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-moon"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>
          Lunar Tracker
        </h1>
        
        <div class="input-group" style="margin-bottom: 4px;">
          <label style="flex-direction: row; align-items: center; gap: 6px; cursor: pointer; color: white;">
            <input type="checkbox" style="margin: 0;" .checked="${this.overrideTime}" @change="${(e: any) => { this.overrideTime = e.target.checked; this.updateComplete.then(() => this.updateMoonPosition(true, true)); }}">
            Override Time
          </label>
        </div>
        
        ${this.overrideTime ? html`
          <div class="input-group">
            <label>Date: <input type="date" .value="${this.customDate}" @change="${(e: any) => { this.customDate = e.target.value; this.updateMoonPosition(true, true); }}"></label>
            <label>Time: <input type="time" .value="${this.customTime}" @change="${(e: any) => { this.customTime = e.target.value; this.updateMoonPosition(true, true); }}"></label>
          </div>
          <div class="step-grid">
            <button type="button" class="step-btn" @click="${() => this.stepCustomTime({ days: -1 })}">← Prev Day</button>
            <button type="button" class="step-btn" @click="${() => this.stepCustomTime({ days: 1 })}">Next Day →</button>
            <button type="button" class="step-btn" @click="${() => this.stepCustomTime({ hours: -1 })}">← Prev Hr</button>
            <button type="button" class="step-btn" @click="${() => this.stepCustomTime({ hours: 1 })}">Next Hr →</button>
          </div>
        ` : ''}

        <div class="input-group">
          <label>Lat: <input type="number" step="any" .value="${this.locationLat}" @change="${(e: any) => this.updateLocation(parseFloat(e.target.value), this.locationLng)}"></label>
          <label>Lng: <input type="number" step="any" .value="${this.locationLng}" @change="${(e: any) => this.updateLocation(this.locationLat, parseFloat(e.target.value))}"></label>
        </div>
        <p>
          Status: ${isBelowHorizon
            ? 'Moon is below horizon'
            : this.isObstructed
              ? this.unobstructedCellCount > 0
                ? 'Blocked by building — clear area highlighted'
                : 'Blocked by building (no nearby clear area)'
              : 'Moon is above horizon (clear view)'}
        </p>
        <div class="data-point">
          <div>ALT: ${altitudeDeg}°</div>
          <div>AZI: ${azimuthDeg}°</div>
          <div>ILLUM: ${this.moonData.illuminationPct}%</div>
          <div style="margin-top: 8px; color: #64748b;">Last computed: ${this.lastUpdated}</div>
        </div>
        <button type="button" class="frame-btn" @click="${() => this.handleReframeClick()}">
          ${isBelowHorizon ? 'Frame Initial Spot' : 'Frame Spot & Moon'}
        </button>
      </div>
      <div id="map"></div>
    `;
  }
}

// Initializing the application
const container = document.getElementById('root');
if (container) {
  container.innerHTML = '<moon-map></moon-map>';
}
