import * as SunCalc from 'suncalc';

const DEG_TO_RAD = Math.PI / 180;
const METERS_PER_DEGREE_LAT = 111320;
const EARTH_EQUATORIAL_CIRCUMFERENCE = 40075000;

export interface MoonAndSunState {
  altitudeDeg: number;
  azimuthDeg: number;
  isBelowHorizon: boolean;
  visualDistanceMeters: number;
  moonRadius: number;
  targetLng: number;
  targetLat: number;
  targetZ: number;
  sunLightDirection: [number, number, number];
}

export function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatLocalTime(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function parseLocalDateTime(dateStr: string, timeStr: string): Date | null {
  if (!dateStr || !timeStr) return null;
  const dateParts = dateStr.split('-').map(Number);
  const timeParts = timeStr.split(':').map(Number);
  if (dateParts.length !== 3 || timeParts.length < 2) return null;

  const [year, month, day] = dateParts;
  const [hour, minute] = timeParts;
  if ([year, month, day, hour, minute].some((n) => Number.isNaN(n))) {
    return null;
  }

  const parsed = new Date(year, month - 1, day, hour, minute);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Shifts a local YYYY-MM-DD / HH:MM pair by the specified number of days and/or hours,
 * handling midnight, month, year, and DST rollovers cleanly.
 */
export function shiftLocalDateTime(
  dateStr: string,
  timeStr: string,
  delta: { days?: number; hours?: number },
  fallbackNow: Date = new Date()
): { date: string; time: string } {
  const base = parseLocalDateTime(dateStr, timeStr) ?? new Date(fallbackNow.getTime());
  if (delta.days) {
    base.setDate(base.getDate() + delta.days);
  }
  if (delta.hours) {
    base.setHours(base.getHours() + delta.hours);
  }
  return {
    date: formatLocalDate(base),
    time: formatLocalTime(base),
  };
}

export function computeScaleForZoom(zoom: number): {
  scaleFactor: number;
  visualDistanceMeters: number;
  moonRadius: number;
} {
  const scaleFactor = Math.pow(0.5, Math.max(0, zoom - 11));
  return {
    scaleFactor,
    visualDistanceMeters: 15000 * scaleFactor,
    moonRadius: 600 * scaleFactor,
  };
}

/**
 * Converts SunCalc v2 azimuth (degrees clockwise from North) and altitude (degrees above horizon)
 * to a 3D ENU vector [east, north, up].
 */
export function azimuthAltitudeToEnu(
  azimuthDeg: number,
  altitudeDeg: number,
  distance = 1
): [number, number, number] {
  const altRad = altitudeDeg * DEG_TO_RAD;
  const azRad = azimuthDeg * DEG_TO_RAD;
  const groundDistance = Math.cos(altRad) * distance;

  const east = Math.sin(azRad) * groundDistance;
  const north = Math.cos(azRad) * groundDistance;
  const up = Math.sin(altRad) * distance;

  return [east, north, up];
}

export function calculateMoonAndSunState(params: {
  date: Date;
  lat: number;
  lng: number;
  zoom: number;
  groundElevation?: number;
}): MoonAndSunState {
  const { date, lat, lng, zoom, groundElevation = 0 } = params;

  // SunCalc v2 returns altitude and azimuth in degrees (azimuth clockwise from North: 0=N, 90=E, 180=S, 270=W)
  const moonPos = SunCalc.getMoonPosition(date, lat, lng);
  const sunPos = SunCalc.getPosition(date, lat, lng);

  const [sunEast, sunNorth, sunUp] = azimuthAltitudeToEnu(sunPos.azimuth, sunPos.altitude, 1);
  const sunLightDirection: [number, number, number] = [-sunEast, -sunNorth, -sunUp];

  const { visualDistanceMeters, moonRadius } = computeScaleForZoom(zoom);
  const [dx, dy, z] = azimuthAltitudeToEnu(moonPos.azimuth, moonPos.altitude, visualDistanceMeters);

  const latDiff = dy / METERS_PER_DEGREE_LAT;
  const metersPerDegLng = (EARTH_EQUATORIAL_CIRCUMFERENCE * Math.cos(lat * DEG_TO_RAD)) / 360;
  const lngDiff = dx / metersPerDegLng;

  return {
    altitudeDeg: moonPos.altitude,
    azimuthDeg: moonPos.azimuth,
    isBelowHorizon: moonPos.altitude < 0,
    visualDistanceMeters,
    moonRadius,
    targetLng: lng + lngDiff,
    targetLat: lat + latDiff,
    targetZ: groundElevation + z,
    sunLightDirection,
  };
}

export type Vec3 = [number, number, number];

export interface MoonCameraFraming {
  centerLng: number;
  centerLat: number;
  zoom: number;
  pitch: number;
  bearing: number;
  visualDistanceMeters: number;
  moonRadiusMeters: number;
}

export interface ProjectedPoint2D {
  screenX: number;
  screenY: number;
  ndcX: number;
  ndcY: number;
  depthMeters: number;
  inFront: boolean;
}

export interface CameraAdjustedMoonAppearance {
  sunLightDirection: Vec3;
  sunLightIntensity: number;
  moonTransformMatrix: number[];
  illuminationFraction: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-12) return [0, 1, 0];
  return [v[0] / len, v[1] / len, v[2] / len];
}

/**
 * Returns ground meters per pixel at the given latitude and MapLibre zoom level (512px tile size).
 */
export function getMetersPerPixel(lat: number, zoom: number): number {
  const cosLat = Math.max(0.05, Math.cos(lat * DEG_TO_RAD));
  return (EARTH_EQUATORIAL_CIRCUMFERENCE * cosLat) / (512 * Math.pow(2, zoom));
}

/**
 * Computes the MapLibre camera basis vectors and ENU position relative to the observer origin (0, 0, 0).
 */
export function computeCameraGeometryEnu(params: {
  centerEnu: Vec3;
  bearingDeg: number;
  pitchDeg: number;
  zoom: number;
  lat: number;
  viewportHeight: number;
  fovDeg?: number;
}): {
  cameraPosEnu: Vec3;
  lookDir: Vec3;
  rightDir: Vec3;
  upDir: Vec3;
  focalLengthPx: number;
  cameraToCenterMeters: number;
} {
  const { centerEnu, bearingDeg, pitchDeg, zoom, lat, viewportHeight, fovDeg = 36.87 } = params;
  const bRad = bearingDeg * DEG_TO_RAD;
  const pRad = pitchDeg * DEG_TO_RAD;
  const halfFovRad = (fovDeg * 0.5) * DEG_TO_RAD;

  const sinB = Math.sin(bRad);
  const cosB = Math.cos(bRad);
  const sinP = Math.sin(pRad);
  const cosP = Math.cos(pRad);

  // Right-handed ENU (+X East, +Y North, +Z Up)
  const rightDir: Vec3 = [cosB, -sinB, 0];
  const lookDir: Vec3 = [sinB * sinP, cosB * sinP, -cosP];
  const upDir: Vec3 = [sinB * cosP, cosB * cosP, sinP];

  const safeHeight = Math.max(200, viewportHeight);
  const focalLengthPx = (safeHeight * 0.5) / Math.tan(halfFovRad);
  const mpp = getMetersPerPixel(lat, zoom);
  const cameraToCenterMeters = focalLengthPx * mpp;

  const cameraPosEnu: Vec3 = [
    centerEnu[0] - lookDir[0] * cameraToCenterMeters,
    centerEnu[1] - lookDir[1] * cameraToCenterMeters,
    centerEnu[2] - lookDir[2] * cameraToCenterMeters,
  ];

  return {
    cameraPosEnu,
    lookDir,
    rightDir,
    upDir,
    focalLengthPx,
    cameraToCenterMeters,
  };
}

/**
 * Projects a local ENU point (relative to observer ground elevation) onto viewport screen coordinates.
 */
export function projectEnuPointToViewport(params: {
  pointEnu: Vec3;
  centerEnu: Vec3;
  bearingDeg: number;
  pitchDeg: number;
  zoom: number;
  lat: number;
  viewportWidth: number;
  viewportHeight: number;
  fovDeg?: number;
}): ProjectedPoint2D {
  const {
    pointEnu,
    centerEnu,
    bearingDeg,
    pitchDeg,
    zoom,
    lat,
    viewportWidth,
    viewportHeight,
    fovDeg = 36.87,
  } = params;

  const { cameraPosEnu, lookDir, rightDir, upDir, focalLengthPx } = computeCameraGeometryEnu({
    centerEnu,
    bearingDeg,
    pitchDeg,
    zoom,
    lat,
    viewportHeight,
    fovDeg,
  });

  const rel: Vec3 = [
    pointEnu[0] - cameraPosEnu[0],
    pointEnu[1] - cameraPosEnu[1],
    pointEnu[2] - cameraPosEnu[2],
  ];

  const depthMeters = dot3(rel, lookDir);
  if (depthMeters <= 1e-3) {
    return {
      screenX: NaN,
      screenY: NaN,
      ndcX: NaN,
      ndcY: NaN,
      depthMeters,
      inFront: false,
    };
  }

  const xProj = dot3(rel, rightDir);
  const yProj = dot3(rel, upDir);

  const screenX = viewportWidth * 0.5 + (xProj / depthMeters) * focalLengthPx;
  const screenY = viewportHeight * 0.5 - (yProj / depthMeters) * focalLengthPx;
  const ndcX = (screenX / viewportWidth) * 2 - 1;
  const ndcY = 1 - (screenY / viewportHeight) * 2;

  return {
    screenX,
    screenY,
    ndcX,
    ndcY,
    depthMeters,
    inFront: true,
  };
}

export const MIN_3D_PITCH_DEG = 45;

export interface SafeViewportRegion {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  centerX: number;
  centerY: number;
  usableWidth: number;
  usableHeight: number;
  hudAvoidanceActive: boolean;
}

/**
 * Computes the largest comfortable open region inside the viewport that avoids the top-left
 * controls panel: uses the area to the right of the HUD on landscape screens and the full-width
 * area below the HUD on portrait/narrow screens so the moon is never pushed off the side.
 */
export function computeSafeViewportRegion(params: {
  viewportWidth: number;
  viewportHeight: number;
  controlsSafeLeftPx?: number;
  controlsSafeTopPx?: number;
}): SafeViewportRegion {
  const {
    viewportWidth,
    viewportHeight,
    controlsSafeLeftPx = 280,
    controlsSafeTopPx = 310,
  } = params;

  const safeWidth = Math.max(240, viewportWidth);
  const safeHeight = Math.max(240, viewportHeight);
  const edgeX = 16;
  const edgeY = 16;

  const rightMinX = controlsSafeLeftPx + 12;
  const widthRight = safeWidth - rightMinX - edgeX;
  const belowMinY = controlsSafeTopPx + 12;
  const heightBelow = safeHeight - belowMinY - edgeY;

  if (widthRight >= 260) {
    const minX = rightMinX;
    const maxX = safeWidth - edgeX;
    const minY = edgeY;
    const maxY = safeHeight - edgeY;
    const halfW = safeWidth * 0.5;
    const centerX =
      halfW >= minX + 80 && halfW <= maxX - 80 ? halfW : (minX + maxX) * 0.5;
    return {
      minX,
      maxX,
      minY,
      maxY,
      centerX,
      centerY: (minY + maxY) * 0.49,
      usableWidth: maxX - minX,
      usableHeight: maxY - minY,
      hudAvoidanceActive: true,
    };
  }

  if (heightBelow >= 200) {
    const minX = edgeX;
    const maxX = safeWidth - edgeX;
    const minY = belowMinY;
    const maxY = safeHeight - edgeY;
    return {
      minX,
      maxX,
      minY,
      maxY,
      centerX: safeWidth * 0.5,
      centerY: (minY + maxY) * 0.5,
      usableWidth: maxX - minX,
      usableHeight: maxY - minY,
      hudAvoidanceActive: true,
    };
  }

  const minX = edgeX;
  const maxX = safeWidth - edgeX;
  const minY = edgeY;
  const maxY = safeHeight - edgeY;
  return {
    minX,
    maxX,
    minY,
    maxY,
    centerX: safeWidth * 0.5,
    centerY: safeHeight * 0.5,
    usableWidth: maxX - minX,
    usableHeight: maxY - minY,
    hudAvoidanceActive: false,
  };
}

/**
 * Computes a viewport-aware display distance along the true astronomical moon ray so the moon
 * never shoots above the viewport at high altitudes, off the sides on portrait screens,
 * or behind the camera when orbiting around the initial spot.
 */
export function computeEffectiveMoonDistanceMeters(params: {
  lat: number;
  zoom: number;
  altitudeDeg: number;
  azimuthDeg?: number;
  bearingDeg?: number;
  viewportWidth?: number;
  viewportHeight: number;
  pitchDeg?: number;
  fovDeg?: number;
  controlsSafeLeftPx?: number;
  controlsSafeTopPx?: number;
}): number {
  const {
    lat,
    zoom,
    altitudeDeg,
    azimuthDeg = 0,
    bearingDeg = azimuthDeg,
    viewportWidth = 1024,
    viewportHeight,
    pitchDeg = 68,
    fovDeg = 36.87,
    controlsSafeLeftPx = 280,
    controlsSafeTopPx = 310,
  } = params;
  const baseDistance = computeScaleForZoom(zoom).visualDistanceMeters;
  if (altitudeDeg <= 0) {
    return baseDistance;
  }

  const mpp = getMetersPerPixel(lat, zoom);
  const safeWidth = Math.max(240, viewportWidth);
  const safeHeight = Math.max(240, viewportHeight);
  const region = computeSafeViewportRegion({
    viewportWidth: safeWidth,
    viewportHeight: safeHeight,
    controlsSafeLeftPx,
    controlsSafeTopPx,
  });

  const altRad = altitudeDeg * DEG_TO_RAD;
  const pitchRad = pitchDeg * DEG_TO_RAD;
  const deltaBearingRad = (azimuthDeg - bearingDeg) * DEG_TO_RAD;

  const cosAlt = Math.cos(altRad);
  const sinAlt = Math.sin(altRad);
  const cosPitch = Math.cos(pitchRad);
  const sinPitch = Math.sin(pitchRad);
  const cosDelta = Math.cos(deltaBearingRad);
  const sinDelta = Math.sin(deltaBearingRad);

  // Exact unit moon ray components in the camera's right / up / look basis
  const mRight = Math.abs(cosAlt * sinDelta);
  const mUp = Math.abs(cosAlt * cosDelta * cosPitch + sinAlt * sinPitch);
  const mLook = cosAlt * cosDelta * sinPitch - sinAlt * cosPitch;

  const focalLengthPx = (safeHeight * 0.5) / Math.tan((fovDeg * 0.5) * DEG_TO_RAD);

  // When mLook < 0, the moon is closer to the camera than the initial spot, which magnifies
  // its projected screen offset. Limit D_px so perspective magnification stays bounded (<= 1.38x)
  // and the moon never clips behind the camera even at zenith or 180° opposite bearing.
  const maxDepthSafeRayPx = mLook < -0.05 ? (focalLengthPx * 0.28) / -mLook : Infinity;
  const perspectiveBoost = mLook < 0 ? 1.24 : 1.0;

  const spanFactor = Math.max(0.32, mUp);
  const targetVerticalSpanPx = clamp(region.usableHeight * 0.34, 80, safeHeight * 0.38);
  const idealRayPx = targetVerticalSpanPx / (spanFactor * perspectiveBoost);

  // Reserve room for the full moon disk radius (~22-40px) + origin marker + edge margins
  const estMoonRadiusPx = clamp(Math.min(region.usableWidth, region.usableHeight) * 0.058, 22, 40);
  const maxSafeVertSpanPx = Math.max(48, region.usableHeight - estMoonRadiusPx * 2 - 44);
  const maxSafeHorizSpanPx = Math.max(48, region.usableWidth - estMoonRadiusPx * 2 - 40);

  const maxVertRayPx =
    mUp > 0.08 ? maxSafeVertSpanPx / (mUp * perspectiveBoost) : safeHeight * 0.65;
  const maxLateralRayPx =
    mRight > 0.05 ? maxSafeHorizSpanPx / (mRight * perspectiveBoost) : Infinity;

  const minRayPx = Math.min(region.usableWidth, region.usableHeight) * 0.2;
  const maxRayPx = Math.min(
    baseDistance / mpp,
    safeHeight * 0.65,
    maxVertRayPx,
    maxLateralRayPx,
    maxDepthSafeRayPx
  );
  const clampedRayPx = clamp(idealRayPx, Math.min(minRayPx, maxRayPx), maxRayPx);

  return Math.max(15, clampedRayPx * mpp);
}

/**
 * Computes an optimal sphere radius (in world meters) so the moon's craters and illuminated phase
 * remain clearly visible (~44-80px diameter) without crowding narrow portrait or short viewports.
 */
export function computeClearMoonRadiusMeters(params: {
  depthMeters: number;
  viewportWidth: number;
  viewportHeight: number;
  fovDeg?: number;
  baseMoonRadiusMeters: number;
  controlsSafeLeftPx?: number;
  controlsSafeTopPx?: number;
}): number {
  const {
    depthMeters,
    viewportWidth,
    viewportHeight,
    fovDeg = 36.87,
    baseMoonRadiusMeters,
    controlsSafeLeftPx = 280,
    controlsSafeTopPx = 310,
  } = params;

  if (!Number.isFinite(depthMeters) || depthMeters <= 1) {
    return baseMoonRadiusMeters;
  }

  const safeHeight = Math.max(240, viewportHeight);
  const safeWidth = Math.max(240, viewportWidth);
  const region = computeSafeViewportRegion({
    viewportWidth: safeWidth,
    viewportHeight: safeHeight,
    controlsSafeLeftPx,
    controlsSafeTopPx,
  });
  const focalLengthPx = (safeHeight * 0.5) / Math.tan((fovDeg * 0.5) * DEG_TO_RAD);
  const desiredRadiusPx = clamp(
    Math.min(region.usableWidth, region.usableHeight) * 0.058,
    22,
    40
  );
  const screenMatchedRadius = (desiredRadiusPx * depthMeters) / focalLengthPx;

  return clamp(
    screenMatchedRadius,
    baseMoonRadiusMeters * 1.1,
    Math.max(baseMoonRadiusMeters * 4.5, screenMatchedRadius)
  );
}

/**
 * Computes camera bearing, pitch, zoom, and center so that:
 * 1) The view is ALWAYS oblique 3D (pitch >= MIN_3D_PITCH_DEG = 45°, never top-down) so the
 *    vertical elevation angle of the moon and 3D buildings are clearly visible,
 * 2) When the moon is above the horizon, both the initial spot and the full moon disk are
 *    strictly inside the viewport (across landscape, portrait, square, and ultrawide screens)
 *    and clear of the top-left HUD controls panel whenever space permits, and
 * 3) When `isCameraOccluded` is provided, the camera orbits/adjusts within 3D pitch bounds so
 *    no building occludes the initial spot.
 */
export function computeMoonFramingCamera(params: {
  observerLat: number;
  observerLng: number;
  altitudeDeg: number;
  azimuthDeg: number;
  viewportWidth: number;
  viewportHeight: number;
  baseZoom?: number;
  fovDeg?: number;
  controlsSafeLeftPx?: number;
  controlsSafeTopPx?: number;
  isCameraOccluded?: (cameraPosEnu: Vec3) => boolean;
}): MoonCameraFraming {
  const {
    observerLat,
    observerLng,
    altitudeDeg,
    azimuthDeg,
    viewportWidth,
    viewportHeight,
    baseZoom = 17.5,
    fovDeg = 36.87,
    controlsSafeLeftPx = 280,
    controlsSafeTopPx = 310,
    isCameraOccluded,
  } = params;

  const baseBearing = ((azimuthDeg % 360) + 360) % 360;
  const safeWidth = Math.max(240, viewportWidth);
  const safeHeight = Math.max(240, viewportHeight);
  const metersPerDegLng = (EARTH_EQUATORIAL_CIRCUMFERENCE * Math.cos(observerLat * DEG_TO_RAD)) / 360;
  const region = computeSafeViewportRegion({
    viewportWidth: safeWidth,
    viewportHeight: safeHeight,
    controlsSafeLeftPx,
    controlsSafeTopPx,
  });

  // Below horizon: place initial spot cleanly inside the HUD-safe region with oblique 3D pitch (>= MIN_3D_PITCH_DEG)
  if (altitudeDeg <= 0) {
    const scale = computeScaleForZoom(baseZoom);
    const defaultPitch = 65;

    const solveOriginCenter = (bearing: number, pitch: number, zoom: number): Vec3 => {
      const bRad = bearing * DEG_TO_RAD;
      const forwardH: Vec3 = [Math.sin(bRad), Math.cos(bRad), 0];
      const rightH: Vec3 = [Math.cos(bRad), -Math.sin(bRad), 0];
      const { focalLengthPx, cameraToCenterMeters } = computeCameraGeometryEnu({
        centerEnu: [0, 0, 0],
        bearingDeg: bearing,
        pitchDeg: pitch,
        zoom,
        lat: observerLat,
        viewportHeight: safeHeight,
        fovDeg,
      });
      const targetNdcY = 1 - (region.centerY / safeHeight) * 2;
      let fwd = 0;
      let right = 0;
      let lo = -cameraToCenterMeters * 0.45;
      let hi = cameraToCenterMeters * 0.45;
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) * 0.5;
        const proj = projectEnuPointToViewport({
          pointEnu: [0, 0, 0],
          centerEnu: [forwardH[0] * mid, forwardH[1] * mid, 0],
          bearingDeg: bearing,
          pitchDeg: pitch,
          zoom,
          lat: observerLat,
          viewportWidth: safeWidth,
          viewportHeight: safeHeight,
          fovDeg,
        });
        if (!proj.inFront) {
          hi = mid;
          continue;
        }
        fwd = mid;
        if (proj.ndcY > targetNdcY) lo = mid;
        else hi = mid;
      }
      for (let iter = 0; iter < 4; iter++) {
        const proj = projectEnuPointToViewport({
          pointEnu: [0, 0, 0],
          centerEnu: [forwardH[0] * fwd + rightH[0] * right, forwardH[1] * fwd + rightH[1] * right, 0],
          bearingDeg: bearing,
          pitchDeg: pitch,
          zoom,
          lat: observerLat,
          viewportWidth: safeWidth,
          viewportHeight: safeHeight,
          fovDeg,
        });
        if (!proj.inFront) break;
        const errX = proj.screenX - region.centerX;
        if (Math.abs(errX) < 0.5) break;
        right += (errX / focalLengthPx) * cameraToCenterMeters;
      }
      return [forwardH[0] * fwd + rightH[0] * right, forwardH[1] * fwd + rightH[1] * right, 0];
    };

    let bestBearing = baseBearing;
    let bestPitch = defaultPitch;
    let bestZoom = baseZoom;
    let bestCenterEnu = solveOriginCenter(baseBearing, defaultPitch, baseZoom);

    if (isCameraOccluded) {
      const bearingOffsets = [0, 20, -20, 45, -45, 75, -75, 110, -110, 145, -145, 180];
      const pitchCandidates = [65, 58, 52, MIN_3D_PITCH_DEG];
      const zoomCandidates = [baseZoom, Math.min(18.6, baseZoom + 0.8)];
      let bestScore = Infinity;

      for (const zoom of zoomCandidates) {
        for (const pitch of pitchCandidates) {
          for (const deltaB of bearingOffsets) {
            const candBearing = (((baseBearing + deltaB) % 360) + 360) % 360;
            const centerEnu = solveOriginCenter(candBearing, pitch, zoom);
            const { cameraPosEnu } = computeCameraGeometryEnu({
              centerEnu,
              bearingDeg: candBearing,
              pitchDeg: pitch,
              zoom,
              lat: observerLat,
              viewportHeight: safeHeight,
              fovDeg,
            });
            if (!isCameraOccluded(cameraPosEnu)) {
              const score =
                Math.abs(deltaB) +
                Math.abs(pitch - defaultPitch) * 1.4 +
                Math.abs(zoom - baseZoom) * 35;
              if (score < bestScore) {
                bestScore = score;
                bestBearing = candBearing;
                bestPitch = pitch;
                bestZoom = zoom;
                bestCenterEnu = centerEnu;
              }
            }
          }
          if (bestScore < 25) break;
        }
        if (bestScore < Infinity) break;
      }
    }

    return {
      centerLng: observerLng + bestCenterEnu[0] / metersPerDegLng,
      centerLat: observerLat + bestCenterEnu[1] / METERS_PER_DEGREE_LAT,
      zoom: bestZoom,
      pitch: Math.max(MIN_3D_PITCH_DEG, bestPitch),
      bearing: bestBearing,
      visualDistanceMeters: scale.visualDistanceMeters,
      moonRadiusMeters: scale.moonRadius,
    };
  }

  // Smoothly pitch from 78° for low-horizon moons down to 60° for near-zenith moons (always oblique 3D)
  const basePitch = clamp(78 - (altitudeDeg / 90) * 18, 60, 78);

  const targetScreenX = region.centerX;
  const targetAvgNdcY = 1 - (region.centerY / safeHeight) * 2;

  const overlapsHud = (x: number, y: number, radiusPx: number): boolean => {
    if (!region.hudAvoidanceActive) return false;
    return x - radiusPx < controlsSafeLeftPx + 6 && y - radiusPx < controlsSafeTopPx + 6;
  };

  interface EvaluatedCandidate {
    framing: MoonCameraFraming;
    occluded: boolean;
    insideSafeRegion: boolean;
    insideViewport: boolean;
    separatedFromOrigin: boolean;
    score: number;
  }

  const evaluateCandidate = (
    deltaBearing: number,
    pitch: number,
    zoom: number
  ): EvaluatedCandidate => {
    const safePitch = Math.max(MIN_3D_PITCH_DEG, pitch);
    const bearing = (((baseBearing + deltaBearing) % 360) + 360) % 360;
    const baseMoonRadius = computeScaleForZoom(zoom).moonRadius;
    const visualDistanceMeters = computeEffectiveMoonDistanceMeters({
      lat: observerLat,
      zoom,
      altitudeDeg,
      azimuthDeg,
      bearingDeg: bearing,
      viewportWidth: safeWidth,
      viewportHeight: safeHeight,
      pitchDeg: safePitch,
      fovDeg,
      controlsSafeLeftPx,
      controlsSafeTopPx,
    });
    const moonEnu = azimuthAltitudeToEnu(azimuthDeg, altitudeDeg, visualDistanceMeters);

    const bRad = bearing * DEG_TO_RAD;
    const forwardHorizontal: Vec3 = [Math.sin(bRad), Math.cos(bRad), 0];
    const rightHorizontal: Vec3 = [Math.cos(bRad), -Math.sin(bRad), 0];

    const { focalLengthPx, cameraToCenterMeters } = computeCameraGeometryEnu({
      centerEnu: [0, 0, 0],
      bearingDeg: bearing,
      pitchDeg: safePitch,
      zoom,
      lat: observerLat,
      viewportHeight: safeHeight,
      fovDeg,
    });

    let forwardShift = 0;
    let rightShift = 0;

    // Alternating passes center both vertical (forwardShift) and horizontal (rightShift) midpoints
    // inside the safe region even when bearing differs from moon azimuth or on portrait viewports.
    for (let pass = 0; pass < 2; pass++) {
      let lo = -cameraToCenterMeters * 0.55;
      let hi = cameraToCenterMeters * 0.72;
      let bestMid = forwardShift;

      for (let i = 0; i < 16; i++) {
        const mid = (lo + hi) * 0.5;
        const centerEnu: Vec3 = [
          forwardHorizontal[0] * mid + rightHorizontal[0] * rightShift,
          forwardHorizontal[1] * mid + rightHorizontal[1] * rightShift,
          0,
        ];
        const originProj = projectEnuPointToViewport({
          pointEnu: [0, 0, 0],
          centerEnu,
          bearingDeg: bearing,
          pitchDeg: safePitch,
          zoom,
          lat: observerLat,
          viewportWidth: safeWidth,
          viewportHeight: safeHeight,
          fovDeg,
        });
        const moonProj = projectEnuPointToViewport({
          pointEnu: moonEnu,
          centerEnu,
          bearingDeg: bearing,
          pitchDeg: safePitch,
          zoom,
          lat: observerLat,
          viewportWidth: safeWidth,
          viewportHeight: safeHeight,
          fovDeg,
        });

        if (!originProj.inFront || !moonProj.inFront) {
          hi = mid;
          continue;
        }

        const avgNdcY = (originProj.ndcY + moonProj.ndcY) * 0.5;
        bestMid = mid;
        if (avgNdcY > targetAvgNdcY) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      forwardShift = bestMid;

      for (let iter = 0; iter < 5; iter++) {
        const centerEnu: Vec3 = [
          forwardHorizontal[0] * forwardShift + rightHorizontal[0] * rightShift,
          forwardHorizontal[1] * forwardShift + rightHorizontal[1] * rightShift,
          0,
        ];
        const originProj = projectEnuPointToViewport({
          pointEnu: [0, 0, 0],
          centerEnu,
          bearingDeg: bearing,
          pitchDeg: safePitch,
          zoom,
          lat: observerLat,
          viewportWidth: safeWidth,
          viewportHeight: safeHeight,
          fovDeg,
        });
        const moonProj = projectEnuPointToViewport({
          pointEnu: moonEnu,
          centerEnu,
          bearingDeg: bearing,
          pitchDeg: safePitch,
          zoom,
          lat: observerLat,
          viewportWidth: safeWidth,
          viewportHeight: safeHeight,
          fovDeg,
        });
        if (!originProj.inFront || !moonProj.inFront) break;
        const avgScreenX = (originProj.screenX + moonProj.screenX) * 0.5;
        const errX = avgScreenX - targetScreenX;
        if (Math.abs(errX) < 0.5) break;
        rightShift += (errX / focalLengthPx) * cameraToCenterMeters;
      }
    }

    const centerEnu: Vec3 = [
      forwardHorizontal[0] * forwardShift + rightHorizontal[0] * rightShift,
      forwardHorizontal[1] * forwardShift + rightHorizontal[1] * rightShift,
      0,
    ];
    const { cameraPosEnu } = computeCameraGeometryEnu({
      centerEnu,
      bearingDeg: bearing,
      pitchDeg: safePitch,
      zoom,
      lat: observerLat,
      viewportHeight: safeHeight,
      fovDeg,
    });
    const originProj = projectEnuPointToViewport({
      pointEnu: [0, 0, 0],
      centerEnu,
      bearingDeg: bearing,
      pitchDeg: safePitch,
      zoom,
      lat: observerLat,
      viewportWidth: safeWidth,
      viewportHeight: safeHeight,
      fovDeg,
    });
    const moonProj = projectEnuPointToViewport({
      pointEnu: moonEnu,
      centerEnu,
      bearingDeg: bearing,
      pitchDeg: safePitch,
      zoom,
      lat: observerLat,
      viewportWidth: safeWidth,
      viewportHeight: safeHeight,
      fovDeg,
    });

    const moonRadiusMeters = computeClearMoonRadiusMeters({
      depthMeters: moonProj.depthMeters,
      viewportWidth: safeWidth,
      viewportHeight: safeHeight,
      fovDeg,
      baseMoonRadiusMeters: baseMoonRadius,
      controlsSafeLeftPx,
      controlsSafeTopPx,
    });
    const moonRadiusPx = moonProj.inFront
      ? (moonRadiusMeters / moonProj.depthMeters) * focalLengthPx
      : 0;

    const originInsideViewport =
      originProj.inFront &&
      originProj.screenX >= 16 &&
      originProj.screenX <= safeWidth - 16 &&
      originProj.screenY >= 16 &&
      originProj.screenY <= safeHeight - 16;

    const moonInsideViewport =
      moonProj.inFront &&
      moonProj.screenX - moonRadiusPx >= 10 &&
      moonProj.screenX + moonRadiusPx <= safeWidth - 10 &&
      moonProj.screenY - moonRadiusPx >= 10 &&
      moonProj.screenY + moonRadiusPx <= safeHeight - 10;

    const insideViewport = originInsideViewport && moonInsideViewport;
    const insideSafeRegion =
      insideViewport &&
      !overlapsHud(originProj.screenX, originProj.screenY, 10) &&
      !overlapsHud(moonProj.screenX, moonProj.screenY, moonRadiusPx);

    const separationPx =
      originProj.inFront && moonProj.inFront
        ? Math.hypot(moonProj.screenX - originProj.screenX, moonProj.screenY - originProj.screenY)
        : 0;
    const separatedFromOrigin = separationPx >= moonRadiusPx + 14;

    const occluded = isCameraOccluded ? isCameraOccluded(cameraPosEnu) : false;

    const score =
      Math.abs(deltaBearing) * 1.0 +
      Math.abs(safePitch - basePitch) * 1.4 +
      Math.abs(zoom - baseZoom) * 35 +
      (moonProj.inFront && originProj.inFront && moonProj.screenY >= originProj.screenY ? 25 : 0);

    return {
      framing: {
        centerLng: observerLng + centerEnu[0] / metersPerDegLng,
        centerLat: observerLat + centerEnu[1] / METERS_PER_DEGREE_LAT,
        zoom,
        pitch: safePitch,
        bearing,
        visualDistanceMeters,
        moonRadiusMeters,
      },
      occluded,
      insideSafeRegion,
      insideViewport,
      separatedFromOrigin,
      score,
    };
  };

  // Fast path: baseline directly behind observer toward the moon
  const baseline = evaluateCandidate(0, basePitch, baseZoom);
  if (
    !baseline.occluded &&
    baseline.insideSafeRegion &&
    baseline.separatedFromOrigin
  ) {
    return baseline.framing;
  }

  // Search oblique 3D bearing, pitch (>= MIN_3D_PITCH_DEG), and slight zoom adjustments.
  // Never drop below MIN_3D_PITCH_DEG (45°) so the vertical angle is always clearly visible,
  // and never pick an off-screen candidate over an on-screen one.
  const bearingOffsets = [0, 15, -15, 30, -30, 45, -45, 65, -65, 85, -85, 110, -110, 140, -140, 180];
  const rawPitches = [basePitch, Math.min(basePitch, 64), 56, 50, MIN_3D_PITCH_DEG];
  const pitchCandidates: number[] = [];
  for (const p of rawPitches) {
    const clampedP = Math.max(MIN_3D_PITCH_DEG, p);
    if (
      clampedP <= basePitch + 0.01 &&
      !pitchCandidates.some((existing) => Math.abs(existing - clampedP) < 1)
    ) {
      pitchCandidates.push(clampedP);
    }
  }
  const zoomCandidates = isCameraOccluded
    ? [baseZoom, Math.min(18.6, baseZoom + 0.8), Math.max(16.0, baseZoom - 0.6)]
    : [baseZoom, Math.max(16.0, baseZoom - 0.6)];

  let bestTier1: EvaluatedCandidate | null = null; // Unoccluded + safe region + separated
  let bestTier2: EvaluatedCandidate | null = null; // Unoccluded + inside viewport
  let bestTier3: EvaluatedCandidate | null = null; // Inside safe region + separated (even if courtyard occludes all 45°+ angles)
  let bestTier4: EvaluatedCandidate | null = null; // Inside viewport

  const consider = (cand: EvaluatedCandidate) => {
    if (!cand.occluded && cand.insideSafeRegion && cand.separatedFromOrigin) {
      if (!bestTier1 || cand.score < bestTier1.score) bestTier1 = cand;
    } else if (!cand.occluded && cand.insideViewport) {
      if (!bestTier2 || cand.score < bestTier2.score) bestTier2 = cand;
    } else if (cand.insideSafeRegion && cand.separatedFromOrigin) {
      if (!bestTier3 || cand.score < bestTier3.score) bestTier3 = cand;
    } else if (cand.insideViewport) {
      if (!bestTier4 || cand.score < bestTier4.score) bestTier4 = cand;
    }
  };

  consider(baseline);

  for (const zoom of zoomCandidates) {
    for (const pitch of pitchCandidates) {
      for (const deltaB of bearingOffsets) {
        if (deltaB === 0 && Math.abs(pitch - basePitch) < 0.01 && Math.abs(zoom - baseZoom) < 0.01) {
          continue;
        }
        consider(evaluateCandidate(deltaB, pitch, zoom));
      }
      if (bestTier1 && bestTier1.score < 32) {
        break;
      }
    }
    if (bestTier1 && bestTier1.score < 45) {
      break;
    }
  }

  return (
    bestTier1?.framing ??
    bestTier2?.framing ??
    bestTier3?.framing ??
    bestTier4?.framing ??
    baseline.framing
  );
}

