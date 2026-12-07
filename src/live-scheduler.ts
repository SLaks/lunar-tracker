export const DEFAULT_LIVE_REFRESH_INTERVAL_MS = 60_000;
export const BELOW_HORIZON_REFRESH_INTERVAL_MS = 5 * 60_000;
export const BELOW_HORIZON_SLOWDOWN_ALTITUDE_DEG = -2;
export const MIN_VISIBILITY_ANGLE_DELTA_DEG = 0.05;
export const AUTO_REFRAME_ANGLE_DELTA_DEG = 3.0;

export type DateOverrideInput = Date | string | number | null | undefined;

/**
 * Returns true when the caller supplied a valid explicit date/time override,
 * and false when the component should track real-time wall-clock time.
 */
export function hasTimeOverride(value: DateOverrideInput): boolean {
  if (value instanceof Date) {
    return !Number.isNaN(value.getTime());
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) return false;
    return !Number.isNaN(new Date(trimmed).getTime());
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return false;
    return !Number.isNaN(new Date(value).getTime());
  }
  return false;
}

/**
 * Computes the effective live refresh cadence:
 * - Above horizon (or within 2° of rising/setting): `baseIntervalMs` (default 1 min).
 * - Deeply below horizon (`altitudeDeg < -2°`): slows to at least 5 min since
 *   lunar altitude changes at <= 0.25°/min and nothing above buildings changes.
 */
export function computeEffectiveLiveIntervalMs(params: {
  baseIntervalMs: number;
  altitudeDeg?: number | null;
}): number | null {
  const { baseIntervalMs, altitudeDeg } = params;
  if (!Number.isFinite(baseIntervalMs) || baseIntervalMs <= 0) {
    return null;
  }
  if (
    typeof altitudeDeg === 'number' &&
    Number.isFinite(altitudeDeg) &&
    altitudeDeg < BELOW_HORIZON_SLOWDOWN_ALTITUDE_DEG
  ) {
    return Math.max(baseIntervalMs, BELOW_HORIZON_REFRESH_INTERVAL_MS);
  }
  return baseIntervalMs;
}

/**
 * Computes the delay until the next single-shot live refresh timer.
 * For minute-based intervals (60s..5m), aligns wakeups to wall-clock boundaries
 * so multiple cards coalesce updates and readouts advance cleanly on the minute.
 */
export function computeNextLiveRefreshDelayMs(params: {
  baseIntervalMs: number;
  altitudeDeg?: number | null;
  nowMs?: number;
}): number | null {
  const effectiveMs = computeEffectiveLiveIntervalMs(params);
  if (effectiveMs === null) return null;

  const { nowMs } = params;
  if (
    typeof nowMs === 'number' &&
    Number.isFinite(nowMs) &&
    effectiveMs >= 60_000 &&
    effectiveMs % 60_000 === 0
  ) {
    const remainder = ((nowMs % effectiveMs) + effectiveMs) % effectiveMs;
    const aligned = effectiveMs - remainder;
    // Avoid firing twice in quick succession right around a boundary
    return aligned < 1_000 ? aligned + effectiveMs : aligned;
  }

  return effectiveMs;
}

/**
 * Determines whether a paused component (background tab or off-screen card)
 * should catch up immediately upon becoming visible again.
 */
export function shouldRefreshOnResume(params: {
  lastUpdateMs: number;
  nowMs: number;
  baseIntervalMs: number;
  altitudeDeg?: number | null;
}): boolean {
  const effectiveMs = computeEffectiveLiveIntervalMs({
    baseIntervalMs: params.baseIntervalMs,
    altitudeDeg: params.altitudeDeg,
  });
  if (effectiveMs === null) return false;
  if (!Number.isFinite(params.lastUpdateMs) || params.lastUpdateMs <= 0) {
    return true;
  }
  return params.nowMs - params.lastUpdateMs >= effectiveMs;
}

/**
 * Exact spherical angular separation (in degrees) between two sky directions
 * given by (altitudeDeg, azimuthDeg). Handles azimuth wrap-around and zenith cleanly.
 */
export function angularDistanceDeg(
  alt1Deg: number,
  azi1Deg: number,
  alt2Deg: number,
  azi2Deg: number
): number {
  const toRad = Math.PI / 180;
  const a1 = alt1Deg * toRad;
  const a2 = alt2Deg * toRad;
  const dAzi = (azi2Deg - azi1Deg) * toRad;

  const cosAngle = Math.sin(a1) * Math.sin(a2) + Math.cos(a1) * Math.cos(a2) * Math.cos(dAzi);
  const clamped = Math.max(-1, Math.min(1, cosAngle));
  return Math.acos(clamped) / toRad;
}

/**
 * Returns true when the visibility Web Worker needs to re-run 3D building raycasting
 * and shadow polygon subtraction. Skips work while staying below the horizon or when
 * angular motion is below the deadband threshold.
 */
export function shouldRecomputeVisibility(params: {
  lastAltDeg: number;
  lastAziDeg: number;
  currentAltDeg: number;
  currentAziDeg: number;
  minAngleDeltaDeg?: number;
}): boolean {
  const {
    lastAltDeg,
    lastAziDeg,
    currentAltDeg,
    currentAziDeg,
    minAngleDeltaDeg = MIN_VISIBILITY_ANGLE_DELTA_DEG,
  } = params;

  const wasAbove = lastAltDeg > 0;
  const isAbove = currentAltDeg > 0;
  if (!wasAbove && !isAbove) {
    return false;
  }
  if (wasAbove !== isAbove) {
    return true;
  }
  return angularDistanceDeg(lastAltDeg, lastAziDeg, currentAltDeg, currentAziDeg) >= minAngleDeltaDeg;
}

/**
 * Returns true when an untouched camera should smoothly re-frame during live tracking:
 * either upon crossing the horizon (moonrise/moonset) or after drifting by >= 3°.
 */
export function shouldAutoReframeOnLiveTick(params: {
  lastFramedAltDeg: number;
  lastFramedAziDeg: number;
  currentAltDeg: number;
  currentAziDeg: number;
  thresholdDeg?: number;
}): boolean {
  const {
    lastFramedAltDeg,
    lastFramedAziDeg,
    currentAltDeg,
    currentAziDeg,
    thresholdDeg = AUTO_REFRAME_ANGLE_DELTA_DEG,
  } = params;

  if ((lastFramedAltDeg < 0) !== (currentAltDeg < 0)) {
    return true;
  }
  return (
    angularDistanceDeg(lastFramedAltDeg, lastFramedAziDeg, currentAltDeg, currentAziDeg) >=
    thresholdDeg
  );
}
