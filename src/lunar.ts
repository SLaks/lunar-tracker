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

export interface ParsedCoordinates {
  latitude: number;
  longitude: number;
}

/**
 * Extracts a (latitude, longitude) coordinate pair from an arbitrary string such as:
 * - "37.42182, -122.08444" or "40.6985 -73.6523"
 * - "lat: 51.5074, lng: -0.1278" or "Building 43 at (37.42182, -122.08444)"
 * - "37.42182° N, 122.08444° W" (honors N/S/E/W cardinal signs)
 * - Google Maps / Apple Maps URLs ("https://www.google.com/maps/@40.7484,-73.9857,17z")
 *
 * Returns null if no valid latitude [-90, 90] and longitude [-180, 180] pair is found.
 */
export function parseCoordinatesFromText(input: string): ParsedCoordinates | null {
  if (!input || typeof input !== 'string') return null;

  // Normalize Unicode minus/en-dash signs so copy-pasted negative coordinates parse cleanly
  const normalized = input.replace(/[\u2212\u2013]/g, '-');

  // Prefer explicit @lat,lng coordinates when pasting Google Maps-style URLs
  const atMatch = normalized.match(/@([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return { latitude: lat, longitude: lng };
    }
  }

  interface NumberToken {
    value: number;
    hasDecimal: boolean;
    cardinal: 'N' | 'S' | 'E' | 'W' | null;
  }

  const tokens: NumberToken[] = [];
  const tokenRegex = /([+-]?(?:\d+(?:\.\d+)?|\.\d+))(?:\s*°?\s*([NSEW])(?![A-Za-z]))?/gi;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(normalized)) !== null) {
    const rawNum = match[1];
    const value = Number(rawNum);
    if (!Number.isFinite(value)) continue;
    const cardinal = match[2] ? (match[2].toUpperCase() as 'N' | 'S' | 'E' | 'W') : null;
    tokens.push({
      value,
      hasDecimal: rawNum.includes('.'),
      cardinal,
    });
  }

  if (tokens.length < 2) return null;

  const toPair = (a: NumberToken, b: NumberToken): ParsedCoordinates | null => {
    let lat = a.value;
    let lng = b.value;
    if (a.cardinal === 'S') lat = -Math.abs(lat);
    else if (a.cardinal === 'N') lat = Math.abs(lat);
    if (b.cardinal === 'W') lng = -Math.abs(lng);
    else if (b.cardinal === 'E') lng = Math.abs(lng);

    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return { latitude: lat, longitude: lng };
    }
    return null;
  };

  // First pass: prefer adjacent pairs where both numbers include decimals (avoids street/building numbers like "Building 43: 37.42, -122.08")
  for (let i = 0; i < tokens.length - 1; i++) {
    if (tokens[i].hasDecimal && tokens[i + 1].hasDecimal) {
      const pair = toPair(tokens[i], tokens[i + 1]);
      if (pair) return pair;
    }
  }

  // Second pass: fall back to the first valid adjacent pair (supports integer coordinates like "40, -73")
  for (let i = 0; i < tokens.length - 1; i++) {
    const pair = toPair(tokens[i], tokens[i + 1]);
    if (pair) return pair;
  }

  return null;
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
/**
 * Preferred camera bearing offset from the Moon's azimuth (degrees).
 * Viewing the sightline from a three-quarter side profile (~68° off-azimuth) prevents
 * head-on foreshortening so the Moon's vertical elevation angle above surrounding buildings
 * is immediately legible while keeping forward 3D depth across the neighborhood.
 */