/**
 * Builds a right-handed sky-aligned orthonormal basis [right, up, forward] for a viewing ray.
 */
function buildSkyAlignedBasis(forwardUnit: Vec3, fallbackAzimuthDeg: number): {
  right: Vec3;
  up: Vec3;
  forward: Vec3;
} {
  const worldUp: Vec3 = [0, 0, 1];
  let right = cross3(forwardUnit, worldUp);
  if (Math.hypot(right[0], right[1], right[2]) < 1e-4) {
    const azRad = fallbackAzimuthDeg * DEG_TO_RAD;
    right = [Math.cos(azRad), -Math.sin(azRad), 0];
  } else {
    right = normalize3(right);
  }
  const up = normalize3(cross3(right, forwardUnit));
  return { right, up, forward: forwardUnit };
}

/**
 * Computes the camera-parallax-compensated sun light direction, adaptive crescent intensity,
 * and 4x4 orientation matrix so that from the 3D map camera's viewpoint:
 * 1) The Moon's recognizable near-side textured face points directly toward the viewer, and
 * 2) The illuminated portion (lunar phase & sunlit limb angle) matches what an Earth observer sees
 *    without distortion from the close-range 3D map camera parallax.
 */
export function computeCameraAdjustedMoonAppearance(params: {
  moonAzimuthDeg: number;
  moonAltitudeDeg: number;
  sunDirectionEnu: Vec3;
  cameraPosEnu: Vec3;
  moonPosEnu: Vec3;
}): CameraAdjustedMoonAppearance {
  const { moonAzimuthDeg, moonAltitudeDeg, sunDirectionEnu, cameraPosEnu, moonPosEnu } = params;

  const vObs = azimuthAltitudeToEnu(moonAzimuthDeg, moonAltitudeDeg, 1);
  const sunUnit = normalize3(sunDirectionEnu);
  const vCam = normalize3([
    moonPosEnu[0] - cameraPosEnu[0],
    moonPosEnu[1] - cameraPosEnu[1],
    moonPosEnu[2] - cameraPosEnu[2],
  ]);

  const obsBasis = buildSkyAlignedBasis(vObs, moonAzimuthDeg);
  const camBasis = buildSkyAlignedBasis(vCam, moonAzimuthDeg);

  // Express the true Sun vector in the observer's moon-view frame, then map into the camera's moon-view frame
  const sRight = dot3(sunUnit, obsBasis.right);
  const sUp = dot3(sunUnit, obsBasis.up);
  const sForward = dot3(sunUnit, obsBasis.forward);

  const effectiveSunDir = normalize3([
    sRight * camBasis.right[0] + sUp * camBasis.up[0] + sForward * camBasis.forward[0],
    sRight * camBasis.right[1] + sUp * camBasis.up[1] + sForward * camBasis.forward[1],
    sRight * camBasis.right[2] + sUp * camBasis.up[2] + sForward * camBasis.forward[2],
  ]);

  // DirectionalLight.direction points in the travel direction of light rays (from Sun toward Moon)
  const sunLightDirection: Vec3 = [
    -effectiveSunDir[0],
    -effectiveSunDir[1],
    -effectiveSunDir[2],
  ];

  // Illuminated fraction seen from Earth: 1 at full moon (sForward = -1), 0 at new moon (sForward = +1)
  const illuminationFraction = clamp((1 - sForward) * 0.5, 0, 1);

  // Compensate Lambertian falloff on thin crescents (mimicking real lunar retroreflection)
  // so thin crescents stay brightly legible while gibbous/full moons preserve crisp crater detail
  const maxFrontHemisphereDot = sForward > 0 ? Math.sqrt(Math.max(0, 1 - sForward * sForward)) : 1;
  const sunLightIntensity = clamp(2.05 / Math.max(0.45, maxFrontHemisphereDot), 2.05, 4.2);

  // Column-major 4x4 rotation matrix for luma.gl SphereGeometry:
  // Local -X (u=0.5 near-side center) -> -vCam (faces camera), so local +X -> +vCam
  // Local +Y (north pole) -> +camBasis.up
  // Local +Z -> +camBasis.right (forward x up = +right, so det = +1 preserving CCW front faces)
  const moonTransformMatrix = [
    camBasis.forward[0], camBasis.forward[1], camBasis.forward[2], 0,
    camBasis.up[0],      camBasis.up[1],      camBasis.up[2],      0,
    camBasis.right[0],   camBasis.right[1],   camBasis.right[2],   0,
    0,                   0,                   0,                   1,
  ];

  return {
    sunLightDirection,
    sunLightIntensity,
    moonTransformMatrix,
    illuminationFraction,
  };
}