export const PREFERRED_SIDE_BEARING_OFFSET_DEG = 68;
/** Minimum off-azimuth angle (from 0°/180°) considered clearly un-foreshortened. */
export const MIN_SIDE_PROFILE_OFFSET_DEG = 35;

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
  const { visualDistanceMeters: baseDistance, moonRadius: baseMoonRadius } =
    computeScaleForZoom(zoom);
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

  // Centering the (origin, moon) vertical midpoint shifts the camera center forward along the ground
  // plane by ~mUp/(2*cosPitch), bringing both endpoints closer to the camera by ~(mUp*tanPitch - mLook)/2.
  // Accounting for this exact depth reduction prevents lateral overflow on narrow portrait viewports.
  const tanPitch = Math.min(5.5, sinPitch / Math.max(0.12, cosPitch));
  const depthShrinkCoeff = Math.max(0, mUp * tanPitch - mLook);

  const spanFactor = Math.max(0.32, mUp);
  const targetVerticalSpanPx = clamp(region.usableHeight * 0.34, 80, safeHeight * 0.38);
  const idealRayPx = targetVerticalSpanPx / (spanFactor * perspectiveBoost);

  // Reserve room for the full moon disk radius (~22-40px, or higher when zoomed in) + origin marker + edge margins
  const desiredRadiusPx = clamp(Math.min(region.usableWidth, region.usableHeight) * 0.058, 22, 40);
  const minFloorRadiusPx = (baseMoonRadius * 1.1) / (mpp * 0.8);
  const estMoonRadiusPx = Math.min(
    Math.min(region.usableWidth, region.usableHeight) * 0.16,
    Math.max(desiredRadiusPx, minFloorRadiusPx)
  );
  const maxSafeVertSpanPx = Math.max(48, region.usableHeight - estMoonRadiusPx * 2 - 44);
  const maxSafeHorizSpanPx = Math.max(48, region.usableWidth - estMoonRadiusPx * 2 - 40);

  const maxVertRayPx =
    mUp > 0.08 ? maxSafeVertSpanPx / (mUp * perspectiveBoost) : safeHeight * 0.65;
  const lateralDenom =
    mRight * (mLook < 0 ? 1.06 : 1.04) +
    (maxSafeHorizSpanPx / (2 * focalLengthPx)) * depthShrinkCoeff;
  const maxLateralRayPx = mRight > 0.05 ? maxSafeHorizSpanPx / lateralDenom : Infinity;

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
 * Computes initial-viewport camera bearing, pitch, zoom, and center satisfying all framing specs:
 *
 * - **C1 (Vertical angle clarity / three-quarter side profile):** Prefers a bearing offset of
 *   `±PREFERRED_SIDE_BEARING_OFFSET_DEG` (±68°) from the Moon's azimuth so the 3D sightline
 *   sweeps diagonally across the viewport instead of foreshortening into a vertical line,
 *   making the Moon's vertical elevation angle immediately readable across low, mid, and high
 *   altitudes (preferring +68° — observer lower-right, Moon upper-left — on ties, and mirroring
 *   to -68° whenever HUD or building geometry favors it).
 * - **C2 (Oblique 3D pitch):** Always keeps `pitch >= MIN_3D_PITCH_DEG` (45°, never top-down),
 *   smoothly ranging from 78° near the horizon to 60° near zenith.
 * - **C3 (Distance parity):** Uses `computeEffectiveMoonDistanceMeters()` identically to the live
 *   renderer so framed and rendered Moon positions match exactly.
 * - **C4 (Observer in bounds):** Keeps the observer spot in front of the camera with >= 16px margin.
 * - **C5 (Full Moon disk in bounds):** Keeps `moonCenter ± moonRadiusPx` in front of the camera
 *   with >= 10px margin across landscape, portrait, square, and ultrawide viewports.
 * - **C6 (Vertical order, separation & legibility):** Keeps the Moon visually above the observer
 *   (`moonScreenY < originScreenY`), separated by `>= moonRadiusPx + 14px`, with radius >= 22px.
 * - **C7 (HUD avoidance):** Keeps observer and full Moon disk clear of the top-left HUD rectangle
 *   whenever safe space exists (right of HUD on landscape; centered below HUD on portrait).
 * - **C8 (Building occlusion avoidance):** When `isCameraOccluded` is provided, searches oblique
 *   3D bearings/pitches/zooms so no foreground building occludes the observer spot.
 * - **C9 (Below-horizon continuity):** When `altitudeDeg <= 0`, frames the observer spot cleanly
 *   in the HUD-safe region with oblique 3D pitch and the same +68° side-profile bearing so
 *   moonrise/moonset transitions do not snap-rotate the camera.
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

  // Candidate bearing offsets ordered outward from the preferred three-quarter side profiles (±68°),
  // reserving foreshortened head-on (0°) and tail-on (180°) angles strictly as last-resort fallbacks.
  const sideBearingOffsets = [
    PREFERRED_SIDE_BEARING_OFFSET_DEG,
    -PREFERRED_SIDE_BEARING_OFFSET_DEG,
    55,
    -55,
    80,
    -80,
    45,
    -45,
    95,
    -95,
    35,
    -35,
    110,
    -110,
    25,
    -25,
    130,
    -130,
    15,
    -15,
    150,
    -150,
    0,
    180,
  ];

  const computeSideProfileBearingCost = (deltaBearing: number): number => {
    const absDelta = Math.abs(deltaBearing);
    const deviationFromIdeal = Math.abs(absDelta - PREFERRED_SIDE_BEARING_OFFSET_DEG);
    // Penalize near head-on (< 35°) or tail-on (> 145°) views where vertical elevation foreshortens
    const foreshorteningPenalty =
      absDelta < MIN_SIDE_PROFILE_OFFSET_DEG
        ? (MIN_SIDE_PROFILE_OFFSET_DEG - absDelta) * 1.2
        : absDelta > 180 - MIN_SIDE_PROFILE_OFFSET_DEG
          ? (absDelta - (180 - MIN_SIDE_PROFILE_OFFSET_DEG)) * 1.2
          : 0;
    // Tiny deterministic tie-breaker preferring +68° (Moon upper-left, observer lower-right) over -68°
    const tieBreak = deltaBearing < 0 ? 0.25 : 0;
    return deviationFromIdeal + foreshorteningPenalty + tieBreak;
  };

  // Below horizon: place initial spot cleanly inside the HUD-safe region with oblique 3D pitch (>= MIN_3D_PITCH_DEG)
  // and the same side-profile bearing offset so moonrise/moonset transitions stay smooth.
  if (altitudeDeg <= 0) {
    const scale = computeScaleForZoom(baseZoom);
    const defaultPitch = 65;

    const solveOriginCenter = (
      bearing: number,
      pitch: number,
      zoom: number
    ): { centerEnu: Vec3; cameraPosEnu: Vec3 } => {
      const bRad = bearing * DEG_TO_RAD;
      const pRad = pitch * DEG_TO_RAD;
      const sinB = Math.sin(bRad);
      const cosB = Math.cos(bRad);
      const sinP = Math.sin(pRad);
      const cosP = Math.cos(pRad);
      const lookX = sinB * sinP;
      const lookY = cosB * sinP;
      const lookZ = -cosP;

      const focalLengthPx = (safeHeight * 0.5) / Math.tan((fovDeg * 0.5) * DEG_TO_RAD);
      const cameraToCenterMeters = focalLengthPx * getMetersPerPixel(observerLat, zoom);
      const halfW = safeWidth * 0.5;
      const halfH = safeHeight * 0.5;
      const invHalfH = 2 / safeHeight;
      const targetNdcY = 1 - region.centerY * invHalfH;

      let fwd = 0;
      let lo = -cameraToCenterMeters * 0.45;
      let hi = cameraToCenterMeters * 0.45;
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) * 0.5;
        const depth = cameraToCenterMeters - mid * sinP;
        if (depth <= 1e-3) {
          hi = mid;
          continue;
        }
        const yProj = -mid * cosP;
        const screenY = halfH - (yProj / depth) * focalLengthPx;
        const ndcY = 1 - screenY * invHalfH;
        fwd = mid;
        if (ndcY > targetNdcY) lo = mid;
        else hi = mid;
      }

      const depthO = cameraToCenterMeters - fwd * sinP;
      const right = depthO > 1e-3 ? -((region.centerX - halfW) / focalLengthPx) * depthO : 0;

      const cx = sinB * fwd + cosB * right;
      const cy = cosB * fwd - sinB * right;
      return {
        centerEnu: [cx, cy, 0],
        cameraPosEnu: [
          cx - lookX * cameraToCenterMeters,
          cy - lookY * cameraToCenterMeters,
          -lookZ * cameraToCenterMeters,
        ],
      };
    };

    const preferredBelowBearing =
      (((baseBearing + PREFERRED_SIDE_BEARING_OFFSET_DEG) % 360) + 360) % 360;
    let bestBearing = preferredBelowBearing;
    let bestPitch = defaultPitch;
    let bestZoom = baseZoom;
    let bestCenterEnu = solveOriginCenter(preferredBelowBearing, defaultPitch, baseZoom).centerEnu;

    if (isCameraOccluded) {
      const pitchCandidates = [65, 58, 52, MIN_3D_PITCH_DEG];
      const zoomCandidates = [baseZoom, Math.min(18.6, baseZoom + 0.8)];
      let bestScore = Infinity;

      for (const zoom of zoomCandidates) {
        for (const pitch of pitchCandidates) {
          for (const deltaB of sideBearingOffsets) {
            const candBearing = (((baseBearing + deltaB) % 360) + 360) % 360;
            const { centerEnu, cameraPosEnu } = solveOriginCenter(candBearing, pitch, zoom);
            if (!isCameraOccluded(cameraPosEnu)) {
              const score =
                computeSideProfileBearingCost(deltaB) +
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
          if (bestScore < 20) break;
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

  const halfW = safeWidth * 0.5;
  const halfH = safeHeight * 0.5;
  const invHalfH = 2 / safeHeight;
  const focalLengthPx = halfH / Math.tan((fovDeg * 0.5) * DEG_TO_RAD);
  const targetScreenX = region.centerX;
  const targetAvgNdcY = 1 - region.centerY * invHalfH;

  // Precompute unit moon direction once across all candidate evaluations
  const [moonUnitE, moonUnitN, moonUnitU] = azimuthAltitudeToEnu(azimuthDeg, altitudeDeg, 1);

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
    moonAboveOrigin: boolean;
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

    const mx = moonUnitE * visualDistanceMeters;
    const my = moonUnitN * visualDistanceMeters;
    const mz = moonUnitU * visualDistanceMeters;

    const bRad = bearing * DEG_TO_RAD;
    const pRad = safePitch * DEG_TO_RAD;
    const sinB = Math.sin(bRad);
    const cosB = Math.cos(bRad);
    const sinP = Math.sin(pRad);
    const cosP = Math.cos(pRad);

    const lookX = sinB * sinP;
    const lookY = cosB * sinP;
    const lookZ = -cosP;
    const upX = sinB * cosP;
    const upY = cosB * cosP;
    const upZ = sinP;

    const cameraToCenterMeters = focalLengthPx * getMetersPerPixel(observerLat, zoom);

    // Precompute constant moon projections onto camera basis (exact algebraic identity)
    const mLook = mx * lookX + my * lookY + mz * lookZ;
    const mRight = mx * cosB - my * sinB;
    const mUp = mx * upX + my * upY + mz * upZ;

    // 1. Binary search forwardShift so vertical midpoint of (origin, moon) hits targetAvgNdcY
    // (depth and yProj are strictly independent of rightShift)
    let lo = -cameraToCenterMeters * 0.55;
    let hi = cameraToCenterMeters * 0.72;
    let forwardShift = 0;

    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) * 0.5;
      const depthO = cameraToCenterMeters - mid * sinP;
      const depthM = mLook + depthO;
      if (depthO <= 1e-3 || depthM <= 1e-3) {
        hi = mid;
        continue;
      }
      const yO = -mid * cosP;
      const yM = mUp - mid * cosP;
      const screenYO = halfH - (yO / depthO) * focalLengthPx;
      const screenYM = halfH - (yM / depthM) * focalLengthPx;
      const avgNdcY = 1 - (screenYO + screenYM) * 0.5 * invHalfH;
      forwardShift = mid;
      if (avgNdcY > targetAvgNdcY) {
        lo = mid;
      } else {
        hi = mid;
      }
    }

    // 2. Closed-form exact horizontal centering for rightShift (exact to machine precision)
    const depthO = cameraToCenterMeters - forwardShift * sinP;
    const depthM = mLook + depthO;
    const originInFront = depthO > 1e-3;
    const moonInFront = depthM > 1e-3;

    let rightShift = 0;
    if (originInFront && moonInFront) {
      const invDepthO = 1 / depthO;
      const invDepthM = 1 / depthM;
      rightShift =
        (mRight * invDepthM - (2 * (targetScreenX - halfW)) / focalLengthPx) /
        (invDepthO + invDepthM);
    }

    const cx = sinB * forwardShift + cosB * rightShift;
    const cy = cosB * forwardShift - sinB * rightShift;
    const cameraPosEnu: Vec3 = [
      cx - lookX * cameraToCenterMeters,
      cy - lookY * cameraToCenterMeters,
      -lookZ * cameraToCenterMeters,
    ];

    const originScreenX = originInFront ? halfW + (-rightShift / depthO) * focalLengthPx : NaN;
    const originScreenY = originInFront
      ? halfH - ((-forwardShift * cosP) / depthO) * focalLengthPx
      : NaN;
    const moonScreenX = moonInFront ? halfW + ((mRight - rightShift) / depthM) * focalLengthPx : NaN;
    const moonScreenY = moonInFront
      ? halfH - ((mUp - forwardShift * cosP) / depthM) * focalLengthPx
      : NaN;

    const moonRadiusMeters = computeClearMoonRadiusMeters({
      depthMeters: depthM,
      viewportWidth: safeWidth,
      viewportHeight: safeHeight,
      fovDeg,
      baseMoonRadiusMeters: baseMoonRadius,
      controlsSafeLeftPx,
      controlsSafeTopPx,
    });
    const moonRadiusPx = moonInFront ? (moonRadiusMeters / depthM) * focalLengthPx : 0;

    const originInsideViewport =
      originInFront &&
      originScreenX >= 16 &&
      originScreenX <= safeWidth - 16 &&
      originScreenY >= 16 &&
      originScreenY <= safeHeight - 16;

    const moonInsideViewport =
      moonInFront &&
      moonScreenX - moonRadiusPx >= 10 &&
      moonScreenX + moonRadiusPx <= safeWidth - 10 &&
      moonScreenY - moonRadiusPx >= 10 &&
      moonScreenY + moonRadiusPx <= safeHeight - 10;

    const insideViewport = originInsideViewport && moonInsideViewport;
    const insideSafeRegion =
      insideViewport &&
      !overlapsHud(originScreenX, originScreenY, 10) &&
      !overlapsHud(moonScreenX, moonScreenY, moonRadiusPx);

    const separationPx =
      originInFront && moonInFront
        ? Math.hypot(moonScreenX - originScreenX, moonScreenY - originScreenY)
        : 0;
    const separatedFromOrigin = separationPx >= moonRadiusPx + 14;

    const moonAboveOrigin = originInFront && moonInFront && moonScreenY < originScreenY;
    const occluded = isCameraOccluded ? isCameraOccluded(cameraPosEnu) : false;

    const score =
      computeSideProfileBearingCost(deltaBearing) +
      Math.abs(safePitch - basePitch) * 1.4 +
      Math.abs(zoom - baseZoom) * 35 +
      (moonAboveOrigin ? 0 : 40);

    return {
      framing: {
        centerLng: observerLng + cx / metersPerDegLng,
        centerLat: observerLat + cy / METERS_PER_DEGREE_LAT,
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
      moonAboveOrigin,
      score,
    };
  };

  // Fast path: primary (+68°) then mirrored (-68°) three-quarter side profile at ideal pitch/zoom.
  // Both display the Moon's vertical elevation angle clearly without head-on foreshortening.
  const primarySide = evaluateCandidate(PREFERRED_SIDE_BEARING_OFFSET_DEG, basePitch, baseZoom);
  if (
    !primarySide.occluded &&
    primarySide.insideSafeRegion &&
    primarySide.separatedFromOrigin &&
    primarySide.moonAboveOrigin
  ) {
    return primarySide.framing;
  }

  const mirrorSide = evaluateCandidate(-PREFERRED_SIDE_BEARING_OFFSET_DEG, basePitch, baseZoom);
  if (
    !mirrorSide.occluded &&
    mirrorSide.insideSafeRegion &&
    mirrorSide.separatedFromOrigin &&
    mirrorSide.moonAboveOrigin
  ) {
    return mirrorSide.framing;
  }

  // Search oblique 3D bearings (ordered outward from ±68°), pitches (>= MIN_3D_PITCH_DEG),
  // and slight zoom adjustments. Never drop below MIN_3D_PITCH_DEG (45°), and strictly
  // prioritize unoccluded, HUD-safe, separated, moon-above-origin candidates.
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

  let bestTier1: EvaluatedCandidate | null = null; // Unoccluded + safe region + separated + moon above origin
  let bestTier2: EvaluatedCandidate | null = null; // Unoccluded + inside viewport + moon above origin
  let bestTier3: EvaluatedCandidate | null = null; // Unoccluded + inside viewport
  let bestTier4: EvaluatedCandidate | null = null; // Inside safe region + separated (enclosed courtyard fallback)
  let bestTier5: EvaluatedCandidate | null = null; // Inside viewport

  const consider = (cand: EvaluatedCandidate) => {
    if (!cand.occluded && cand.insideSafeRegion && cand.separatedFromOrigin && cand.moonAboveOrigin) {
      if (!bestTier1 || cand.score < bestTier1.score) bestTier1 = cand;
    } else if (!cand.occluded && cand.insideViewport && cand.moonAboveOrigin) {
      if (!bestTier2 || cand.score < bestTier2.score) bestTier2 = cand;
    } else if (!cand.occluded && cand.insideViewport) {
      if (!bestTier3 || cand.score < bestTier3.score) bestTier3 = cand;
    } else if (cand.insideSafeRegion && cand.separatedFromOrigin) {
      if (!bestTier4 || cand.score < bestTier4.score) bestTier4 = cand;
    } else if (cand.insideViewport) {
      if (!bestTier5 || cand.score < bestTier5.score) bestTier5 = cand;
    }
  };

  consider(primarySide);
  consider(mirrorSide);

  for (const zoom of zoomCandidates) {
    for (const pitch of pitchCandidates) {
      for (const deltaB of sideBearingOffsets) {
        if (
          Math.abs(deltaB) === PREFERRED_SIDE_BEARING_OFFSET_DEG &&
          Math.abs(pitch - basePitch) < 0.01 &&
          Math.abs(zoom - baseZoom) < 0.01
        ) {
          continue;
        }
        consider(evaluateCandidate(deltaB, pitch, zoom));
      }
      if (bestTier1 && bestTier1.score < 22) {
        break;
      }
    }
    if (bestTier1 && bestTier1.score < 35) {
      break;
    }
  }

  return (
    bestTier1?.framing ??
    bestTier2?.framing ??
    bestTier3?.framing ??
    bestTier4?.framing ??
    bestTier5?.framing ??
    primarySide.framing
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
